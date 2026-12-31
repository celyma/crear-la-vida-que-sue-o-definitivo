import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  onSnapshotsInSync,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AlertState,
  AlertStateStatus,
  AutomationCadence,
  AutomationRule,
  AutomationRuleKind,
  AutomationStreamType,
  Budget,
  ClaraMemory,
  ClaraMemoryCategory,
  ClaraMessage,
  ClaraMessageChannel,
  CurrencyCode,
  Goal,
  GoalContribution,
  GoalIllustrationKey,
  Invoice,
  InvoiceVoucherType,
  PaymentReminder,
  PilatesWorkMode,
  ServicePlanRate,
  ServicePlanType,
  Transaction,
  TransactionType,
  UserSecurity,
  UserServiceRates,
  UserSettings,
  AgendaCategory,
  AgendaItem,
  AgendaItemKind,
  AgendaPriority,
  AgendaRecurrence,
  AgendaSource,
  AgendaSyncState,
  FitnessActivityType,
  FitnessCheckin,
  FitnessEnergyLevel,
  FitnessIntensity,
  FitnessMood,
  FitnessProfile,
  FitnessSleepQuality,
  FitnessWorkout,
  ProjectionGoal,
  ProjectionIconKey,
  ProjectionTemplateType,
} from '../types.ts';
import { deleteInvoiceFileBlob, saveInvoiceFileBlob } from './invoiceFileStore.ts';
import { roundMoney } from './currency.ts';
import { db, handleFirestoreError, isAuthorizedOwnerUser, OperationType } from './firebase.ts';

function assertSafeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '');
  return `${prefix}_${rand}`.slice(0, 64);
}

function clampStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function isOfflineFirestoreError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return msg.includes('offline') || msg.includes('unavailable') || msg.includes('failed to get document');
}

type PendingWriteListener = () => void;
type AsyncWriteErrorListener = (message: string) => void;

let onWriteQueuedLocally: PendingWriteListener | null = null;
let onAsyncWriteError: AsyncWriteErrorListener | null = null;

export function setFirestoreWriteListeners(listeners: {
  onQueuedLocally?: PendingWriteListener | null;
  onAsyncError?: AsyncWriteErrorListener | null;
}): void {
  onWriteQueuedLocally = listeners.onQueuedLocally ?? null;
  onAsyncWriteError = listeners.onAsyncError ?? null;
}

async function settleFirestoreWrite<T>(
  writePromise: Promise<T>,
  opType: OperationType,
  path: string,
  fallbackResult?: T
): Promise<T> {
  const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
  const raceMs = isOfflineNow ? 80 : 1200;

  let settled = false;
  let timedOut = false;

  const trackedWrite = writePromise.then(
    (res) => {
      settled = true;
      return res;
    },
    (err) => {
      settled = true;
      if (isOfflineFirestoreError(err)) {
        onWriteQueuedLocally?.();
        return fallbackResult as T;
      }
      if (timedOut) {
        try {
          handleFirestoreError(err, opType, path);
        } catch (mapped) {
          onAsyncWriteError?.(
            mapped instanceof Error ? mapped.message : 'Error al sincronizar cambios con la nube.'
          );
        }
        return fallbackResult as T;
      }
      handleFirestoreError(err, opType, path);
    }
  );

  if (isOfflineNow) {
    onWriteQueuedLocally?.();
  }

  return Promise.race([
    trackedWrite,
    new Promise<T>((resolve) => {
      setTimeout(() => {
        if (!settled) {
          timedOut = true;
          onWriteQueuedLocally?.();
        }
        resolve(fallbackResult as T);
      }, raceMs);
    }),
  ]);
}

async function safeGetDoc(ref: ReturnType<typeof doc>) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return getDocFromCache(ref);
  }
  return Promise.race([
    getDoc(ref),
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('offline-timeout')), 1200);
    }),
  ]).catch(() => getDocFromCache(ref));
}

