import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type User } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const AUTHORIZED_EMAIL_HASH =
  'ef5eaff8afe92af634dff38eef8df808b0fae82fa0fc1e6a7619ecdb5ca90d0f';

function fallbackSha256Hex(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;
  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;
  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  let padded = ascii + '\x80';
  while ((padded.length % 64) - 56) padded += '\x00';
  for (let i = 0; i < padded.length; i++) {
    const j = padded.charCodeAt(i);
    if (j >> 8) return '';
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash[7] = hash[6];
      hash[6] = hash[5];
      hash[5] = hash[4];
      hash[4] = (hash[3] + temp1) | 0;
      hash[3] = hash[2];
      hash[2] = hash[1];
      hash[1] = hash[0];
      hash[0] = (temp1 + temp2) | 0;
    }
    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function sha256NormalizedEmail(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return '';
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const digest = await window.crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(normalized)
      );
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below
    }
  }
  return fallbackSha256Hex(normalized);
}

export async function isAuthorizedOwnerEmail(email: string | null | undefined): Promise<boolean> {
  if (!email) return false;
  const hash = await sha256NormalizedEmail(email);
  return hash === AUTHORIZED_EMAIL_HASH;
}

export async function isAuthorizedOwnerUser(user: User | null | undefined): Promise<boolean> {
  if (!user || !user.emailVerified || !user.email) return false;
  return isAuthorizedOwnerEmail(user.email);
}

export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/tasks',
] as const;

const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-ccdc4c6d-1bda-4c31-b579-5752c390921a';

const app = initializeApp(firebaseConfig);

function isAppleSafariBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iP(hone|ad|od)/i.test(ua)) return true;
  // iPadOS 13+ reports Macintosh with touch points
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;
  // macOS Safari (exclude Chrome/Edge/Firefox/Opera/CriOS/FxiOS)
  return /Safari/i.test(ua) && !/(Chrome|Chromium|Edg|OPR|Firefox|CriOS|FxiOS|EdgiOS)/i.test(ua);
}

function createResilientFirestore(): Firestore {
  // Safari (iOS, iPadOS, and macOS) can stall multi-tab BroadcastChannel/IDB leases after backgrounding or offline use.
  // Single-tab persistence with forceOwnership is far more reliable offline across all Safari versions.
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: isAppleSafariBrowser()
            ? persistentSingleTabManager({ forceOwnership: true })
            : persistentMultipleTabManager(),
        }),
      },
      firestoreDatabaseId
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          localCache: persistentLocalCache({
            tabManager: persistentSingleTabManager({ forceOwnership: true }),
          }),
        },
        firestoreDatabaseId
      );
    } catch {
      return getFirestore(app, firestoreDatabaseId);
    }
  }
}

export const db = createResilientFirestore();
export const auth = getAuth(app);
// Plain Google Sign-In provider (no sensitive scopes) so Gmail login is never blocked by Calendar consent rules.
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({
  prompt: 'select_account',
});

// Separate provider used strictly when the user explicitly clicks "Conectar Google Calendar".
export const googleCalendarProvider = new GoogleAuthProvider();
for (const scope of CALENDAR_SCOPES) {
  googleCalendarProvider.addScope(scope);
}
googleCalendarProvider.setCustomParameters({
  prompt: 'select_account',
});

export const googleProvider = googleAuthProvider;

export function formatGoogleAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');

  switch (code) {
    case 'auth/popup-blocked':
      return 'Tu navegador bloqueó la ventana de Gmail. Permití las ventanas emergentes para esta app y tocá «Entrar con Gmail» de nuevo.';
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de Gmail antes de completar el ingreso. Tocá «Entrar con Gmail» para volver a intentarlo.';
    case 'auth/cancelled-popup-request':
      return 'Ya hay una ventana de Gmail abierta. Completá el ingreso allí o tocá de nuevo.';
    case 'auth/unauthorized-domain':
      return 'Este enlace todavía no está autorizado para iniciar sesión con Gmail. Abrí la app desde el enlace oficial o agregá este dominio en Firebase Console → Authentication → Authorized domains.';
    case 'auth/network-request-failed':
      return 'No hay conexión suficiente para hablar con Gmail. Revisá tu señal o, si ya entraste antes en este dispositivo, desbloqueá offline con tu PIN o Huella.';
    case 'auth/web-storage-unsupported':
    case 'auth/operation-not-supported-in-this-environment':
      return 'Este navegador bloquea las ventanas o el almacenamiento de Gmail. Abrí la app en Chrome o Safari normal (sin modo incógnito estricto).';
    case 'auth/operation-not-allowed':
      return 'El acceso con Google no está habilitado en Firebase Console (Authentication → Sign-in method → Google).';
    case 'auth/user-disabled':
      return 'Esta cuenta fue deshabilitada. Revisá tu cuenta de Google.';
    case 'auth/internal-error':
      return 'Google no pudo completar el ingreso en este momento. Verificá tu conexión e intentá nuevamente en unos segundos.';
    default:
      if (/unauthorized-domain/i.test(msg)) {
        return 'Este enlace todavía no está autorizado para iniciar sesión con Gmail. Abrí la app desde el enlace oficial o agregá este dominio en Firebase Console → Authentication → Authorized domains.';
      }
      if (/popup-blocked/i.test(msg)) {
        return 'Tu navegador bloqueó la ventana de Gmail. Permití las ventanas emergentes para esta app y probá de nuevo.';
      }
      if (/network-request-failed|offline/i.test(msg)) {
        return 'No se pudo conectar con Gmail. Revisá tu internet o entrá offline con tu PIN o Huella si tenés la sesión guardada.';
      }
      if (/access_denied|403/i.test(msg)) {
        return 'Google bloqueó el permiso de Calendar/Tareas. Si estás usando tu app privada, agregá tu Gmail en Google Cloud Console → Pantalla de consentimiento de OAuth → Usuarios de prueba (Test users), o en la pantalla de aviso tocá «Configuración avanzada» → «Ir a … (no seguro)» → «Continuar».';
      }
      return msg || 'No se pudo completar el inicio de sesión con Gmail.';
  }
}

// Strictly in-memory OAuth access token (never persisted to localStorage/sessionStorage)
let inMemoryGoogleAccessToken: string | null = null;
let inMemoryGoogleAccessTokenExpiresAt = 0;

export function setInMemoryGoogleAccessToken(token: string | null, expiresInSeconds = 3300): void {
  if (!token) {
    inMemoryGoogleAccessToken = null;
    inMemoryGoogleAccessTokenExpiresAt = 0;
    return;
  }
  inMemoryGoogleAccessToken = token;
  inMemoryGoogleAccessTokenExpiresAt = Date.now() + expiresInSeconds * 1000;
}

export function getInMemoryGoogleAccessToken(): string | null {
  if (!inMemoryGoogleAccessToken) return null;
  if (inMemoryGoogleAccessTokenExpiresAt > 0 && Date.now() >= inMemoryGoogleAccessTokenExpiresAt) {
    inMemoryGoogleAccessToken = null;
    inMemoryGoogleAccessTokenExpiresAt = 0;
    return null;
  }
  return inMemoryGoogleAccessToken;
}

export function clearInMemoryGoogleAccessToken(): void {
  inMemoryGoogleAccessToken = null;
  inMemoryGoogleAccessTokenExpiresAt = 0;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('No se pudo conectar con Firestore. Revisa tu conexión o configuración.');
    }
  }
}

void testConnection();
