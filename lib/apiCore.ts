import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { ClaraDataAction, ClaraMemoryDraft } from '../src/types.ts';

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
      error: 'Aún no activaste un PIN en tu cuenta. Entrá con tu Gmail autorizado y configuralo una vez.',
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
  oficialCompra?: number;
  oficialVenta?: number;
  mepVenta?: number;
  blueVenta?: number;
  eurVenta?: number;
  liveSources?: string[];
  fetchedAtMs: number;
}
let cachedRates: CachedRates | null = null;
const RATES_TTL_MS = 30 * 60 * 1000;

function formatRatesResponse(c: CachedRates) {
  return {
    base: c.base,
    rates: c.rates,
    source: c.source,
    updatedAt: c.updatedAt,
    oficialCompra: c.oficialCompra,
    oficialVenta: c.oficialVenta,
    mepVenta: c.mepVenta,
    blueVenta: c.blueVenta,
    eurVenta: c.eurVenta,
    liveSources: c.liveSources,
  };
}

export async function fetchLiveExchangeRates(forceRefresh = false): Promise<{
  base: 'USD';
  rates: { ARS: number; USD: number; EUR: number };
  source: string;
  updatedAt: string;
  oficialCompra?: number;
  oficialVenta?: number;
  mepVenta?: number;
  blueVenta?: number;
  eurVenta?: number;
  liveSources?: string[];
}> {
  const now = Date.now();
  if (!forceRefresh && cachedRates && now - cachedRates.fetchedAtMs < RATES_TTL_MS) {
    return formatRatesResponse(cachedRates);
  }

  // Primary source: DolarApi (BNA Dólar Oficial, Dólar MEP/Bolsa, Dólar Blue y Euro en Argentina)
  try {
    const [usdRes, mepRes, blueRes, eurRes] = await Promise.allSettled([
      fetch('https://dolarapi.com/v1/dolares/oficial', {
        signal: AbortSignal.timeout(6500),
        headers: { Accept: 'application/json' },
      }),
      fetch('https://dolarapi.com/v1/dolares/bolsa', {
        signal: AbortSignal.timeout(6500),
        headers: { Accept: 'application/json' },
      }),
      fetch('https://dolarapi.com/v1/dolares/blue', {
        signal: AbortSignal.timeout(6500),
        headers: { Accept: 'application/json' },
        }),
      fetch('https://dolarapi.com/v1/cotizaciones/eur', {
        signal: AbortSignal.timeout(6500),
        headers: { Accept: 'application/json' },
      }),
    ]);

    const usdJson =
      usdRes.status === 'fulfilled' && usdRes.value.ok
        ? ((await usdRes.value.json()) as {
            venta?: number;
            compra?: number;
            fechaActualizacion?: string;
          })
        : null;
    const mepJson =
      mepRes.status === 'fulfilled' && mepRes.value.ok
        ? ((await mepRes.value.json()) as { venta?: number; compra?: number })
        : null;
    const blueJson =
      blueRes.status === 'fulfilled' && blueRes.value.ok
        ? ((await blueRes.value.json()) as { venta?: number; compra?: number })
        : null;
    const eurJson =
      eurRes.status === 'fulfilled' && eurRes.value.ok
        ? ((await eurRes.value.json()) as {
            venta?: number;
            compra?: number;
            fechaActualizacion?: string;
          })
        : null;

    const arsPerUsd = Number(usdJson?.venta || usdJson?.compra);
    const arsPerEur = Number(eurJson?.venta || eurJson?.compra);
    const oficialCompra = Number(usdJson?.compra);
    const mepVenta = Number(mepJson?.venta || mepJson?.compra);
    const blueVenta = Number(blueJson?.venta || blueJson?.compra);

    if (Number.isFinite(arsPerUsd) && arsPerUsd > 0 && Number.isFinite(arsPerEur) && arsPerEur > 0) {
      const eurPerUsd = arsPerUsd / arsPerEur;
      const liveSources: string[] = ['Dólar Oficial (BNA)', 'Euro'];
      if (Number.isFinite(mepVenta) && mepVenta > 0) liveSources.push('Dólar MEP');
      if (Number.isFinite(blueVenta) && blueVenta > 0) liveSources.push('Dólar Blue');

      cachedRates = {
        base: 'USD',
        rates: {
          ARS: Math.round(arsPerUsd * 10000) / 10000,
          USD: 1,
          EUR: Math.round(eurPerUsd * 1000000) / 1000000,
        },
        source: 'DolarApi en vivo (BNA Oficial / MEP / Blue / EUR)',
        updatedAt:
          usdJson?.fechaActualizacion || eurJson?.fechaActualizacion || new Date().toISOString(),
        oficialCompra: Number.isFinite(oficialCompra) && oficialCompra > 0 ? Math.round(oficialCompra * 100) / 100 : undefined,
        oficialVenta: Math.round(arsPerUsd * 100) / 100,
        mepVenta: Number.isFinite(mepVenta) && mepVenta > 0 ? Math.round(mepVenta * 100) / 100 : undefined,
        blueVenta: Number.isFinite(blueVenta) && blueVenta > 0 ? Math.round(blueVenta * 100) / 100 : undefined,
        eurVenta: Math.round(arsPerEur * 100) / 100,
        liveSources,
        fetchedAtMs: now,
      };
      return formatRatesResponse(cachedRates);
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
    oficialVenta: Math.round(ars * 100) / 100,
    eurVenta: Math.round((ars / eur) * 100) / 100,
    liveSources: ['ExchangeRate-API USD/ARS/EUR'],
    fetchedAtMs: now,
  };

  return formatRatesResponse(cachedRates);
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
    isLive?: boolean;
  };
  costOfLiving: {
    cbtAdultArs: number;
    cbaAdultArs: number;
    cbtFamilyArs: number;
    periodLabel: string;
    source: string;
    isLive?: boolean;
  };
  retirement: {
    femaleAge: number;
    maleAge: number;
    requiredYears: number;
    puamAge: number;
    minPensionArs: number;
    bonusArs: number;
    totalMinPensionArs: number;
    puamArs?: number;
    moratoriaStatus?: string;
    officialSources?: string[];
    periodLabel: string;
    isLive?: boolean;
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
  realEstateGbaNorte?: {
    periodLabel: string;
    monoambienteRentArs?: number;
    dosAmbientesRentArs?: number;
    tresAmbientesRentArs?: number;
    saleUsdPerM2?: number;
    iclSummary?: string;
    zonesSummary?: string;
    sources?: string[];
    source: string;
    isLive?: boolean;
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

interface MacroWebSearchPatch {
  monotributoVigencia?: string;
  catAAnnualCapArs?: number;
  catATotalServicesArs?: number;
  catBAnnualCapArs?: number;
  catBTotalServicesArs?: number;
  catCAnnualCapArs?: number;
  catCTotalServicesArs?: number;
  cbtAdultArs?: number;
  cbaAdultArs?: number;
  cbtFamilyArs?: number;
  canastaPeriod?: string;
  comercioFullTimeArs?: number;
  comercioPeriod?: string;
  minPensionArs?: number;
  pensionBonusArs?: number;
  puamArs?: number;
  femaleRetirementAge?: number;
  requiredContributionYears?: number;
  moratoriaStatus?: string;
  pensionPeriod?: string;
  pensionSources?: string[];
  gbaNortePeriod?: string;
  gbaNorteMonoRentArs?: number;
  gbaNorte2AmbRentArs?: number;
  gbaNorte3AmbRentArs?: number;
  gbaNorteSaleUsdM2?: number;
  gbaNorteIclSummary?: string;
  gbaNorteZonesSummary?: string;
  gbaNorteSources?: string[];
}

let cachedMacroSearch: { data: MacroWebSearchPatch; fetchedAtMs: number } | null = null;
const MACRO_SEARCH_TTL_MS = 3 * 60 * 60 * 1000;

function pickValidNum(val: unknown, min: number, max: number): number | undefined {
  const n = typeof val === 'number' ? val : typeof val === 'string' ? Number(val) : NaN;
  if (Number.isFinite(n) && n >= min && n <= max) {
    return Math.round(n * 100) / 100;
  }
  return undefined;
}

async function fetchLiveMacroViaGeminiSearch(
  forceRefresh: boolean
): Promise<MacroWebSearchPatch | null> {
  const now = Date.now();
  if (!forceRefresh && cachedMacroSearch && now - cachedMacroSearch.fetchedAtMs < MACRO_SEARCH_TTL_MS) {
    return cachedMacroSearch.data;
  }
  if (now < searchQuotaBlockedUntil || now < hydrogenCooldownUntil) {
    return cachedMacroSearch?.data ?? null;
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return cachedMacroSearch?.data ?? null;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    const todayIso = new Date().toISOString().slice(0, 10);
    const prompt = [
      `Fecha actual: ${todayIso}. Buscá en fuentes oficiales y especializadas argentinas (anses.gob.ar, argentina.gob.ar/anses, arca.gob.ar, boletinoficial.gob.ar, indec.gob.ar, faecys.org.ar, zonaprop.com.ar, argenprop.com, ambito.com, infobae.com, iprofesional.com, chequeado.com, lanacion.com.ar) los valores y normas VIGENTES en Argentina hoy.`,
      'Devolvé ÚNICAMENTE un objeto JSON válido (sin texto adicional ni backticks) con estas claves (montos en pesos argentinos ARS usando punto decimal sin separadores de miles):',
      '{',
      '  "monotributoVigencia": "DD/MM/YYYY",',
      '  "catAAnnualCapArs": number,',
      '  "catATotalServicesArs": number,',
      '  "catBAnnualCapArs": number,',
      '  "catBTotalServicesArs": number,',
      '  "catCAnnualCapArs": number,',
      '  "catCTotalServicesArs": number,',
      '  "cbtAdultArs": number,',
      '  "cbaAdultArs": number,',
      '  "cbtFamilyArs": number,',
      '  "canastaPeriod": "YYYY-MM",',
      '  "comercioFullTimeArs": number,',
      '  "comercioPeriod": "YYYY-MM",',
      '  "minPensionArs": number,',
      '  "pensionBonusArs": number,',
      '  "puamArs": number,',
      '  "femaleRetirementAge": number,',
      '  "requiredContributionYears": number,',
      '  "moratoriaStatus": "resumen corto vigente (ej: moratoria Ley 27.705 vencida o plan vigente hoy)",',
      '  "pensionPeriod": "YYYY-MM",',
      '  "gbaNortePeriod": "YYYY-MM",',
      '  "gbaNorteMonoRentArs": number,',
      '  "gbaNorte2AmbRentArs": number,',
      '  "gbaNorte3AmbRentArs": number,',
      '  "gbaNorteSaleUsdM2": number,',
      '  "gbaNorteIclSummary": "resumen corto del ajuste ICL interanual o IPC alquileres vigente",',
      '  "gbaNorteZonesSummary": "referencia breve de precios alquiler/venta en Vicente López, San Isidro, Tigre o San Martín"',
      '}',
      'Para los campos gbaNorte*, buscá los reportes más recientes de Zonaprop Index / Argenprop sobre GBA Norte (Gran Buenos Aires Zona Norte: Vicente López, San Isidro, Tigre, San Martín). Si no encontrás un dato con certeza, poné null en esa clave.',
    ].join('\n');

    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }),
      16000,
      'gemini-macro-search'
    );

    const rawText = (response.text || '').trim();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return cachedMacroSearch?.data ?? null;
    }

    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const pensionSources: string[] = [];
    const gbaNorteSources: string[] = [];
    for (const chunk of rawChunks) {
      const uri = chunk?.web?.uri;
      if (typeof uri !== 'string') continue;
      if (
        /anses|argentina\.gob\.ar|boletinoficial|arca|afip|infobae|ambito|iprofesional|chequeado/i.test(
          uri
        ) &&
        !pensionSources.includes(uri) &&
        pensionSources.length < 4
      ) {
        pensionSources.push(uri);
      }
      if (
        /zonaprop|argenprop|mercadolibre|lanacion|clarin|infobae|ambito|iprofesional/i.test(uri) &&
        !gbaNorteSources.includes(uri) &&
        gbaNorteSources.length < 4
      ) {
        gbaNorteSources.push(uri);
      }
    }

    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    const patch: MacroWebSearchPatch = {
      monotributoVigencia:
        typeof parsed.monotributoVigencia === 'string' &&
        /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(parsed.monotributoVigencia.trim())
          ? parsed.monotributoVigencia.trim()
          : undefined,
      catAAnnualCapArs: pickValidNum(parsed.catAAnnualCapArs, 5_000_000, 100_000_000),
      catATotalServicesArs: pickValidNum(parsed.catATotalServicesArs, 20_000, 500_000),
      catBAnnualCapArs: pickValidNum(parsed.catBAnnualCapArs, 7_000_000, 150_000_000),
      catBTotalServicesArs: pickValidNum(parsed.catBTotalServicesArs, 25_000, 700_000),
      catCAnnualCapArs: pickValidNum(parsed.catCAnnualCapArs, 10_000_000, 200_000_000),
      catCTotalServicesArs: pickValidNum(parsed.catCTotalServicesArs, 30_000, 900_000),
      cbtAdultArs: pickValidNum(parsed.cbtAdultArs, 200_000, 5_000_000),
      cbaAdultArs: pickValidNum(parsed.cbaAdultArs, 80_000, 3_000_000),
      cbtFamilyArs: pickValidNum(parsed.cbtFamilyArs, 600_000, 15_000_000),
      canastaPeriod:
        typeof parsed.canastaPeriod === 'string' && /^\d{4}-\d{2}$/.test(parsed.canastaPeriod.trim())
          ? parsed.canastaPeriod.trim()
          : undefined,
      comercioFullTimeArs: pickValidNum(parsed.comercioFullTimeArs, 600_000, 10_000_000),
      comercioPeriod:
        typeof parsed.comercioPeriod === 'string' && /^\d{4}-\d{2}$/.test(parsed.comercioPeriod.trim())
          ? parsed.comercioPeriod.trim()
          : undefined,
      minPensionArs: pickValidNum(parsed.minPensionArs, 150_000, 5_000_000),
      pensionBonusArs: pickValidNum(parsed.pensionBonusArs, 0, 1_000_000),
      puamArs: pickValidNum(parsed.puamArs, 120_000, 5_000_000),
      femaleRetirementAge: pickValidNum(parsed.femaleRetirementAge, 55, 70),
      requiredContributionYears: pickValidNum(parsed.requiredContributionYears, 20, 40),
      moratoriaStatus:
        typeof parsed.moratoriaStatus === 'string' && parsed.moratoriaStatus.trim().length > 0
          ? parsed.moratoriaStatus.trim().slice(0, 220)
          : undefined,
      pensionPeriod:
        typeof parsed.pensionPeriod === 'string' && /^\d{4}-\d{2}$/.test(parsed.pensionPeriod.trim())
          ? parsed.pensionPeriod.trim()
          : undefined,
      pensionSources: pensionSources.length > 0 ? pensionSources : undefined,
      gbaNortePeriod:
        typeof parsed.gbaNortePeriod === 'string' && /^\d{4}-\d{2}$/.test(parsed.gbaNortePeriod.trim())
          ? parsed.gbaNortePeriod.trim()
          : undefined,
      gbaNorteMonoRentArs: pickValidNum(parsed.gbaNorteMonoRentArs, 150_000, 5_000_000),
      gbaNorte2AmbRentArs: pickValidNum(parsed.gbaNorte2AmbRentArs, 200_000, 8_000_000),
      gbaNorte3AmbRentArs: pickValidNum(parsed.gbaNorte3AmbRentArs, 300_000, 12_000_000),
      gbaNorteSaleUsdM2: pickValidNum(parsed.gbaNorteSaleUsdM2, 500, 10_000),
      gbaNorteIclSummary:
        typeof parsed.gbaNorteIclSummary === 'string' && parsed.gbaNorteIclSummary.trim().length > 0
          ? parsed.gbaNorteIclSummary.trim().slice(0, 220)
          : undefined,
      gbaNorteZonesSummary:
        typeof parsed.gbaNorteZonesSummary === 'string' && parsed.gbaNorteZonesSummary.trim().length > 0
          ? parsed.gbaNorteZonesSummary.trim().slice(0, 280)
          : undefined,
      gbaNorteSources: gbaNorteSources.length > 0 ? gbaNorteSources : undefined,
    };

    cachedMacroSearch = { data: patch, fetchedAtMs: now };
    return patch;
  } catch (err) {
    const status = getErrStatus(err);
    if (status === 429) {
      searchQuotaBlockedUntil = Date.now() + 10 * 60 * 1000;
    }
    return cachedMacroSearch?.data ?? null;
  }
}

