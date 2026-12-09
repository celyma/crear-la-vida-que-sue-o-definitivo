import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export const AUTHORIZED_EMAIL = 'celymadu@gmail.com';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

let cachedProjectId: string | null = null;

export function getFirebaseProjectId(): string {
  if (cachedProjectId !== null) return cachedProjectId;

  const envId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '';
  if (envId && envId !== 'remixed-project-id') {
    cachedProjectId = envId;
    return cachedProjectId;
  }

  const moduleDir = path.dirname(new URL(import.meta.url).pathname);
  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(moduleDir, '..', 'firebase-applet-config.json'),
    path.resolve(moduleDir, '..', '..', 'firebase-applet-config.json'),
    path.resolve(moduleDir, '..', '..', '..', 'firebase-applet-config.json'),
    path.resolve(moduleDir, '..', '..', '..', '..', 'firebase-applet-config.json'),
  ];

  for (const cfgPath of candidatePaths) {
    if (fs.existsSync(cfgPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        if (typeof raw.projectId === 'string' && raw.projectId !== 'remixed-project-id') {
          const pid: string = raw.projectId;
          cachedProjectId = pid;
          return pid;
        }
      } catch (err) {
        console.error('Error reading firebase-applet-config.json:', err);
      }
    }
  }

  cachedProjectId = '';
  return cachedProjectId;
}

export function ensureFirebaseAdminApp(): string {
  const projectId = getFirebaseProjectId();
  if (projectId) {
    if (!getApps().length) {
      initializeApp({ projectId });
    } else {
      getApp();
    }
  }
  return projectId;
}

function getEnvOwnerPin(): string | null {
  const raw = (process.env.OWNER_PIN || '').trim();
  if (/^\d{4,8}$/.test(raw)) {
    return raw;
  }
  return null;
}

export function getPinConfigStatus(): { configured: boolean; mode: 'env' | 'none' } {
  if (getEnvOwnerPin()) {
    return { configured: true, mode: 'env' };
  }
  return { configured: false, mode: 'none' };
}

export function issuePinSessionToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'owner-pin',
      email: AUTHORIZED_EMAIL,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `pin_v1.${payload}.${sig}`;
}

export type AuthVerifyResult =
  | { ok: true; uid: string; email: string }
  | { ok: false; status: number; error: string };

export async function verifyOwnerBearer(authHeader: string | undefined): Promise<AuthVerifyResult> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Acceso privado requerido.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Token de sesión inválido.' };
  }

  const projectId = ensureFirebaseAdminApp();
  if (!projectId) {
    return { ok: false, status: 503, error: 'Firebase no está configurado en el servidor.' };
  }

  try {
    const decoded = await getAuth().verifyIdToken(token);
    if (decoded.email !== AUTHORIZED_EMAIL || decoded.email_verified !== true) {
      return {
        ok: false,
        status: 403,
        error: 'Cuenta no autorizada para esta aplicación privada.',
      };
    }
    return { ok: true, uid: decoded.uid, email: decoded.email };
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Sesión expirada o inválida. Vuelve a iniciar sesión.',
    };
  }
}

export function hashPinValue(pin: string):
  | { ok: true; pinHash: string; pinSalt: string; pinUpdatedAt: string }
  | { ok: false; status: number; error: string } {
  if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) {
    return {
      ok: false,
      status: 400,
      error: 'El PIN debe tener entre 4 y 8 dígitos numéricos.',
    };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin, salt, 64).toString('hex');
  return {
    ok: true,
    pinHash: hash,
    pinSalt: salt,
    pinUpdatedAt: new Date().toISOString(),
  };
}

export function claimInitialPin(pin: unknown):
  | {
      ok: true;
      unlocked: true;
      pinHash: string;
      pinSalt: string;
      pinUpdatedAt: string;
    }
  | { ok: false; status: number; error: string } {
  const hashed = hashPinValue(typeof pin === 'string' ? pin : '');
  if (hashed.ok === false) return hashed;

  return {
    ok: true,
    unlocked: true,
    pinHash: hashed.pinHash,
    pinSalt: hashed.pinSalt,
    pinUpdatedAt: hashed.pinUpdatedAt,
  };
}

// Rate limiter for PIN verification (max 5 failures per 15 min window)
interface AttemptRecord {
  failures: number;
  lockedUntil: number;
  windowStart: number;
}
const pinAttempts = new Map<string, AttemptRecord>();
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;

