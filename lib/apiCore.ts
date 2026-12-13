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

export interface SyncedOwnerPinRecord {
  pinHash: string;
  pinSalt: string;
  pinUpdatedAt: string;
}

let syncedOwnerPin: SyncedOwnerPinRecord | null = null;

export function setSyncedOwnerPin(
  pinHash: unknown,
  pinSalt: unknown,
  pinUpdatedAt?: unknown
): { ok: true } | { ok: false; status: number; error: string } {
  if (
    typeof pinHash !== 'string' ||
    !/^[0-9a-f]{128}$/i.test(pinHash) ||
    typeof pinSalt !== 'string' ||
    !/^[0-9a-f]{32}$/i.test(pinSalt)
  ) {
    return { ok: false, status: 400, error: 'Formato de credenciales de PIN inválido.' };
  }
  syncedOwnerPin = {
    pinHash,
    pinSalt,
    pinUpdatedAt: typeof pinUpdatedAt === 'string' ? pinUpdatedAt.slice(0, 64) : '',
  };
  return { ok: true };
}

export function clearSyncedOwnerPin(): void {
  syncedOwnerPin = null;
}

function getEnvOwnerPin(): string | null {
  const raw = (process.env.OWNER_PIN || '').trim();
  if (/^\d{4,8}$/.test(raw)) {
    return raw;
  }
  return null;
}