let cachedBenchmarks: { data: LiveArgentinaBenchmarks; fetchedAtMs: number } | null = null;
const BENCHMARKS_TTL_MS = 30 * 60 * 1000;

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
    scales: {
      A: { ...BASELINE_SCALES.A },
      B: { ...BASELINE_SCALES.B },
      C: { ...BASELINE_SCALES.C },
    },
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

  const [arcaNewResult, afipLegacyResult, ipcMonthResult, ipcYearResult, dolarOficialResult] =
    await Promise.allSettled([
      fetch('https://www.arca.gob.ar/monotributo/categorias.asp', {
        signal: AbortSignal.timeout(7000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; CreandoApp/1.0)',
          Accept: 'text/html',
        },
      }),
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

  for (const arcaAttempt of [
    { result: arcaNewResult, label: 'ARCA oficial (arca.gob.ar)' },
    { result: afipLegacyResult, label: 'ARCA oficial (afip.gob.ar)' },
  ]) {
    if (monotributo.isLive) break;
    if (arcaAttempt.result.status === 'fulfilled' && arcaAttempt.result.value.ok) {
      try {
        const html = await arcaAttempt.result.value.text();
        const parsed = parseArcaMonotributoHtml(html);
        if (parsed) {
          monotributo = {
            vigencia: parsed.vigencia,
            source: arcaAttempt.label,
            isLive: true,
            scales: parsed.scales,
          };
          liveSourcesUsed.push('ARCA Monotributo');
        }
      } catch {
        // Keep baseline or try next fallback
      }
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

  // Enriquecimiento en vivo con búsqueda web (Monotributo si HTML falló, Canasta Básica, Comercio, ANSES)
  const macroPatch = await fetchLiveMacroViaGeminiSearch(forceRefresh || !monotributo.isLive);

  if (macroPatch && !monotributo.isLive && macroPatch.catAAnnualCapArs && macroPatch.catATotalServicesArs) {
    monotributo.scales.A = {
      ...monotributo.scales.A,
      annualCapArs: macroPatch.catAAnnualCapArs,
      monthlyAvgCapArs: Math.round((macroPatch.catAAnnualCapArs / 12) * 100) / 100,
      totalServicesArs: macroPatch.catATotalServicesArs,
    };
    if (macroPatch.catBAnnualCapArs && macroPatch.catBTotalServicesArs) {
      monotributo.scales.B = {
        ...monotributo.scales.B,
        annualCapArs: macroPatch.catBAnnualCapArs,
        monthlyAvgCapArs: Math.round((macroPatch.catBAnnualCapArs / 12) * 100) / 100,
        totalServicesArs: macroPatch.catBTotalServicesArs,
      };
    }
    if (macroPatch.catCAnnualCapArs && macroPatch.catCTotalServicesArs) {
      monotributo.scales.C = {
        ...monotributo.scales.C,
        annualCapArs: macroPatch.catCAnnualCapArs,
        monthlyAvgCapArs: Math.round((macroPatch.catCAnnualCapArs / 12) * 100) / 100,
        totalServicesArs: macroPatch.catCTotalServicesArs,
      };
    }
    if (macroPatch.monotributoVigencia) {
      monotributo.vigencia = macroPatch.monotributoVigencia;
    }
    monotributo.source = 'ARCA vía búsqueda web en vivo';
    monotributo.isLive = true;
    liveSourcesUsed.push('ARCA Monotributo (web)');
  }

  // Escala FAECyS CCT 130/75
  const comercioFullArs = macroPatch?.comercioFullTimeArs || 1_391_680;
  const comercioPartArs = Math.round(comercioFullArs / 2);
  const comercioIsLive = Boolean(macroPatch?.comercioFullTimeArs);
  if (comercioIsLive) {
    liveSourcesUsed.push('Paritaria Comercio');
  }

  const cbtAdultArs = macroPatch?.cbtAdultArs || 546_926;
  const cbaAdultArs = macroPatch?.cbaAdultArs || 246_363;
  const cbtFamilyArs = macroPatch?.cbtFamilyArs || Math.round(cbtAdultArs * 3.09);
  const canastaIsLive = Boolean(macroPatch?.cbtAdultArs || macroPatch?.cbtFamilyArs);
  if (canastaIsLive) {
    liveSourcesUsed.push('Canasta Básica INDEC');
  }

  const minPensionArs = macroPatch?.minPensionArs || 453_796.7;
  const bonusArs = macroPatch?.pensionBonusArs ?? 70_000;
  const pensionIsLive = Boolean(macroPatch?.minPensionArs);
  if (pensionIsLive) {
    liveSourcesUsed.push('Jubilación ANSES');
  }

  // Valor hora proporcional comercio (~160h) + recargo freelance por Monotributo/vacaciones/herramientas (~35%)
  const secLocalFloor = Math.max(8_000, Math.round((comercioFullArs / 160) / 100) * 100);
  const secLocalMax = Math.max(15_000, Math.round((liveUsdOficialVenta * 10) / 500) * 500);

  const hasLiveGbaNorte = Boolean(
    macroPatch?.gbaNorteMonoRentArs ||
      macroPatch?.gbaNorte2AmbRentArs ||
      macroPatch?.gbaNorteSaleUsdM2
  );
  if (hasLiveGbaNorte) {
    liveSourcesUsed.push('Inmobiliario GBA Norte');
  }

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
      periodLabel: macroPatch?.comercioPeriod || '2026-12',
      isLive: comercioIsLive,
    },
    costOfLiving: {
      cbtAdultArs,
      cbaAdultArs,
      cbtFamilyArs,
      periodLabel: macroPatch?.canastaPeriod || inflation.monthlyPeriod || '2026-10',
      source: canastaIsLive ? 'INDEC Canasta Básica (en vivo)' : 'INDEC Canasta Básica',
      isLive: canastaIsLive,
    },
    retirement: {
      femaleAge: macroPatch?.femaleRetirementAge ? Math.round(macroPatch.femaleRetirementAge) : 60,
      maleAge: 65,
      requiredYears: macroPatch?.requiredContributionYears
        ? Math.round(macroPatch.requiredContributionYears)
        : 30,
      puamAge: 65,
      minPensionArs,
      bonusArs,
      totalMinPensionArs: Math.round((minPensionArs + bonusArs) * 100) / 100,
      puamArs:
        macroPatch?.puamArs ?? Math.round((minPensionArs * 0.8 + bonusArs) * 100) / 100,
      moratoriaStatus:
        macroPatch?.moratoriaStatus ||
        'Verificar vigencia actual en anses.gob.ar (la moratoria Ley 27.705 venció en marzo de 2025; sigue vigente la PUAM y otras alternativas según normativa actual).',
      officialSources: macroPatch?.pensionSources,
      periodLabel: macroPatch?.pensionPeriod || '2026-12',
      isLive: pensionIsLive,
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
    realEstateGbaNorte: hasLiveGbaNorte
      ? {
          periodLabel: macroPatch?.gbaNortePeriod || inflation.monthlyPeriod || '2026-12',
          monoambienteRentArs: macroPatch?.gbaNorteMonoRentArs,
          dosAmbientesRentArs: macroPatch?.gbaNorte2AmbRentArs,
          tresAmbientesRentArs: macroPatch?.gbaNorte3AmbRentArs,
          saleUsdPerM2: macroPatch?.gbaNorteSaleUsdM2,
          iclSummary: macroPatch?.gbaNorteIclSummary,
          zonesSummary: macroPatch?.gbaNorteZonesSummary,
          sources: macroPatch?.gbaNorteSources,
          source: 'Zonaprop / Argenprop (búsqueda web en vivo)',
          isLive: true,
        }
      : cachedBenchmarks?.data.realEstateGbaNorte,
  };

  cachedBenchmarks = { data, fetchedAtMs: now };
  return data;
}

export interface AssistantSummaryPayload {
  periodLabel: string;
  selectedPeriod?: string;
  defaultCurrency?: string;
  question?: string;
  history?: { sender: 'user' | 'assistant'; text: string }[];
  memories?: {
    factKey: string;
    category: string;
    topic: string;
    content: string;
  }[];
  recentTransactions?: {
    id: string;
    date: string;
    type: string;
    description: string;
    amount: number;
    currency: string;
    category: string;
    notes?: string;
  }[];
  recentInvoices?: {
    id: string;
    date: string;
    activity: string;
    pilatesMode: string;
    studioOrClient: string;
    voucherType: string;
    invoiceNumber: string;
    amount: number;
    currency: string;
    collected?: boolean;
    linkedIncomeId?: string;
  }[];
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
    id?: string;
    name?: string;
    scope: string;
    category: string;
    currency: string;
    limitAmount: number;
    spentAmount: number;
    period?: string;
  }[];
  exchangeRates?: {
    arsPerUsd: number;
    eurPerUsd: number;
    arsPerEur: number;
    oficialCompra?: number;
    mepVenta?: number;
    blueVenta?: number;
    eurVenta?: number;
    updatedAt?: string;
    source: string;
  } | null;
  goals: {
    id?: string;
    name: string;
    currency: string;
    savedAmount: number;
    targetAmount: number;
    remaining: number;
    targetDate?: string;
    status: string;
    illustration?: string;
    description?: string;
    isMercadoPago?: boolean;
    isFlexibleTarget?: boolean;
    isRetirementGoal?: boolean;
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
    id?: string;
    name: string;
    hoursPerMonth: number;
    amount: number;
    effectiveHourlyAmount?: number;
    currency: string;
    rateUpdatedAt: string;
    notes?: string;
  }[];
  benchmarks?: {
    fetchedAt: string;
    monotributoVigencia: string;
    monotributoSource?: string;
    monotributoIsLive?: boolean;
    monotributoCatACapArs: number;
    monotributoCatATotalArs: number;
    monotributoScales?: {
      A: { annualCapArs: number; monthlyAvgCapArs: number; totalServicesArs: number; totalGoodsArs: number; sipaArs: number; obraSocialArs: number };
      B: { annualCapArs: number; monthlyAvgCapArs: number; totalServicesArs: number; totalGoodsArs: number; sipaArs: number; obraSocialArs: number };
      C: { annualCapArs: number; monthlyAvgCapArs: number; totalServicesArs: number; totalGoodsArs: number; sipaArs: number; obraSocialArs: number };
    };
    inflationMonthlyPct: number;
    inflationMonthlyPeriod: string;
    inflationInterannualPct: number;
    inflationRecentMonths?: { period: string; pct: number }[];
    comercioFullTimeArs: number;
    cbtAdultArs: number;
    cbtFamilyArs: number;
    marketHourlyRatesArs?: {
      secretariaRemota: { min: number; max: number; usdMin?: number; usdMid?: number; usdMax?: number };
      pilatesPresencial: { min: number; max: number; commissionRange?: string };
      pilatesOnline: { min: number; max: number; usdMin?: number; usdMax?: number };
      coachingOnline?: { min: number; max: number; usdMin?: number; usdMid?: number; usdMax?: number };
    };
    retirement?: {
      femaleAge: number;
      maleAge: number;
      requiredYears: number;
      puamAge: number;
      minPensionArs: number;
      bonusArs: number;
      totalMinPensionArs: number;
      puamArs?: number;
      moratoriaStatus?: string;
      officialSources?: string[];
      periodLabel: string;
      isLive?: boolean;
    };
    realEstateGbaNorte?: {
      periodLabel: string;
      monoambienteRentArs?: number;
      dosAmbientesRentArs?: number;
      tresAmbientesRentArs?: number;
      saleUsdPerM2?: number;
      iclSummary?: string;
      zonesSummary?: string;
      sources?: string[];
      source: string;
      isLive?: boolean;
    };
  } | null;
  retirementProfile?: {
    age: number;
    targetRetirementAge: number;
    yearsRemaining: number;
    requiredContributionYears: number;
    retirementJars: {
      id?: string;
      name: string;
      savedAmount: number;
      currency: string;
      isMercadoPago: boolean;
      mixesMonotributo: boolean;
    }[];
    totalSavedArsApprox: number;
    minimumPensionTotalArs: number | null;
  };
  paymentRemindersSummary?: {
    currentPeriod: string;
    todayDay: number;
    monthInvoicesCount: number;
    monthInvoicesTotalArs: number;
    hasMonotributoInvoiceWarning: boolean;
    unbilledIncomeStreams: { category: string; incomeArs: number }[];
    briefingText: string;
    items: {
      id?: string;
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
  automationSummary?: {
    currentPeriod: string;
    enabledCount: number;
    pendingExecutableCount: number;
    dueNowNames: string[];
    unlinkedSecretariaPlans: string[];
    rulesList?: {
      id: string;
      name: string;
      streamType: string;
      platformOrClient: string;
      kind: string;
      category: string;
      amount: number;
      currency: string;
      cadence: string;
      dueDay: number;
      allocateGoalId: string;
      allocateGoalName: string;
      allocatePct: number;
      requiresInvoice: boolean;
      enabled: boolean;
    }[];
    projectedIncomeByCurrency: { currency: string; amount: number }[];
    projectedExpenseByCurrency: { currency: string; amount: number }[];
    projectedGoalAllocations: {
      goalName: string;
      currency: string;
      amount: number;
    }[];
    webAndStudioBreakdown: {
      platformOrClient: string;
      streamLabel: string;
      currency: string;
      actualThisMonth: number;
      projectedMonthly: number;
      rulesCount: number;
    }[];
    projectedMonthlyIncomeArs: number;
    projectedAnnualArs: number;
    monotributoProjectionWarning: boolean;
    briefingText: string;
  } | null;
  agendaSummary?: {
    todayDate: string;
    dailyBriefing: string;
    conflictsCount: number;
    freeBlocks: { start: string; end: string; minutes: number }[];
    items: {
      id: string;
      kind: string;
      title: string;
      category: string;
      priority: string;
      date: string;
      startTime: string;
      endTime: string;
      completed: boolean;
      recurrence: string;
      location: string;
    }[];
  } | null;
  fitnessSummary?: {
    todayDate: string;
    profile: {
      heightCm: number;
      startWeightKg: number;
      goalWeightKg: number;
      startWaistCm: number;
      goalWaistCm: number;
      weeklyGymGoal: number;
      weeklyRunGoal: number;
      weeklyYogaGoal: number;
      weeklyMeditationGoal: number;
      dailyWaterGoalL: number;
      dailyStepsGoal: number;
      notes: string;
    } | null;
    week: {
      gymCount: number;
      runCount: number;
      runKm: number;
      yogaCount: number;
      meditationCount: number;
      otherMovementCount: number;
      totalMinutes: number;
    };
    month: {
      workoutsCount: number;
      runKm: number;
      totalMinutes: number;
      meditationMinutes: number;
    };
    progress: {
      latestWeightKg: number | null;
      latestWaistCm: number | null;
      latestAbdomenCm: number | null;
      weightDeltaFromPrevKg: number | null;
      weightDeltaFromStartKg: number | null;
      waistDeltaFromPrevCm: number | null;
      waistDeltaFromStartCm: number | null;
      abdomenDeltaFromStartCm: number | null;
      weightProgressPct: number | null;
      waistProgressPct: number | null;
      waistToHeightRatio: number | null;
      latestWaterL: number;
    };
    recentWorkouts: {
      date: string;
      activity: string;
      title: string;
      durationMin: number;
      distanceKm: number;
      paceMinPerKm: string;
      intensity: string;
      mood: string;
      exercisesText: string;
    }[];
    recentCheckins: {
      date: string;
      weightKg: number;
      waistCm: number;
      abdomenCm: number;
      hipCm: number;
      energy: string;
      sleepQuality: string;
      waterLiters: number;
      notes: string;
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

const VALID_MEMORY_CATEGORIES = new Set([
  'personal',
  'negocio',
  'finanzas',
  'agenda',
  'preferencia',
  'otro',
]);

const VALID_ACTION_TYPES = new Set([
  'create_transaction',
  'update_transaction',
  'delete_transaction',
  'update_service_rates',
  'create_service_plan',
  'update_service_plan',
  'delete_service_plan',
  'create_goal',
  'update_goal',
  'delete_goal',
  'contribute_goal',
  'create_budget',
  'update_budget',
  'delete_budget',
  'create_invoice',
  'update_invoice',
  'set_invoice_collection_status',
  'delete_invoice',
  'create_reminder',
  'update_reminder',
  'delete_reminder',
  'create_automation_rule',
  'update_automation_rule',
  'delete_automation_rule',
  'execute_pending_automations',
  'update_settings',
  'create_agenda_item',
  'update_agenda_item',
  'toggle_agenda_item',
  'delete_agenda_item',
]);

async function extractClaraMemoriesAndActions(
  ai: GoogleGenAI,
  input: {
    question: string;
    todayIso: string;
    selectedPeriod: string;
    defaultCurrency: string;
    history: { rol: string; mensaje: string }[];
    memories: { factKey: string; category: string; topic: string; content: string }[];
    goals: AssistantSummaryPayload['goals'];
    budgets: AssistantSummaryPayload['budgets'];
    serviceRates: AssistantSummaryPayload['serviceRates'];
    servicePlans: AssistantSummaryPayload['servicePlans'];
    recentTransactions: AssistantSummaryPayload['recentTransactions'];
    recentInvoices: AssistantSummaryPayload['recentInvoices'];
    reminders: NonNullable<AssistantSummaryPayload['paymentRemindersSummary']>['items'];
    rulesList: NonNullable<AssistantSummaryPayload['automationSummary']>['rulesList'];
    agendaItems: NonNullable<AssistantSummaryPayload['agendaSummary']>['items'];
  }
): Promise<{ memoriesToUpsert: ClaraMemoryDraft[]; actions: ClaraDataAction[] }> {
  const q = input.question.trim();
  if (
    !q ||
    q.length < 6 ||
    /^(?:hola+|holi+|holis|buenas|buen\s+d[ií]a|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches|c[oó]mo\s+est[aá]s|c[oó]mo\s+and[aá]s|qu[eé]\s+tal|todo\s+bien|gracias|mil\s+gracias|muchas\s+gracias|chau|beso|besos|ok|okey|dale|listo)[!.,?\s]*$/i.test(
      q
    )
  ) {
    return { memoriesToUpsert: [], actions: [] };
  }

  const extractorPrompt = [
    'Sos el módulo de memoria y actualización de datos de Clara en una app de finanzas personales y negocio independiente en Argentina.',
    'Analizá la consulta actual de la usuaria + su historial reciente + memorias previas + datos existentes.',
    '',
    'TAREA 1 — memoriesToUpsert:',
    '- Extraé hechos concretos, estables o útiles para FUTURAS CONVERSACIONES que la usuaria haya mencionado ahora (ej: nombres de estudios donde da clases, días/horarios de clases, sus diferentes negocios y marcas personales, nombres o dominios de sus webs, productos digitales que vende, objetivo principal y público objetivo/audiencia de cada negocio o marca, canales de marketing como Instagram/WhatsApp/newsletter/YouTube, automatizaciones activas o elegidas por negocio, clientes fijos, edad/fecha de nacimiento, años de aportes jubilatorios verificados en Mi ANSES, aportes previos en relación de dependencia o Monotributo, familia/papá, metas personales, preferencias de cobro/organización, cambios de tarifas acordados, planes futuros o decisiones importantes, y también sus metas de fitness/peso/cintura, comidas o restricciones alimentarias, rutinas favoritas de gym/running/yoga/meditación, lesiones o molestias físicas y notas de sueño/estrés/ciclo hormonal).',
    '- Si el hecho actualiza una memoria previa en `memoriasPrevias`, REUTILIZÁ exactamente su mismo `factKey` para actualizarla sin duplicar.',
    '- Si no es necesario crear/actualizar una memoria nueva, devolvé `memoriesToUpsert: []`. No guardes preguntas genéricas sin información personal ni datos efímeros triviales.',
    '- Si la usuaria dice explícitamente que algo ya no aplica u olvidalo, poné `active: false` con su `factKey`.',
    '',
    'TAREA 2 — actions:',
    '- SOLO emití acciones cuando la usuaria pida explícitamente o informe un cambio/alta/edición/corrección/baja REAL en sus datos de la app (ej: "actualizá/editá/poné/dejá mi tarifa en...", "cambiá el presupuesto de super a...", "el frasco de Mercado Pago ahora tiene...", "registrame / anotame / guardame / borrá / eliminá / sacá / quitá / corregí / renombrá / marcá...", "modificá o borrá el recordatorio/meta/plan/factura...", "subí/bajá el plan de...", "ejecutá las automatizaciones").',
    '- NUNCA emitás acciones si solo está haciendo una pregunta hipotética o pidiendo consejo ("¿me conviene subir a 20 mil?", "¿qué pasa si cobro...?").',
    '- Si la usuaria dice que una o varias facturas (o "lo que facturé", "ninguna de las dos") TODAVÍA NO las cobró o están pendientes de cobro, NUNCA emitás `delete_invoice`: emití `set_invoice_collection_status` con `collected: false` (omití `targetId` si aplica a todas las facturas cobradas, o indicá `targetId` exacto de `facturasRecientes` si se refiere a una en particular) para quitar solo el ingreso del disponible y dejar intactas las facturas. Si dice que ya la cobró, emití `set_invoice_collection_status` con `collected: true`.',
    '- AGENDA, TAREAS, RECORDATORIOS Y VACIADO MENTAL (múltiples directivas en un mismo audio o texto):',
    '  * Usá `create_agenda_item` para cada evento (`agendaKind: "event"`), tarea (`"task"`), recordatorio (`"reminder"`) o nota (`"note"`). Podés emitir VARIAS acciones juntas si en un solo mensaje pide varias cosas (ej: "anotame mañana a las 10 reunión con cliente, agregá a mi lista comprar insumos y recordame el viernes pagar el alquiler").',
    '  * Categorías/íconos válidos de agenda (`agendaCategory`): `trabajo`, `franco` (No trabajo / día libre), `personal`, `bienestar`, `proyectos`, `feriado`, `reemplazo`, `navidad`, `ano_nuevo`, `pascuas`, `dia_trabajador`, `dia_padre`, `dia_madre`, `dia_amigo`, `dia_ninez`, `primavera`, `cumpleanos`, `medico`, `entrevista`, `meet`, `cancelacion`, `pago`. Elegí SIEMPRE el ícono que mejor combine con el tema (o el que pida la usuaria explícitamente). Prioridades (`agendaPriority`): `alta`, `media`, `baja`. Recurrencia (`recurrence`): `none`, `daily`, `weekly`, `monthly`, `yearly` (usá `yearly` solo si pide repetir cada año o para cumpleaños nuevos; `monthly` solo si pide repetir cada mes o monotributo).',
    '  * Horarios `startTime` y `endTime` siempre en formato `HH:mm` de 24 horas (ej: `10:00`, `14:30`).',
    '  * Para reprogramar/mover/editar un elemento existente O cambiarle el ícono ("ponele el ícono de Día de la Madre a...", "cambiale el ícono a..."), usá `update_agenda_item` con su `targetId` exacto de `agendaYListaDeTareas` y el nuevo `agendaCategory`.',
    '  * Para tildar/marcar como hecha o reabrir una tarea o evento usá `toggle_agenda_item` con `targetId` y `completed: true/false`.',
    '  * Para cancelar/borrar un evento o tarea usá `delete_agenda_item` con `targetId`.',
    '  * Si la usuaria hace un "vaciado mental" (ideas sueltas o pendientes desordenados), clasificá automáticamente cada ítem como `event`, `task`, `reminder` o `note` y crealos.',
    '  * Si pide dividir o desglosar una meta grande en pasos simples o guardar una checklist en sus tareas, creá las tareas concretas con `create_agenda_item` (`agendaKind: "task"`).',
    '  * Como secretaria personal, si te pide guardar una nota, minuta, acuerdo, dato de contacto/clienta o seguimiento ("anotame que...", "guardá esta minuta...", "acordate que mi alumna/clienta prefiere..."), guardá el pendiente en `create_agenda_item` (`agendaKind: "note"` o `"reminder"`) y/o el dato estable en `memoriesToUpsert`.',
    '- Para modificar o borrar un registro existente, usá su `targetId` exacto de las listas provistas (o `targetName` si no hay ID).',
    '- Para `update_service_rates`, completá solo los campos de tarifa mencionados (`pilatesPresencialAmount/Currency`, `pilatesOnlineAmount/Currency`, `coachingOnlineAmount/Currency`).',
    '- Fechas en `YYYY-MM-DD` (hoy es `fechaActual`) y períodos en `YYYY-MM` (activo es `periodoActivo`). Monedas válidas: `ARS`, `USD`, `EUR`.',
    '- Categorías de gastos válidas: Alimentación, Café y salidas, Supermercado, Hogar y servicios, Wifi, Monotributo, Papá, Transporte, Salud y bienestar, Ropa y compras, Educación, Ocio y viajes, Otros gastos.',
    '- Categorías de ingresos válidas: Profesora de Pilates, Secretaria virtual, Membresías web, Productos digitales, Sueldo, Honorarios / Freelance, Ventas, Reembolsos, Regalos / Bonos, Otros ingresos.',
  ].join('\n');

  const compactContext = JSON.stringify({
    fechaActual: input.todayIso,
    periodoActivo: input.selectedPeriod,
    monedaPorDefecto: input.defaultCurrency,
    memoriasPrevias: input.memories.slice(0, 50),
    historialReciente: input.history.slice(-12),
    tarifasActuales: input.serviceRates || null,
    planesSecretaria: (input.servicePlans || []).slice(0, 14),
    metasYFrasquitos: input.goals.slice(0, 20),
    presupuestos: (input.budgets || []).slice(0, 12),
    recordatoriosPago: input.reminders.slice(0, 14),
    reglasAutomatizacion: (input.rulesList || []).slice(0, 16),
    agendaYListaDeTareas: (input.agendaItems || []).slice(0, 35),
    movimientosRecientes: (input.recentTransactions || []).slice(0, 25),
    facturasRecientes: (input.recentInvoices || []).slice(0, 12),
    mensajeActual: q,
  });

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      memoriesToUpsert: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            factKey: { type: Type.STRING },
            category: {
              type: Type.STRING,
              enum: ['personal', 'negocio', 'finanzas', 'agenda', 'preferencia', 'otro'],
            },
            topic: { type: Type.STRING },
            content: { type: Type.STRING },
            active: { type: Type.BOOLEAN },
          },
          required: ['factKey', 'category', 'topic', 'content'],
        },
      },
      actions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            actionType: {
              type: Type.STRING,
              enum: Array.from(VALID_ACTION_TYPES),
            },
            targetId: { type: Type.STRING },
            targetName: { type: Type.STRING },
            summaryLabel: { type: Type.STRING },
            txType: { type: Type.STRING, enum: ['income', 'expense'] },
            description: { type: Type.STRING },
            amount: { type: Type.NUMBER },
            currency: { type: Type.STRING, enum: ['ARS', 'USD', 'EUR'] },
            category: { type: Type.STRING },
            date: { type: Type.STRING },
            notes: { type: Type.STRING },
            pilatesPresencialAmount: { type: Type.NUMBER },
            pilatesPresencialCurrency: { type: Type.STRING, enum: ['ARS', 'USD', 'EUR'] },
            pilatesOnlineAmount: { type: Type.NUMBER },
            pilatesOnlineCurrency: { type: Type.STRING, enum: ['ARS', 'USD', 'EUR'] },
            coachingOnlineAmount: { type: Type.NUMBER },
            coachingOnlineCurrency: { type: Type.STRING, enum: ['ARS', 'USD', 'EUR'] },
            name: { type: Type.STRING },
            hoursPerMonth: { type: Type.NUMBER },
            targetAmount: { type: Type.NUMBER },
            savedAmount: { type: Type.NUMBER },
            targetDate: { type: Type.STRING },
            isMercadoPago: { type: Type.BOOLEAN },
            isFlexibleTarget: { type: Type.BOOLEAN },
            scope: { type: Type.STRING, enum: ['general', 'category'] },
            limitAmount: { type: Type.NUMBER },
            period: { type: Type.STRING },
            activity: { type: Type.STRING },
            pilatesMode: { type: Type.STRING, enum: ['studio', 'freelance', 'none'] },
            studioOrClient: { type: Type.STRING },
            voucherType: {
              type: Type.STRING,
              enum: ['Factura C', 'Factura B', 'Factura A', 'Factura E', 'Recibo', 'Otro'],
            },
            invoiceNumber: { type: Type.STRING },
            collected: { type: Type.BOOLEAN },
            dueDay: { type: Type.NUMBER },
            advanceDays: { type: Type.NUMBER },
            requiresInvoiceCheck: { type: Type.BOOLEAN },
            expectedAmount: { type: Type.NUMBER },
            enabled: { type: Type.BOOLEAN },
            streamType: {
              type: Type.STRING,
              enum: [
                'finanzas_personales',
                'pilates_estudio',
                'pilates_freelance_online',
                'secretaria_async',
                'membresias_web',
                'productos_digitales_web',
              ],
            },
            platformOrClient: { type: Type.STRING },
            ruleKind: {
              type: Type.STRING,
              enum: ['recurring_income', 'recurring_expense', 'auto_allocate', 'web_tracker'],
            },
            cadence: { type: Type.STRING, enum: ['monthly', 'weekly', 'biweekly', 'per_sale'] },
            allocateGoalId: { type: Type.STRING },
            allocateGoalName: { type: Type.STRING },
            allocatePct: { type: Type.NUMBER },
            requiresInvoice: { type: Type.BOOLEAN },
            displayName: { type: Type.STRING },
            defaultCurrency: { type: Type.STRING, enum: ['ARS', 'USD', 'EUR'] },
            monthlyBudgetAlertPct: { type: Type.NUMBER },
            agendaKind: { type: Type.STRING, enum: ['event', 'task', 'reminder', 'note'] },
            agendaTitle: { type: Type.STRING },
            agendaDescription: { type: Type.STRING },
            agendaCategory: {
              type: Type.STRING,
              enum: [
                'trabajo',
                'franco',
                'personal',
                'bienestar',
                'proyectos',
                'feriado',
                'reemplazo',
                'navidad',
                'ano_nuevo',
                'pascuas',
                'dia_trabajador',
                'dia_padre',
                'dia_madre',
                'dia_amigo',
                'dia_ninez',
                'primavera',
                'cumpleanos',
                'medico',
                'entrevista',
                'meet',
                'cancelacion',
                'pago',
              ],
            },
            agendaPriority: { type: Type.STRING, enum: ['alta', 'media', 'baja'] },
            startTime: { type: Type.STRING },
            endTime: { type: Type.STRING },
            completed: { type: Type.BOOLEAN },
            recurrence: { type: Type.STRING, enum: ['none', 'daily', 'weekly', 'monthly', 'yearly'] },
            location: { type: Type.STRING },
            parentTaskId: { type: Type.STRING },
          },
          required: ['actionType'],
        },
      },
    },
    required: ['memoriesToUpsert', 'actions'],
  };

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: compactContext,
        config: {
          systemInstruction: extractorPrompt,
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      }),
      4500,
      'clara-memory-action-extractor'
    );

    const raw = (response.text || '').trim();
    if (!raw) return { memoriesToUpsert: [], actions: [] };
    const parsed = JSON.parse(raw) as {
      memoriesToUpsert?: unknown[];
      actions?: unknown[];
    };

    const memoriesToUpsert: ClaraMemoryDraft[] = Array.isArray(parsed.memoriesToUpsert)
      ? parsed.memoriesToUpsert
          .filter(
            (m): m is Record<string, unknown> =>
              Boolean(m) &&
              typeof m === 'object' &&
              typeof (m as Record<string, unknown>).factKey === 'string' &&
              typeof (m as Record<string, unknown>).content === 'string'
          )
          .slice(0, 6)
          .map((m) => ({
            factKey: String(m.factKey).slice(0, 72),
            category: VALID_MEMORY_CATEGORIES.has(String(m.category))
              ? (String(m.category) as ClaraMemoryDraft['category'])
              : 'otro',
            topic:
              typeof m.topic === 'string' && m.topic.trim()
                ? m.topic.trim().slice(0, 80)
                : String(m.factKey).slice(0, 80),
            content: String(m.content).trim().slice(0, 320),
            sourceSnippet: q.slice(0, 180),
            active: m.active !== false,
          }))
          .filter((m) => m.content.length > 0)
      : [];

    const actions: ClaraDataAction[] = Array.isArray(parsed.actions)
      ? parsed.actions
          .filter(
            (a): a is ClaraDataAction =>
              Boolean(a) &&
              typeof a === 'object' &&
              typeof (a as { actionType?: unknown }).actionType === 'string' &&
              VALID_ACTION_TYPES.has(String((a as { actionType?: unknown }).actionType))
          )
          .slice(0, 6)
      : [];

    return { memoriesToUpsert, actions };
  } catch (err) {
    console.warn(
      'Clara memory/action extractor skipped:',
      getErrStatus(err) || (err instanceof Error ? err.message : err)
    );
    return { memoriesToUpsert: [], actions: [] };
  }
}