export async function ensureOwnerBootstrap(user: User): Promise<void> {
  const authorized = await isAuthorizedOwnerUser(user);
  if (!user.uid || !authorized || !user.email) {
    throw new Error('Acceso privado no autorizado.');
  }

  const normalizedEmail = user.email.trim().toLowerCase();
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const settingsPath = `users/${user.uid}/private/settings`;
  const settingsRef = doc(db, 'users', user.uid, 'private', 'settings');
  const securityPath = `users/${user.uid}/private/security`;
  const securityRef = doc(db, 'users', user.uid, 'private', 'security');
  const serviceRatesPath = `users/${user.uid}/private/serviceRates`;
  const serviceRatesRef = doc(db, 'users', user.uid, 'private', 'serviceRates');

  const ensureOne = async (
    ref: ReturnType<typeof doc>,
    path: string,
    createData: Record<string, unknown>
  ) => {
    try {
      const snap = await safeGetDoc(ref);
      if (!snap.exists()) {
        await settleFirestoreWrite(setDoc(ref, createData), OperationType.WRITE, path);
      }
    } catch (err) {
      if (isOfflineFirestoreError(err)) {
        return;
      }
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  await ensureOne(userRef, userPath, {
    ownerId: user.uid,
    email: normalizedEmail,
    displayName: clampStr(user.displayName || 'Cely', 80) || 'Cely',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await Promise.all([
    ensureOne(settingsRef, settingsPath, {
      ownerId: user.uid,
      defaultCurrency: 'ARS',
      displayName: clampStr(user.displayName || 'Cely', 80) || 'Cely',
      showConvertedTotals: false,
      monthlyBudgetAlertPct: 80,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    ensureOne(securityRef, securityPath, {
      ownerId: user.uid,
      pinEnabled: false,
      pinHash: '',
      pinSalt: '',
      pinUpdatedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    ensureOne(serviceRatesRef, serviceRatesPath, {
      ownerId: user.uid,
      pilatesPresencialAmount: 0,
      pilatesPresencialCurrency: 'ARS',
      pilatesOnlineAmount: 0,
      pilatesOnlineCurrency: 'ARS',
      coachingOnlineAmount: 0,
      coachingOnlineCurrency: 'ARS',
      ratesUpdatedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  ]);
}

export function subscribeSettings(
  uid: string,
  onData: (settings: UserSettings | null) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/private/settings`;
  return onSnapshot(
    doc(db, 'users', uid, 'private', 'settings'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserSettings) : null);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al sincronizar preferencias.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export function subscribeSecurity(
  uid: string,
  onData: (sec: UserSecurity | null) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/private/security`;
  return onSnapshot(
    doc(db, 'users', uid, 'private', 'security'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserSecurity) : null);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al sincronizar seguridad.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export function subscribeTransactions(
  uid: string,
  onData: (items: Transaction[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/transactions`;
  const q = query(collection(db, 'users', uid, 'transactions'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Transaction, 'id'>) }));
      list.sort((a, b) => b.date.localeCompare(a.date));
      onData(list);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar movimientos. Tus datos existentes no fueron modificados.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export function subscribeBudgets(
  uid: string,
  onData: (items: Budget[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/budgets`;
  const q = query(collection(db, 'users', uid, 'budgets'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Budget, 'id'>) }));
      list.sort((a, b) => b.period.localeCompare(a.period));
      onData(list);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar presupuestos.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export function subscribeGoals(
  uid: string,
  onData: (items: Goal[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/goals`;
  const q = query(collection(db, 'users', uid, 'goals'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Goal, 'id'>) }));
      list.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      onData(list);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar metas de ahorro.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export function subscribeGoalContributions(
  uid: string,
  onData: (items: GoalContribution[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/goalContributions`;
  const q = query(collection(db, 'users', uid, 'goalContributions'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<GoalContribution, 'id'>),
      }));
      list.sort((a, b) => b.date.localeCompare(a.date));
      onData(list);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar historial de aportes.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export function subscribeInvoices(
  uid: string,
  onData: (items: Invoice[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/invoices`;
  const q = query(collection(db, 'users', uid, 'invoices'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) }));
      list.sort((a, b) => b.date.localeCompare(a.date));
      onData(list);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar tus facturas.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export function subscribeServiceRates(
  uid: string,
  onData: (rates: UserServiceRates | null) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/private/serviceRates`;
  return onSnapshot(
    doc(db, 'users', uid, 'private', 'serviceRates'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserServiceRates) : null);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar tus tarifas de servicios.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export function subscribeServicePlans(
  uid: string,
  onData: (plans: ServicePlanRate[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/servicePlans`;
  const q = query(collection(db, 'users', uid, 'servicePlans'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ServicePlanRate, 'id'>),
      }));
      list.sort((a, b) => a.name.localeCompare(b.name));
      onData(list);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar tus planes de secretaria.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export function subscribePaymentReminders(
  uid: string,
  onData: (items: PaymentReminder[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/paymentReminders`;
  const q = query(collection(db, 'users', uid, 'paymentReminders'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PaymentReminder, 'id'>),
      }));
      list.sort((a, b) => a.dueDay - b.dueDay || a.name.localeCompare(b.name));
      onData(list);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar tus recordatorios de pagos.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export function subscribeAutomationRules(
  uid: string,
  onData: (items: AutomationRule[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/automationRules`;
  const q = query(collection(db, 'users', uid, 'automationRules'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AutomationRule, 'id'>),
      }));
      list.sort(
        (a, b) =>
          a.streamType.localeCompare(b.streamType) ||
          a.dueDay - b.dueDay ||
          a.name.localeCompare(b.name)
      );
      onData(list);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar tus automatizaciones.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export interface TransactionInput {
  type: TransactionType;
  description: string;
  amount: number;
  currency: CurrencyCode;
  category: string;
  date: string;
  notes: string;
}

export async function createTransaction(uid: string, input: TransactionInput): Promise<void> {
  const id = assertSafeId('tx');
  const path = `users/${uid}/transactions/${id}`;
  const category = clampStr(input.category, 50);
  const description = clampStr(
    (input.description || '').trim() || category || (input.type === 'income' ? 'Ingreso' : 'Gasto'),
    120
  );
  const notes = clampStr(input.notes || '', 300);
  const amount = roundMoney(input.amount);
  if (!category || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error('Revisa los datos del movimiento antes de guardar.');
  }
  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'transactions', id), {
      ownerId: uid,
      type: input.type,
      description,
      amount,
      currency: input.currency,
      category,
      date: input.date,
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
}

export async function updateTransaction(
  uid: string,
  id: string,
  input: TransactionInput
): Promise<void> {
  const path = `users/${uid}/transactions/${id}`;
  const category = clampStr(input.category, 50);
  const description = clampStr(
    (input.description || '').trim() || category || (input.type === 'income' ? 'Ingreso' : 'Gasto'),
    120
  );
  const notes = clampStr(input.notes || '', 300);
  const amount = roundMoney(input.amount);
  if (!category || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error('Revisa los datos del movimiento antes de guardar.');
  }
  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'transactions', id), {
      type: input.type,
      description,
      amount,
      currency: input.currency,
      category,
      date: input.date,
      notes,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export interface InvoiceInput {
  activity: string;
  pilatesMode: PilatesWorkMode;
  studioOrClient: string;
  voucherType: InvoiceVoucherType;
  invoiceNumber: string;
  amount: number;
  currency: CurrencyCode;
  date: string;
  description: string;
  file?: File | null;
  fileName?: string;
  fileMimeType?: string;
  fileSize?: number;
}

export async function createInvoice(uid: string, input: InvoiceInput): Promise<string> {
  const id = assertSafeId('inv');
  const path = `users/${uid}/invoices/${id}`;
  const activity = clampStr(input.activity, 50);
  const studioOrClient = clampStr(input.studioOrClient || '', 80);
  const invoiceNumber = clampStr(input.invoiceNumber || '', 40);
  const description = clampStr(input.description || '', 200);
  const amount = roundMoney(input.amount);
  const date = input.date;
  if (!activity || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Revisa la actividad, la fecha y el importe de la factura.');
  }
  const period = date.slice(0, 7);
  const year = date.slice(0, 4);

  const fileName = clampStr(input.file ? input.file.name : input.fileName || '', 140);
  const fileMimeType = clampStr(
    input.file ? input.file.type || 'application/octet-stream' : input.fileMimeType || '',
    80
  );
  const fileSize = Math.min(
    52428800,
    Math.max(0, Math.round(input.file ? input.file.size : input.fileSize || 0))
  );

  if (input.file) {
    await saveInvoiceFileBlob(id, input.file);
  }

  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'invoices', id), {
      ownerId: uid,
      activity,
      pilatesMode: input.pilatesMode,
      studioOrClient,
      voucherType: input.voucherType,
      invoiceNumber,
      amount,
      currency: input.currency,
      date,
      period,
      year,
      description,
      fileName,
      fileMimeType,
      fileSize,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
  return id;
}

export async function updateInvoice(
  uid: string,
  id: string,
  existingInvoice: Invoice,
  input: InvoiceInput
): Promise<void> {
  const path = `users/${uid}/invoices/${id}`;
  const activity = clampStr(input.activity, 50);
  const studioOrClient = clampStr(input.studioOrClient || '', 80);
  const invoiceNumber = clampStr(input.invoiceNumber || '', 40);
  const description = clampStr(input.description || '', 200);
  const amount = roundMoney(input.amount);
  const date = input.date;
  if (!activity || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Revisa la actividad, la fecha y el importe de la factura.');
  }
  const period = date.slice(0, 7);
  const year = date.slice(0, 4);

  const fileName = clampStr(
    input.file ? input.file.name : input.fileName ?? existingInvoice.fileName,
    140
  );
  const fileMimeType = clampStr(
    input.file
      ? input.file.type || 'application/octet-stream'
      : input.fileMimeType ?? existingInvoice.fileMimeType,
    80
  );
  const fileSize = Math.min(
    52428800,
    Math.max(0, Math.round(input.file ? input.file.size : input.fileSize ?? existingInvoice.fileSize))
  );

  if (input.file) {
    await saveInvoiceFileBlob(id, input.file);
  }

  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'invoices', id), {
      activity,
      pilatesMode: input.pilatesMode,
      studioOrClient,
      voucherType: input.voucherType,
      invoiceNumber,
      amount,
      currency: input.currency,
      date,
      period,
      year,
      description,
      fileName,
      fileMimeType,
      fileSize,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function removeInvoice(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/invoices/${id}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'invoices', id)),
    OperationType.DELETE,
    path
  );
  await deleteInvoiceFileBlob(id);
}

export async function removeTransaction(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/transactions/${id}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'transactions', id)),
    OperationType.DELETE,
    path
  );
}

export interface BudgetInput {
  name: string;
  scope: 'general' | 'category';
  category: string;
  limitAmount: number;
  currency: CurrencyCode;
  period: string;
}

export async function createBudget(uid: string, input: BudgetInput): Promise<void> {
  const id = assertSafeId('bdg');
  const path = `users/${uid}/budgets/${id}`;
  const name = clampStr(input.name, 80);
  const category = clampStr(input.scope === 'general' ? 'General' : input.category, 50);
  const limitAmount = roundMoney(input.limitAmount);
  if (!name || !category || limitAmount <= 0 || !/^\d{4}-\d{2}$/.test(input.period)) {
    throw new Error('Revisa los datos del presupuesto.');
  }
  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'budgets', id), {
      ownerId: uid,
      name,
      scope: input.scope,
      category,
      limitAmount,
      currency: input.currency,
      period: input.period,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
}

export async function updateBudget(uid: string, id: string, input: BudgetInput): Promise<void> {
  const path = `users/${uid}/budgets/${id}`;
  const name = clampStr(input.name, 80);
  const category = clampStr(input.scope === 'general' ? 'General' : input.category, 50);
  const limitAmount = roundMoney(input.limitAmount);
  if (!name || !category || limitAmount <= 0 || !/^\d{4}-\d{2}$/.test(input.period)) {
    throw new Error('Revisa los datos del presupuesto.');
  }
  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'budgets', id), {
      name,
      scope: input.scope,
      category,
      limitAmount,
      currency: input.currency,
      period: input.period,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function removeBudget(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/budgets/${id}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'budgets', id)),
    OperationType.DELETE,
    path
  );
}

export interface GoalInput {
  name: string;
  description: string;
  targetAmount: number;
  savedAmount: number;
  currency: CurrencyCode;
  targetDate: string;
  illustration: GoalIllustrationKey;
}

export async function createGoal(uid: string, input: GoalInput): Promise<void> {
  const id = assertSafeId('goal');
  const path = `users/${uid}/goals/${id}`;
  const name = clampStr(input.name, 100);
  const description = clampStr(input.description || '', 300);
  const targetAmount = roundMoney(input.targetAmount);
  const savedAmount = roundMoney(Math.max(0, input.savedAmount));
  const targetDate = input.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(input.targetDate) ? input.targetDate : '';
  if (!name || targetAmount <= 0) {
    throw new Error('Completa el nombre y el importe objetivo de tu meta.');
  }
  const completed = savedAmount >= targetAmount;
  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'goals', id), {
      ownerId: uid,
      name,
      description,
      targetAmount,
      savedAmount,
      currency: input.currency,
      targetDate,
      illustration: input.illustration,
      status: completed ? 'completed' : 'active',
      completedAt: completed ? new Date().toISOString() : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
}

export async function updateGoal(uid: string, id: string, input: GoalInput): Promise<void> {
  const path = `users/${uid}/goals/${id}`;
  const name = clampStr(input.name, 100);
  const description = clampStr(input.description || '', 300);
  const targetAmount = roundMoney(input.targetAmount);
  const savedAmount = roundMoney(Math.max(0, input.savedAmount));
  const targetDate = input.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(input.targetDate) ? input.targetDate : '';
  if (!name || targetAmount <= 0) {
    throw new Error('Completa el nombre y el importe objetivo de tu meta.');
  }
  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'goals', id), {
      name,
      description,
      targetAmount,
      savedAmount,
      currency: input.currency,
      targetDate,
      illustration: input.illustration,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function removeGoal(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/goals/${id}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'goals', id)),
    OperationType.DELETE,
    path
  );
}

export async function contributeToGoal(
  uid: string,
  goal: Goal,
  amount: number,
  date: string,
  note: string
): Promise<{ completedNow: boolean }> {
  const cleanAmount = roundMoney(amount);
  if (cleanAmount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Ingresa un aporte válido y una fecha correcta.');
  }
  const contribId = assertSafeId('cnt');
  const newSaved = roundMoney(goal.savedAmount + cleanAmount);
  const completedNow = newSaved >= goal.targetAmount;
  const goalRef = doc(db, 'users', uid, 'goals', goal.id);
  const contribRef = doc(db, 'users', uid, 'goalContributions', contribId);

  const batch = writeBatch(db);
  batch.update(goalRef, {
    savedAmount: newSaved,
    status: completedNow ? 'completed' : 'active',
    completedAt: completedNow ? new Date().toISOString() : goal.completedAt,
    updatedAt: serverTimestamp(),
  });
  batch.set(contribRef, {
    ownerId: uid,
    goalId: goal.id,
    goalName: clampStr(goal.name, 100),
    amount: cleanAmount,
    currency: goal.currency,
    date,
    note: clampStr(note || '', 200),
    createdAt: serverTimestamp(),
  });

  await settleFirestoreWrite(
    batch.commit(),
    OperationType.WRITE,
    `users/${uid}/goals/${goal.id}`
  );
  return { completedNow };
}

export async function markGoalCompleted(uid: string, goal: Goal): Promise<void> {
  const path = `users/${uid}/goals/${goal.id}`;
  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'goals', goal.id), {
      savedAmount: goal.savedAmount,
      status: 'completed',
      completedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function updateSettings(
  uid: string,
  settings: {
    defaultCurrency: CurrencyCode;
    displayName: string;
    showConvertedTotals: boolean;
    monthlyBudgetAlertPct: number;
  }
): Promise<void> {
  const path = `users/${uid}/private/settings`;
  const displayName = clampStr(settings.displayName, 80) || 'Cely';
  const alertPct = Math.min(100, Math.max(50, Math.round(settings.monthlyBudgetAlertPct)));
  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'private', 'settings'), {
      defaultCurrency: settings.defaultCurrency,
      displayName,
      showConvertedTotals: settings.showConvertedTotals,
      monthlyBudgetAlertPct: alertPct,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function saveSecurityPin(
  uid: string,
  payload: { pinHash: string; pinSalt: string; pinUpdatedAt: string }
): Promise<void> {
  const path = `users/${uid}/private/security`;
  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'private', 'security'), {
      pinEnabled: true,
      pinHash: payload.pinHash,
      pinSalt: payload.pinSalt,
      pinUpdatedAt: payload.pinUpdatedAt,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function disableSecurityPin(uid: string): Promise<void> {
  const path = `users/${uid}/private/security`;
  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'private', 'security'), {
      pinEnabled: false,
      pinHash: '',
      pinSalt: '',
      pinUpdatedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export interface ServiceRatesInput {
  pilatesPresencialAmount: number;
  pilatesPresencialCurrency: CurrencyCode;
  pilatesOnlineAmount: number;
  pilatesOnlineCurrency: CurrencyCode;
  coachingOnlineAmount: number;
  coachingOnlineCurrency: CurrencyCode;
  ratesUpdatedAt: string;
}

export async function upsertServiceRates(uid: string, input: ServiceRatesInput): Promise<void> {
  const path = `users/${uid}/private/serviceRates`;
  const ref = doc(db, 'users', uid, 'private', 'serviceRates');
  const pilatesPresencialAmount = roundMoney(Math.max(0, input.pilatesPresencialAmount || 0));
  const pilatesOnlineAmount = roundMoney(Math.max(0, input.pilatesOnlineAmount || 0));
  const coachingOnlineAmount = roundMoney(Math.max(0, input.coachingOnlineAmount || 0));
  const ratesUpdatedAt =
    input.ratesUpdatedAt && /^\d{4}-\d{2}-\d{2}$/.test(input.ratesUpdatedAt)
      ? input.ratesUpdatedAt
      : '';

  const snap = await safeGetDoc(ref).catch(() => null);
  if (!snap || !snap.exists()) {
    await settleFirestoreWrite(
      setDoc(ref, {
        ownerId: uid,
        pilatesPresencialAmount,
        pilatesPresencialCurrency: input.pilatesPresencialCurrency,
        pilatesOnlineAmount,
        pilatesOnlineCurrency: input.pilatesOnlineCurrency,
        coachingOnlineAmount,
        coachingOnlineCurrency: input.coachingOnlineCurrency,
        ratesUpdatedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      path
    );
  } else {
    await settleFirestoreWrite(
      updateDoc(ref, {
        pilatesPresencialAmount,
        pilatesPresencialCurrency: input.pilatesPresencialCurrency,
        pilatesOnlineAmount,
        pilatesOnlineCurrency: input.pilatesOnlineCurrency,
        coachingOnlineAmount,
        coachingOnlineCurrency: input.coachingOnlineCurrency,
        ratesUpdatedAt,
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      path
    );
  }
}

export interface ServicePlanInput {
  serviceType?: ServicePlanType;
  name: string;
  hoursPerMonth: number;
  amount: number;
  currency: CurrencyCode;
  rateUpdatedAt: string;
  notes: string;
}

export async function createServicePlan(uid: string, input: ServicePlanInput): Promise<void> {
  const id = assertSafeId('pln');
  const path = `users/${uid}/servicePlans/${id}`;
  const name = clampStr(input.name, 80);
  const hoursPerMonth = Math.min(744, Math.max(0, Math.round((input.hoursPerMonth || 0) * 100) / 100));
  const amount = roundMoney(input.amount);
  const rateUpdatedAt =
    input.rateUpdatedAt && /^\d{4}-\d{2}-\d{2}$/.test(input.rateUpdatedAt)
      ? input.rateUpdatedAt
      : '';
  const notes = clampStr(input.notes || '', 200);
  if (!name || amount <= 0) {
    throw new Error('Completa el nombre y el valor del plan antes de guardar.');
  }
  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'servicePlans', id), {
      ownerId: uid,
      serviceType: input.serviceType || 'secretaria_async',
      name,
      hoursPerMonth,
      amount,
      currency: input.currency,
      rateUpdatedAt,
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
}

export async function updateServicePlan(
  uid: string,
  id: string,
  input: ServicePlanInput
): Promise<void> {
  const path = `users/${uid}/servicePlans/${id}`;
  const name = clampStr(input.name, 80);
  const hoursPerMonth = Math.min(744, Math.max(0, Math.round((input.hoursPerMonth || 0) * 100) / 100));
  const amount = roundMoney(input.amount);
  const rateUpdatedAt =
    input.rateUpdatedAt && /^\d{4}-\d{2}-\d{2}$/.test(input.rateUpdatedAt)
      ? input.rateUpdatedAt
      : '';
  const notes = clampStr(input.notes || '', 200);
  if (!name || amount <= 0) {
    throw new Error('Completa el nombre y el valor del plan antes de guardar.');
  }
  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'servicePlans', id), {
      serviceType: input.serviceType || 'secretaria_async',
      name,
      hoursPerMonth,
      amount,
      currency: input.currency,
      rateUpdatedAt,
      notes,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function removeServicePlan(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/servicePlans/${id}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'servicePlans', id)),
    OperationType.DELETE,
    path
  );
}

export interface PaymentReminderInput {
  name: string;
  category: string;
  dueDay: number;
  advanceDays: number;
  requiresInvoiceCheck: boolean;
  expectedAmount: number;
  currency: CurrencyCode;
  enabled: boolean;
  notes: string;
}

export async function createPaymentReminder(
  uid: string,
  input: PaymentReminderInput
): Promise<void> {
  const id = assertSafeId('rem');
  const path = `users/${uid}/paymentReminders/${id}`;
  const name = clampStr(input.name, 80);
  const category = clampStr(input.category || 'Hogar y servicios', 50);
  const dueDay = Math.min(31, Math.max(1, Math.round(Number(input.dueDay) || 28)));
  const advanceDays = Math.min(20, Math.max(1, Math.round(Number(input.advanceDays) || 5)));
  const expectedAmount = Math.max(0, roundMoney(Number(input.expectedAmount) || 0));
  const notes = clampStr(input.notes || '', 200);
  if (!name || !category) {
    throw new Error('Completá el nombre y la categoría del recordatorio.');
  }
  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'paymentReminders', id), {
      ownerId: uid,
      name,
      category,
      dueDay,
      advanceDays,
      requiresInvoiceCheck: Boolean(input.requiresInvoiceCheck),
      expectedAmount,
      currency: input.currency || 'ARS',
      enabled: input.enabled !== false,
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
}

export async function updatePaymentReminder(
  uid: string,
  id: string,
  input: PaymentReminderInput
): Promise<void> {
  const path = `users/${uid}/paymentReminders/${id}`;
  const name = clampStr(input.name, 80);
  const category = clampStr(input.category || 'Hogar y servicios', 50);
  const dueDay = Math.min(31, Math.max(1, Math.round(Number(input.dueDay) || 28)));
  const advanceDays = Math.min(20, Math.max(1, Math.round(Number(input.advanceDays) || 5)));
  const expectedAmount = Math.max(0, roundMoney(Number(input.expectedAmount) || 0));
  const notes = clampStr(input.notes || '', 200);
  if (!name || !category) {
    throw new Error('Completá el nombre y la categoría del recordatorio.');
  }
  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'paymentReminders', id), {
      name,
      category,
      dueDay,
      advanceDays,
      requiresInvoiceCheck: Boolean(input.requiresInvoiceCheck),
      expectedAmount,
      currency: input.currency || 'ARS',
      enabled: input.enabled !== false,
      notes,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function removePaymentReminder(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/paymentReminders/${id}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'paymentReminders', id)),
    OperationType.DELETE,
    path
  );
}

export interface AutomationRuleInput {
  name: string;
  streamType: AutomationStreamType;
  platformOrClient: string;
  kind: AutomationRuleKind;
  category: string;
  amount: number;
  currency: CurrencyCode;
  cadence: AutomationCadence;
  dueDay: number;
  allocateGoalId: string;
  allocateGoalName: string;
  allocatePct: number;
  requiresInvoice: boolean;
  enabled: boolean;
  notes: string;
}

export async function createAutomationRule(
  uid: string,
  input: AutomationRuleInput
): Promise<string | null> {
  const id = assertSafeId('aut');
  const path = `users/${uid}/automationRules/${id}`;
  const name = clampStr(input.name, 80);
  const platformOrClient = clampStr(input.platformOrClient || '', 80);
  const category = clampStr(input.category || 'Otros ingresos', 50);
  const amount = Math.max(0, roundMoney(Number(input.amount) || 0));
  const dueDay = Math.min(31, Math.max(1, Math.round(Number(input.dueDay) || 1)));
  const allocateGoalId = clampStr(input.allocateGoalId || '', 128);
  const allocateGoalName = clampStr(input.allocateGoalName || '', 100);
  const allocatePct = Math.min(100, Math.max(0, Math.round(Number(input.allocatePct) || 0)));
  const notes = clampStr(input.notes || '', 200);
  if (!name || !category) {
    throw new Error('Completá el nombre y la categoría de la automatización.');
  }
  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'automationRules', id), {
      ownerId: uid,
      name,
      streamType: input.streamType,
      platformOrClient,
      kind: input.kind,
      category,
      amount,
      currency: input.currency || 'ARS',
      cadence: input.cadence || 'monthly',
      dueDay,
      allocateGoalId,
      allocateGoalName,
      allocatePct,
      requiresInvoice: Boolean(input.requiresInvoice),
      enabled: input.enabled !== false,
      lastAppliedPeriod: '',
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
  return id;
}

export async function updateAutomationRule(
  uid: string,
  id: string,
  input: AutomationRuleInput
): Promise<void> {
  const path = `users/${uid}/automationRules/${id}`;
  const name = clampStr(input.name, 80);
  const platformOrClient = clampStr(input.platformOrClient || '', 80);
  const category = clampStr(input.category || 'Otros ingresos', 50);
  const amount = Math.max(0, roundMoney(Number(input.amount) || 0));
  const dueDay = Math.min(31, Math.max(1, Math.round(Number(input.dueDay) || 1)));
  const allocateGoalId = clampStr(input.allocateGoalId || '', 128);
  const allocateGoalName = clampStr(input.allocateGoalName || '', 100);
  const allocatePct = Math.min(100, Math.max(0, Math.round(Number(input.allocatePct) || 0)));
  const notes = clampStr(input.notes || '', 200);
  if (!name || !category) {
    throw new Error('Completá el nombre y la categoría de la automatización.');
  }
  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'automationRules', id), {
      name,
      streamType: input.streamType,
      platformOrClient,
      kind: input.kind,
      category,
      amount,
      currency: input.currency || 'ARS',
      cadence: input.cadence || 'monthly',
      dueDay,
      allocateGoalId,
      allocateGoalName,
      allocatePct,
      requiresInvoice: Boolean(input.requiresInvoice),
      enabled: input.enabled !== false,
      notes,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function markAutomationRuleApplied(
  uid: string,
  id: string,
  period: string
): Promise<void> {
  const path = `users/${uid}/automationRules/${id}`;
  if (!/^\d{4}-\d{2}$/.test(period)) return;
  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'automationRules', id), {
      lastAppliedPeriod: period,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function removeAutomationRule(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/automationRules/${id}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'automationRules', id)),
    OperationType.DELETE,
    path
  );
}

function timestampToMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function sanitizeClaraFactKey(raw: string): string {
  const normalized = (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return normalized || `nota_${Date.now().toString(36)}`;
}

const ALLOWED_MEMORY_CATEGORIES = new Set<ClaraMemoryCategory>([
  'personal',
  'negocio',
  'finanzas',
  'agenda',
  'preferencia',
  'otro',
]);

export function subscribeClaraMemories(
  uid: string,
  onData: (items: ClaraMemory[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/claraMemories`;
  const q = query(
    collection(db, 'users', uid, 'claraMemories'),
    where('ownerId', '==', uid),
    limit(120)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ClaraMemory, 'id'>),
      }));
      list.sort((a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt));
      onData(list);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar la memoria de Clara.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export function subscribeClaraMessages(
  uid: string,
  onData: (items: ClaraMessage[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/claraMessages`;
  const q = query(
    collection(db, 'users', uid, 'claraMessages'),
    where('ownerId', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ClaraMessage, 'id'>),
      }));
      list.sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
      onData(list);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar el historial con Clara.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export async function upsertClaraMemory(
  uid: string,
  input: {
    factKey: string;
    category?: ClaraMemoryCategory;
    topic: string;
    content: string;
    sourceSnippet?: string;
    active?: boolean;
  }
): Promise<void> {
  const factKey = sanitizeClaraFactKey(input.factKey);
  const docId = `mem_${factKey}`.slice(0, 80);
  const path = `users/${uid}/claraMemories/${docId}`;
  const ref = doc(db, 'users', uid, 'claraMemories', docId);

  const category: ClaraMemoryCategory =
    input.category && ALLOWED_MEMORY_CATEGORIES.has(input.category) ? input.category : 'otro';
  const topic = clampStr(input.topic || factKey.replace(/_/g, ' '), 80) || 'Contexto';
  const content = clampStr(input.content, 320);
  const sourceSnippet = clampStr(input.sourceSnippet || '', 180);
  const active = input.active !== false;

  if (!content) return;

  const snap = await safeGetDoc(ref).catch(() => null);
  if (!snap || !snap.exists()) {
    await settleFirestoreWrite(
      setDoc(ref, {
        ownerId: uid,
        factKey,
        category,
        topic,
        content,
        sourceSnippet,
        active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      path
    );
  } else {
    await settleFirestoreWrite(
      updateDoc(ref, {
        category,
        topic,
        content,
        sourceSnippet,
        active,
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      path
    );
  }
}

export async function appendClaraMessage(
  uid: string,
  input: {
    sender: 'user' | 'assistant';
    text: string;
    channel: ClaraMessageChannel;
    period: string;
    viaVoice?: boolean;
    actionSummary?: string;
    createdAtMs?: number;
  }
): Promise<void> {
  const nowMs = typeof input.createdAtMs === 'number' && input.createdAtMs >= 0 ? input.createdAtMs : Date.now();
  const id = `msg_${nowMs.toString(36)}_${crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}`;
  const path = `users/${uid}/claraMessages/${id}`;
  const text = clampStr(input.text, 2500);
  if (!text) return;
  const period = /^\d{4}-\d{2}$/.test(input.period)
    ? input.period
    : new Date().toISOString().slice(0, 7);
  const actionSummary = clampStr(input.actionSummary || '', 240);

  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'claraMessages', id), {
      ownerId: uid,
      sender: input.sender,
      text,
      channel: input.channel,
      period,
      viaVoice: Boolean(input.viaVoice),
      actionSummary,
      createdAtMs: nowMs,
      createdAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
}

export async function pruneOldClaraMessages(
  uid: string,
  messages: ClaraMessage[],
  keepCount = 70
): Promise<void> {
  if (messages.length <= keepCount + 12) return;
  const ordered = [...messages].sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
  const toDelete = ordered.slice(0, ordered.length - keepCount);
  const batch = writeBatch(db);
  for (const m of toDelete.slice(0, 25)) {
    batch.delete(doc(db, 'users', uid, 'claraMessages', m.id));
  }
  try {
    await settleFirestoreWrite(
      batch.commit(),
      OperationType.DELETE,
      `users/${uid}/claraMessages`
    );
  } catch {
    // Non-critical background cleanup
  }
}

export async function seedConfirmedAutomationsOnce(uid: string): Promise<boolean> {
  if (!uid) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;

  const sentinelId = 'mem_pilates_online_modalidad';
  const sentinelPath = `users/${uid}/claraMemories/${sentinelId}`;
  const sentinelRef = doc(db, 'users', uid, 'claraMemories', sentinelId);

  try {
    const sentinelSnap = await getDocFromServer(sentinelRef);
    if (sentinelSnap.exists()) {
      return false;
    }
  } catch (err) {
    if (isOfflineFirestoreError(err)) return false;
    handleFirestoreError(err, OperationType.GET, sentinelPath);
  }

  let existingRules: Partial<AutomationRule>[] = [];
  const existingRuleIds = new Set<string>();
  const rulesPath = `users/${uid}/automationRules`;
  try {
    const rulesSnap = await getDocs(
      query(collection(db, 'users', uid, 'automationRules'), where('ownerId', '==', uid), limit(50))
    );
    existingRules = rulesSnap.docs.map((d) => {
      existingRuleIds.add(d.id);
      return d.data() as Partial<AutomationRule>;
    });
  } catch (err) {
    if (isOfflineFirestoreError(err)) return false;
    handleFirestoreError(err, OperationType.LIST, rulesPath);
  }

  let defaultCurrency: CurrencyCode = 'ARS';
  try {
    const settingsSnap = await getDocFromServer(doc(db, 'users', uid, 'private', 'settings'));
    const cur = settingsSnap.exists() ? (settingsSnap.data()?.defaultCurrency as CurrencyCode) : null;
    if (cur === 'ARS' || cur === 'USD' || cur === 'EUR') {
      defaultCurrency = cur;
    }
  } catch {
    // Keep ARS default if settings read fails transiently
  }

  let serviceRates: Partial<UserServiceRates> | null = null;
  try {
    const ratesSnap = await getDocFromServer(doc(db, 'users', uid, 'private', 'serviceRates'));
    if (ratesSnap.exists()) {
      serviceRates = ratesSnap.data() as Partial<UserServiceRates>;
    }
  } catch {
    // Non-critical fallback to 0
  }

  let firstPlan: Partial<ServicePlanRate> | null = null;
  try {
    const plansSnap = await getDocs(
      query(collection(db, 'users', uid, 'servicePlans'), where('ownerId', '==', uid), limit(10))
    );
    if (!plansSnap.empty) {
      firstPlan = plansSnap.docs[0].data() as Partial<ServicePlanRate>;
    }
  } catch {
    // Non-critical fallback
  }

  let firstActiveGoal: { id: string; name: string } | null = null;
  try {
    const goalsSnap = await getDocs(
      query(collection(db, 'users', uid, 'goals'), where('ownerId', '==', uid), limit(20))
    );
    const activeDoc = goalsSnap.docs.find((d) => d.data()?.status !== 'completed');
    if (activeDoc) {
      firstActiveGoal = {
        id: activeDoc.id,
        name: clampStr(String(activeDoc.data()?.name || ''), 100),
      };
    }
  } catch {
    // Non-critical fallback
  }

  const pilPresAmt =
    typeof serviceRates?.pilatesPresencialAmount === 'number' &&
    serviceRates.pilatesPresencialAmount > 0
      ? roundMoney(serviceRates.pilatesPresencialAmount)
      : 0;
  const pilPresCur: CurrencyCode =
    serviceRates?.pilatesPresencialCurrency === 'USD' ||
    serviceRates?.pilatesPresencialCurrency === 'EUR'
      ? serviceRates.pilatesPresencialCurrency
      : defaultCurrency;

  const pilOnlAmt =
    typeof serviceRates?.pilatesOnlineAmount === 'number' && serviceRates.pilatesOnlineAmount > 0
      ? roundMoney(serviceRates.pilatesOnlineAmount)
      : 0;
  const pilOnlCur: CurrencyCode =
    serviceRates?.pilatesOnlineCurrency === 'USD' ||
    serviceRates?.pilatesOnlineCurrency === 'EUR'
      ? serviceRates.pilatesOnlineCurrency
      : defaultCurrency;

  const secAmt =
    typeof firstPlan?.amount === 'number' && firstPlan.amount > 0
      ? roundMoney(firstPlan.amount)
      : 0;
  const secCur: CurrencyCode =
    firstPlan?.currency === 'USD' || firstPlan?.currency === 'EUR'
      ? firstPlan.currency
      : defaultCurrency;
  const secPlanName = firstPlan?.name ? clampStr(String(firstPlan.name), 80) : '';

  const seedSpecs: ({ id: string } & AutomationRuleInput)[] = [
    {
      id: 'aut_base_pilates_estudio',
      name: 'Clases Pilates presencial — Estudio',
      streamType: 'pilates_estudio',
      platformOrClient: 'Estudio Pilates',
      kind: 'recurring_income',
      category: 'Profesora de Pilates',
      amount: pilPresAmt,
      currency: pilPresCur,
      cadence: 'monthly',
      dueDay: 5,
      allocateGoalId: firstActiveGoal?.id || '',
      allocateGoalName: firstActiveGoal?.name || '',
      allocatePct: firstActiveGoal ? 10 : 0,
      requiresInvoice: true,
      enabled: true,
      notes: 'Clases presenciales en estudio',
    },
    {
      id: 'aut_base_pilates_online',
      name: 'Pilates freelance online',
      streamType: 'pilates_freelance_online',
      platformOrClient: 'Alumnas online',
      kind: 'recurring_income',
      category: 'Profesora de Pilates',
      amount: pilOnlAmt,
      currency: pilOnlCur,
      cadence: 'monthly',
      dueDay: 10,
      allocateGoalId: firstActiveGoal?.id || '',
      allocateGoalName: firstActiveGoal?.name || '',
      allocatePct: firstActiveGoal ? 15 : 0,
      requiresInvoice: true,
      enabled: true,
      notes: 'Clases virtuales freelance (no son por Zoom)',
    },
    {
      id: 'aut_base_secretaria_async',
      name: secPlanName ? clampStr(`Plan ${secPlanName}`, 80) : 'Abono Secretaria virtual asincrónica',
      streamType: 'secretaria_async',
      platformOrClient: secPlanName || 'Plan mensual asincrónico',
      kind: 'recurring_income',
      category: 'Secretaria virtual',
      amount: secAmt,
      currency: secCur,
      cadence: 'monthly',
      dueDay: 5,
      allocateGoalId: firstActiveGoal?.id || '',
      allocateGoalName: firstActiveGoal?.name || '',
      allocatePct: firstActiveGoal ? 15 : 0,
      requiresInvoice: true,
      enabled: true,
      notes: 'Plan asincrónico mensual de Secretaria virtual',
    },
    {
      id: 'aut_base_membresias_web',
      name: 'Membresías Web Principal',
      streamType: 'membresias_web',
      platformOrClient: 'Mi Web 1',
      kind: 'recurring_income',
      category: 'Membresías web',
      amount: 0,
      currency: defaultCurrency,
      cadence: 'monthly',
      dueDay: 28,
      allocateGoalId: firstActiveGoal?.id || '',
      allocateGoalName: firstActiveGoal?.name || '',
      allocatePct: firstActiveGoal ? 20 : 0,
      requiresInvoice: true,
      enabled: true,
      notes: 'Suscripciones recurrentes por sitio web propio',
    },
    {
      id: 'aut_base_digitales_web',
      name: 'Ventas digitales — Tienda Web',
      streamType: 'productos_digitales_web',
      platformOrClient: 'Tienda Web 1',
      kind: 'web_tracker',
      category: 'Productos digitales',
      amount: 0,
      currency: defaultCurrency,
      cadence: 'monthly',
      dueDay: 28,
      allocateGoalId: firstActiveGoal?.id || '',
      allocateGoalName: firstActiveGoal?.name || '',
      allocatePct: firstActiveGoal ? 20 : 0,
      requiresInvoice: true,
      enabled: true,
      notes: 'Cierre variable de productos digitales por web',
    },
    {
      id: 'aut_base_gastos_fijos',
      name: 'Gastos fijos mensuales',
      streamType: 'finanzas_personales',
      platformOrClient: 'Finanzas personales',
      kind: 'recurring_expense',
      category: 'Hogar y servicios',
      amount: 0,
      currency: defaultCurrency,
      cadence: 'monthly',
      dueDay: 10,
      allocateGoalId: '',
      allocateGoalName: '',
      allocatePct: 0,
      requiresInvoice: false,
      enabled: true,
      notes: 'Servicios, Monotributo o gastos fijos recurrentes',
    },
    {
      id: 'aut_base_ahorro_auto',
      name: 'Ahorro automático a meta',
      streamType: 'finanzas_personales',
      platformOrClient: 'Meta de ahorro',
      kind: 'auto_allocate',
      category: 'Otros gastos',
      amount: 0,
      currency: defaultCurrency,
      cadence: 'monthly',
      dueDay: 10,
      allocateGoalId: firstActiveGoal?.id || '',
      allocateGoalName: firstActiveGoal?.name || '',
      allocatePct: 100,
      requiresInvoice: false,
      enabled: true,
      notes: 'Separación mensual automática hacia tus metas',
    },
  ];

  const batch = writeBatch(db);
  for (const spec of seedSpecs) {
    const alreadyExists =
      existingRuleIds.has(spec.id) ||
      existingRules.some((r) => r.streamType === spec.streamType && r.kind === spec.kind);
    if (alreadyExists) continue;

    batch.set(doc(db, 'users', uid, 'automationRules', spec.id), {
      ownerId: uid,
      name: clampStr(spec.name, 80),
      streamType: spec.streamType,
      platformOrClient: clampStr(spec.platformOrClient, 80),
      kind: spec.kind,
      category: clampStr(spec.category, 50),
      amount: Math.max(0, roundMoney(spec.amount)),
      currency: spec.currency,
      cadence: spec.cadence,
      dueDay: Math.min(31, Math.max(1, Math.round(spec.dueDay))),
      allocateGoalId: clampStr(spec.allocateGoalId, 128),
      allocateGoalName: clampStr(spec.allocateGoalName, 100),
      allocatePct: Math.min(100, Math.max(0, Math.round(spec.allocatePct))),
      requiresInvoice: Boolean(spec.requiresInvoice),
      enabled: true,
      lastAppliedPeriod: '',
      notes: clampStr(spec.notes, 200),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(sentinelRef, {
    ownerId: uid,
    factKey: 'pilates_online_modalidad',
    category: 'negocio',
    topic: 'Clases de Pilates online',
    content: 'Las clases freelance de Pilates online NO se dan por Zoom.',
    sourceSnippet: 'Confirmación de automatizaciones: Pilates online no es por Zoom',
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return true;
  } catch (err) {
    if (isOfflineFirestoreError(err)) return false;
    handleFirestoreError(err, OperationType.WRITE, sentinelPath);
  }
}

export function subscribeFirestoreInSync(onInSync: () => void): Unsubscribe {
  return onSnapshotsInSync(db, () => {
    onInSync();
  });
}

export async function flushCloudWrites(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  try {
    let flushed = false;
    await Promise.race([
      waitForPendingWrites(db).then(() => {
        flushed = true;
      }),
      new Promise<void>((resolve) => {
        setTimeout(resolve, 4500);
      }),
    ]);
    return flushed;
  } catch {
    return false;
  }
}

export function sanitizeAlertKey(rawKey: string): string {
  return (rawKey || 'alert')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120) || 'alert';
}

export function subscribeAlertStates(
  uid: string,
  onData: (list: AlertState[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/alertStates`;
  const q = query(
    collection(db, 'users', uid, 'alertStates'),
    where('ownerId', '==', uid),
    limit(400)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AlertState, 'id'>) }))
        .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      onData(items);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (e) {
        onErrorMsg(e instanceof Error ? e.message : 'Error sincronizando estado de avisos.');
      }
    }
  );
}

export async function upsertAlertState(
  uid: string,
  input: {
    alertKey: string;
    status: AlertStateStatus;
    snoozeUntilMs: number;
    period: string;
  }
): Promise<void> {
  const alertKey = sanitizeAlertKey(input.alertKey);
  const path = `users/${uid}/alertStates/${alertKey}`;
  const ref = doc(db, 'users', uid, 'alertStates', alertKey);
  const status: AlertStateStatus =
    input.status === 'done' || input.status === 'dismissed' || input.status === 'snoozed'
      ? input.status
      : 'dismissed';
  const snoozeUntilMs =
    status === 'snoozed' && Number.isFinite(input.snoozeUntilMs) && input.snoozeUntilMs > 0
      ? Math.round(input.snoozeUntilMs)
      : 0;
  const period = /^\d{4}-\d{2}$/.test(input.period)
    ? input.period
    : new Date().toISOString().slice(0, 7);
  const updatedAtMs = Date.now();

  const snap = await safeGetDoc(ref).catch(() => null);
  if (!snap || !snap.exists()) {
    await settleFirestoreWrite(
      setDoc(ref, {
        ownerId: uid,
        alertKey,
        status,
        snoozeUntilMs,
        period,
        updatedAtMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      path
    );
  } else {
    await settleFirestoreWrite(
      updateDoc(ref, {
        status,
        snoozeUntilMs,
        period,
        updatedAtMs,
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      path
    );
  }
}

export async function removeAlertState(uid: string, rawAlertKey: string): Promise<void> {
  const alertKey = sanitizeAlertKey(rawAlertKey);
  const path = `users/${uid}/alertStates/${alertKey}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'alertStates', alertKey)),
    OperationType.DELETE,
    path
  );
}

const ALLOWED_AGENDA_KINDS = new Set<AgendaItemKind>(['event', 'task', 'reminder', 'note']);
const ALLOWED_AGENDA_CATEGORIES = new Set<AgendaCategory>([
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
  'pilates_presencial',
  'pilates_online',
]);
const ALLOWED_AGENDA_PRIORITIES = new Set<AgendaPriority>(['alta', 'media', 'baja']);
const ALLOWED_AGENDA_RECURRENCES = new Set<AgendaRecurrence>([
  'none',
  'daily',
  'weekly',
  'monthly',
  'yearly',
]);
const ALLOWED_AGENDA_SOURCES = new Set<AgendaSource>([
  'local',
  'google_calendar',
  'google_tasks',
  'clara',
]);
const ALLOWED_AGENDA_SYNC_STATES = new Set<AgendaSyncState>([
  'synced',
  'pending_push',
  'pending_delete',
]);

function normalizeDateOrEmpty(val?: string): string {
  const raw = (val || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
}

function normalizeTimeOrEmpty(val?: string): string {
  const raw = (val || '').trim();
  const match = raw.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return '';
  return `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`;
}

function normalizeSafeIdOrEmpty(val?: string): string {
  const raw = (val || '').trim().slice(0, 128);
  return /^[a-zA-Z0-9_-]+$/.test(raw) ? raw : '';
}

export interface AgendaItemInput {
  kind: AgendaItemKind;
  title: string;
  description?: string;
  category?: AgendaCategory;
  priority?: AgendaPriority;
  date?: string;
  startTime?: string;
  endTime?: string;
  completed?: boolean;
  recurrence?: AgendaRecurrence;
  source?: AgendaSource;
  externalId?: string;
  externalCalendarId?: string;
  syncState?: AgendaSyncState;
  location?: string;
  parentTaskId?: string;
  completedAt?: string;
}

export function subscribeAgendaItems(
  uid: string,
  onData: (items: AgendaItem[]) => void,
  onErrorMsg: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/agendaItems`;
  const q = query(
    collection(db, 'users', uid, 'agendaItems'),
    where('ownerId', '==', uid),
    limit(400)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AgendaItem, 'id'>),
      }));
      list.sort((a, b) => {
        const da = a.date || '9999-99-99';
        const dbDate = b.date || '9999-99-99';
        if (da !== dbDate) return da.localeCompare(dbDate);
        const ta = a.startTime || '99:99';
        const tb = b.startTime || '99:99';
        if (ta !== tb) return ta.localeCompare(tb);
        return (a.title || '').localeCompare(b.title || '');
      });
      onData(list);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      onErrorMsg('Error al cargar tu Agenda. Tus datos guardados en el dispositivo siguen seguros.');
      console.error('Firestore listener error:', path, err);
    }
  );
}

export async function createAgendaItem(
  uid: string,
  input: AgendaItemInput,
  explicitId?: string
): Promise<AgendaItem> {
  const safeExplicit = explicitId && /^[a-zA-Z0-9_-]{1,64}$/.test(explicitId) ? explicitId : '';
  const id = safeExplicit || assertSafeId('ag');
  const path = `users/${uid}/agendaItems/${id}`;
  const title = clampStr(input.title || '', 120);
  if (!title) {
    throw new Error('Escribí un título antes de guardar en la Agenda.');
  }

  const kind: AgendaItemKind = ALLOWED_AGENDA_KINDS.has(input.kind) ? input.kind : 'task';
  const category: AgendaCategory =
    input.category && ALLOWED_AGENDA_CATEGORIES.has(input.category) ? input.category : 'personal';
  const priority: AgendaPriority =
    input.priority && ALLOWED_AGENDA_PRIORITIES.has(input.priority) ? input.priority : 'media';
  const recurrence: AgendaRecurrence =
    input.recurrence && ALLOWED_AGENDA_RECURRENCES.has(input.recurrence) ? input.recurrence : 'none';
  const source: AgendaSource =
    input.source && ALLOWED_AGENDA_SOURCES.has(input.source) ? input.source : 'local';
  const syncState: AgendaSyncState =
    input.syncState && ALLOWED_AGENDA_SYNC_STATES.has(input.syncState)
      ? input.syncState
      : 'pending_push';
  const completed = Boolean(input.completed);
  const nowMs = Date.now();
  const payload = {
    ownerId: uid,
    kind,
    title,
    description: clampStr(input.description || '', 600),
    category,
    priority,
    date: normalizeDateOrEmpty(input.date),
    startTime: normalizeTimeOrEmpty(input.startTime),
    endTime: normalizeTimeOrEmpty(input.endTime),
    completed,
    recurrence,
    source,
    externalId: clampStr(input.externalId || '', 240),
    externalCalendarId: clampStr(input.externalCalendarId || '', 240),
    syncState,
    location: clampStr(input.location || '', 200),
    parentTaskId: normalizeSafeIdOrEmpty(input.parentTaskId),
    completedAt: clampStr(completed ? input.completedAt || new Date().toISOString() : '', 64),
    updatedAtMs: nowMs,
  };

  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'agendaItems', id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );

  return { id, ...payload };
}

export async function updateAgendaItem(
  uid: string,
  id: string,
  patch: Partial<AgendaItemInput>,
  existing?: AgendaItem
): Promise<void> {
  const path = `users/${uid}/agendaItems/${id}`;
  const updateData: Record<string, unknown> = {
    updatedAtMs: Date.now(),
    updatedAt: serverTimestamp(),
  };

  if (patch.kind !== undefined && ALLOWED_AGENDA_KINDS.has(patch.kind)) {
    updateData.kind = patch.kind;
  }
  if (patch.title !== undefined) {
    const cleanTitle = clampStr(patch.title, 120);
    if (!cleanTitle) throw new Error('El título no puede quedar vacío.');
    updateData.title = cleanTitle;
  }
  if (patch.description !== undefined) {
    updateData.description = clampStr(patch.description, 600);
  }
  if (patch.category !== undefined && ALLOWED_AGENDA_CATEGORIES.has(patch.category)) {
    updateData.category = patch.category;
  }
  if (patch.priority !== undefined && ALLOWED_AGENDA_PRIORITIES.has(patch.priority)) {
    updateData.priority = patch.priority;
  }
  if (patch.date !== undefined) {
    updateData.date = normalizeDateOrEmpty(patch.date);
  }
  if (patch.startTime !== undefined) {
    updateData.startTime = normalizeTimeOrEmpty(patch.startTime);
  }
  if (patch.endTime !== undefined) {
    updateData.endTime = normalizeTimeOrEmpty(patch.endTime);
  }
  if (patch.completed !== undefined) {
    updateData.completed = Boolean(patch.completed);
    updateData.completedAt = patch.completed
      ? clampStr(patch.completedAt || existing?.completedAt || new Date().toISOString(), 64)
      : '';
  } else if (patch.completedAt !== undefined) {
    updateData.completedAt = clampStr(patch.completedAt, 64);
  }
  if (patch.recurrence !== undefined && ALLOWED_AGENDA_RECURRENCES.has(patch.recurrence)) {
    updateData.recurrence = patch.recurrence;
  }
  if (patch.source !== undefined && ALLOWED_AGENDA_SOURCES.has(patch.source)) {
    updateData.source = patch.source;
  }
  if (patch.externalId !== undefined) {
    updateData.externalId = clampStr(patch.externalId, 240);
  }
  if (patch.externalCalendarId !== undefined) {
    updateData.externalCalendarId = clampStr(patch.externalCalendarId, 240);
  }
  if (patch.syncState !== undefined && ALLOWED_AGENDA_SYNC_STATES.has(patch.syncState)) {
    updateData.syncState = patch.syncState;
  }
  if (patch.location !== undefined) {
    updateData.location = clampStr(patch.location, 200);
  }
  if (patch.parentTaskId !== undefined) {
    updateData.parentTaskId = normalizeSafeIdOrEmpty(patch.parentTaskId);
  }

  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'agendaItems', id), updateData),
    OperationType.UPDATE,
    path
  );
}

export async function toggleAgendaItemComplete(
  uid: string,
  id: string,
  completed: boolean,
  syncState: AgendaSyncState = 'pending_push'
): Promise<void> {
  await updateAgendaItem(uid, id, {
    completed,
    completedAt: completed ? new Date().toISOString() : '',
    syncState,
  });
}

export async function removeAgendaItem(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/agendaItems/${id}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'agendaItems', id)),
    OperationType.DELETE,
    path
  );
}

export async function restoreAgendaItem(
  uid: string,
  snapshot: Omit<AgendaItem, 'createdAt' | 'updatedAt'>
): Promise<AgendaItem> {
  return createAgendaItem(
    uid,
    {
      kind: snapshot.kind,
      title: snapshot.title,
      description: snapshot.description,
      category: snapshot.category,
      priority: snapshot.priority,
      date: snapshot.date,
      startTime: snapshot.startTime,
      endTime: snapshot.endTime,
      completed: snapshot.completed,
      recurrence: snapshot.recurrence,
      source: snapshot.source,
      externalId: snapshot.externalId,
      externalCalendarId: snapshot.externalCalendarId,
      syncState: snapshot.syncState,
      location: snapshot.location,
      parentTaskId: snapshot.parentTaskId,
      completedAt: snapshot.completedAt,
    },
    snapshot.id
  );
}

// =========================================================================
// Projection Goals (Sección "Proyección" — Finanzas Personales Argentina)
// =========================================================================

const ALLOWED_PROJECTION_TEMPLATES = new Set<ProjectionTemplateType>([
  'monoambiente',
  'jubilacion',
  'fondo_emergencia',
  'personalizada',
]);

const ALLOWED_PROJECTION_ICONS = new Set<ProjectionIconKey>([
  'monoambiente',
  'jubilacion',
  'fondo_emergencia',
  'viaje',
  'vivienda',
  'meta_custom',
]);

const ALLOWED_PROJECTION_PERIODS = new Set<number>([0, 3, 6, 12]);

export interface ProjectionGoalInput {
  templateType: ProjectionTemplateType;
  iconKey: ProjectionIconKey;
  name: string;
  currency: 'ARS' | 'USD';
  targetAmount: number;
  savedAmount: number;
  annualReturnPct: number;
  analysisPeriodMonths: 0 | 3 | 6 | 12;
  manualMonthlySavingsUsd: number;
  mepRateRef: number;
  detailsJson: string;
  notes: string;
}

function sanitizeProjectionNumber(val: number, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, roundMoney(num)));
}

function sanitizeProjectionCurrency(val: string): 'ARS' | 'USD' {
  return val === 'USD' ? 'USD' : 'ARS';
}

export function subscribeProjectionGoals(
  uid: string,
  onData: (items: ProjectionGoal[]) => void,
  onErrorMsg?: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/projections`;
  const q = query(
    collection(db, 'users', uid, 'projections'),
    where('ownerId', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const data = d.data();
        const templateRaw = String(data.templateType || 'personalizada') as ProjectionTemplateType;
        const iconRaw = String(data.iconKey || 'meta_custom') as ProjectionIconKey;
        const periodRaw = Number(data.analysisPeriodMonths ?? 6);
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          templateType: ALLOWED_PROJECTION_TEMPLATES.has(templateRaw) ? templateRaw : 'personalizada',
          iconKey: ALLOWED_PROJECTION_ICONS.has(iconRaw) ? iconRaw : 'meta_custom',
          name: String(data.name || ''),
          currency: sanitizeProjectionCurrency(String(data.currency || 'USD')),
          targetAmount: Number(data.targetAmount || 0),
          savedAmount: Number(data.savedAmount || 0),
          annualReturnPct: Number(data.annualReturnPct || 0),
          analysisPeriodMonths: (ALLOWED_PROJECTION_PERIODS.has(periodRaw) ? periodRaw : 6) as 0 | 3 | 6 | 12,
          manualMonthlySavingsUsd: Number(data.manualMonthlySavingsUsd || 0),
          mepRateRef: Number(data.mepRateRef || 1250),
          detailsJson: String(data.detailsJson || '{}'),
          notes: String(data.notes || ''),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        } as ProjectionGoal;
      });
      // Más recientes primero (tolera timestamps pendientes de servidor offline)
      items.sort((a, b) => {
        const ta =
          typeof (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis === 'function'
            ? (a.createdAt as { toMillis: () => number }).toMillis()
            : 0;
        const tb =
          typeof (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis === 'function'
            ? (b.createdAt as { toMillis: () => number }).toMillis()
            : 0;
        return tb - ta;
      });
      onData(items);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      console.error('Error subscribing projection goals:', err);
      onErrorMsg?.('No se pudieron sincronizar tus metas de proyección.');
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function createProjectionGoal(
  uid: string,
  input: ProjectionGoalInput
): Promise<ProjectionGoal> {
  const id = assertSafeId('prj');
  const path = `users/${uid}/projections/${id}`;
  const name = clampStr(input.name, 100);
  if (!name) throw new Error('Ingresá un nombre para tu meta.');
  const targetAmount = sanitizeProjectionNumber(input.targetAmount, 0.01, 999999999999, 0);
  if (targetAmount <= 0) throw new Error('El monto objetivo debe ser mayor a cero.');

  const payload = {
    ownerId: uid,
    templateType: ALLOWED_PROJECTION_TEMPLATES.has(input.templateType)
      ? input.templateType
      : 'personalizada',
    iconKey: ALLOWED_PROJECTION_ICONS.has(input.iconKey) ? input.iconKey : 'meta_custom',
    name,
    currency: sanitizeProjectionCurrency(input.currency),
    targetAmount,
    savedAmount: sanitizeProjectionNumber(input.savedAmount, 0, 999999999999, 0),
    annualReturnPct: sanitizeProjectionNumber(input.annualReturnPct, 0, 50, 0),
    analysisPeriodMonths: (ALLOWED_PROJECTION_PERIODS.has(input.analysisPeriodMonths)
      ? input.analysisPeriodMonths
      : 6) as 0 | 3 | 6 | 12,
    manualMonthlySavingsUsd: sanitizeProjectionNumber(
      input.manualMonthlySavingsUsd,
      0,
      999999999999,
      0
    ),
    mepRateRef: sanitizeProjectionNumber(input.mepRateRef, 1, 100000000, 1250),
    detailsJson: clampStr(input.detailsJson || '{}', 1500),
    notes: clampStr(input.notes || '', 300),
  };

  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'projections', id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );

  return { id, ...payload };
}

export async function updateProjectionGoal(
  uid: string,
  id: string,
  patch: Partial<ProjectionGoalInput>
): Promise<void> {
  const path = `users/${uid}/projections/${id}`;
  const updateData: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.templateType !== undefined && ALLOWED_PROJECTION_TEMPLATES.has(patch.templateType)) {
    updateData.templateType = patch.templateType;
  }
  if (patch.iconKey !== undefined && ALLOWED_PROJECTION_ICONS.has(patch.iconKey)) {
    updateData.iconKey = patch.iconKey;
  }
  if (patch.name !== undefined) {
    const cleanName = clampStr(patch.name, 100);
    if (!cleanName) throw new Error('El nombre de la meta no puede quedar vacío.');
    updateData.name = cleanName;
  }
  if (patch.currency !== undefined) {
    updateData.currency = sanitizeProjectionCurrency(patch.currency);
  }
  if (patch.targetAmount !== undefined) {
    const cleanTarget = sanitizeProjectionNumber(patch.targetAmount, 0.01, 999999999999, 0);
    if (cleanTarget <= 0) throw new Error('El monto objetivo debe ser mayor a cero.');
    updateData.targetAmount = cleanTarget;
  }
  if (patch.savedAmount !== undefined) {
    updateData.savedAmount = sanitizeProjectionNumber(patch.savedAmount, 0, 999999999999, 0);
  }
  if (patch.annualReturnPct !== undefined) {
    updateData.annualReturnPct = sanitizeProjectionNumber(patch.annualReturnPct, 0, 50, 0);
  }
  if (
    patch.analysisPeriodMonths !== undefined &&
    ALLOWED_PROJECTION_PERIODS.has(patch.analysisPeriodMonths)
  ) {
    updateData.analysisPeriodMonths = patch.analysisPeriodMonths;
  }
  if (patch.manualMonthlySavingsUsd !== undefined) {
    updateData.manualMonthlySavingsUsd = sanitizeProjectionNumber(
      patch.manualMonthlySavingsUsd,
      0,
      999999999999,
      0
    );
  }
  if (patch.mepRateRef !== undefined) {
    updateData.mepRateRef = sanitizeProjectionNumber(patch.mepRateRef, 1, 100000000, 1250);
  }
  if (patch.detailsJson !== undefined) {
    updateData.detailsJson = clampStr(patch.detailsJson || '{}', 1500);
  }
  if (patch.notes !== undefined) {
    updateData.notes = clampStr(patch.notes || '', 300);
  }

  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'projections', id), updateData),
    OperationType.UPDATE,
    path
  );
}

export async function removeProjectionGoal(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/projections/${id}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'projections', id)),
    OperationType.DELETE,
    path
  );
}

// ============================================================
// Cuidado personal / Fitness & Bienestar (Gym, Correr, Yoga, Meditación, Peso y Cintura)
// ============================================================

const ALLOWED_FITNESS_ACTIVITIES = new Set<FitnessActivityType>([
  'gym',
  'correr',
  'yoga',
  'meditacion',
  'caminata',
  'pilates',
  'movilidad',
  'otro',
]);
const ALLOWED_FITNESS_INTENSITY = new Set<FitnessIntensity>(['suave', 'moderada', 'alta']);
const ALLOWED_FITNESS_MOOD = new Set<FitnessMood>(['cansada', 'baja', 'bien', 'genial']);
const ALLOWED_FITNESS_ENERGY = new Set<FitnessEnergyLevel>(['baja', 'media', 'alta']);
const ALLOWED_FITNESS_SLEEP = new Set<FitnessSleepQuality>(['mal', 'regular', 'bien']);

export interface FitnessWorkoutInput {
  activity: FitnessActivityType;
  title: string;
  date: string;
  durationMin: number;
  distanceKm: number;
  paceMinPerKm: string;
  caloriesEst: number;
  intensity: FitnessIntensity;
  energyMood: FitnessMood;
  exercisesText: string;
  notes: string;
}

export interface FitnessCheckinInput {
  date: string;
  weightKg: number;
  waistCm: number;
  abdomenCm: number;
  hipCm: number;
  energy: FitnessEnergyLevel;
  sleepQuality: FitnessSleepQuality;
  waterLiters: number;
  notes: string;
}

export interface FitnessProfileInput {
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
}

export function defaultFitnessProfile(uid: string): FitnessProfile {
  return {
    ownerId: uid,
    heightCm: 0,
    startWeightKg: 0,
    goalWeightKg: 0,
    startWaistCm: 0,
    goalWaistCm: 0,
    weeklyGymGoal: 3,
    weeklyRunGoal: 2,
    weeklyYogaGoal: 2,
    weeklyMeditationGoal: 4,
    dailyWaterGoalL: 2,
    dailyStepsGoal: 8000,
    notes: '',
  };
}

function sanitizeDateYmd(raw: string): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function sanitizeFitnessNum(val: number, min: number, max: number, fallback: number, decimals = 1): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(num * factor) / factor;
  return Math.min(max, Math.max(min, rounded));
}

export function subscribeFitnessProfile(
  uid: string,
  onData: (profile: FitnessProfile) => void,
  onErrorMsg?: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/private/fitnessProfile`;
  const ref = doc(db, 'users', uid, 'private', 'fitnessProfile');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(defaultFitnessProfile(uid));
        return;
      }
      const d = snap.data();
      onData({
        ownerId: String(d.ownerId || uid),
        heightCm: Number(d.heightCm || 0),
        startWeightKg: Number(d.startWeightKg || 0),
        goalWeightKg: Number(d.goalWeightKg || 0),
        startWaistCm: Number(d.startWaistCm || 0),
        goalWaistCm: Number(d.goalWaistCm || 0),
        weeklyGymGoal: Number(d.weeklyGymGoal ?? 3),
        weeklyRunGoal: Number(d.weeklyRunGoal ?? 2),
        weeklyYogaGoal: Number(d.weeklyYogaGoal ?? 2),
        weeklyMeditationGoal: Number(d.weeklyMeditationGoal ?? 4),
        dailyWaterGoalL: Number(d.dailyWaterGoalL ?? 2),
        dailyStepsGoal: Number(d.dailyStepsGoal ?? 8000),
        notes: String(d.notes || ''),
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      });
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      console.error('Error subscribing fitnessProfile:', err);
      onErrorMsg?.('No se pudo sincronizar tu plan de cuidado personal.');
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

export async function saveFitnessProfile(
  uid: string,
  input: FitnessProfileInput
): Promise<void> {
  const path = `users/${uid}/private/fitnessProfile`;
  const ref = doc(db, 'users', uid, 'private', 'fitnessProfile');
  const existingSnap = await getDoc(ref);
  const payload = {
    ownerId: uid,
    heightCm: sanitizeFitnessNum(input.heightCm, 0, 250, 0, 1),
    startWeightKg: sanitizeFitnessNum(input.startWeightKg, 0, 300, 0, 1),
    goalWeightKg: sanitizeFitnessNum(input.goalWeightKg, 0, 300, 0, 1),
    startWaistCm: sanitizeFitnessNum(input.startWaistCm, 0, 220, 0, 1),
    goalWaistCm: sanitizeFitnessNum(input.goalWaistCm, 0, 220, 0, 1),
    weeklyGymGoal: sanitizeFitnessNum(input.weeklyGymGoal, 0, 14, 3, 0),
    weeklyRunGoal: sanitizeFitnessNum(input.weeklyRunGoal, 0, 14, 2, 0),
    weeklyYogaGoal: sanitizeFitnessNum(input.weeklyYogaGoal, 0, 21, 2, 0),
    weeklyMeditationGoal: sanitizeFitnessNum(input.weeklyMeditationGoal, 0, 21, 4, 0),
    dailyWaterGoalL: sanitizeFitnessNum(input.dailyWaterGoalL, 0, 10, 2, 1),
    dailyStepsGoal: sanitizeFitnessNum(input.dailyStepsGoal, 0, 50000, 8000, 0),
    notes: clampStr(input.notes || '', 300),
  };

  if (existingSnap.exists()) {
    const { ownerId: _ignoreOwner, ...updateFields } = payload;
    await settleFirestoreWrite(
      updateDoc(ref, { ...updateFields, updatedAt: serverTimestamp() }),
      OperationType.UPDATE,
      path
    );
  } else {
    await settleFirestoreWrite(
      setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      path
    );
  }
}

export function subscribeFitnessWorkouts(
  uid: string,
  onData: (items: FitnessWorkout[]) => void,
  onErrorMsg?: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/fitnessWorkouts`;
  const q = query(
    collection(db, 'users', uid, 'fitnessWorkouts'),
    where('ownerId', '==', uid),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: FitnessWorkout[] = snap.docs.map((d) => {
        const data = d.data();
        const actRaw = String(data.activity || 'gym') as FitnessActivityType;
        const intRaw = String(data.intensity || 'moderada') as FitnessIntensity;
        const moodRaw = String(data.energyMood || 'bien') as FitnessMood;
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          activity: ALLOWED_FITNESS_ACTIVITIES.has(actRaw) ? actRaw : 'otro',
          title: String(data.title || 'Entrenamiento'),
          date: sanitizeDateYmd(String(data.date || '')),
          durationMin: Number(data.durationMin || 0),
          distanceKm: Number(data.distanceKm || 0),
          paceMinPerKm: String(data.paceMinPerKm || ''),
          caloriesEst: Number(data.caloriesEst || 0),
          intensity: ALLOWED_FITNESS_INTENSITY.has(intRaw) ? intRaw : 'moderada',
          energyMood: ALLOWED_FITNESS_MOOD.has(moodRaw) ? moodRaw : 'bien',
          exercisesText: String(data.exercisesText || ''),
          notes: String(data.notes || ''),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      items.sort((a, b) => {
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        const ta =
          typeof (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis === 'function'
            ? (a.createdAt as { toMillis: () => number }).toMillis()
            : 0;
        const tb =
          typeof (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis === 'function'
            ? (b.createdAt as { toMillis: () => number }).toMillis()
            : 0;
        return tb - ta;
      });
      onData(items);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      console.error('Error subscribing fitnessWorkouts:', err);
      onErrorMsg?.('No se pudieron sincronizar tus entrenos.');
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function createFitnessWorkout(
  uid: string,
  input: FitnessWorkoutInput
): Promise<FitnessWorkout> {
  const id = assertSafeId('fwk');
  const path = `users/${uid}/fitnessWorkouts/${id}`;
  const title = clampStr(input.title, 100);
  if (!title) throw new Error('Ingresá un título para tu entrenamiento.');

  const payload = {
    ownerId: uid,
    activity: ALLOWED_FITNESS_ACTIVITIES.has(input.activity) ? input.activity : 'gym',
    title,
    date: sanitizeDateYmd(input.date),
    durationMin: sanitizeFitnessNum(input.durationMin, 1, 600, 30, 0),
    distanceKm: sanitizeFitnessNum(input.distanceKm, 0, 200, 0, 2),
    paceMinPerKm: clampStr(input.paceMinPerKm || '', 16),
    caloriesEst: sanitizeFitnessNum(input.caloriesEst, 0, 5000, 0, 0),
    intensity: ALLOWED_FITNESS_INTENSITY.has(input.intensity) ? input.intensity : 'moderada',
    energyMood: ALLOWED_FITNESS_MOOD.has(input.energyMood) ? input.energyMood : 'bien',
    exercisesText: clampStr(input.exercisesText || '', 500),
    notes: clampStr(input.notes || '', 300),
  };

  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'fitnessWorkouts', id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );

  return { id, ...payload };
}

export async function updateFitnessWorkout(
  uid: string,
  id: string,
  patch: Partial<FitnessWorkoutInput>
): Promise<void> {
  const path = `users/${uid}/fitnessWorkouts/${id}`;
  const updateData: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.activity !== undefined && ALLOWED_FITNESS_ACTIVITIES.has(patch.activity)) {
    updateData.activity = patch.activity;
  }
  if (patch.title !== undefined) {
    const clean = clampStr(patch.title, 100);
    if (!clean) throw new Error('El título no puede quedar vacío.');
    updateData.title = clean;
  }
  if (patch.date !== undefined) updateData.date = sanitizeDateYmd(patch.date);
  if (patch.durationMin !== undefined) {
    updateData.durationMin = sanitizeFitnessNum(patch.durationMin, 1, 600, 30, 0);
  }
  if (patch.distanceKm !== undefined) {
    updateData.distanceKm = sanitizeFitnessNum(patch.distanceKm, 0, 200, 0, 2);
  }
  if (patch.paceMinPerKm !== undefined) {
    updateData.paceMinPerKm = clampStr(patch.paceMinPerKm || '', 16);
  }
  if (patch.caloriesEst !== undefined) {
    updateData.caloriesEst = sanitizeFitnessNum(patch.caloriesEst, 0, 5000, 0, 0);
  }
  if (patch.intensity !== undefined && ALLOWED_FITNESS_INTENSITY.has(patch.intensity)) {
    updateData.intensity = patch.intensity;
  }
  if (patch.energyMood !== undefined && ALLOWED_FITNESS_MOOD.has(patch.energyMood)) {
    updateData.energyMood = patch.energyMood;
  }
  if (patch.exercisesText !== undefined) {
    updateData.exercisesText = clampStr(patch.exercisesText || '', 500);
  }
  if (patch.notes !== undefined) {
    updateData.notes = clampStr(patch.notes || '', 300);
  }

  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'fitnessWorkouts', id), updateData),
    OperationType.UPDATE,
    path
  );
}

export async function removeFitnessWorkout(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/fitnessWorkouts/${id}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'fitnessWorkouts', id)),
    OperationType.DELETE,
    path
  );
}

export function subscribeFitnessCheckins(
  uid: string,
  onData: (items: FitnessCheckin[]) => void,
  onErrorMsg?: (msg: string) => void
): Unsubscribe {
  const path = `users/${uid}/fitnessCheckins`;
  const q = query(
    collection(db, 'users', uid, 'fitnessCheckins'),
    where('ownerId', '==', uid),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: FitnessCheckin[] = snap.docs.map((d) => {
        const data = d.data();
        const enRaw = String(data.energy || 'media') as FitnessEnergyLevel;
        const slRaw = String(data.sleepQuality || 'bien') as FitnessSleepQuality;
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          date: sanitizeDateYmd(String(data.date || '')),
          weightKg: Number(data.weightKg || 0),
          waistCm: Number(data.waistCm || 0),
          abdomenCm: Number(data.abdomenCm || 0),
          hipCm: Number(data.hipCm || 0),
          energy: ALLOWED_FITNESS_ENERGY.has(enRaw) ? enRaw : 'media',
          sleepQuality: ALLOWED_FITNESS_SLEEP.has(slRaw) ? slRaw : 'bien',
          waterLiters: Number(data.waterLiters || 0),
          notes: String(data.notes || ''),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      items.sort((a, b) => b.date.localeCompare(a.date));
      onData(items);
    },
    (err) => {
      if (isOfflineFirestoreError(err)) return;
      console.error('Error subscribing fitnessCheckins:', err);
      onErrorMsg?.('No se pudieron sincronizar tus registros de peso y medidas.');
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function createFitnessCheckin(
  uid: string,
  input: FitnessCheckinInput
): Promise<FitnessCheckin> {
  const id = assertSafeId('fchk');
  const path = `users/${uid}/fitnessCheckins/${id}`;
  const weightKg = sanitizeFitnessNum(input.weightKg, 25, 300, 0, 1);
  if (weightKg < 25) throw new Error('Ingresá tu peso actual en kg.');

  const payload = {
    ownerId: uid,
    date: sanitizeDateYmd(input.date),
    weightKg,
    waistCm: sanitizeFitnessNum(input.waistCm, 0, 220, 0, 1),
    abdomenCm: sanitizeFitnessNum(input.abdomenCm, 0, 220, 0, 1),
    hipCm: sanitizeFitnessNum(input.hipCm, 0, 220, 0, 1),
    energy: ALLOWED_FITNESS_ENERGY.has(input.energy) ? input.energy : 'media',
    sleepQuality: ALLOWED_FITNESS_SLEEP.has(input.sleepQuality) ? input.sleepQuality : 'bien',
    waterLiters: sanitizeFitnessNum(input.waterLiters, 0, 10, 0, 1),
    notes: clampStr(input.notes || '', 300),
  };

  await settleFirestoreWrite(
    setDoc(doc(db, 'users', uid, 'fitnessCheckins', id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );

  return { id, ...payload };
}

export async function updateFitnessCheckin(
  uid: string,
  id: string,
  patch: Partial<FitnessCheckinInput>
): Promise<void> {
  const path = `users/${uid}/fitnessCheckins/${id}`;
  const updateData: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.date !== undefined) updateData.date = sanitizeDateYmd(patch.date);
  if (patch.weightKg !== undefined) {
    const w = sanitizeFitnessNum(patch.weightKg, 25, 300, 0, 1);
    if (w < 25) throw new Error('Ingresá un peso válido en kg.');
    updateData.weightKg = w;
  }
  if (patch.waistCm !== undefined) updateData.waistCm = sanitizeFitnessNum(patch.waistCm, 0, 220, 0, 1);
  if (patch.abdomenCm !== undefined) updateData.abdomenCm = sanitizeFitnessNum(patch.abdomenCm, 0, 220, 0, 1);
  if (patch.hipCm !== undefined) updateData.hipCm = sanitizeFitnessNum(patch.hipCm, 0, 220, 0, 1);
  if (patch.energy !== undefined && ALLOWED_FITNESS_ENERGY.has(patch.energy)) {
    updateData.energy = patch.energy;
  }
  if (patch.sleepQuality !== undefined && ALLOWED_FITNESS_SLEEP.has(patch.sleepQuality)) {
    updateData.sleepQuality = patch.sleepQuality;
  }
  if (patch.waterLiters !== undefined) {
    updateData.waterLiters = sanitizeFitnessNum(patch.waterLiters, 0, 10, 0, 1);
  }
  if (patch.notes !== undefined) updateData.notes = clampStr(patch.notes || '', 300);

  await settleFirestoreWrite(
    updateDoc(doc(db, 'users', uid, 'fitnessCheckins', id), updateData),
    OperationType.UPDATE,
    path
  );
}

export async function removeFitnessCheckin(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/fitnessCheckins/${id}`;
  await settleFirestoreWrite(
    deleteDoc(doc(db, 'users', uid, 'fitnessCheckins', id)),
    OperationType.DELETE,
    path
  );
}

