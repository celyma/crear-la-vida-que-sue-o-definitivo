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
  goals: {
    name: string;
    currency: string;
    savedAmount: number;
    targetAmount: number;
    remaining: number;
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

export async function generateMonthlyAssistantAdvice(
  payload: AssistantSummaryPayload
): Promise<{ ok: true; reply: string } | { ok: false; status: number; error: string }> {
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

  const cleanQuestion = typeof payload.question === 'string' ? payload.question.trim().slice(0, 500) : '';
  const cleanHistory = Array.isArray(payload.history)
    ? payload.history
        .filter(
          (m) =>
            m &&
            (m.sender === 'user' || m.sender === 'assistant') &&
            typeof m.text === 'string' &&
            m.text.trim().length > 0
        )
        .slice(-6)
        .map((m) => ({
          rol: m.sender === 'user' ? 'usuaria' : 'contadora',
          mensaje: m.text.trim().slice(0, 450),
        }))
    : [];

  const systemInstruction = [
    'Eres la contadora pública argentina experta, secretaria contable y asesora financiera personal de la usuaria.',
    'Hablas en español rioplatense cálido, claro, cercano y sin tecnicismos innecesarios.',
    'Perfil de tu clienta: es Monotributista en la categoría menor (Categoría A, ARCA / ex AFIP) en Argentina.',
    'Sus fuentes de ingresos son: Profesora de Pilates (a veces facturando a estudios de Pilates y otras de forma freelance/independiente), Secretaria virtual, Membresías web y Productos digitales.',
    'También maneja metas de ahorro (viajar, jubilarme, mudarme sola, etc.) y frasquitos de ahorro en Mercado Pago donde va agregando de a poco si el saldo mensual lo permite.',
    'Asesórala sobre todo lo que te pregunte: cierre mensual de ingresos/gastos, cuánto puede ahorrar en sus metas o frasquitos, organización de facturas mensuales, emisión de Factura C (local) o Factura E (exportación de servicios/digitales si cobra del exterior), control del acumulado de últimos 12 meses para mantenerse en Categoría A, vencimiento mensual del Monotributo y recategorizaciones semestrales.',
    'Cuando hables de topes vigentes en pesos del Monotributo ARCA, usa sus montos facturados reales incluidos en el contexto y aclara con criterio profesional que siempre conviene chequear la escala actualizada vigente en el portal de ARCA al recategorizar, sin inventar escalas inciertas.',
    'Responde de forma ordenada, práctica y concisa (ideal para leer rápido en un chat: máximo 1 párrafo breve + 3 o 4 viñetas concretas, o respuesta directa a su duda).',
    'No inventes cifras fuera de los datos reales recibidos y nunca menciones correos electrónicos ni detalles técnicos.',
  ].join(' ');

  const summaryText = JSON.stringify({
    mesActivo: payload.periodLabel,
    monedas: payload.currencies.slice(0, 3),
    metasYFrasquitos: payload.goals.slice(0, 12),
    facturacionYMonotributo: payload.invoicing || null,
    historialReciente: cleanHistory,
    consultaActual:
      cleanQuestion ||
      'Dame un diagnóstico contable y financiero de mi mes, cómo vengo con mi Monotributo Categoría A y cuánto puedo poner en cada meta o frasquito.',
  });

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: summaryText,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const text = (response.text || '').trim();
    if (!text) {
      return {
        ok: false,
        status: 502,
        error: 'El asistente no devolvió una respuesta en este momento. Inténtalo de nuevo.',
      };
    }
    return { ok: true, reply: text };
  } catch (err) {
    console.error('Gemini assistant error:', err);
    return {
      ok: false,
      status: 502,
      error:
        'No pudimos conectar con el asistente inteligente en este momento. Verifica tu clave o conexión e inténtalo de nuevo.',
    };
  }
}