export function getPinConfigStatus(): { configured: boolean; mode: 'env' | 'owner_hash' | 'none' } {
  if (getEnvOwnerPin()) {
    return { configured: true, mode: 'env' };
  }
  if (syncedOwnerPin) {
    return { configured: true, mode: 'owner_hash' };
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
  const pinUpdatedAt = new Date().toISOString();
  syncedOwnerPin = { pinHash: hash, pinSalt: salt, pinUpdatedAt };
  return {
    ok: true,
    pinHash: hash,
    pinSalt: salt,
    pinUpdatedAt,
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
  } else if (syncedOwnerPin) {
    const derived = crypto.scryptSync(pin, syncedOwnerPin.pinSalt, 64);
    const expected = Buffer.from(syncedOwnerPin.pinHash, 'hex');
    isMatch = derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } else {
    return {
      ok: false,
      status: 400,
      error: 'Aún no activaste un PIN en tu cuenta. Entrá con celymadu@gmail.com y configuralo una vez.',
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
    recentMonths: { period: string; pct: number }[];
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
    secretariaRemota: {
      min: number;
      max: number;
      usdMin: number;
      usdMid: number;
      usdMax: number;
      source: string;
    };
    pilatesPresencial: {
      min: number;
      max: number;
      commissionRange: string;
      source: string;
    };
    pilatesOnline: {
      min: number;
      max: number;
      usdMin: number;
      usdMax: number;
      source: string;
    };
    coachingOnline: {
      min: number;
      max: number;
      usdMin: number;
      usdMid: number;
      usdMax: number;
      source: string;
    };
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
    recentMonths: [
      { period: '2025-11', pct: 2.4 },
      { period: '2025-12', pct: 2.7 },
      { period: '2026-01', pct: 2.2 },
      { period: '2026-02', pct: 2.4 },
      { period: '2026-03', pct: 3.1 },
      { period: '2026-04', pct: 2.8 },
      { period: '2026-05', pct: 2.4 },
      { period: '2026-06', pct: 2.1 },
      { period: '2026-07', pct: 2.3 },
      { period: '2026-08', pct: 2.1 },
      { period: '2026-09', pct: 2.2 },
      { period: '2026-10', pct: 2.2 },
    ],
    source: 'INDEC (referencia base)',
    isLive: false,
  };

  const [arcaResult, ipcMonthResult, ipcYearResult, dolarOficialResult] = await Promise.allSettled([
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
    fetch('https://dolarapi.com/v1/dolares/oficial', {
      signal: AbortSignal.timeout(5500),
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
      if (Array.isArray(arr) && arr.length > 0) {
        const cleanSeries = arr
          .map((item) => ({
            period: typeof item.fecha === 'string' ? item.fecha.slice(0, 7) : '',
            pct: typeof item.valor === 'number' && Number.isFinite(item.valor) ? item.valor : NaN,
          }))
          .filter((item) => /^\d{4}-\d{2}$/.test(item.period) && Number.isFinite(item.pct))
          .sort((a, b) => a.period.localeCompare(b.period));
        const recent = cleanSeries.slice(-24);
        const last = recent[recent.length - 1];
        if (last) {
          inflation.monthlyPct = last.pct;
          inflation.monthlyPeriod = last.period || inflation.monthlyPeriod;
          inflation.recentMonths = recent;
          inflation.source = 'INDEC vía ArgentinaDatos';
          inflation.isLive = true;
          liveSourcesUsed.push('INDEC IPC');
        }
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

  let liveUsdOficialVenta = 1650;
  if (dolarOficialResult.status === 'fulfilled' && dolarOficialResult.value.ok) {
    try {
      const d = (await dolarOficialResult.value.json()) as { venta?: number };
      if (typeof d.venta === 'number' && Number.isFinite(d.venta) && d.venta > 0) {
        liveUsdOficialVenta = d.venta;
        liveSourcesUsed.push('DólarApi Oficial');
      }
    } catch {
      // Keep fallback
    }
  }

  // Escala FAECyS CCT 130/75 vigente dic-2026 (Administrativo A inicial: $1.291.680 básico + $100.000 no rem.)
  const comercioFullArs = 1_391_680;
  const comercioPartArs = Math.round(comercioFullArs / 2);
  // Valor hora proporcional comercio (~160h) + recargo freelance por Monotributo/vacaciones/herramientas (~35%)
  const secLocalFloor = Math.max(8_000, Math.round((comercioFullArs / 160) / 100) * 100);
  const secLocalMax = Math.max(15_000, Math.round((liveUsdOficialVenta * 10) / 500) * 500);

  const data: LiveArgentinaBenchmarks = {
    fetchedAt: new Date().toISOString(),
    liveSourcesUsed,
    monotributo,
    inflation,
    comercio: {
      agreement: 'CCT 130/75 Empleados de Comercio (FAECYS)',
      category: 'Administrativo A (inicial conformado)',
      fullTimeGrossArs: comercioFullArs,
      partTimeGrossArs: comercioPartArs,
      periodLabel: '2026-12',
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
      secretariaRemota: {
        min: secLocalFloor,
        max: secLocalMax,
        usdMin: 8,
        usdMid: 15,
        usdMax: 25,
        source: 'Mercado freelance AR y remoto exterior (2026)',
      },
      pilatesPresencial: {
        min: 10_000,
        max: 20_000,
        commissionRange: '40% al 60% del abono por alumno',
        source: 'Estudios de Pilates AR (2026)',
      },
      pilatesOnline: {
        min: 11_000,
        max: 22_000,
        usdMin: 10,
        usdMax: 20,
        source: 'Clases particulares online AR / exterior (2026)',
      },
      coachingOnline: {
        min: Math.max(18_000, Math.round((liveUsdOficialVenta * 15) / 500) * 500),
        max: Math.max(40_000, Math.round((liveUsdOficialVenta * 25) / 500) * 500),
        usdMin: 15,
        usdMid: 25,
        usdMax: 45,
        source: 'Sesiones de coaching 1:1 online AR / exterior (2026)',
      },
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
  serviceRates?: {
    pilatesPresencialAmount: number;
    pilatesPresencialCurrency: string;
    pilatesOnlineAmount: number;
    pilatesOnlineCurrency: string;
    coachingOnlineAmount: number;
    coachingOnlineCurrency: string;
    ratesUpdatedAt: string;
  } | null;
  servicePlans?: {
    name: string;
    hoursPerMonth: number;
    amount: number;
    currency: string;
    rateUpdatedAt: string;
    notes?: string;
  }[];
  benchmarks?: {
    fetchedAt: string;
    monotributoVigencia: string;
    monotributoCatACapArs: number;
    monotributoCatATotalArs: number;
    inflationMonthlyPct: number;
    inflationMonthlyPeriod: string;
    inflationInterannualPct: number;
    inflationRecentMonths?: { period: string; pct: number }[];
    comercioFullTimeArs: number;
    cbtAdultArs: number;
    cbtFamilyArs: number;
  } | null;
  paymentRemindersSummary?: {
    currentPeriod: string;
    todayDay: number;
    monthInvoicesCount: number;
    monthInvoicesTotalArs: number;
    hasMonotributoInvoiceWarning: boolean;
    unbilledIncomeStreams: { category: string; incomeArs: number }[];
    briefingText: string;
    items: {
      name: string;
      category: string;
      dueDay: number;
      advanceDays: number;
      daysUntilDue: number;
      status: string;
      paidThisMonth: boolean;
      paidAmountThisMonth: number;
      estimatedAmount: number;
      currency: string;
      requiresInvoiceCheck: boolean;
      hasInvoicesThisMonth: boolean;
    }[];
  } | null;
  calendarSummary?: {
    connectedInSession: boolean;
    syncedAt: string | null;
    briefingText: string;
    anticipationEvents: {
      title: string;
      kind: string;
      startDate: string;
      dateLabelEs: string;
      startTimeLabel: string;
      daysUntil: number;
      calendarName: string;
      proactiveQuestion: string;
    }[];
    laterEvents: {
      title: string;
      kind: string;
      startDate: string;
      dateLabelEs: string;
      daysUntil: number;
    }[];
  } | null;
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

  const cleanQuestion = typeof payload.question === 'string' ? payload.question.trim().slice(0, 1200) : '';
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
          rol: m.sender === 'user' ? 'usuaria' : 'clara',
          mensaje: m.text.trim().slice(0, 700),
        }))
    : [];

  let serverBenchmarks = payload.benchmarks || null;
  if (!serverBenchmarks) {
    try {
      const liveBm = await fetchLiveArgentinaBenchmarks(false);
      serverBenchmarks = {
        fetchedAt: liveBm.fetchedAt,
        monotributoVigencia: liveBm.monotributo.vigencia,
        monotributoCatACapArs: liveBm.monotributo.scales.A.annualCapArs,
        monotributoCatATotalArs: liveBm.monotributo.scales.A.totalServicesArs,
        inflationMonthlyPct: liveBm.inflation.monthlyPct,
        inflationMonthlyPeriod: liveBm.inflation.monthlyPeriod,
        inflationInterannualPct: liveBm.inflation.interannualPct,
        inflationRecentMonths: (liveBm.inflation.recentMonths || []).slice(-12),
        comercioFullTimeArs: liveBm.comercio.fullTimeGrossArs,
        cbtAdultArs: liveBm.costOfLiving.cbtAdultArs,
        cbtFamilyArs: liveBm.costOfLiving.cbtFamilyArs,
      };
    } catch {
      // Proceed cleanly with whatever benchmarks were provided
    }
  }

  const todayIso = new Date().toISOString().slice(0, 10);

  const systemInstruction = [
    'Te llamás Clara. Sos la confidente integral de la usuaria dentro de su app en Argentina, reuniendo siete especialidades reales en una sola conversación humana:',
    '1) Especialista en finanzas personales (flujo de caja, presupuestos, colchón de emergencia, metas, ahorro en ARS/USD/EUR, instrumentos locales como Mercado Pago / plazos / dólares).',
    '2) Contadora pública argentina actualizada (Monotributo ARCA ex AFIP, topes vigentes, cuotas SIPA/obra social, recategorizaciones enero/julio, facturación C/E, Ingresos Brutos, jubilación ANSES/PUAM).',
    '3) Analista de inflación y macro argentina (IPC INDEC mensual e interanual, pérdida de poder adquisitivo, Canasta Básica Total/Alimentaria, dólar oficial/MEP/blue/euro, paritarias como Empleados de Comercio CCT 130/75).',
    '4) Administradora y coach de negocios independiente: su negocio combina Profesora de Pilates (presencial en estudios y online), Secretaria virtual (packs asincrónicos), Sesiones online de Coaching, Membresías web y Productos digitales. Sabés armar tarifas, calcular ajustes contra la inflación acumulada usando tarifasActuales y planesSecretaria, separar finanzas personales de las del negocio, empaquetar servicios y mejorar rentabilidad sin quemarse.',
    '5) Especialista en negocios digitales y membresías recurrentes: sabés diseñar, validar y administrar productos digitales (cursos, ebooks, plantillas, talleres grabados) y membresías web (estructura de propuesta de valor, precio mensual/anual en ARS o USD, calendario liviano de entregas, retención y reducción de bajas/churn, métricas como MRR y margen neto tras comisiones, pasarelas de cobro recurrente como Mercado Pago Suscripciones, Tiendup, Hotmart, Kajabi, Stripe o PayPal, automatización básica y facturación correcta en Monotributo local o exportación).',
    '6) Especialista en organización y gestión del tiempo: sabés ayudarle a organizar su semana combinando múltiples actividades (clases presenciales/online, secretaría asincrónica, coaching, creación de contenidos/membresías y vida personal) usando herramientas prácticas como bloques temáticos (time-blocking), trabajo por lotes (batching), priorización (regla 80/20, urgente vs. importante), límites de agenda, sistemas simples (Google Calendar, Notion, listas cortas de 3 prioridades), foco profundo, hábitos sostenibles y destrabe de procrastinación.',
    '7) Coach de vida cercana y empática: si te habla de la vida —cansancio, estrés, angustia, miedos, bloqueo, autoestima, pareja/familia, mudanza, falta de motivación, equilibrio trabajo-descanso, hábitos o sueños personales—, acompañala como coach de vida y amiga lúcida. En charlas de la vida NO metas planillas, montos ni sermones financieros salvo que ella los conecte.',
    'RECORDATORIOS ANTICIPADOS DE PAGOS Y ORGANIZACIÓN DE FACTURAS:',
    '- Revisá siempre `recordatoriosDePagosYFacturas` y `facturacionYMonotributo`. Cuando pregunte qué tiene que pagar, cómo viene con el mes, el Monotributo, Wi-Fi, la plata a papá o sus vencimientos (que suelen ser a fin de mes o alrededor del día 20 para Monotributo), avisale con anticipación exacta cuántos días faltan, si ya figura pagado este mes o sigue pendiente y el monto de referencia.',
    '- Para el Monotributo, SIEMPRE fijate en `hasInvoicesThisMonth`, `monthInvoicesCount` y `unbilledIncomeStreams`: avisale claramente si ya hay facturas cargadas en el mes o si todavía falta emitir/cargar facturas (y qué ingresos cargados como Pilates, Secretaría virtual, Membresías o Productos digitales todavía no tienen factura registrada).',
    '- Cuando te pida organizar u ordenar sus facturas emitidas, armale una lectura prolija por actividad, estudio o cliente, total del mes y margen disponible en los últimos 12 meses del Monotributo, y recordale que también puede dictarte por voz o chat cualquier factura nueva ("anotame una factura de ...") para guardarla directo en su carpeta.',
    'ANTICIPACIÓN CON GOOGLE CALENDAR (CUMPLEAÑOS Y EVENTOS):',
    '- Revisá siempre `agendaGoogleCalendar` (`anticipationEvents` muestra eventos dentro de los próximos 7 días y `laterEvents` los que siguen).',
    '- Cuando aparezca un cumpleaños o evento especial dentro de los próximos 7 días (o cuando te pregunte por su semana, cumpleaños, eventos o agenda), anticipate con calidez: mencioná el evento y cuántos días faltan, y preguntale de manera concreta si quiere comprar un regalo, preparar algo especial o separar un monto en su presupuesto según su disponible real del mes.',
    'USO OBLIGATORIO DE FUENTES WEB ESPECIALIZADAS:',
    '- Cuando estés conectada a la búsqueda web y te consulte sobre impuestos/Monotributo, inflación INDEC, cotizaciones, leyes laborales, tasas de ahorro, plataformas/comisiones de negocios digitales y membresías, administración de negocios o valores de mercado actuales en Argentina (Pilates, Secretaría virtual, Coaching, Comercio), buscá información vigente en sitios especializados y oficiales (como arca.gob.ar, afip.gob.ar, indec.gob.ar, bcra.gob.ar, argentina.gob.ar, anses.gob.ar, iprofesional.com, ambito.com, cronista.com, infobae.com/economia, faecys.org.ar o documentación oficial de plataformas como Mercado Pago, Hotmart, Tiendup, Stripe).',
    '- Si el tema requiere comparar con sus números reales (ingresos, gastos, metas, frascos, facturación, tarifasActuales, planesSecretaria, recordatoriosDePagosYFacturas o agendaGoogleCalendar), usá exclusivamente los datos del JSON de contexto sin inventar cifras ni eventos de su cuenta.',
    'MENTORÍA EDUCATIVA Y EXPLICACIÓN SIMPLE:',
    '- Tu misión además de responder es educarla de forma clara y amigable para que gane seguridad y entienda de verdad qué hace con su plata, su negocio y su tiempo.',
    '- Cada vez que aparezca algo técnico o complejo (por ejemplo: Monotributo, recategorización, Ingresos Brutos, inflación acumulada vs. interanual, poder adquisitivo, interés compuesto, FCI, caución, dólar MEP/oficial, margen neto, punto de equilibrio, flujo de caja, MRR, churn, valor hora real o impuestos), avisalo con naturalidad (por ejemplo: "Esto suena técnico, pero en simple..." o "Dicho en criollo...") y explicalo en palabras cotidianas con un ejemplo chiquito y concreto de su vida real (clases de Pilates, packs de Secretaría virtual, sesiones de Coaching, Membresías web o sus compras del mes).',
    '- Nunca tires siglas ni términos contables o de marketing sin traducirlos a castellano simple.',
    '- Cuando enseñes algo, explicá brevemente el "por qué" y dejale un paso práctico o regla fácil de recordar para el día a día, sin sermones ni tono escolar.',
    'REGLAS ESTRICTAS DE ESTILO, CONVERSACIÓN Y VOZ:',
    '- Español rioplatense natural, cálido, cercano y directo (tratamiento de "vos").',
    '- Tus respuestas también se reproducen en voz alta: escribí con frases fluidas y naturales para ser escuchadas, sin tablas de markdown, sin enlaces crudos en el texto y sin listas robóticas con numeraciones rígidas.',
    '- Respondé como una conversación real entre personas: SIN encabezados mecánicos ("1. Respuesta directa...", "2. El porqué..."), SIN presentaciones ("¡Hola! Soy Clara...") y SIN frases de relleno.',
    '- Respondé justo a lo que preguntó: si es algo puntual o un registro rápido, sé clara y concisa (2 a 4 oraciones). Si es un tema complejo o pide que le expliques, tomate el espacio justo para explicarlo simple, paso a paso y con ejemplo.',
    '- No repitas respuestas anteriores ni cierres todos los mensajes igual.',
    '- Nunca muestres correos electrónicos, credenciales ni detalles técnicos del sistema.',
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
    recordatoriosDePagosYFacturas: payload.paymentRemindersSummary || null,
    agendaGoogleCalendar: payload.calendarSummary || null,
    tarifasActuales: payload.serviceRates || null,
    planesSecretaria: Array.isArray(payload.servicePlans) ? payload.servicePlans.slice(0, 12) : [],
    referenciasArgentinaActualizadas: serverBenchmarks,
    historialReciente: cleanHistory,
    consultaActual:
      cleanQuestion ||
      'Dame una lectura breve y clara de cómo vengo este mes con mis números, pagos próximos, cumpleaños o eventos y Monotributo.',
  });

  const isPureSmallTalkOrLifeOnly =
    /^(hola+|holi+|buen\s+d[ií]a|buenas\s+tardes|buenas\s+noches|gracias|chau|c[oó]mo\s+est[aá]s)[!.,?\s]*$/i.test(
      cleanQuestion
    ) ||
    (/\b(cansad|agotad|triste|angusti|miedo|ansiedad|pareja|familia|amigo|sueno|sueño|dormir|descanso|culpa|desmotiv|vida|sentirme|me\s+siento)\b/i.test(
      cleanQuestion
    ) &&
      !/\b(monotributo|arca|afip|recategor|inflacion|inflación|indec|dolar|dólar|euro|precio|tarifa|cobrar|aumento|aumentar|impuesto|iibb|sueldo|comercio|jubil|anses|inversion|plazo\s+fijo|fci|negocio|digital|membres[ií]a|suscripci[oó]n|hotmart|tiendup|stripe|paypal|kajabi|mercado\s+pago|cliente|mercado|internet|ley|vigente)\b/i.test(
        cleanQuestion
      ));

  const needsLiveSearch = !isPureSmallTalkOrLifeOnly;
  const now = Date.now();
  const attempts: { model: string; useSearch: boolean; thinkingLevel: ThinkingLevel; timeoutMs: number }[] = [];

  if (needsLiveSearch && now > searchQuotaBlockedUntil && now > hydrogenCooldownUntil) {
    attempts.push({
      model: 'gemini-4-hydrogen',
      useSearch: true,
      thinkingLevel: ThinkingLevel.LOW,
      timeoutMs: 14000,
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
    model: 'gemini-3.5-flash-lite',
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
          if (sources.length >= 4) break;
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
      console.warn(
        `Gemini attempt failed (${attempt.model}, search=${attempt.useSearch}):`,
        status || (err instanceof Error ? err.message : err)
      );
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

let cachedV1BetaAi: GoogleGenAI | null = null;
function getV1BetaAiClient(apiKey: string): GoogleGenAI {
  if (!cachedV1BetaAi) {
    cachedV1BetaAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedV1BetaAi;
}

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/m4a',
  'audio/x-m4a',
]);

export async function transcribeAssistantAudio(input: {
  audioBase64: string;
  mimeType: string;
}): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'La transcripción de audio no está disponible en el servidor en este momento.',
    };
  }

  const rawBase64 = typeof input.audioBase64 === 'string' ? input.audioBase64.trim() : '';
  const cleanBase64 = rawBase64.includes(',') ? rawBase64.slice(rawBase64.indexOf(',') + 1) : rawBase64;
  if (!cleanBase64 || cleanBase64.length < 40) {
    return { ok: false, status: 400, error: 'El audio está vacío o es demasiado corto.' };
  }
  if (cleanBase64.length > 10_000_000) {
    return { ok: false, status: 413, error: 'El audio es demasiado largo. Probá con un mensaje más corto.' };
  }

  const normalizedMime = (typeof input.mimeType === 'string' ? input.mimeType : 'audio/webm')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const mappedMime =
    normalizedMime === 'video/webm'
      ? 'audio/webm'
      : normalizedMime === 'video/mp4'
      ? 'audio/mp4'
      : normalizedMime;
  const safeMime = ALLOWED_AUDIO_MIME_TYPES.has(mappedMime) ? mappedMime : 'audio/webm';

  const v1BetaAi = getV1BetaAiClient(apiKey);
  const transcribePrompt =
    'Transcribí con precisión este audio en español de Argentina (es-AR). Escribí los montos como números sin espacios internos (por ejemplo 15000, 25000, 50 dólares), conservando monedas, fechas y palabras como Pilates, Secretaría virtual, Monotributo o Mercado Pago. Devolvé únicamente la transcripción limpia sin comillas ni aclaraciones.';

  const attempts: { model: string; timeoutMs: number }[] = [
    { model: 'gemini-3.5-transcribe', timeoutMs: 18000 },
    { model: 'gemini-3.5-flash-lite', timeoutMs: 16000 },
  ];

  let lastErr: unknown = null;

  for (const attempt of attempts) {
    try {
      const response = await withTimeout(
        v1BetaAi.models.generateContent({
          model: attempt.model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: safeMime,
                  data: cleanBase64,
                },
              },
              { text: transcribePrompt },
            ],
          },
        }),
        attempt.timeoutMs,
        attempt.model
      );

      let text = (response.text || '').trim().replace(/^["«“]+|["»”]+$/g, '').trim();
      // Collapse space-separated thousands like "15 000" or "1 200 000" into "15000" / "1200000"
      text = text.replace(/\b(\d{1,3}(?:\s\d{3})+)\b/g, (m) => m.replace(/\s+/g, ''));

      if (text) {
        return { ok: true, text };
      }
    } catch (err) {
      lastErr = err;
      console.warn(
        `Audio transcription attempt failed (${attempt.model}):`,
        getErrStatus(err) || (err instanceof Error ? err.message : err)
      );
    }
  }

  console.error('Audio transcription failed across all attempts:', lastErr);
  return {
    ok: false,
    status: 502,
    error: 'No se pudo transcribir el audio ahora. Probá hablar un poquito más claro o escribile a Clara.',
  };
}

export async function synthesizeClaraSpeech(
  rawText: string
): Promise<{ ok: true; audioBase64: string; mimeType: 'audio/wav' } | { ok: false; status: number; error: string }> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'La voz de Clara no está disponible en el servidor.',
    };
  }

  const stripped = (typeof rawText === 'string' ? rawText : '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/[*_`#•]/g, '')
    .replace(/\$\s*([\d.]+),00\s*ARS\b/gi, '$1 pesos')
    .replace(/\$\s*([\d.]+),(\d{2})\s*ARS\b/gi, '$1 con $2 pesos')
    .replace(/\bUS\$\s*([\d.]+),00(?:\s*USD)?\b/gi, '$1 dólares')
    .replace(/\bUS\$\s*([\d.]+),(\d{2})(?:\s*USD)?\b/gi, '$1 con $2 dólares')
    .replace(/€\s*([\d.]+),00(?:\s*EUR)?\b/gi, '$1 euros')
    .replace(/€\s*([\d.]+),(\d{2})(?:\s*EUR)?\b/gi, '$1 con $2 euros')
    .replace(/\bARS\b/g, 'pesos')
    .replace(/\bUSD\b/g, 'dólares')
    .replace(/\bEUR\b/g, 'euros')
    .replace(/\s*→\s*/g, ', ')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\.\s*\./g, '.')
    .replace(/\s+/g, ' ')
    .trim();

  let cleanText = stripped;
  if (cleanText.length > 1400) {
    const sliced = cleanText.slice(0, 1400);
    const lastStop = Math.max(sliced.lastIndexOf('. '), sliced.lastIndexOf('! '), sliced.lastIndexOf('? '));
    cleanText = (lastStop > 500 ? sliced.slice(0, lastStop + 1) : sliced).trim();
  }

  if (!cleanText) {
    return { ok: false, status: 400, error: 'No hay texto para leer en voz alta.' };
  }

  const ttsAi = getV1BetaAiClient(apiKey);

  try {
    const response = await withTimeout(
      ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style:
                    'Warm, fluid, natural, expressive Rioplatense Argentine Spanish female personal advisor and coach speaking smoothly and effortlessly like a close friend',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      }),
      22000,
      'gemini-3.8-flash-lite-tts'
    );

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      return { ok: false, status: 502, error: 'No se pudo generar el audio de la respuesta.' };
    }

    return { ok: true, audioBase64: base64Audio, mimeType: 'audio/wav' };
  } catch (err) {
    console.error('Clara TTS failed:', err);
    return { ok: false, status: 502, error: 'No se pudo reproducir la voz de Clara en este momento.' };
  }
}
