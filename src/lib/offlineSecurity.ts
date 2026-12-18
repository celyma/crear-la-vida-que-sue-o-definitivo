// Offline PBKDF2 PIN verifier & cached metadata so the app unlocks and runs seamlessly without internet.
import { AUTHORIZED_EMAIL_HASH, sha256NormalizedEmail } from './firebase.ts';

const OFFLINE_PIN_KEY = 'cely_offline_pin_v1';
const OFFLINE_SEC_META_KEY = 'cely_offline_sec_meta_v1';
const OFFLINE_SETTINGS_KEY = 'cely_offline_settings_v1';
const AUTO_LOCK_POLICY_KEY = 'cely_auto_lock_policy_v1';
const PRIVACY_VEIL_KEY = 'cely_privacy_veil_v1';

export type AutoLockPolicy = 'immediate' | '2m' | '5m' | '15m' | 'manual';

export function readAutoLockPolicy(): AutoLockPolicy {
  try {
    const raw =
      typeof window !== 'undefined' ? window.localStorage.getItem(AUTO_LOCK_POLICY_KEY) : null;
    if (raw === 'immediate' || raw === '2m' || raw === '5m' || raw === '15m' || raw === 'manual') {
      return raw;
    }
  } catch {
    // Ignore storage issues
  }
  return '5m';
}

export function writeAutoLockPolicy(policy: AutoLockPolicy): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(AUTO_LOCK_POLICY_KEY, policy);
    }
  } catch {
    // Ignore storage issues
  }
}

export function getAutoLockTimeoutMs(policy: AutoLockPolicy): number | null {
  switch (policy) {
    case 'immediate':
      return 15 * 1000;
    case '2m':
      return 2 * 60 * 1000;
    case '5m':
      return 5 * 60 * 1000;
    case '15m':
      return 15 * 60 * 1000;
    case 'manual':
      return null;
  }
}

export function readPrivacyVeilEnabled(): boolean {
  try {
    if (typeof window === 'undefined') return true;
    const raw = window.localStorage.getItem(PRIVACY_VEIL_KEY);
    return raw !== '0';
  } catch {
    return true;
  }
}

export function writePrivacyVeilEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(PRIVACY_VEIL_KEY, enabled ? '1' : '0');
    }
  } catch {
    // Ignore storage issues
  }
}

export function clearAllPrivateClientStorage(uid?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove = [
      OFFLINE_SETTINGS_KEY,
      'cely_offline_service_rates_v1',
      'cely_offline_service_plans_v1',
      'cely_rates_cache_v1',
      'cely_ar_benchmarks_v1',
      'cely_quick_sec_dismissed_v1',
    ];
    if (uid) {
      keysToRemove.push(`cely_calendar_events_v1_${uid}`);
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

interface StoredOfflinePin {
  uid: string;
  saltHex: string;
  hashHex: string;
  updatedAt: string;
  cloudPinUpdatedAt?: string;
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

export async function saveOfflinePinVerifier(
  uid: string,
  pin: string,
  cloudPinUpdatedAt?: string
): Promise<void> {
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
      cloudPinUpdatedAt: cloudPinUpdatedAt || undefined,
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
  pin: string,
  expectedCloudPinUpdatedAt?: string
): Promise<'valid' | 'invalid' | 'missing' | 'stale'> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return 'missing';
  try {
    const raw = localStorage.getItem(OFFLINE_PIN_KEY);
    if (!raw) return 'missing';
    const parsed = JSON.parse(raw) as Partial<StoredOfflinePin>;
    if (!parsed || parsed.uid !== uid || !parsed.saltHex || !parsed.hashHex) {
      return 'missing';
    }
    if (
      expectedCloudPinUpdatedAt &&
      parsed.cloudPinUpdatedAt &&
      parsed.cloudPinUpdatedAt !== expectedCloudPinUpdatedAt
    ) {
      return 'stale';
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
  emailHash: string;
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

export function getEnrolledBiometricInfo(): { uid: string; isAuthorizedOwner: boolean } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(BIOMETRIC_CRED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBiometricCred> & { email?: string };
    if (!parsed?.credentialIdB64 || !parsed?.uid) return null;
    if (parsed.emailHash) {
      return {
        uid: parsed.uid,
        isAuthorizedOwner: parsed.emailHash === AUTHORIZED_EMAIL_HASH,
      };
    }
    // Migrate or invalidate legacy record that lacked emailHash
    return null;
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
    const emailHash = await sha256NormalizedEmail(email);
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
          name: 'Titular privada',
          displayName: 'Titular privada',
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
      emailHash,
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
