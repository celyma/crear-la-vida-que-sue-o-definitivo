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