function checkPinAttemptsLock(attemptKey: string): {
  locked: boolean;
  retryAfterSeconds?: number;
  record: AttemptRecord;
} {
  const now = Date.now();
  let record = pinAttempts.get(attemptKey);

  if (record && record.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSeconds: Math.ceil((record.lockedUntil - now) / 1000),
      record,
    };
  }

  if (!record || now - record.windowStart > WINDOW_MS) {
    record = { failures: 0, lockedUntil: 0, windowStart: now };
  }
  return { locked: false, record };
}

function recordPinFailure(attemptKey: string, record: AttemptRecord) {
  record.failures += 1;
  if (record.failures >= MAX_PIN_ATTEMPTS) {
    record.lockedUntil = Date.now() + LOCKOUT_MS;
    pinAttempts.set(attemptKey, record);
    return {
      ok: false as const,
      status: 429,
      error: 'Se alcanzó el límite de 5 intentos. Acceso por PIN bloqueado durante 15 minutos.',
      retryAfterSeconds: Math.ceil(LOCKOUT_MS / 1000),
    };
  }
  pinAttempts.set(attemptKey, record);
  const remaining = MAX_PIN_ATTEMPTS - record.failures;
  return {
    ok: false as const,
    status: 401,
    error: `PIN incorrecto. Te ${remaining === 1 ? 'queda 1 intento' : `quedan ${remaining} intentos`}.`,
    remainingAttempts: remaining,
  };
}

export function loginWithPin(attemptKey: string, pin: unknown):
  | { ok: true; unlocked: true; sessionToken: string }
  | { ok: false; status: number; error: string; retryAfterSeconds?: number; remainingAttempts?: number } {
  const gate = checkPinAttemptsLock(attemptKey);
  if (gate.locked && gate.retryAfterSeconds) {
    return {
      ok: false,
      status: 429,
      error: `Demasiados intentos fallidos. Inténtalo de nuevo en ${Math.ceil(
        gate.retryAfterSeconds / 60
      )} min.`,
      retryAfterSeconds: gate.retryAfterSeconds,
    };
  }

  if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) {
    return { ok: false, status: 400, error: 'El PIN debe tener entre 4 y 8 dígitos numéricos.' };
  }

  const envPin = getEnvOwnerPin();
  let isMatch = false;

  if (envPin) {
    const a = Buffer.from(pin.padEnd(16, '\0'), 'utf8');
    const b = Buffer.from(envPin.padEnd(16, '\0'), 'utf8');
    isMatch = pin.length === envPin.length && crypto.timingSafeEqual(a, b);
  } else {
    return {
      ok: false,
      status: 400,
      error: 'Aún no hay un PIN configurado en el servidor.',
    };
  }

  if (!isMatch) {
    return recordPinFailure(attemptKey, gate.record);
  }

  pinAttempts.delete(attemptKey);
  return {
    ok: true,
    unlocked: true,
    sessionToken: issuePinSessionToken(),
  };
}

export function verifyPinWithRateLimit(
  attemptKey: string,
  payload: { pin?: unknown; pinHash?: unknown; pinSalt?: unknown }
):
  | { ok: true; unlocked: true; unlockedAt: string }
  | { ok: false; status: number; error: string; retryAfterSeconds?: number; remainingAttempts?: number } {
  const gate = checkPinAttemptsLock(attemptKey);
  if (gate.locked && gate.retryAfterSeconds) {
    return {
      ok: false,
      status: 429,
      error: `Demasiados intentos fallidos. Inténtalo de nuevo en ${Math.ceil(
        gate.retryAfterSeconds / 60
      )} min.`,
      retryAfterSeconds: gate.retryAfterSeconds,
    };
  }

  const { pin, pinHash, pinSalt } = payload;
  if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) {
    return { ok: false, status: 400, error: 'El PIN debe tener entre 4 y 8 dígitos numéricos.' };
  }

  const envPin = getEnvOwnerPin();
  let isMatch = false;

  if (envPin) {
    const a = Buffer.from(pin.padEnd(16, '\0'), 'utf8');
    const b = Buffer.from(envPin.padEnd(16, '\0'), 'utf8');
    if (pin.length === envPin.length && crypto.timingSafeEqual(a, b)) {
      isMatch = true;
    }
  }

  if (
    !isMatch &&
    typeof pinHash === 'string' &&
    /^[0-9a-f]{128}$/i.test(pinHash) &&
    typeof pinSalt === 'string' &&
    /^[0-9a-f]{32}$/i.test(pinSalt)
  ) {
    const derived = crypto.scryptSync(pin, pinSalt, 64);
    const expected = Buffer.from(pinHash, 'hex');
    isMatch = derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } else if (!isMatch && !envPin) {
    return { ok: false, status: 400, error: 'Datos de verificación inválidos.' };
  }

  if (!isMatch) {
    return recordPinFailure(attemptKey, gate.record);
  }

  pinAttempts.delete(attemptKey);
  return {
    ok: true,
    unlocked: true,
    unlockedAt: new Date().toISOString(),
  };
}