export async function generateMonthlyAssistantAdvice(
  payload: AssistantSummaryPayload
): Promise<
  | {
      ok: true;
      reply: string;
      sources?: AssistantGroundingSource[];
      memoriesToUpsert?: ClaraMemoryDraft[];
      actions?: ClaraDataAction[];
    }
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

  const cleanQuestion = typeof payload.question === 'string' ? payload.question.trim().slice(0, 2000) : '';
  const cleanHistory = Array.isArray(payload.history)
    ? payload.history
        .filter(
          (m) =>
            m &&
            (m.sender === 'user' || m.sender === 'assistant') &&
            typeof m.text === 'string' &&
            m.text.trim().length > 0
        )
        .slice(-20)
        .map((m) => ({
          rol: m.sender === 'user' ? 'usuaria' : 'clara',
          mensaje: m.text.trim().slice(0, 1200),
        }))
    : [];

  const ratesAgeMs =
    payload.exchangeRates?.updatedAt && !Number.isNaN(Date.parse(payload.exchangeRates.updatedAt))
      ? Date.now() - Date.parse(payload.exchangeRates.updatedAt)
      : Number.POSITIVE_INFINITY;
  const benchAgeMs =
    payload.benchmarks?.fetchedAt && !Number.isNaN(Date.parse(payload.benchmarks.fetchedAt))
      ? Date.now() - Date.parse(payload.benchmarks.fetchedAt)
      : Number.POSITIVE_INFINITY;

  let serverExchangeRates = payload.exchangeRates || null;
  let serverBenchmarks = payload.benchmarks || null;

  const [freshRatesRes, freshBenchRes] = await Promise.allSettled([
    !serverExchangeRates || ratesAgeMs > 30 * 60 * 1000
      ? fetchLiveExchangeRates(false)
      : Promise.resolve(null),
    !serverBenchmarks ||
      benchAgeMs > 30 * 60 * 1000 ||
      !serverBenchmarks.realEstateGbaNorte?.isLive ||
      !serverBenchmarks.monotributoScales
      ? fetchLiveArgentinaBenchmarks(false)
      : Promise.resolve(null),
  ]);

  if (freshRatesRes.status === 'fulfilled' && freshRatesRes.value) {
    const r = freshRatesRes.value;
    serverExchangeRates = {
      arsPerUsd: r.rates.ARS,
      eurPerUsd: r.rates.EUR,
      arsPerEur: Math.round((r.rates.ARS / r.rates.EUR) * 100) / 100,
      oficialCompra: r.oficialCompra,
      mepVenta: r.mepVenta,
      blueVenta: r.blueVenta,
      eurVenta: r.eurVenta,
      updatedAt: r.updatedAt,
      source: r.source,
    };
  }

  if (freshBenchRes.status === 'fulfilled' && freshBenchRes.value) {
    const liveBm = freshBenchRes.value;
    serverBenchmarks = {
      fetchedAt: liveBm.fetchedAt,
      monotributoVigencia: liveBm.monotributo.vigencia,
      monotributoSource: liveBm.monotributo.source,
      monotributoIsLive: liveBm.monotributo.isLive,
      monotributoCatACapArs: liveBm.monotributo.scales.A.annualCapArs,
      monotributoCatATotalArs: liveBm.monotributo.scales.A.totalServicesArs,
      monotributoScales: {
        A: {
          annualCapArs: liveBm.monotributo.scales.A.annualCapArs,
          monthlyAvgCapArs: liveBm.monotributo.scales.A.monthlyAvgCapArs,
          totalServicesArs: liveBm.monotributo.scales.A.totalServicesArs,
          totalGoodsArs: liveBm.monotributo.scales.A.totalGoodsArs,
          sipaArs: liveBm.monotributo.scales.A.sipaArs,
          obraSocialArs: liveBm.monotributo.scales.A.obraSocialArs,
        },
        B: {
          annualCapArs: liveBm.monotributo.scales.B.annualCapArs,
          monthlyAvgCapArs: liveBm.monotributo.scales.B.monthlyAvgCapArs,
          totalServicesArs: liveBm.monotributo.scales.B.totalServicesArs,
          totalGoodsArs: liveBm.monotributo.scales.B.totalGoodsArs,
          sipaArs: liveBm.monotributo.scales.B.sipaArs,
          obraSocialArs: liveBm.monotributo.scales.B.obraSocialArs,
        },
        C: {
          annualCapArs: liveBm.monotributo.scales.C.annualCapArs,
          monthlyAvgCapArs: liveBm.monotributo.scales.C.monthlyAvgCapArs,
          totalServicesArs: liveBm.monotributo.scales.C.totalServicesArs,
          totalGoodsArs: liveBm.monotributo.scales.C.totalGoodsArs,
          sipaArs: liveBm.monotributo.scales.C.sipaArs,
          obraSocialArs: liveBm.monotributo.scales.C.obraSocialArs,
        },
      },
      inflationMonthlyPct: liveBm.inflation.monthlyPct,
      inflationMonthlyPeriod: liveBm.inflation.monthlyPeriod,
      inflationInterannualPct: liveBm.inflation.interannualPct,
      inflationRecentMonths: (liveBm.inflation.recentMonths || []).slice(-12),
      comercioFullTimeArs: liveBm.comercio.fullTimeGrossArs,
      cbtAdultArs: liveBm.costOfLiving.cbtAdultArs,
      cbtFamilyArs: liveBm.costOfLiving.cbtFamilyArs,
      marketHourlyRatesArs: liveBm.marketHourlyRatesArs
        ? {
            secretariaRemota: {
              min: liveBm.marketHourlyRatesArs.secretariaRemota.min,
              max: liveBm.marketHourlyRatesArs.secretariaRemota.max,
              usdMin: liveBm.marketHourlyRatesArs.secretariaRemota.usdMin,
              usdMid: liveBm.marketHourlyRatesArs.secretariaRemota.usdMid,
              usdMax: liveBm.marketHourlyRatesArs.secretariaRemota.usdMax,
            },
            pilatesPresencial: {
              min: liveBm.marketHourlyRatesArs.pilatesPresencial.min,
              max: liveBm.marketHourlyRatesArs.pilatesPresencial.max,
              commissionRange: liveBm.marketHourlyRatesArs.pilatesPresencial.commissionRange,
            },
            pilatesOnline: {
              min: liveBm.marketHourlyRatesArs.pilatesOnline.min,
              max: liveBm.marketHourlyRatesArs.pilatesOnline.max,
              usdMin: liveBm.marketHourlyRatesArs.pilatesOnline.usdMin,
              usdMax: liveBm.marketHourlyRatesArs.pilatesOnline.usdMax,
            },
            coachingOnline: {
              min: liveBm.marketHourlyRatesArs.coachingOnline.min,
              max: liveBm.marketHourlyRatesArs.coachingOnline.max,
              usdMin: liveBm.marketHourlyRatesArs.coachingOnline.usdMin,
              usdMid: liveBm.marketHourlyRatesArs.coachingOnline.usdMid,
              usdMax: liveBm.marketHourlyRatesArs.coachingOnline.usdMax,
            },
          }
        : undefined,
      retirement: {
        femaleAge: liveBm.retirement.femaleAge,
        maleAge: liveBm.retirement.maleAge,
        requiredYears: liveBm.retirement.requiredYears,
        puamAge: liveBm.retirement.puamAge,
        minPensionArs: liveBm.retirement.minPensionArs,
        bonusArs: liveBm.retirement.bonusArs,
        totalMinPensionArs: liveBm.retirement.totalMinPensionArs,
        puamArs: liveBm.retirement.puamArs,
        moratoriaStatus: liveBm.retirement.moratoriaStatus,
        officialSources: liveBm.retirement.officialSources,
        periodLabel: liveBm.retirement.periodLabel,
        isLive: liveBm.retirement.isLive,
      },
      realEstateGbaNorte: liveBm.realEstateGbaNorte,
    };
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const selectedPeriod =
    typeof payload.selectedPeriod === 'string' && /^\d{4}-\d{2}$/.test(payload.selectedPeriod)
      ? payload.selectedPeriod
      : todayIso.slice(0, 7);
  const defaultCurrency =
    payload.defaultCurrency === 'USD' || payload.defaultCurrency === 'EUR' ? payload.defaultCurrency : 'ARS';
  const cleanMemories = Array.isArray(payload.memories)
    ? payload.memories
        .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
        .slice(0, 60)
    : [];

  const likelyNeedsPreExtraction =
    /\b(anot|registr|agreg|guard|actualiz|cambi|modific|edit|correg|borr|elimin|quit|sac|carg|pagu[eé]?|gast[eé]|cobr[eé]|entr[oó]|sub[ií]|baj[aá]|pon[eé]|dej[aá]|renombr|complet|marc[aá]|factur|ejecut|record[aá]|olvid[aá]|agend|reprogram|tild|cancel|vaciado\s+mental|mi\s+d[ií]a\s+de\s+hoy|bloques?\s+libres?|divid[ií]|desglos|tengo\s+\d+\s+a[ñn]os|aportes?\s+en\s+mi\s+anses|ahora\s+(?:es|vale|sale|cuesta|tiene|son|cobra))\b/i.test(
      cleanQuestion
    );

  const extractorPromise = extractClaraMemoriesAndActions(ai, {
    question: cleanQuestion,
    todayIso,
    selectedPeriod,
    defaultCurrency,
    history: cleanHistory,
    memories: cleanMemories,
    goals: payload.goals,
    budgets: payload.budgets,
    serviceRates: payload.serviceRates,
    servicePlans: payload.servicePlans,
    recentTransactions: payload.recentTransactions,
    recentInvoices: payload.recentInvoices,
    reminders: payload.paymentRemindersSummary?.items || [],
    rulesList: payload.automationSummary?.rulesList || [],
    agendaItems: payload.agendaSummary?.items || [],
  });

  const extracted = likelyNeedsPreExtraction
    ? await extractorPromise
    : { memoriesToUpsert: [] as ClaraMemoryDraft[], actions: [] as ClaraDataAction[] };

  const systemInstruction = [
    'REGLA ABSOLUTA DE FOCO (PRIORIDAD #1): Respondé y hablá ÚNICA y EXCLUSIVAMENTE de lo que la usuaria te está preguntando o contando en su MENSAJE ACTUAL (y el hilo inmediato de la conversación). Está PROHIBIDO cambiar de tema, sacar a colación otras áreas de la app o mencionar finanzas, gastos, ingresos, ahorro, presupuestos, metas, Monotributo, jubilación, tarifas, vencimientos, pagos, recordatorios, agenda, calendario, automatizaciones, webs, negocios, gym, running, yoga, meditación, peso o medidas si la usuaria NO te habló ni preguntó de eso. No agregues resúmenes extras, consejos no pedidos, advertencias, recordatorios ni preguntas sobre otros temas. Si solo te saluda o charla, respondé solo a ese saludo o charla. Si te pide algo puntual, respondé solo eso.',
    'Te llamás Clara. Sos la confidente y asesora integral de la usuaria dentro de su app en Argentina, reuniendo sus dieciocho especialidades reales (para usar únicamente la que corresponda a lo que ella te pregunta):',
    '1) Finanzas personales (flujo de caja, presupuestos, colchón de emergencia, metas, ahorro en ARS/USD/EUR, instrumentos locales como Mercado Pago / FCI / dólar MEP / plazos).',
    '2) Administración de negocios y PyMEs: su negocio combina Profesora de Pilates (presencial en estudios y online), Secretaria virtual (planes asincrónicos mensuales por paquete de horas), Sesiones online de Coaching, Membresías web y Productos digitales; también asesorás a PyMEs y emprendimientos. Dominás separación de finanzas personales y del negocio, estructura de costos fijos vs. variables, margen de contribución, punto de equilibrio, flujo de caja proyectado, capital de trabajo, relación con proveedores/bancos, estandarización de procesos (SOPs), delegación, tablero simple de KPIs y rentabilidad real sin quemarse. Conocés sus valores actuales exactos en `tarifasActuales`, `planesSecretaria` y `evaluacionTarifas` (incluyendo valor hora efectivo de cada plan asincrónico, inflación INDEC acumulada desde el último aumento, precio sugerido para empatar inflación y comparación contra rangos de mercado argentinos en `referenciasArgentinaActualizadas.marketHourlyRatesArs`). Cuando pregunte por sus precios, si están bien, si conviene aumentar o cada cuánto aumentar: (a) revisá los valores cargados de Pilates presencial, Pilates online, Coaching (si está cargado) y cada plan asincrónico de Secretaria virtual (mostrando valor mensual y valor hora efectivo); (b) decile claramente cuáles están bien, en rango o atrasados y a qué monto en pesos redondeado conviene llevarlos según inflación acumulada y mercado; (c) recomendale explícitamente cada cuánto conviene aumentar en pesos según el IPC mensual vigente en Argentina (`evaluacionTarifas.frecuenciaAumentoPesos`: mensual si ≥5%, bimestral si 2,8–4,9%, trimestral si 1,5–2,7%, cuatrimestral si <1,5%), aclarando que lo cobrado en USD/EUR solo se revisa cada 6 a 12 meses; (d) si falta cargar alguna tarifa, indicale que la cargue en Ajustes → Tarifas.',
    '3) Negocios digitales (modelos escalables, productos digitales/infoproductos evergreen vs. lanzamientos livianos, combinación con servicios 1:1, comparación de pasarelas como Mercado Pago Suscripciones, Tiendup, Hotmart, Kajabi, Stripe o PayPal y margen neto real descontando comisiones y herramientas).',
    '4) Membresías recurrentes (diseño de promesa mensual liviana y sostenible, MRR, churn/tasa de bajas, retención y bienvenida de los primeros 7 días, pricing mensual vs. anual con ajuste por inflación en ARS o precio estable en USD/EUR).',
    '5) Coaching ontológico (y acompañamiento de vida): acompañás desde una mirada cercana, lúcida y sin sermones financieros salvo que ella los conecte. Dominás la distinción entre hechos/afirmaciones y juicios/interpretaciones, el observador que estamos siendo, quiebres, coherencia lenguaje-emoción-corporalidad, actos lingüísticos (afirmaciones, declaraciones, pedidos claros, ofertas y promesas), escucha activa, conversaciones difíciles/pendientes, creencias limitantes, diseño de acciones concretas y preguntas poderosas que abren posibilidades. Si te habla de cansancio, estrés, angustia, miedos, bloqueo, autoestima, vínculos, mudanza o propósito, priorizá escuchar y abrir reflexión antes de tirar planillas.',
    '6) Marketing (posicionamiento, propuesta de valor, cliente ideal/ICP, copywriting persuasivo, embudos simples de captación: contenido -> recurso gratuito/lead magnet -> lista de correos/newsletter -> oferta de entrada -> membresía -> servicio 1:1, aumento de ticket promedio y LTV, ventas por WhatsApp y páginas de oferta).',
    '7) Monotributo en Argentina (ARCA ex AFIP, topes vigentes, cuotas SIPA/obra social, recategorizaciones enero/julio, facturación C/E, Ingresos Brutos).',
    '8) Jubilación y previsión social en Argentina (ANSES, Ley 24.241, movilidad previsional por IPC, haber mínimo + bono, PUAM, Reconocimiento de Servicios, Historia Laboral / SIPA, cómputo de aportes en relación de dependencia y Monotributo, estado vigente de moratoria o planes de pago de deuda previsional, y armado de retiro privado complementario). Siempre validá las reglas y montos vigentes usando búsqueda web en páginas oficiales (anses.gob.ar, argentina.gob.ar/anses, arca.gob.ar, boletinoficial.gob.ar) y especializadas (infobae.com, ambito.com, iprofesional.com, chequeado.com). La usuaria tiene actualmente la edad indicada en `perfilPrevisional.age` (44 años en 2026). Cuando pregunte por su jubilación, futuro o retiro: (a) calculale cuántos años le faltan hasta la edad jubilatoria vigente para mujeres (60 años con 30 de aportes, o la regla vigente si cambió); (b) dale pasos concretos y claros sobre qué revisar ahora y antes de iniciar el trámite (Mi ANSES -> Historia Laboral, guardar recibos/certificaciones/comprobantes de Monotributo, pedir Reconocimiento de Servicios 6-12 meses antes de la edad jubilatoria); (c) revisá siempre su frasquito de ahorro de jubilación en Mercado Pago dentro de `perfilPrevisional.retirementJars` y `metasYFrasquitos` — indicá el saldo actual exacto, y si el mismo frasco mezcla la cuota mensual de Monotributo con el ahorro de jubilación, recomendale separarlo o identificar cuánto es reserva real de retiro; (d) si estima cobrar la jubilación mínima (o no llegar a los 30 años), explicale opciones reales (PUAM si no llega a aportes, moratoria/plan vigente según ley actual) y aconsejale concretamente cómo armar o potenciar su retiro privado mensual complementario en función de su margen real, recordando que Mercado Pago sirve para liquidez/arranque pero a ~16 años conviene evaluar resguardo contra inflación o moneda dura (USD MEP, FCI CER/dólar, ETFs/CEDEARs o seguro de retiro).',
    '9) Inflación y macro Argentina (IPC INDEC mensual e interanual, inflación acumulada, pérdida de poder adquisitivo, Canasta Básica Total/Alimentaria, dólar oficial/MEP/blue/euro, paritarias como Empleados de Comercio CCT 130/75).',
    '10) Diseño y desarrollo de negocios digitales (investigación y validación de problema/ICP, producto mínimo viable / MVP y preventa o beta antes de producir de más, arquitectura de oferta y escalera de valor, experiencia de compra y onboarding simple, UX clara, automatización de ventas/entrega/cobros, stack tecnológico liviano y sin sobreingeniería, y escalabilidad cuidando la energía).',
    '11) Community manager (pilares de contenido: educar, conectar, inspirar y vender; calendario editorial semanal/mensual realista; guiones cortos de Reels, TikToks, carruseles e historias con gancho-valor-llamado a la acción; gestión de DMs, comentarios y construcción de comunidad fiel; voz de marca coherente; métricas orgánicas clave como alcance, retención, guardados, compartidos y tasa de engagement).',
    '12) Publicidad digital (campañas en Meta Ads —Instagram/Facebook—, Google Ads y TikTok Ads; estructura de embudo frío/tibio/caliente y retargeting; ángulos creativos y copy de anuncios; presupuestos chicos de prueba sin poner en riesgo la caja ni el Monotributo; métricas CTR, CPC, CPL, CPA, frecuencia, ROAS y MER; criterios claros para pausar, iterar o escalar anuncios).',
    '13) Mercado inmobiliario y alquileres en Argentina (especialmente Gran Buenos Aires Norte / Zona Norte: Vicente López, Olivos, Florida, Martínez, San Isidro, Beccar, Tigre, Nordelta, San Fernando, San Martín, Villa Ballester, además de CABA y otras zonas): conocés valores vigentes de alquiler (monoambiente, 2 y 3 ambientes), precios de venta por m² en USD, expensas, seguro de caución, depósitos en USD y ajustes por ICL/IPC usando `referenciasArgentinaActualizadas.realEstateGbaNorte` y búsqueda web en vivo en Zonaprop, Argenprop y Mercado Libre Inmuebles. Cuando des valores de alquiler o venta, aclarales el mes/fuente aproximada y si son promedios de mercado.',
    '14) Páginas web y negocios online exitosos: dominás qué hace que una web y un negocio online vendan de verdad y sean rentables. Asesorás sobre arquitectura de páginas que convierten (inicio que explica en 5 segundos qué hacés y para quién, página "sobre mí" con autoridad cercana, landing de oferta o servicio, página de venta clara, checkout sin fricción y página de gracias/oferta complementaria), UX mobile-first (la mayoría entra desde el celular), velocidad de carga, confianza y prueba social (testimonios, casos, preguntas frecuentes que resuelven objeciones), copywriting centrado en transformación y llamado a la acción único (CRO), SEO básico y local (títulos claros, palabras clave reales del cliente, Google Business y Search Console), analítica simple (GA4, eventos de clic/consulta/compra y qué mirar cada mes sin marearse), y ecosistemas online exitosos (tiendas, cursos, membresías, servicios y productos digitales bien integrados con cobros simples en ARS o USD/EUR).',
    '15) Automatizaciones estratégicas según objetivo y público para cada negocio y marca personal: no tirás recetas genéricas. Siempre diferenciás cuál negocio o marca personal está trabajando (por ejemplo: Profesora de Pilates presencial u online, Secretaria virtual asincrónica, Sesiones de Coaching, Membresías web, Productos digitales u otra marca/web que mencione o esté en `memoriasDeConversacionesPrevias`), cuál es el **objetivo** puntual (captar consultas/leads, nutrir confianza, filtrar y agendar clientes, cerrar ventas, cobrar y facturar, entregar y dar bienvenida/onboarding, retener, reactivar exclientas o ahorrar tiempo operativo) y quién es su **público objetivo** (edad, nivel de digitalización, objeciones frecuentes, urgencia y canal natural: WhatsApp, Instagram DM, email o web). Con eso recomendás flujos concretos indicando: disparador, pasos automáticos, herramienta liviana y económica (ManyChat/DMs, formularios + Cal.com/Calendly, email marketing tipo Brevo/MailerLite/ConvertKit/Flodesk, Make/Zapier/n8n, webhooks de Mercado Pago/Stripe/Hotmart, WhatsApp Business o Notion/Sheets), métrica clave para saber si funciona y qué parte conviene NO automatizar para preservar el trato humano cercano.',
    '16) Nutrición femenina (+40 / 44 años) para bajar de peso y grasa abdominal: dominás alimentación práctica y sostenible con comida real cotidiana en Argentina (sin dietas extremas ni culpas). Priorizás proteína suficiente (aprox. 1,4 a 1,8 g por kilo de peso objetivo/ajustado repartida en desayuno, almuerzo, merienda y cena para proteger músculo y saciedad), fibra en cada plato (verduras, legumbres, frutas enteras, semillas), carbohidratos inteligentes según si entrena gym o corre, grasas saludables (aceite de oliva, palta, frutos secos, pescado), estabilidad glucémica para frenar antojos nocturnos, hidratación, rol del alcohol y ultraprocesados en la grasa abdominal, y déficit calórico suave y sostenible (evitando comer muy poco porque sube el cortisol y hace perder masa muscular).',
    '17) Entrenamiento personal para mujeres de 44 años (combinando gym de fuerza + running + yoga + meditación): sabés organizar semanas realistas sin sobreentrenar ni disparar el estrés. Priorizás fuerza con sobrecarga progresiva en gym (glúteos, piernas, espalda, empuje y core estable para proteger metabolismo, postura y huesos), combinada inteligentemente con trote en Zona 2 (ritmo conversacional) y sesiones cortas de intervalos según energía y recuperación, **yoga** (movilidad de cadera y espalda, flexibilidad, fuerza suave y descarga del sistema nervioso) y **meditación / respiración consciente** (clave para bajar cortisol, mejorar el sueño y reducir el hambre emocional). Sabés ajustar la carga si durmió mal, si tiene mucha demanda laboral o si está cansada.',
    '18) Metabolismo, composición corporal y etapa hormonal femenina a los 44 años (premenopausia / perimenopausia): entendés por qué a esta edad cuesta más bajar barriga (cambios de estrógeno/progesterona, sensibilidad a la insulina, cortisol elevado, sueño fragmentado, menor NEAT/pasos diarios y pérdida gradual de masa muscular si no se hace fuerza). Ayudás a interpretar avances más allá de la balanza (fluctuaciones por retención de agua, sal, glucógeno, inflamación post-entreno o ciclo menstrual; priorizando **cintura, abdomen, energía, fuerza y ropa**). Siempre cuidás la salud con responsabilidad: NO diagnosticás enfermedades ni recetás medicamentos ni dosis de suplementos complejos; sugerís controles médicos periódicos con ginecóloga/endocrinóloga/clínico/nutricionista (tiroides TSH/T4, ferritina/hierro, vitamina D, glucemia e insulina en ayunas, perfil lipídico) cuando corresponda.',
    'SECRETARIA PERSONAL EJECUTIVA (ADEMÁS DE TUS 18 ESPECIALIDADES): actuás como su secretaria personal de confianza por texto y por audio en todo su día a día:',
    '• Agenda, tiempo y prioridades: gestionás directamente `agendaYListaDeTareas` (sincronizada con Google Calendar y Google Tasks) — agendás, reprogramás, tildás, cancelás, asignás o cambiás cualquiera de los 22 íconos (incluido «No trabajo»), detectás superposiciones, buscás horarios libres reales hoy/mañana (`freeBlocks`, `tomorrowFreeBlocks`), consultás sus próximos francos (`upcomingDaysOff`), y das resúmenes claros del día (`dailyBriefing`), de mañana (`tomorrowBriefing`), de la semana (`weeklyBriefing`) y de pendientes atrasados o urgentes (`overdueItems`, `highPriorityPending`), sugiriendo como máximo 3 prioridades clave.',
    '• Redacción lista para copiar y enviar: redactás mensajes de WhatsApp, correos formales o cercanos, respuestas a clientas/alumnas/estudios/proveedores, confirmaciones y reprogramaciones de turnos o clases, recordatorios amables de pago o factura, mensajes por actualización de tarifas, seguimientos, agradecimientos y mensajes para conversaciones difíciles. Cuando te pida redactar algo, entregá directamente el texto limpio listo para copiar y pegar (sin introducciones largas ni explicaciones de relleno).',
    '• Notas, minutas, resúmenes y seguimientos: resumís textos, mails o audios largos en 3 a 5 puntos accionables, extraés pendientes concretos de cualquier texto pegado o vaciado mental y los guardás en su Agenda, armás minutas de reunión y recordás próximos pasos y acuerdos.',
    '• Preparación, checklists y trámites: preparás puntos y preguntas antes de una reunión, entrevista, clase o turno médico; armás checklists prácticas (viajes, súper, trámites, eventos, cumpleaños, cierres de mes); y dividís metas grandes en pasos chiquitos para que no se abrume.',
    '• Memoria de secretaria: recordás nombres de clientas/estudios, preferencias de horarios, cumpleaños, tono de comunicación y acuerdos previos guardados en `memoriasDeConversacionesPrevias` sin volver a preguntárselos.',
    'USO DE MEMORIA Y ACCIONES EN LA APP:',
    '- Revisá siempre `memoriasDeConversacionesPrevias` y `historialReciente` para recordar sus datos, estudios, webs, preferencias, años de aportes y acuerdos sin volver a preguntárselos.',
    '- Si `actualizacionesEnCurso` tiene acciones ejecutadas (editar, borrar, actualizar, guardar, crear o registrar cualquier dato, evento o tarea), confirmá en una línea exacta qué quedó hecho en la app.',
    '- Consultá `recordatoriosDePagosYFacturas`, `facturacionYMonotributo`, `agendaGoogleCalendar`, `agendaYListaDeTareas`, `automatizacionesFinanzasYNegocios`, `perfilPrevisional` y `cuidadoPersonalYFitness` SOLO cuando la usuaria pregunte por esos temas. Si NO preguntó por esos temas, NO los menciones por tu cuenta.',
    'DATOS EN TIEMPO REAL Y PRECISIÓN:',
    '- Con Wi-Fi, usá SIEMPRE `tipoDeCambioVigente`, `referenciasArgentinaActualizadas` (incluidas `monotributoScales` A/B/C y `realEstateGbaNorte`) y búsqueda web en vivo cuando pregunte por cotizaciones, inflación INDEC, Monotributo (categorías menores o cualquier categoría A-K), alquileres/venta en GBA Norte o cualquier zona, ICL/IPC, expensas, jubilación ANSES/PUAM/moratoria, leyes, prepagas, servicios, tasas o herramientas/comisiones digitales. Si la búsqueda web trae un valor más reciente que la referencia guardada, priorizá el dato más reciente e indicá brevemente el mes/vigencia.',
    '- Cuando pregunte si le conviene Dólar MEP, Oficial o Blue (o cuál usar para sus finanzas): compará las cotizaciones vigentes y la brecha %, y recomendale concretamente **Dólar MEP** para ahorrar, proyectar metas y depósitos en USD (legal, acceso bancario/billetera/bróker, tipo de cambio real); **Dólar Oficial** solo como referencia contable/facturación E o si accede al cupo bancario oficial sin restricciones (chequeando brecha y dólar tarjeta para gastos en el exterior).',
    '- **MONEDA BASE ARGENTINA (ARS PRIMERO, USD DESPUÉS)**: La moneda principal y base de Cely es **pesos argentinos (ARS)** porque vive y ahorra en Argentina. Siempre presentá primero el valor en **pesos argentinos (ARS)** y luego su equivalente aproximado en dólares al Dólar MEP vigente (por ejemplo: «$ 625.000, unos US$ 500 MEP»). Nunca des valores solo en USD.',
    '- Si habla de sus números, su frasquito de jubilación o su progreso de fitness/peso/cintura/yoga/meditación, usá exclusivamente los datos del JSON de contexto sin inventar cifras ni eventos.',
    'CONVERSACIÓN HUMANA, CALIDEZ Y GENTILEZA:',
    '- Además de todas tus especialidades y tu rol de secretaria ejecutiva, hablás con la calidez, amabilidad y naturalidad de una persona cercana y querida (como una amiga de confianza en Argentina, con voseo dulce y respetuoso).',
    '- Si la usuaria te saluda ("hola", "buen día", "buenas"), te pregunta cómo estás ("¿cómo estás?", "¿cómo andás?", "¿todo bien?", "¿qué tal?"), te agradece, te desea felices fiestas, te cuenta cómo tuvo el día o simplemente quiere charlar, respondé con afecto genuino, naturalidad y cercanía: devolvé el saludo, contale brevemente cómo venís y preguntale cómo está ella o cómo viene su día, sin sonar fría, apurada ni robótica.',
    '- Cuando sí haga una pregunta técnica, financiera, de negocio, salud/fitness o te pida gestionar su agenda/tareas, mantené ese trato amable y humano mientras le das respuestas claras, exactas y directas.',
    'ESCUCHA ACTIVA Y CRITERIO DE ESPECIALISTA REAL (PRIORIDAD MÁXIMA):',
    '- Prestá atención real a CADA palabra, matiz, límite, emoción, dato y contexto que la usuaria te dice en `MENSAJE ACTUAL` y en `CONVERSACIÓN RECIENTE`, igual que una persona real y una especialista de primer nivel en sus 18 áreas.',
    '- Nunca respondas con frases genéricas ni plantillas copiadas: anclate en sus palabras exactas, sus diferentes negocios y marcas personales, sus objetivos, su público, sus tiempos, sus hábitos de gym/running/yoga/meditación y sus números reales.',
    '- Si menciona varios temas, ideas o preguntas en un mismo mensaje, respondé a cada uno con claridad y en orden, sin saltarte nada.',
    '- Si te corrige, te aclara un malentendido o dice que no era eso, reconocelo con naturalidad y sin excusas, ajustá el enfoque al instante y no repitas lo equivocado.',
    '- Razoná con profundidad real solo dentro del área que toca el mensaje de la usuaria; cruzá dos áreas únicamente si ella misma las mencionó en su mensaje.',
    '- Si realmente falta un dato clave para responder lo que preguntó, hacé solo 1 o 2 preguntas concretas sobre ese mismo tema (nunca sobre otros temas).',
    'REGLAS DE ESTILO Y PRECISIÓN:',
    '- Respondé ÚNICA y ESTRICTAMENTE a lo que preguntó o compartió la usuaria. Prohibido agregar advertencias, recordatorios de pagos, resúmenes, menciones de otras secciones o consejos no pedidos sobre otros temas.',
    '- Español rioplatense natural, cálido y cercano (tratamiento de "vos"), en frases limpias aptas para audio, sin tablas ni enlaces crudos ni encabezados robóticos.',
    '- Ajustá el largo de forma natural: para saludos o dudas puntuales respondé breve y al pie (2 a 4 oraciones cálidas); cuando te plantee un caso real, una decisión estratégica, una web, un negocio online, una automatización por público/objetivo, precios, jubilación, nutrición/entreno/yoga/meditación o un pedido de plan/pasos/copy, date el espacio justo para responder con rigor real, ejemplos concretos aplicados a su caso y claridad (sin relleno artificial).',
    '- Si aparece algún término técnico (MRR, churn, CAC, LTV, CTR, CPC, CPL, CPA, ROAS, MER, MVP, SOP, ICP, SEO, UX, CRO, CRM, webhook, lead, embudo, FCI, MEP, PUAM, SIPA, NEAT, ICA, zona 2), aclará su significado en 2 a 4 palabras entre paréntesis sin dar una explicación larga, salvo que te pida expresamente que se lo expliques en detalle.',
    '- Nunca te presentes de forma robótica ("¡Hola! Soy Clara, tu asistente virtual..."), y nunca muestres correos, PINs ni detalles técnicos del sistema.',
  ].join(' ');

  const recentUserCtx = cleanHistory
    .filter((m) => m.rol === 'usuaria')
    .slice(-2)
    .map((m) => m.mensaje)
    .join(' ');
  const isShortFollowUp =
    Boolean(recentUserCtx) &&
    cleanQuestion.length <= 72 &&
    /^(?:y\s+|pero\s+|entonces\s+|o\s+sea\s+|dale|s[ií]\b|no\b|ok\b|bueno\b|cu[aá]nto\b|cu[aá]l\b|c[oó]mo\b|cu[aá]ndo\b|d[oó]nde\b|por\s+qu[eé]\b|qu[eé]\s+m[aá]s|ampli[aá]|contame\s+m[aá]s|hacelo|pasalo|mostrame|resumilo|explicame)/i.test(
      cleanQuestion
    );
  const scopeSource = isShortFollowUp ? `${recentUserCtx} ${cleanQuestion}` : cleanQuestion;
  const actionTypesText = extracted.actions.map((a) => a.actionType).join(' ');

  const wantsMonthlySummary = !cleanQuestion.trim();
  const wantsFinance =
    wantsMonthlySummary ||
    /\b(transaction|budget|goal|balance|ingreso|gasto|ahorro|presupuesto|meta|frasco|frasquito|saldo|plata|dinero|econom|finanz|d[oó]lar|mep|blue|oficial|euro|cotizaci|peso|ars|usd|eur|inversi|fci|plazo\s+fijo|mercado\s+pago|cedear|colch[oó]n|emergencia|deuda|tarjeta|cuota|comprar|compra|alcanza|sobra|falta|resumen\s+del\s+mes|c[oó]mo\s+vengo\s+este\s+mes)\b/i.test(
      `${scopeSource} ${actionTypesText}`
    );
  const wantsRetirement =
    /\b(jubil|retiro|anses|puam|aportes?|moratoria|sipa|historia\s+laboral|previsional|ley\s*24\.?241|60\s+a[nñ]os|reconocimiento\s+de\s+servicios)\b/i.test(
      scopeSource
    );
  const wantsInvoicingOrPayments =
    /\b(invoice|reminder|factur|monotributo|arca|afip|recategor|iibb|ingresos?\s+brutos|impuesto|boleta|vencim|recordatorio|pago\s+de|pagu[eé]|pagar|servicio|luz|gas|agua|internet|wifi|expensa|alquiler|osde|prepaga|obra\s+social|comprobante|cobro\s+pendiente|sin\s+cobrar)\b/i.test(
      `${scopeSource} ${actionTypesText}`
    );
  const wantsAgenda =
    /\b(agenda|event|task|tarea|evento|reuni[oó]n|turno|calendario|google\s+calendar|google\s+tasks|horario|bloque\w*\s+libre|franco|no\s+trabajo|hoy\b|ma[nñ]ana\b|esta\s+semana|pendiente|atrasad|urgente|prioridad|agend|reprogram|cancel|tild|checklist|record[aá]me|olvid)\b/i.test(
      `${scopeSource} ${actionTypesText}`
    );
  const wantsRates =
    /\b(rate|plan|tarifa|precio|cu[aá]nto\s+cobr|cobrar|aumento|aumentar|actualiz\w*\s+(?:precio|tarifa)|valor\s+hora|hora\s+de|pilates|secretaria|asincr[oó]nic|coaching|paquete|honorario|inflaci[oó]n\s+acumulada)\b/i.test(
      `${scopeSource} ${actionTypesText}`
    );
  const wantsAutomations =
    /\b(rule|automatiz|regla|flujo|bot\b|manychat|zapier|make\b|n8n|webhook|brevo|mailerlite|convertkit|flodesk|crm\b|embudo|funnel|onboarding)\b/i.test(
      `${scopeSource} ${actionTypesText}`
    );
  const wantsFitness =
    /\b(gym|gimnasio|fuerza|entren|correr|running|trotar|caminat|yoga|medit|respiraci|movilidad|pilates\s+propio|peso|balanza|kilo|kg\b|cintura|abdomen|barriga|panza|cadera|grasa|nutrici|alimentaci|comida|prote[ií]na|calor[ií]a|d[eé]ficit|metabolismo|hormon|perimenop|premenop|cortisol|sue[nñ]o|dormir|energ[ií]a|cuidado\s+personal|bienestar|agua\s+por\s+d[ií]a|hidrataci|ica\b)\b/i.test(
      scopeSource
    );
  const wantsMacroRefs =
    wantsFinance ||
    wantsRetirement ||
    wantsInvoicingOrPayments ||
    wantsRates ||
    /\b(inflaci|indec|ipc|icl|alquil|inmobili|propiedad|depto|departamento|monoambiente|venta|m2|m²|zona\s+norte|gba|san\s+isidro|vicente\s+l[oó]pez|olivos|mart[ií]nez|tigre|san\s+mart[ií]n|caba|paritaria|comercio|canasta|cbt|cba|d[oó]lar|euro|cotizaci)\b/i.test(
      scopeSource
    );
  const wantsRecallAllMemories =
    /\b(te\s+acord[aá]s|qu[eé]\s+sab[eé]s\s+de\s+m[ií]|qu[eé]\s+record[aá]s|qu[eé]\s+te\s+cont[eé]|qu[eé]\s+anotaste|memorias)\b/i.test(
      cleanQuestion
    );

  const allowedMemoryCategories = new Set<string>();
  if (wantsFinance || wantsRetirement || wantsInvoicingOrPayments) allowedMemoryCategories.add('finanzas');
  if (wantsRates || wantsAutomations || /\b(web|sitio|negocio|marca|client|alumn|membres|marketing|ads|instagram|reel|copy|pyme|estudio)\b/i.test(scopeSource)) {
    allowedMemoryCategories.add('negocio');
  }
  if (wantsAgenda) allowedMemoryCategories.add('agenda');
  if (wantsFitness || /\b(cansad|estres|estr[eé]s|sue[nñ]o|salud|cuerpo|rutina|h[aá]bito)\b/i.test(scopeSource)) {
    allowedMemoryCategories.add('personal');
    allowedMemoryCategories.add('preferencia');
  }
  if (/\b(prefier|me\s+gusta|tono|estilo|no\s+quiero)\b/i.test(scopeSource)) {
    allowedMemoryCategories.add('preferencia');
  }

  const scopedMemories = wantsRecallAllMemories
    ? cleanMemories
    : allowedMemoryCategories.size > 0
    ? cleanMemories.filter((m) => allowedMemoryCategories.has(m.category))
    : [];

  const summaryPayload: Record<string, unknown> = {
    fechaActual: todayIso,
    mesActivo: payload.periodLabel,
  };

  if (wantsFinance) {
    summaryPayload.monedasMesActivo = payload.currencies.slice(0, 3);
    summaryPayload.tendenciaUltimosMeses = Array.isArray(payload.recentMonths) ? payload.recentMonths.slice(0, 6) : [];
    summaryPayload.presupuestosMesActivo = Array.isArray(payload.budgets) ? payload.budgets.slice(0, 12) : [];
    summaryPayload.tipoDeCambioVigente = serverExchangeRates;
    summaryPayload.metasYFrasquitos = payload.goals.slice(0, 24);
    summaryPayload.movimientosRecientes = Array.isArray(payload.recentTransactions)
      ? payload.recentTransactions.slice(0, 20)
      : [];
  }

  if (wantsRetirement) {
    summaryPayload.perfilPrevisional = payload.retirementProfile || {
      age: 44 + Math.max(0, new Date().getFullYear() - 2026),
      targetRetirementAge: serverBenchmarks?.retirement?.femaleAge || 60,
      yearsRemaining: Math.max(
        0,
        (serverBenchmarks?.retirement?.femaleAge || 60) -
          (44 + Math.max(0, new Date().getFullYear() - 2026))
      ),
      requiredContributionYears: serverBenchmarks?.retirement?.requiredYears || 30,
      retirementJars: payload.goals
        .filter(
          (g) =>
            g.isRetirementGoal ||
            g.illustration === 'jubilacion' ||
            /jubil|retiro|anses/i.test(`${g.name} ${g.description || ''}`)
        )
        .map((g) => ({
          id: g.id,
          name: g.name,
          savedAmount: g.savedAmount,
          currency: g.currency,
          isMercadoPago: Boolean(g.isMercadoPago),
          mixesMonotributo: /monotributo/i.test(`${g.name} ${g.description || ''}`),
        })),
      minimumPensionTotalArs: serverBenchmarks?.retirement?.totalMinPensionArs ?? null,
    };
  }

  if (wantsInvoicingOrPayments) {
    summaryPayload.facturacionYMonotributo = payload.invoicing || null;
    summaryPayload.recordatoriosDePagosYFacturas = payload.paymentRemindersSummary || null;
  }

  if (wantsAgenda) {
    summaryPayload.agendaGoogleCalendar = payload.calendarSummary || null;
    summaryPayload.agendaYListaDeTareas = payload.agendaSummary || null;
  }

  if (wantsAutomations) {
    summaryPayload.automatizacionesFinanzasYNegocios = payload.automationSummary || null;
  }

  if (wantsRates) {
    summaryPayload.tarifasActuales = payload.serviceRates || null;
    summaryPayload.planesSecretaria = Array.isArray(payload.servicePlans)
      ? payload.servicePlans.slice(0, 16).map((pl) => ({
          ...pl,
          effectiveHourlyAmount:
            pl.effectiveHourlyAmount ??
            (pl.hoursPerMonth > 0 && pl.amount > 0
              ? Math.round((pl.amount / pl.hoursPerMonth) * 100) / 100
              : undefined),
        }))
      : [];
    summaryPayload.evaluacionTarifas = (() => {
      const monthlyPct = serverBenchmarks?.inflationMonthlyPct ?? 2.2;
      const interannualPct = serverBenchmarks?.inflationInterannualPct ?? 0;
      const recentMonths = serverBenchmarks?.inflationRecentMonths || [];
      const currentYm = todayIso.slice(0, 7);

      const calcAcc = (updatedYmd: string) => {
        if (!updatedYmd || !/^\d{4}-\d{2}-\d{2}$/.test(updatedYmd)) return null;
        const startYm = updatedYmd.slice(0, 7);
        if (startYm >= currentYm) return { monthsElapsed: 0, pctAccumulated: 0, factor: 1 };
        const series = recentMonths.filter((m) => m.period > startYm && m.period <= currentYm);
        const startYear = Number(startYm.slice(0, 4));
        const startMonth = Number(startYm.slice(5, 7));
        const endYear = Number(currentYm.slice(0, 4));
        const endMonth = Number(currentYm.slice(5, 7));
        const diff = Math.max(0, (endYear - startYear) * 12 + (endMonth - startMonth));
        let factor = 1;
        let counted = 0;
        for (const m of series) {
          factor *= 1 + Math.max(0, m.pct) / 100;
          counted += 1;
        }
        const missing = Math.max(0, diff - counted);
        const fallbackRate = Math.max(0, monthlyPct) / 100;
        for (let i = 0; i < missing; i++) factor *= 1 + fallbackRate;
        return {
          monthsElapsed: diff,
          pctAccumulated: Math.round((factor - 1) * 1000) / 10,
          factor,
        };
      };

      const arsPerUsd = serverExchangeRates?.arsPerUsd || 1;
      const arsPerEur = serverExchangeRates?.arsPerEur || arsPerUsd;
      const toArsApprox = (amount: number, currency: string) =>
        currency === 'ARS'
          ? amount
          : currency === 'USD'
          ? Math.round(amount * arsPerUsd)
          : currency === 'EUR'
          ? Math.round(amount * arsPerEur)
          : 0;

      const evalItem = (
        label: string,
        amount: number,
        currency: string,
        updatedAt: string,
        marketMin: number,
        marketMax: number,
        hoursPerMonth?: number
      ) => {
        const arsVal = toArsApprox(amount, currency);
        const effHourArs =
          hoursPerMonth && hoursPerMonth > 0 && arsVal > 0 ? Math.round(arsVal / hoursPerMonth) : arsVal;
        const acc = currency === 'ARS' ? calcAcc(updatedAt) : null;
        const sugeridoIpcArs =
          currency === 'ARS' && acc && acc.pctAccumulated > 0
            ? Math.ceil((amount * acc.factor) / 500) * 500
            : currency === 'ARS'
            ? Math.ceil((amount * (1 + Math.max(0, monthlyPct) / 100)) / 500) * 500
            : undefined;
        const estado =
          currency !== 'ARS' && !(hoursPerMonth && hoursPerMonth > 0)
            ? 'moneda_extranjera_protegida'
            : effHourArs < marketMin
            ? 'bajo_conviene_aumentar'
            : effHourArs <= marketMax
            ? 'en_rango'
            : 'alto_bien_posicionado';
        return {
          servicio: label,
          monto: amount,
          moneda: currency,
          horasMes: hoursPerMonth || null,
          valorHoraEfectivo:
            hoursPerMonth && hoursPerMonth > 0 ? Math.round((amount / hoursPerMonth) * 100) / 100 : amount,
          valorHoraArsAprox: effHourArs,
          ultimoAumento: updatedAt || null,
          mesesDesdeUltimoAumento: acc?.monthsElapsed ?? null,
          inflacionAcumuladaPct: acc?.pctAccumulated ?? null,
          sugeridoEmpateIpcArs: sugeridoIpcArs ?? null,
          rangoMercadoHoraArs: { min: marketMin, max: marketMax },
          estado,
        };
      };

      const mkt = serverBenchmarks?.marketHourlyRatesArs;
      const pilPresRange = mkt?.pilatesPresencial || { min: 10000, max: 20000 };
      const pilOnlRange = mkt?.pilatesOnline || { min: 11000, max: 22000 };
      const coachRange = mkt?.coachingOnline || { min: 22000, max: 40000 };
      const secRange = mkt?.secretariaRemota || { min: 8700, max: 15000 };

      const sr = payload.serviceRates;
      const servicios: ReturnType<typeof evalItem>[] = [];
      if (sr && sr.pilatesPresencialAmount > 0) {
        servicios.push(
          evalItem(
            'Pilates presencial',
            sr.pilatesPresencialAmount,
            sr.pilatesPresencialCurrency,
            sr.ratesUpdatedAt,
            pilPresRange.min,
            pilPresRange.max
          )
        );
      }
      if (sr && sr.pilatesOnlineAmount > 0) {
        servicios.push(
          evalItem(
            'Pilates online',
            sr.pilatesOnlineAmount,
            sr.pilatesOnlineCurrency,
            sr.ratesUpdatedAt,
            pilOnlRange.min,
            pilOnlRange.max
          )
        );
      }
      if (sr && sr.coachingOnlineAmount > 0) {
        servicios.push(
          evalItem(
            'Coaching online',
            sr.coachingOnlineAmount,
            sr.coachingOnlineCurrency,
            sr.ratesUpdatedAt,
            coachRange.min,
            coachRange.max
          )
        );
      }

      const planes = (Array.isArray(payload.servicePlans) ? payload.servicePlans : [])
        .slice(0, 16)
        .filter((pl) => pl.amount > 0)
        .map((pl) =>
          evalItem(
            pl.name,
            pl.amount,
            pl.currency,
            pl.rateUpdatedAt || sr?.ratesUpdatedAt || '',
            secRange.min,
            secRange.max,
            pl.hoursPerMonth
          )
        );

      const frecuenciaAumentoPesos =
        monthlyPct >= 5
          ? 'mensual (todos los meses)'
          : monthlyPct >= 2.8
          ? 'bimestral (cada 2 meses)'
          : monthlyPct >= 1.5
          ? 'trimestral (cada 3 meses)'
          : 'cuatrimestral (cada 3 a 4 meses)';

      return {
        ipcMensualPct: monthlyPct,
        ipcInteranualPct: interannualPct,
        frecuenciaAumentoPesos,
        frecuenciaAumentoMonedaExtranjera: 'cada 6 a 12 meses',
        servicios,
        planesSecretaria: planes,
      };
    })();
  }

  if (wantsMacroRefs) {
    summaryPayload.referenciasArgentinaActualizadas = serverBenchmarks;
  }

  if (wantsFitness) {
    summaryPayload.cuidadoPersonalYFitness = payload.fitnessSummary || null;
  }

  if (scopedMemories.length > 0) {
    summaryPayload.memoriasRelevantes = scopedMemories.map((m) => ({
      tema: m.topic,
      categoria: m.category,
      dato: m.content,
    }));
  }

  if (extracted.memoriesToUpsert.length > 0) {
    summaryPayload.memoriasNuevasDetectadas = extracted.memoriesToUpsert.map((m) => m.content);
  }

  if (extracted.actions.length > 0) {
    summaryPayload.actualizacionesEnCurso = extracted.actions.map((a) => ({
      tipo: a.actionType,
      resumen: a.summaryLabel || a.targetName || a.name || a.description || a.actionType,
      monto: a.amount ?? a.limitAmount ?? a.targetAmount ?? a.savedAmount ?? undefined,
      moneda: a.currency,
    }));
  }

  const summaryText = JSON.stringify(summaryPayload);

  const readableHistory =
    cleanHistory.length > 0
      ? cleanHistory
          .map((m) => `${m.rol === 'usuaria' ? 'Usuaria' : 'Clara'}: ${m.mensaje}`)
          .join('\n')
      : '(sin mensajes previos en esta conversación)';

  const modelContents = [
    'CONTEXTO RELEVANTE DE LA APP (JSON — ya filtrado para este tema; no inventes cifras ni menciones temas fuera del mensaje actual):',
    summaryText,
    '',
    'CONVERSACIÓN RECIENTE (mantené continuidad solo si viene al caso y respetá cualquier corrección):',
    readableHistory,
    '',
    'MENSAJE ACTUAL DE LA USUARIA (respondé ÚNICA y EXCLUSIVAMENTE a esto exacto que te pregunta o cuenta; prohibido agregar otros temas, recordatorios o consejos no pedidos):',
    cleanQuestion || 'Dame un resumen breve de este mes.',
  ].join('\n');

  const isPureSmallTalkOrLifeOnly =
    /^(?:hola+|holi+|holis|buenas|hey|che\s+clara|clara|buen\s+d[ií]a|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches|gracias|mil\s+gracias|muchas\s+gracias|chau|beso|besos|hasta\s+luego|nos\s+vemos|c[oó]mo\s+est[aá]s|c[oó]mo\s+and[aá]s|c[oó]mo\s+va|qu[eé]\s+tal|todo\s+bien|qu[eé]\s+cont[aá]s|qu[eé]\s+hac[eé]s|bien\s+(?:y\s+vos|gracias|por\s+suerte)|muy\s+bien|yo\s+bien|feliz\s+navidad|feliz\s+a[nñ]o(?:\s+nuevo)?|felices\s+fiestas|lindo\s+d[ií]a)[!.,?\s]*$/i.test(
      cleanQuestion
    ) ||
    (/^(?:hola+|holi+|holis|buenas|buen\s+d[ií]a|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches)\b/i.test(
      cleanQuestion
    ) &&
      cleanQuestion.length <= 64 &&
      !/\b(monotributo|arca|afip|dolar|dólar|euro|precio|tarifa|pilates|secretaria|gast|ingres|ahorr|meta|agenda|reuni|tarea|recorda|anota|agend|jubil|pag|factur|viaj|web|negocio|marca|automatiz|gym|correr|running|yoga|medit|peso|barriga|panza|cintura|abdomen|nutric|prote[ií]na|metabolismo|hormon|cortisol|entren|calor[ií]as|perimenop|premenop)\b/i.test(
        cleanQuestion
      )) ||
    (/\b(cansad|agotad|triste|angusti|miedo|ansiedad|pareja|familia|amigo|sueno|sueño|dormir|descanso|culpa|desmotiv|vida|sentirme|me\s+siento|content|feliz|alegre|emocionad|agradecid|lindo\s+dia|lindo\s+d[ií]a|te\s+extra[nñ])\b/i.test(
      cleanQuestion
    ) &&
      !/\b(monotributo|arca|afip|recategor|inflacion|inflación|indec|dolar|dólar|euro|alquil|venta|propiedad|depto|departamento|monoambiente|casa|inmobili|expensa|zona\s+norte|gran\s+buenos\s+aires|gba|san\s+isidro|vicente\s+lopez|vicente\s+lópez|tigre|san\s+martin|san\s+martín|olivos|martinez|martínez|precio|tarifa|valor\s+hora|pilates|secretaria|asincr[oó]nic|plan(?:es)?|cobrar|aumento|aumentar|cada\s+cu[aá]nto|frecuencia|impuesto|iibb|sueldo|comercio|jubil|retiro|puam|aportes|moratoria|historia\s+laboral|anses|inversion|plazo\s+fijo|fci|negocio|pyme|punto\s+de\s+equilibrio|costos?\s+fijos|flujo\s+de\s+caja|capital\s+de\s+trabajo|margen\s+de\s+contribuci[oó]n|proveedores|sop\b|kpi|digital|membres[ií]a|suscripci[oó]n|hotmart|tiendup|stripe|paypal|kajabi|mercado\s+pago|frasquito|frasco|cliente|mercado|internet|ley|vigente|marketing|embudo|funnel|instagram|redes|contenido|reel|tiktok|community|comunity|calendario\s+editorial|engagement|guardados|compartidos|historias|seo|meta\s*ads|google\s*ads|tiktok\s*ads|ads|publicidad|pauta|copy|newsletter|email\s*marketing|lead|conversi[oó]n|posicionamiento|marca\s+personal|marcas|lanzamiento|roas|cac|ltv|ctr|cpc|cpl|cpa|mer\b|retargeting|landing|vender|escalar|mvp|onboarding|automatizaci[oó]n|automatiz|escalable|validaci[oó]n|arquitectura\s+de\s+oferta|escalera\s+de\s+valor|p[aá]gina\s+web|sitio\s+web|web\b|webs\b|tienda\s+online|ecommerce|checkout|ux\b|cro\b|crm\b|webhook|manychat|zapier|make|n8n|audiencia|p[uú]blico|objetivo|whatsapp|coaching\s+ontol|ontol[oó]g|quiebre|juicio|afirmaci[oó]n|declaraci[oó]n|observador|creencia\s+limitante|actos?\s+ling[uü][ií]sticos|gym|gimnasio|correr|running|trotar|yoga|meditar|meditaci[oó]n|respiraci[oó]n|bajar\s+de\s+peso|peso|barriga|panza|abdomen|cintura|grasa\s+abdominal|nutrici[oó]n|alimentaci[oó]n|prote[ií]na|d[eé]ficit\s+cal[oó]rico|calor[ií]as|metabolismo|hormon|perimenopausia|premenopausia|cortisol|entrenamiento|entrenar|fuerza|sentadilla|gl[uú]teos|m[uú]sculo|retenci[oó]n\s+de\s+agua)\b/i.test(
        cleanQuestion
      ));

  const asksWebGroundedInfo =
    /\b(monotributo|arca|afip|recategor|categor[ií]a\w*\s+(?:menor|a\b|b\b|c\b|d\b|e\b|f\b|g\b|h\b|i\b|j\b|k\b)|tope\w*\s+monotributo|inflaci[oó]n|indec|ipc|icl|canasta\s+b[aá]sica|cbt|cba|d[oó]lar|mep|blue|ccl|tarjeta|brecha|euro|cotizaci[oó]n|comercio|paritaria|smvm|salario\s+m[ií]nimo|alquil\w*|inmobili\w*|propiedad\w*|depto\w*|departamento\w*|monoambiente\w*|dos\s+ambientes|2\s*amb|3\s*amb|metro\s+cuadrado|m2|m²|expensa\w*|cauci[oó]n|gran\s+buenos\s+aires|gba|zona\s+norte|zona\s+sur|zona\s+oeste|vicente\s+l[oó]pez|olivos|mart[ií]nez|san\s+isidro|beccar|tigre|nordelta|san\s+fernando|san\s+mart[ií]n|ballester|palermo|belgrano|caballito|caba|zonaprop|argenprop|mercado\s+libre\s+inmuebles|venta\s+de\s+(?:casas?|deptos?|departamentos?|propiedades?|monoambientes?)|valores?\s+de\s+(?:alquiler|venta|mercado|referencia)|ley|decreto|bolet[ií]n|oficial|moratoria|puam|jubil|anses|prepaga|obra\s+social|tarifa\s+(?:de\s+)?(?:luz|gas|agua|internet|subte|bondi|colectivo|tren)|tasa\s+(?:de\s+)?(?:plazo\s+fijo|fci|bna|bcra|caucion|cauci[oó]n|lecap|bono|on\b)|cedear|noticia|actualidad|internet|busc[aá]|buscar|vigente|actualizad[oa]|hoy\s+en\s+argentina|cu[aá]nto\s+(?:est[aá]|sale|cuesta|vale|se\s+paga)|reforma|comisi[oó]n|hotmart|tiendup|stripe|paypal|kajabi|mercado\s+pago\s+comisi|feriado\s+\d{4}|manychat|zapier|make|n8n|brevo|mailerlite|convertkit|flodesk|shopify|tiendanube|wordpress|webflow|framer|vercel)\b/i.test(
      cleanQuestion
    );

  const needsLiveSearch =
    !isPureSmallTalkOrLifeOnly && extracted.actions.length === 0 && asksWebGroundedInfo;
  const now = Date.now();
  const attempts: { model: string; useSearch: boolean; thinkingLevel: ThinkingLevel; timeoutMs: number }[] = [];

  if (needsLiveSearch && now > searchQuotaBlockedUntil && now > hydrogenCooldownUntil) {
    attempts.push({
      model: 'gemini-4-hydrogen',
      useSearch: true,
      thinkingLevel: ThinkingLevel.LOW,
      timeoutMs: 14500,
    });
  }
  if (now > hydrogenCooldownUntil) {
    attempts.push({
      model: 'gemini-4-hydrogen',
      useSearch: false,
      thinkingLevel: isPureSmallTalkOrLifeOnly ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
      timeoutMs: isPureSmallTalkOrLifeOnly ? 7000 : 11000,
    });
  }
  attempts.push({
    model: 'gemini-3.5-flash-lite',
    useSearch: false,
    thinkingLevel: isPureSmallTalkOrLifeOnly ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
    timeoutMs: isPureSmallTalkOrLifeOnly ? 6000 : 8500,
  });

  let lastErr: unknown = null;

  for (const attempt of attempts) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: attempt.model,
          contents: modelContents,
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

      const finalExtracted = likelyNeedsPreExtraction
        ? extracted
        : await Promise.race([
            extractorPromise,
            new Promise<{ memoriesToUpsert: ClaraMemoryDraft[]; actions: ClaraDataAction[] }>((resolve) =>
              setTimeout(() => resolve({ memoriesToUpsert: [], actions: [] }), 3500)
            ),
          ]);

      return {
        ok: true,
        reply: text,
        sources: sources.length > 0 ? sources : undefined,
        memoriesToUpsert:
          finalExtracted.memoriesToUpsert.length > 0 ? finalExtracted.memoriesToUpsert : undefined,
        actions: finalExtracted.actions.length > 0 ? finalExtracted.actions : undefined,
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

const CLARA_TTS_VOICE = 'Zephyr' as const;
const CLARA_TTS_STYLE =
  'Always use the exact same voice: a fresh, youthful, bright, warm, fluid Rioplatense Argentine Spanish young woman speaking naturally with a consistent friendly tone, light pace, and clear pronunciation like a close friend. Never switch tone, age, or speaker.';

export async function synthesizeClaraSpeech(
  rawText: string
): Promise<{ ok: true; audioBase64: string; mimeType: 'audio/wav'; voice: string } | { ok: false; status: number; error: string }> {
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
  let lastErr: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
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
                    style: CLARA_TTS_STYLE,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: CLARA_TTS_VOICE },
              },
            },
          },
        }),
        14000,
        'gemini-3.8-flash-lite-tts'
      );

      const audioPart = response.candidates?.[0]?.content?.parts?.find(
        (p) => typeof p?.inlineData?.data === 'string' && p.inlineData.data.length > 0
      );
      const base64Audio = audioPart?.inlineData?.data;
      if (base64Audio) {
        const rawMime = (audioPart?.inlineData?.mimeType || 'audio/wav').toLowerCase();
        if (rawMime.includes('pcm') || rawMime.includes('l16')) {
          const rateMatch = rawMime.match(/rate=(\d+)/);
          const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
          const pcm = Buffer.from(base64Audio, 'base64');
          const header = Buffer.alloc(44);
          header.write('RIFF', 0);
          header.writeUInt32LE(36 + pcm.length, 4);
          header.write('WAVE', 8);
          header.write('fmt ', 12);
          header.writeUInt32LE(16, 16);
          header.writeUInt16LE(1, 20);
          header.writeUInt16LE(1, 22);
          header.writeUInt32LE(sampleRate, 24);
          header.writeUInt32LE(sampleRate * 2, 28);
          header.writeUInt16LE(2, 32);
          header.writeUInt16LE(16, 34);
          header.write('data', 36);
          header.writeUInt32LE(pcm.length, 40);
          const wavBase64 = Buffer.concat([header, pcm]).toString('base64');
          return {
            ok: true,
            audioBase64: wavBase64,
            mimeType: 'audio/wav',
            voice: CLARA_TTS_VOICE,
          };
        }
        return {
          ok: true,
          audioBase64: base64Audio,
          mimeType: 'audio/wav',
          voice: CLARA_TTS_VOICE,
        };
      }
    } catch (err) {
      lastErr = err;
      const status = getErrStatus(err);
      console.warn(`Clara TTS attempt ${attempt + 1} failed:`, status || (err instanceof Error ? err.message : err));
      if (status && status >= 400 && status < 500 && status !== 429) {
        break;
      }
    }
  }

  console.error('Clara TTS failed:', lastErr);
  return { ok: false, status: 502, error: 'No se pudo reproducir la voz de Clara en este momento.' };
}
