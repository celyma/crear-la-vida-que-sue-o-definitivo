// Offline PBKDF2 PIN verifier & cached metadata so the app unlocks and runs seamlessly without internet.

const OFFLINE_PIN_KEY = 'cely_offline_pin_v1';
const OFFLINE_SEC_META_KEY = 'cely_offline_sec_meta_v1';
const OFFLINE_SETTINGS_KEY = 'cely_offline_settings_v1';

interface StoredOfflinePin {
  uid: string;
  saltHex: string;
  hashHex: string;
  updatedAt: string;
}

export interface CachedSecurityMeta {
  uid: string;
  pinEnabled: boolean;
  pinUpdatedAt: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function derivePbkdf2Hex(pin: string, salt: Uint8Array): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const saltBuf = new Uint8Array(salt).buffer;
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuf,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function saveOfflinePinVerifier(uid: string, pin: string): Promise<void> {
  if (typeof window === 'undefined' || !window.crypto?.subtle || !/^\d{4,8}$/.test(pin)) return;
  try {
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const hashHex = await derivePbkdf2Hex(pin, salt);
    const payload: StoredOfflinePin = {
      uid,
      saltHex: bytesToHex(salt),
      hashHex,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(OFFLINE_PIN_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

export function clearOfflinePinVerifier(): void {
  try {
    localStorage.removeItem(OFFLINE_PIN_KEY);
  } catch {
    // Ignore
  }
}

export async function verifyOfflinePin(
  uid: string,
  pin: string
): Promise<'valid' | 'invalid' | 'missing'> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return 'missing';
  try {
    const raw = localStorage.getItem(OFFLINE_PIN_KEY);
    if (!raw) return 'missing';
    const parsed = JSON.parse(raw) as Partial<StoredOfflinePin>;
    if (!parsed || parsed.uid !== uid || !parsed.saltHex || !parsed.hashHex) {
      return 'missing';
    }
    const salt = hexToBytes(parsed.saltHex);
    const derived = await derivePbkdf2Hex(pin, salt);
    if (derived.length !== parsed.hashHex.length) return 'invalid';
    let diff = 0;
    for (let i = 0; i < derived.length; i++) {
      diff |= derived.charCodeAt(i) ^ parsed.hashHex.charCodeAt(i);
    }
    return diff === 0 ? 'valid' : 'invalid';
  } catch {
    return 'missing';
  }
}

export function writeCachedSecurityMeta(meta: CachedSecurityMeta): void {
  try {
    localStorage.setItem(OFFLINE_SEC_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore
  }
}

export function readCachedSecurityMeta(uid: string): CachedSecurityMeta | null {
  try {
    const raw = localStorage.getItem(OFFLINE_SEC_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedSecurityMeta>;
    if (parsed && parsed.uid === uid && typeof parsed.pinEnabled === 'boolean') {
      return {
        uid: parsed.uid,
        pinEnabled: parsed.pinEnabled,
        pinUpdatedAt: parsed.pinUpdatedAt || '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

const OFFLINE_SERVICE_RATES_KEY = 'cely_offline_service_rates_v1';
const OFFLINE_SERVICE_PLANS_KEY = 'cely_offline_service_plans_v1';

export function writeCachedSettings<T>(uid: string, settings: T): void {
  try {
    localStorage.setItem(OFFLINE_SETTINGS_KEY, JSON.stringify({ uid, settings }));
  } catch {
    // Ignore
  }
}

export function readCachedSettings<T>(uid: string): T | null {
  try {
    const raw = localStorage.getItem(OFFLINE_SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uid?: string; settings?: T };
    if (parsed && parsed.uid === uid && parsed.settings) {
      return parsed.settings;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeCachedServiceRates<T>(uid: string, serviceRates: T): void {
  try {
    localStorage.setItem(OFFLINE_SERVICE_RATES_KEY, JSON.stringify({ uid, serviceRates }));
  } catch {
    // Ignore
  }
}

export function readCachedServiceRates<T>(uid: string): T | null {
  try {
    const raw = localStorage.getItem(OFFLINE_SERVICE_RATES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uid?: string; serviceRates?: T };
    if (parsed && parsed.uid === uid && parsed.serviceRates) {
      return parsed.serviceRates;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeCachedServicePlans<T>(uid: string, servicePlans: T[]): void {
  try {
    localStorage.setItem(OFFLINE_SERVICE_PLANS_KEY, JSON.stringify({ uid, servicePlans }));
  } catch {
    // Ignore
  }
}

export function readCachedServicePlans<T>(uid: string): T[] {
  try {
    const raw = localStorage.getItem(OFFLINE_SERVICE_PLANS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { uid?: string; servicePlans?: T[] };
    if (parsed && parsed.uid === uid && Array.isArray(parsed.servicePlans)) {
      return parsed.servicePlans;
    }
    return [];
  } catch {
    return [];
  }
}

const BIOMETRIC_CRED_KEY = 'cely_biometric_cred_v1';

interface StoredBiometricCred {
  uid: string;
  email: string;
  credentialIdB64: string;
  enrolledAt: string;
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const padLen = (4 - (b64url.length % 4)) % 4;
  const base64 = (b64url + '='.repeat(padLen)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export async function isBiometricPlatformSupported(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !window.isSecureContext
  ) {
    return false;
  }
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function getEnrolledBiometricInfo(): { uid: string; email: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(BIOMETRIC_CRED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBiometricCred>;
    if (!parsed?.credentialIdB64 || !parsed?.uid || !parsed?.email) return null;
    return { uid: parsed.uid, email: parsed.email };
  } catch {
    return null;
  }
}

export function hasBiometricEnrolled(uid?: string | null): boolean {
  const info = getEnrolledBiometricInfo();
  if (!info) return false;
  if (uid && info.uid !== uid) return false;
  return true;
}

export function clearBiometricEnrollment(): void {
  try {
    localStorage.removeItem(BIOMETRIC_CRED_KEY);
  } catch {
    // Ignore
  }
}

export async function enrollDeviceBiometric(
  uid: string,
  email: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supported = await isBiometricPlatformSupported();
  if (!supported) {
    return {
      ok: false,
      error: 'Este navegador o dispositivo no tiene lector biométrico (huella / Face ID) habilitado.',
    };
  }

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userIdBytes = new TextEncoder().encode(uid.slice(0, 48));

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'Creando la vida que sueño',
          id: window.location.hostname,
        },
        user: {
          id: userIdBytes,
          name: email,
          displayName: 'Cely (Titular)',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 45000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { ok: false, error: 'No se completó el registro biométrico.' };
    }

    const record: StoredBiometricCred = {
      uid,
      email,
      credentialIdB64: bufferToBase64Url(credential.rawId),
      enrolledAt: new Date().toISOString(),
    };
    localStorage.setItem(BIOMETRIC_CRED_KEY, JSON.stringify(record));
    return { ok: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return {
        ok: false,
        error:
          'Permiso cancelado o restringido en esta vista previa. Funciona al abrir la app instalada o en tu dominio de Vercel.',
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo registrar la huella / Face ID.',
    };
  }
}

export async function verifyDeviceBiometric(
  uid: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (typeof window === 'undefined' || typeof window.PublicKeyCredential === 'undefined') {
    return { ok: false, error: 'Biometría no disponible en este navegador.' };
  }
  try {
    const raw = localStorage.getItem(BIOMETRIC_CRED_KEY);
    if (!raw) {
      return { ok: false, error: 'Todavía no activaste tu huella en este dispositivo.' };
    }
    const parsed = JSON.parse(raw) as Partial<StoredBiometricCred>;
    if (!parsed?.credentialIdB64 || parsed.uid !== uid) {
      return { ok: false, error: 'Huella no registrada para esta cuenta.' };
    }

    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const credId = base64UrlToUint8Array(parsed.credentialIdB64);

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: window.location.hostname,
        allowCredentials: [
          {
            type: 'public-key',
            id: credId.buffer as ArrayBuffer,
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 45000,
      },
    });

    if (!assertion) {
      return { ok: false, error: 'No se pudo verificar la huella.' };
    }
    return { ok: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return {
        ok: false,
        error:
          'Verificación biométrica cancelada o bloqueada en vista previa. Ingresá con tu PIN o Gmail.',
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo verificar tu huella.',
    };
  }
}