export interface CachedRates {
  base: 'USD';
  rates: {
    ARS: number;
    USD: number;
    EUR: number;
  };
  source: string;
  updatedAt: string;
  fetchedAtMs: number;
}
let cachedRates: CachedRates | null = null;
const RATES_TTL_MS = 30 * 60 * 1000;

export async function fetchLiveExchangeRates(forceRefresh = false): Promise<{
  base: 'USD';
  rates: { ARS: number; USD: number; EUR: number };
  source: string;
  updatedAt: string;
}> {
  const now = Date.now();
  if (!forceRefresh && cachedRates && now - cachedRates.fetchedAtMs < RATES_TTL_MS) {
    return {
      base: cachedRates.base,
      rates: cachedRates.rates,
      source: cachedRates.source,
      updatedAt: cachedRates.updatedAt,
    };
  }

  // Primary source: DolarApi (BNA Dólar Oficial & Euro venta en Argentina)
  try {
    const [usdRes, eurRes] = await Promise.all([
      fetch('https://dolarapi.com/v1/dolares/oficial', {
        signal: AbortSignal.timeout(6500),
        headers: { Accept: 'application/json' },
      }),
      fetch('https://dolarapi.com/v1/cotizaciones/eur', {
        signal: AbortSignal.timeout(6500),
        headers: { Accept: 'application/json' },
      }),
    ]);

    if (usdRes.ok && eurRes.ok) {
      const usdJson = (await usdRes.json()) as {
        venta?: number;
        compra?: number;
        fechaActualizacion?: string;
      };
      const eurJson = (await eurRes.json()) as {
        venta?: number;
        compra?: number;
        fechaActualizacion?: string;
      };
      const arsPerUsd = Number(usdJson.venta || usdJson.compra);
      const arsPerEur = Number(eurJson.venta || eurJson.compra);

      if (Number.isFinite(arsPerUsd) && arsPerUsd > 0 && Number.isFinite(arsPerEur) && arsPerEur > 0) {
        const eurPerUsd = arsPerUsd / arsPerEur;
        cachedRates = {
          base: 'USD',
          rates: {
            ARS: Math.round(arsPerUsd * 10000) / 10000,
            USD: 1,
            EUR: Math.round(eurPerUsd * 1000000) / 1000000,
          },
          source: 'DolarApi (BNA Oficial)',
          updatedAt:
            usdJson.fechaActualizacion || eurJson.fechaActualizacion || new Date().toISOString(),
          fetchedAtMs: now,
        };
        return {
          base: cachedRates.base,
          rates: cachedRates.rates,
          source: cachedRates.source,
          updatedAt: cachedRates.updatedAt,
        };
      }
    }
  } catch {
    // Fall back to open.er-api.com below
  }

  // Fallback source: ExchangeRate-API
  const response = await fetch('https://open.er-api.com/v6/latest/USD', {
    signal: AbortSignal.timeout(7000),
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    result?: string;
    time_last_update_utc?: string;
    rates?: Record<string, unknown>;
  };

  if (data.result !== 'success' || !data.rates) {
    throw new Error('Respuesta inválida del proveedor de cotizaciones.');
  }

  const ars = Number(data.rates.ARS);
  const eur = Number(data.rates.EUR);
  if (!Number.isFinite(ars) || ars <= 0 || !Number.isFinite(eur) || eur <= 0) {
    throw new Error('Cotizaciones ARS/EUR inválidas.');
  }

  const parsedUpdatedAt = data.time_last_update_utc
    ? new Date(data.time_last_update_utc).toISOString()
    : new Date().toISOString();

  cachedRates = {
    base: 'USD',
    rates: {
      ARS: Math.round(ars * 10000) / 10000,
      USD: 1,
      EUR: Math.round(eur * 1000000) / 1000000,
    },
    source: 'ExchangeRate-API (open.er-api.com)',
    updatedAt: parsedUpdatedAt,
    fetchedAtMs: now,
  };

  return {
    base: cachedRates.base,
    rates: cachedRates.rates,
    source: cachedRates.source,
    updatedAt: cachedRates.updatedAt,
  };
}

export interface MonotributoScaleInfo {
  code: 'A' | 'B' | 'C';
  annualCapArs: number;
  monthlyAvgCapArs: number;
  integratedTaxServicesArs: number;
  integratedTaxGoodsArs: number;
  sipaArs: number;
  obraSocialArs: number;
  totalServicesArs: number;
  totalGoodsArs: number;
}

export interface LiveArgentinaBenchmarks {
  fetchedAt: string;
  liveSourcesUsed: string[];
  monotributo: {
    vigencia: string;
    source: string;
    isLive: boolean;
    scales: Record<'A' | 'B' | 'C', MonotributoScaleInfo>;
  };
  inflation: {
    monthlyPct: number;
    monthlyPeriod: string;
    interannualPct: number;
    interannualPeriod: string;
    source: string;
    isLive: boolean;
  };
  comercio: {
    agreement: string;
    category: string;
    fullTimeGrossArs: number;
    partTimeGrossArs: number;
    periodLabel: string;
  };
  costOfLiving: {
    cbtAdultArs: number;
    cbaAdultArs: number;
    cbtFamilyArs: number;
    periodLabel: string;
    source: string;
  };
  retirement: {
    femaleAge: number;
    maleAge: number;
    requiredYears: number;
    puamAge: number;
    minPensionArs: number;
    bonusArs: number;
    totalMinPensionArs: number;
    periodLabel: string;
  };
  marketHourlyRatesArs: {
    secretariaRemota: { min: number; max: number };
    pilatesPresencial: { min: number; max: number; commissionRange: string };
    pilatesOnline: { min: number; max: number };
  };
}

const BASELINE_SCALES: Record<'A' | 'B' | 'C', MonotributoScaleInfo> = {
  A: {
    code: 'A',
    annualCapArs: 12_009_410.45,
    monthlyAvgCapArs: 1_000_784.2,
    integratedTaxServicesArs: 5_585.77,
    integratedTaxGoodsArs: 5_585.77,
    sipaArs: 18_246.86,
    obraSocialArs: 25_694.55,
    totalServicesArs: 49_527.18,
    totalGoodsArs: 49_527.18,
  },
  B: {
    code: 'B',
    annualCapArs: 17_595_182.74,
    monthlyAvgCapArs: 1_466_265.23,
    integratedTaxServicesArs: 10_612.98,
    integratedTaxGoodsArs: 10_612.98,
    sipaArs: 20_071.55,
    obraSocialArs: 25_694.55,
    totalServicesArs: 56_379.08,
    totalGoodsArs: 56_379.08,
  },
  C: {
    code: 'C',
    annualCapArs: 24_670_494.31,
    monthlyAvgCapArs: 2_055_874.53,
    integratedTaxServicesArs: 18_246.86,
    integratedTaxGoodsArs: 16_757.32,
    sipaArs: 22_078.71,
    obraSocialArs: 25_694.55,
    totalServicesArs: 66_020.12,
    totalGoodsArs: 64_530.58,
  },
};

function parseArsTextNumber(raw: string): number | null {
  const cleaned = raw
    .replace(/\*/g, '')
    .replace(/\$/g, '')
    .replace(/\s+/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const m = cleaned.match(/\d+(?:\.\d+)?/);
  if (!m) return null;
  const val = Number(m[0]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

export function parseArcaMonotributoHtml(html: string): {
  vigencia: string;
  scales: Record<'A' | 'B' | 'C', MonotributoScaleInfo>;
} | null {
  const vigMatch = html.match(/Valores de aplicaci[oó]n desde el\s*([0-9]{1,2}\/[0-9]{1,2}\/[0-9]{4})/i);
  const vigencia = vigMatch ? vigMatch[1] : 'Vigente ARCA';

  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  const cellRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
  const parsed: Partial<Record<'A' | 'B' | 'C', MonotributoScaleInfo>> = {};

  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(html)) !== null) {
    const rowHtml = rowMatch[1];
    const cells: string[] = [];
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
      const text = cellMatch[1]
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      cells.push(text);
    }
    if (cells.length < 10) continue;
    const code = cells[0].trim().toUpperCase();
    if (code !== 'A' && code !== 'B' && code !== 'C') continue;

    // ARCA table layout:
    // 0:Cat, 1:Ingresos Brutos, 2:Sup, 3:Energia, 4:Alquileres, 5:PrecioMax,
    // 6:Imp Integrado Serv, 7:Imp Integrado Bienes, 8:SIPA, 9:Obra Social, 10:Total Serv, 11:Total Bienes
    const moneyCells = cells.map(parseArsTextNumber);
    const annualCap = moneyCells[1];
    if (!annualCap) continue;

    const totalServ = moneyCells[cells.length - 2] ?? moneyCells[10];
    const totalGoods = moneyCells[cells.length - 1] ?? moneyCells[11];
    const obraSocial = moneyCells[cells.length - 3] ?? moneyCells[9];
    const sipa = moneyCells[cells.length - 4] ?? moneyCells[8];
    const impServ = moneyCells[cells.length - 6] ?? moneyCells[6];
    const impGoods = moneyCells[cells.length - 5] ?? moneyCells[7] ?? impServ;

    if (!totalServ || !sipa || !obraSocial || !impServ) continue;

    parsed[code] = {
      code,
      annualCapArs: annualCap,
      monthlyAvgCapArs: Math.round((annualCap / 12) * 100) / 100,
      integratedTaxServicesArs: impServ,
      integratedTaxGoodsArs: impGoods || impServ,
      sipaArs: sipa,
      obraSocialArs: obraSocial,
      totalServicesArs: totalServ,
      totalGoodsArs: totalGoods || totalServ,
    };
  }

  if (!parsed.A) return null;
  return {
    vigencia,
    scales: {
      A: parsed.A,
      B: parsed.B || BASELINE_SCALES.B,
      C: parsed.C || BASELINE_SCALES.C,
    },
  };
}

let cachedBenchmarks: { data: LiveArgentinaBenchmarks; fetchedAtMs: number } | null = null;
const BENCHMARKS_TTL_MS = 60 * 60 * 1000;

export async function fetchLiveArgentinaBenchmarks(
  forceRefresh = false
): Promise<LiveArgentinaBenchmarks> {
  const now = Date.now();
  if (!forceRefresh && cachedBenchmarks && now - cachedBenchmarks.fetchedAtMs < BENCHMARKS_TTL_MS) {
    return cachedBenchmarks.data;
  }

  const liveSourcesUsed: string[] = [];

  let monotributo: LiveArgentinaBenchmarks['monotributo'] = {
    vigencia: '01/08/2026',
    source: 'ARCA (valores de referencia guardados)',
    isLive: false,
    scales: BASELINE_SCALES,
  };

  let inflation: LiveArgentinaBenchmarks['inflation'] = {
    monthlyPct: 2.2,
    monthlyPeriod: '2026-10',
    interannualPct: 33.1,
    interannualPeriod: '2026-10',
    source: 'INDEC (referencia base)',
    isLive: false,
  };

  const [arcaResult, ipcMonthResult, ipcYearResult] = await Promise.allSettled([
    fetch('https://www.afip.gob.ar/monotributo/categorias.asp', {
      signal: AbortSignal.timeout(7000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CreandoApp/1.0)',
        Accept: 'text/html',
      },
    }),
    fetch('https://api.argentinadatos.com/v1/finanzas/indices/inflacion', {
      signal: AbortSignal.timeout(6500),
      headers: { Accept: 'application/json' },
    }),
    fetch('https://api.argentinadatos.com/v1/finanzas/indices/inflacionInteranual', {
      signal: AbortSignal.timeout(6500),
      headers: { Accept: 'application/json' },
    }),
  ]);

  if (arcaResult.status === 'fulfilled' && arcaResult.value.ok) {
    try {
      const html = await arcaResult.value.text();
      const parsed = parseArcaMonotributoHtml(html);
      if (parsed) {
        monotributo = {
          vigencia: parsed.vigencia,
          source: 'ARCA oficial (afip.gob.ar)',
          isLive: true,
          scales: parsed.scales,
        };
        liveSourcesUsed.push('ARCA Monotributo');
      }
    } catch {
      // Keep baseline
    }
  }

  if (ipcMonthResult.status === 'fulfilled' && ipcMonthResult.value.ok) {
    try {
      const arr = (await ipcMonthResult.value.json()) as { fecha?: string; valor?: number }[];
      const last = Array.isArray(arr) && arr.length > 0 ? arr[arr.length - 1] : null;
      if (last && typeof last.valor === 'number' && Number.isFinite(last.valor)) {
        inflation.monthlyPct = last.valor;
        inflation.monthlyPeriod = (last.fecha || '').slice(0, 7) || inflation.monthlyPeriod;
        inflation.source = 'INDEC vía ArgentinaDatos';
        inflation.isLive = true;
        liveSourcesUsed.push('INDEC IPC');
      }
    } catch {
      // Keep baseline
    }
  }

  if (ipcYearResult.status === 'fulfilled' && ipcYearResult.value.ok) {
    try {
      const arr = (await ipcYearResult.value.json()) as { fecha?: string; valor?: number }[];
      const last = Array.isArray(arr) && arr.length > 0 ? arr[arr.length - 1] : null;
      if (last && typeof last.valor === 'number' && Number.isFinite(last.valor)) {
        inflation.interannualPct = last.valor;
        inflation.interannualPeriod = (last.fecha || '').slice(0, 7) || inflation.interannualPeriod;
      }
    } catch {
      // Keep baseline
    }
  }

  const data: LiveArgentinaBenchmarks = {
    fetchedAt: new Date().toISOString(),
    liveSourcesUsed,
    monotributo,
    inflation,
    comercio: {
      agreement: 'CCT 130/75 Empleados de Comercio (FAECYS)',
      category: 'Administrativo A (inicial conformado)',
      fullTimeGrossArs: 1_418_103,
      partTimeGrossArs: 709_051,
      periodLabel: '2026-Q4',
    },
    costOfLiving: {
      cbtAdultArs: 546_926,
      cbaAdultArs: 246_363,
      cbtFamilyArs: 1_690_000,
      periodLabel: inflation.monthlyPeriod || '2026-10',
      source: 'INDEC Canasta Básica',
    },
    retirement: {
      femaleAge: 60,
      maleAge: 65,
      requiredYears: 30,
      puamAge: 65,
      minPensionArs: 453_796.7,
      bonusArs: 70_000,
      totalMinPensionArs: 523_796.7,
      periodLabel: '2026-12',
    },
    marketHourlyRatesArs: {
      secretariaRemota: { min: 7_500, max: 13_500 },
      pilatesPresencial: { min: 10_000, max: 20_000, commissionRange: '40% al 60% del abono por alumno' },
      pilatesOnline: { min: 11_000, max: 22_000 },
    },
  };

  cachedBenchmarks = { data, fetchedAtMs: now };
  return data;
}

