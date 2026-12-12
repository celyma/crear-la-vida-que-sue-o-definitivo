import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const AUTHORIZED_EMAIL = 'celymadu@gmail.com';

export const CALENDAR_SCOPES = ['https://www.googleapis.com/auth/calendar.readonly'] as const;

const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-ccdc4c6d-1bda-4c31-b579-5752c390921a';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  },
  firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
for (const scope of CALENDAR_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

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
