import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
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
} from '../types.ts';
import { deleteInvoiceFileBlob, saveInvoiceFileBlob } from './invoiceFileStore.ts';
import { roundMoney } from './currency.ts';
import { AUTHORIZED_EMAIL, db, handleFirestoreError, OperationType } from './firebase.ts';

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

async function safeGetDoc(ref: ReturnType<typeof doc>) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return getDocFromCache(ref);
  }
  return Promise.race([
    getDoc(ref),
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('offline-timeout')), 2500);
    }),
  ]).catch(() => getDocFromCache(ref));
}

export async function ensureOwnerBootstrap(user: User): Promise<void> {
  if (!user.uid || user.email !== AUTHORIZED_EMAIL || !user.emailVerified) {
    throw new Error('Acceso privado no autorizado.');
  }

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const userSnap = await safeGetDoc(userRef);
    if (!userSnap.exists()) {
      const writePromise = setDoc(userRef, {
        ownerId: user.uid,
        email: AUTHORIZED_EMAIL,
        displayName: clampStr(user.displayName || 'Cely', 80) || 'Cely',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        await writePromise;
      }
    }
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  const settingsPath = `users/${user.uid}/private/settings`;
  const settingsRef = doc(db, 'users', user.uid, 'private', 'settings');
  try {
    const settingsSnap = await safeGetDoc(settingsRef);
    if (!settingsSnap.exists()) {
      const writePromise = setDoc(settingsRef, {
        ownerId: user.uid,
        defaultCurrency: 'ARS',
        displayName: clampStr(user.displayName || 'Cely', 80) || 'Cely',
        showConvertedTotals: false,
        monthlyBudgetAlertPct: 80,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        await writePromise;
      }
    }
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, settingsPath);
  }

  const securityPath = `users/${user.uid}/private/security`;
  const securityRef = doc(db, 'users', user.uid, 'private', 'security');
  try {
    const secSnap = await safeGetDoc(securityRef);
    if (!secSnap.exists()) {
      const writePromise = setDoc(securityRef, {
        ownerId: user.uid,
        pinEnabled: false,
        pinHash: '',
        pinSalt: '',
        pinUpdatedAt: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        await writePromise;
      }
    }
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, securityPath);
  }

  const serviceRatesPath = `users/${user.uid}/private/serviceRates`;
  const serviceRatesRef = doc(db, 'users', user.uid, 'private', 'serviceRates');
  try {
    const ratesSnap = await safeGetDoc(serviceRatesRef);
    if (!ratesSnap.exists()) {
      const writePromise = setDoc(serviceRatesRef, {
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
      });
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        await writePromise;
      }
    }
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, serviceRatesPath);
  }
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
  const description = clampStr(input.description, 120);
  const category = clampStr(input.category, 50);
  const notes = clampStr(input.notes || '', 300);
  const amount = roundMoney(input.amount);
  if (!description || !category || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error('Revisa los datos del movimiento antes de guardar.');
  }
  try {
    await setDoc(doc(db, 'users', uid, 'transactions', id), {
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
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTransaction(
  uid: string,
  id: string,
  input: TransactionInput
): Promise<void> {
  const path = `users/${uid}/transactions/${id}`;
  const description = clampStr(input.description, 120);
  const category = clampStr(input.category, 50);
  const notes = clampStr(input.notes || '', 300);
  const amount = roundMoney(input.amount);
  if (!description || !category || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error('Revisa los datos del movimiento antes de guardar.');
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'transactions', id), {
      type: input.type,
      description,
      amount,
      currency: input.currency,
      category,
      date: input.date,
      notes,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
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

  try {
    await setDoc(doc(db, 'users', uid, 'invoices', id), {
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
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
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

  try {
    await updateDoc(doc(db, 'users', uid, 'invoices', id), {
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
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeInvoice(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/invoices/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'invoices', id));
    await deleteInvoiceFileBlob(id);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function removeTransaction(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/transactions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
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
  try {
    await setDoc(doc(db, 'users', uid, 'budgets', id), {
      ownerId: uid,
      name,
      scope: input.scope,
      category,
      limitAmount,
      currency: input.currency,
      period: input.period,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateBudget(uid: string, id: string, input: BudgetInput): Promise<void> {
  const path = `users/${uid}/budgets/${id}`;
  const name = clampStr(input.name, 80);
  const category = clampStr(input.scope === 'general' ? 'General' : input.category, 50);
  const limitAmount = roundMoney(input.limitAmount);
  if (!name || !category || limitAmount <= 0 || !/^\d{4}-\d{2}$/.test(input.period)) {
    throw new Error('Revisa los datos del presupuesto.');
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'budgets', id), {
      name,
      scope: input.scope,
      category,
      limitAmount,
      currency: input.currency,
      period: input.period,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeBudget(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/budgets/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'budgets', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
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
  try {
    await setDoc(doc(db, 'users', uid, 'goals', id), {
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
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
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
  try {
    await updateDoc(doc(db, 'users', uid, 'goals', id), {
      name,
      description,
      targetAmount,
      savedAmount,
      currency: input.currency,
      targetDate,
      illustration: input.illustration,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeGoal(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/goals/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'goals', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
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

  try {
    await batch.commit();
    return { completedNow };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/goals/${goal.id}`);
  }
}

export async function markGoalCompleted(uid: string, goal: Goal): Promise<void> {
  const path = `users/${uid}/goals/${goal.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'goals', goal.id), {
      savedAmount: goal.savedAmount,
      status: 'completed',
      completedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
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
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'settings'), {
      defaultCurrency: settings.defaultCurrency,
      displayName,
      showConvertedTotals: settings.showConvertedTotals,
      monthlyBudgetAlertPct: alertPct,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveSecurityPin(
  uid: string,
  payload: { pinHash: string; pinSalt: string; pinUpdatedAt: string }
): Promise<void> {
  const path = `users/${uid}/private/security`;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'security'), {
      pinEnabled: true,
      pinHash: payload.pinHash,
      pinSalt: payload.pinSalt,
      pinUpdatedAt: payload.pinUpdatedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function disableSecurityPin(uid: string): Promise<void> {
  const path = `users/${uid}/private/security`;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'security'), {
      pinEnabled: false,
      pinHash: '',
      pinSalt: '',
      pinUpdatedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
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

  try {
    const snap = await safeGetDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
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
      });
    } else {
      await updateDoc(ref, {
        pilatesPresencialAmount,
        pilatesPresencialCurrency: input.pilatesPresencialCurrency,
        pilatesOnlineAmount,
        pilatesOnlineCurrency: input.pilatesOnlineCurrency,
        coachingOnlineAmount,
        coachingOnlineCurrency: input.coachingOnlineCurrency,
        ratesUpdatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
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
  try {
    await setDoc(doc(db, 'users', uid, 'servicePlans', id), {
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
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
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
  try {
    await updateDoc(doc(db, 'users', uid, 'servicePlans', id), {
      serviceType: input.serviceType || 'secretaria_async',
      name,
      hoursPerMonth,
      amount,
      currency: input.currency,
      rateUpdatedAt,
      notes,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeServicePlan(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/servicePlans/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'servicePlans', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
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
  try {
    await setDoc(doc(db, 'users', uid, 'paymentReminders', id), {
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
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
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
  try {
    await updateDoc(doc(db, 'users', uid, 'paymentReminders', id), {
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
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removePaymentReminder(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/paymentReminders/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'paymentReminders', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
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
  try {
    await setDoc(doc(db, 'users', uid, 'automationRules', id), {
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
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    return null;
  }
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
  try {
    await updateDoc(doc(db, 'users', uid, 'automationRules', id), {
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
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markAutomationRuleApplied(
  uid: string,
  id: string,
  period: string
): Promise<void> {
  const path = `users/${uid}/automationRules/${id}`;
  if (!/^\d{4}-\d{2}$/.test(period)) return;
  try {
    await updateDoc(doc(db, 'users', uid, 'automationRules', id), {
      lastAppliedPeriod: period,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeAutomationRule(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/automationRules/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'automationRules', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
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

  try {
    const snap = await safeGetDoc(ref).catch(() => null);
    if (!snap || !snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        factKey,
        category,
        topic,
        content,
        sourceSnippet,
        active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        category,
        topic,
        content,
        sourceSnippet,
        active,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isOfflineFirestoreError(err)) return;
    handleFirestoreError(err, OperationType.WRITE, path);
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

  try {
    await setDoc(doc(db, 'users', uid, 'claraMessages', id), {
      ownerId: uid,
      sender: input.sender,
      text,
      channel: input.channel,
      period,
      viaVoice: Boolean(input.viaVoice),
      actionSummary,
      createdAtMs: nowMs,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    if (isOfflineFirestoreError(err)) return;
    handleFirestoreError(err, OperationType.CREATE, path);
  }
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
    await batch.commit();
  } catch {
    // Non-critical background cleanup
  }
}