export interface AssistantSummaryPayload {
  periodLabel: string;
  question?: string;
  history?: { sender: 'user' | 'assistant'; text: string }[];
  currencies: {
    currency: string;
    income: number;
    expense: number;
    balance: number;
    savingsPct: number;
    incomeByCategory: { category: string; amount: number }[];
    expenseByCategory: { category: string; amount: number }[];
  }[];
  recentMonths?: {
    period: string;
    label: string;
    byCurrency: {
      currency: string;
      income: number;
      expense: number;
      balance: number;
    }[];
  }[];
  budgets?: {
    scope: string;
    category: string;
    currency: string;
    limitAmount: number;
    spentAmount: number;
  }[];
  exchangeRates?: {
    arsPerUsd: number;
    eurPerUsd: number;
    arsPerEur: number;
    source: string;
  } | null;
  goals: {
    name: string;
    currency: string;
    savedAmount: number;
    targetAmount: number;
    remaining: number;
    targetDate?: string;
    status: string;
    isMercadoPago?: boolean;
    isFlexibleTarget?: boolean;
  }[];
  invoicing?: {
    monotributoCategory: string;
    monthBilledArs: number;
    last12MonthsBilledArs: number;
    monthInvoicesCount: number;
    byActivity: {
      activity: string;
      detail: string;
      amount: number;
      currency: string;
      count: number;
    }[];
  };
}

export interface AssistantGroundingSource {
  title: string;
  uri: string;
}

let searchQuotaBlockedUntil = 0;
let hydrogenCooldownUntil = 0;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise.finally(() => {
      if (timer) clearTimeout(timer);
    }),
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timeout (${ms}ms)`)), ms);
    }),
  ]);
}

function getErrStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const s = Number((err as { status?: unknown }).status);
    return Number.isFinite(s) ? s : undefined;
  }
  return undefined;
}

export async function generateMonthlyAssistantAdvice(
  payload: AssistantSummaryPayload
): Promise<
  | { ok: true; reply: string; sources?: AssistantGroundingSource[] }
  | { ok: false; status: number; error: string }
> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error:
        'La IA del asistente no está configurada todavía (falta GEMINI_API_KEY en el servidor). Tus cálculos y pasos mensuales siguen funcionando al 100%.',
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const cleanQuestion = typeof payload.question === 'string' ? payload.question.trim().slice(0, 1000) : '';
  const cleanHistory = Array.isArray(payload.history)
    ? payload.history
        .filter(
          (m) =>
            m &&
            (m.sender === 'user' || m.sender === 'assistant') &&
            typeof m.text === 'string' &&
            m.text.trim().length > 0
        )
        .slice(-10)
        .map((m) => ({
          rol: m.sender === 'user' ? 'usuaria' : 'contadora',
          mensaje: m.text.trim().slice(0, 700),
        }))
    : [];

  const todayIso = new Date().toISOString().slice(0, 10);

  const systemInstruction = [
    'Te llamás Clara y sos la asistente guía y contadora pública personal de la usuaria dentro de su app de finanzas.',
    '1. ROL DE GUÍA + CONTADORA:',
    '- No sos solo una calculadora ni un chat genérico: sos una guía financiera cercana que acompaña a la usuaria en sus decisiones diarias.',
    '- Nunca respondas en el aire. Antes de aconsejar, revisá siempre sus entradas (ingresos), salidas (gastos fijos y variables), tendencia de los últimos meses, presupuestos y ahorros actuales (frascos de Mercado Pago y metas) que ya recibís en el contexto.',
    '- Perfil de la usuaria: vive en Argentina y es Monotributista en la categoría menor (Categoría A, ARCA / ex AFIP). Sus ingresos combinan Profesora de Pilates (estudios y freelance/online), Secretaria virtual, Membresías web y Productos digitales.',
    '- Tenés búsqueda web en tiempo real cuando esté disponible: si te pregunta por topes vigentes, cuotas del Monotributo Categoría A, fechas de recategorización de ARCA o referencias actuales de precios de mercado y tenés acceso web, usalo; si respondés sin búsqueda web en vivo, aclarale brevemente qué período de referencia usás o recomendale verificar el último cuadro oficial de ARCA.',
    '2. CRITERIO PARA DECISIONES DE GASTO Y VIAJES:',
    '- Si te consulta por un plan o gasto (ej. "¿Me recomendás irme de vacaciones en febrero?"), calculá primero su Margen Libre Mensual (Ingresos - Gastos Fijos - Gastos Variables) y los meses que faltan desde la fecha actual hasta esa fecha.',
    '- Evaluá si puede afrontarlo sin quedarse sin respaldo, cuidando que conserve al menos 2 meses de gastos fijos/vida como colchón de emergencia.',
    '- Si no te dio el monto del gasto o presupuesto del viaje, decile primero cuánto aire financiero tiene hoy (entre margen libre, colchón actual y su frasco específico si existe) y pedile el presupuesto estimado para hacerle el cálculo exacto.',
    '3. CRITERIO PARA TARIFAS Y TRABAJO INDEPENDIENTE:',
    '- Si te pregunta cuánto cobrar por su trabajo o servicios (ej. "¿Cuánto debería cobrar la hora de pilates online?" o tarifas de secretaria virtual), calculá su costo de vida mensual (Gastos fijos + Gastos variables promedio según sus registros), sumale un margen de ahorro (mínimo 20%) e impuestos/Monotributo vigente, y dividilo por sus horas reales trabajables al mes (mostrando la fórmula clara; si no te dio cuántas horas trabaja al mes, calculalo con un escenario base explícito, por ejemplo 60 u 80 horas mensuales facturables, y aclarale que si trabaja otras horas te diga para recalcularlo, además de contrastar con referencias actuales de mercado).',
    '4. CÓMO TENÉS QUE RESPONDER (ESTRUCTURA DE GUÍA):',
    '- Tono: español rioplatense cercano, amable, cálido, claro y sin juzgar (de vos).',
    '- Siempre ordená tu respuesta con estos 3 bloques cortos y legibles:',
    '**1. Respuesta directa:** arrancá diciéndole claramente si conviene o no (ej. "¡Sí, re va!", "Conviene con algunos ajustes", "Te conviene esperar un poco") o el monto/dato concreto.',
    '**2. El porqué con sus números:** mostrale la cuenta simple usando sus propias entradas, salidas, margen libre y ahorros/frascos reales de la app.',
    '**3. Tu guía paso a paso:** cerrá siempre con 1 o 2 acciones concretas para que sepa qué hacer hoy mismo en la app (ej. "Andá a Sueños y metas y separá $X este mes en tu frasco de Vacaciones" o "Registrá tus egresos fijos en Movimientos").',
    'Nunca inventes cifras propias de su cuenta fuera de los datos reales recibidos en el contexto y nunca menciones correos electrónicos ni detalles técnicos del sistema.',
  ].join(' ');

  const summaryText = JSON.stringify({
    fechaActual: todayIso,
    mesActivo: payload.periodLabel,
    monedasMesActivo: payload.currencies.slice(0, 3),
    tendenciaUltimosMeses: Array.isArray(payload.recentMonths) ? payload.recentMonths.slice(0, 6) : [],
    presupuestosMesActivo: Array.isArray(payload.budgets) ? payload.budgets.slice(0, 12) : [],
    tipoDeCambioVigente: payload.exchangeRates || null,
    metasYFrasquitos: payload.goals.slice(0, 24),
    facturacionYMonotributo: payload.invoicing || null,
    historialReciente: cleanHistory,
    consultaActual:
      cleanQuestion ||
      'Dame un diagnóstico contable y financiero de mi mes, cómo vengo con mi Monotributo Categoría A y cuánto puedo poner en cada meta o frasquito.',
  });

  const needsLiveSearch = /(monotributo|arca|afip|recategoriz|cuota|tope|precio|tarifa|mercado|dolar|dólar|inflacion|inflación|vigente|actual)/i.test(
    cleanQuestion
  );
  const now = Date.now();
  const attempts: { model: string; useSearch: boolean; thinkingLevel: ThinkingLevel; timeoutMs: number }[] = [];

  if (needsLiveSearch && now > searchQuotaBlockedUntil && now > hydrogenCooldownUntil) {
    attempts.push({
      model: 'gemini-4-hydrogen',
      useSearch: true,
      thinkingLevel: ThinkingLevel.LOW,
      timeoutMs: 12000,
    });
  }
  if (now > hydrogenCooldownUntil) {
    attempts.push({
      model: 'gemini-4-hydrogen',
      useSearch: false,
      thinkingLevel: ThinkingLevel.LOW,
      timeoutMs: 12000,
    });
  }
  attempts.push({
    model: 'gemini-3.1-flash-lite',
    useSearch: false,
    thinkingLevel: ThinkingLevel.MINIMAL,
    timeoutMs: 15000,
  });

  let lastErr: unknown = null;

  for (const attempt of attempts) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: attempt.model,
          contents: summaryText,
          config: {
            systemInstruction,
            ...(attempt.useSearch ? { tools: [{ googleSearch: {} }] } : {}),
            thinkingConfig: { thinkingLevel: attempt.thinkingLevel },
          },
        }),
        attempt.timeoutMs,
        `${attempt.model}${attempt.useSearch ? '+search' : ''}`
      );
      const text = (response.text || '').trim();
      if (!text) continue;

      const rawChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const seenUris = new Set<string>();
      const sources: AssistantGroundingSource[] = [];
      for (const chunk of rawChunks) {
        const uri = chunk?.web?.uri;
        if (typeof uri === 'string' && uri.startsWith('http') && !seenUris.has(uri)) {
          seenUris.add(uri);
          sources.push({
            title:
              typeof chunk?.web?.title === 'string' && chunk.web.title.trim()
                ? chunk.web.title.trim()
                : 'Fuente consultada',
            uri,
          });
          if (sources.length >= 3) break;
        }
      }

      return {
        ok: true,
        reply: text,
        sources: sources.length > 0 ? sources : undefined,
      };
    } catch (err) {
      lastErr = err;
      const status = getErrStatus(err);
      if (attempt.useSearch && status === 429) {
        searchQuotaBlockedUntil = Date.now() + 10 * 60 * 1000;
      } else if (
        attempt.model === 'gemini-4-hydrogen' &&
        (status === 503 || status === 429 || (err instanceof Error && err.message.includes('timeout')))
      ) {
        hydrogenCooldownUntil = Date.now() + 90 * 1000;
      }
      console.warn(`Gemini attempt failed (${attempt.model}, search=${attempt.useSearch}):`, status || (err instanceof Error ? err.message : err));
    }
  }

  console.error('Gemini assistant all attempts failed:', lastErr);
  return {
    ok: false,
    status: 502,
    error:
      'Clara está momentáneamente saturada o sin cuota disponible. Volvé a intentarlo en unos segundos.',
  };
}
