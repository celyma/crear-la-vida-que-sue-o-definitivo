import {
  addHourToTime,
  formatAgendaDateEs,
  getAgendaKindLabel,
  inferAgendaCategory,
  normalizeAgendaText,
} from './agendaHelpers.ts';
import { getTodayDateStr, roundMoney } from './currency.ts';
import {
  contributeToGoal,
  createAgendaItem,
  createAutomationRule,
  createBudget,
  createGoal,
  createInvoice,
  createPaymentReminder,
  createServicePlan,
  createTransaction,
  removeAgendaItem,
  removeAutomationRule,
  removeBudget,
  removeGoal,
  removeInvoice,
  removePaymentReminder,
  removeServicePlan,
  removeTransaction,
  restoreAgendaItem,
  toggleAgendaItemComplete,
  updateAgendaItem,
  updateAutomationRule,
  updateBudget,
  updateGoal,
  updateInvoice,
  updatePaymentReminder,
  updateServicePlan,
  updateSettings,
  updateTransaction,
  upsertClaraMemory,
  upsertServiceRates,
} from './firestoreService.ts';
import {
  buildIncomeInputFromInvoice,
  findMatchingIncomeForInvoice,
} from './invoiceCollection.ts';
import { DEFAULT_PAYMENT_REMINDERS } from './paymentReminders.ts';
import {
  buildGoalDescription,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  INVOICE_ACTIVITIES,
  INVOICE_VOUCHER_TYPES,
  parseGoalMeta,
  type AgendaCategory,
  type AgendaItem,
  type AgendaItemKind,
  type AgendaPriority,
  type AgendaRecurrence,
  type AutomationCadence,
  type AutomationRule,
  type AutomationRuleKind,
  type AutomationStreamType,
  type Budget,
  type ClaraActionCard,
  type ClaraDataAction,
  type ClaraMemoryDraft,
  type CurrencyCode,
  type Goal,
  type GoalIllustrationKey,
  type Invoice,
  type InvoiceVoucherType,
  type PaymentReminder,
  type PilatesWorkMode,
  type ServicePlanRate,
  type Transaction,
  type UserServiceRates,
  type UserSettings,
} from '../types.ts';

export interface ClaraExecutionContext {
  selectedPeriod: string;
  defaultCurrency: CurrencyCode;
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  invoices: Invoice[];
  paymentReminders: PaymentReminder[];
  serviceRates: UserServiceRates | null;
  servicePlans: ServicePlanRate[];
  automationRules: AutomationRule[];
  agendaItems: AgendaItem[];
  settings: UserSettings;
  runPendingAutomations: () => Promise<void>;
  onCelebration: (goalName: string) => void;
  onSyncAgendaToGoogle?: (op: 'upsert' | 'delete', item: AgendaItem) => void;
}

export interface ClaraExecutionResult {
  appliedChanges: string[];
  appliedCards: ClaraActionCard[];
  memoryTopics: string[];
  failedChanges: string[];
}

function norm(raw: string | undefined): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function clampStr(raw: string | undefined, max: number): string {
  return (raw || '').trim().slice(0, max);
}

function sanitizeCurrency(raw: string | undefined, fallback: CurrencyCode): CurrencyCode {
  if (raw === 'ARS' || raw === 'USD' || raw === 'EUR') return raw;
  return fallback;
}

function sanitizeYmd(raw: string | undefined, fallback: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return raw.trim();
  return fallback;
}

function sanitizePeriod(raw: string | undefined, fallback: string): string {
  if (raw && /^\d{4}-\d{2}$/.test(raw.trim())) return raw.trim();
  return fallback;
}

function sanitizeCategory(
  raw: string | undefined,
  txType: 'income' | 'expense'
): string {
  const clean = (raw || '').trim();
  const list = txType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const exact = list.find((c) => norm(c) === norm(clean));
  if (exact) return exact;
  return clean ? clean.slice(0, 50) : txType === 'income' ? 'Otros ingresos' : 'Otros gastos';
}

function findGoalMatch(goals: Goal[], targetId?: string, targetName?: string): Goal | undefined {
  if (targetId) {
    const byId = goals.find((g) => g.id === targetId);
    if (byId) return byId;
  }
  const n = norm(targetName);
  if (!n) return undefined;
  return (
    goals.find((g) => norm(g.name) === n) ||
    goals.find((g) => norm(g.name).includes(n) || n.includes(norm(g.name)))
  );
}

function findTransactionMatch(
  transactions: Transaction[],
  targetId?: string,
  targetName?: string
): Transaction | undefined {
  if (targetId) {
    const byId = transactions.find((t) => t.id === targetId);
    if (byId) return byId;
  }
  const n = norm(targetName);
  const ordered = [...transactions].sort((a, b) => b.date.localeCompare(a.date));
  if (!n) return ordered[0];
  return (
    ordered.find((t) => norm(t.description) === n) ||
    ordered.find(
      (t) =>
        norm(`${t.description} ${t.category}`).includes(n) ||
        (norm(t.description).length >= 3 && n.includes(norm(t.description)))
    )
  );
}

function findBudgetMatch(
  budgets: Budget[],
  selectedPeriod: string,
  targetId?: string,
  targetName?: string,
  periodHint?: string
): Budget | undefined {
  if (targetId) {
    const byId = budgets.find((b) => b.id === targetId);
    if (byId) return byId;
  }
  const n = norm(targetName);
  const period = sanitizePeriod(periodHint, selectedPeriod);
  const preferredPool = budgets.filter((b) => b.period === period);
  const pool = preferredPool.length > 0 ? preferredPool : budgets;
  if (!n) return undefined;
  return (
    pool.find((b) => norm(b.name) === n || norm(b.category) === n) ||
    pool.find(
      (b) =>
        norm(`${b.name} ${b.category}`).includes(n) ||
        (norm(b.name).length >= 3 && n.includes(norm(b.name)))
    )
  );
}

function findServicePlanMatch(
  plans: ServicePlanRate[],
  targetId?: string,
  targetName?: string
): ServicePlanRate | undefined {
  if (targetId) {
    const byId = plans.find((p) => p.id === targetId);
    if (byId) return byId;
  }
  const n = norm(targetName);
  if (!n) return undefined;
  return (
    plans.find((p) => norm(p.name) === n) ||
    plans.find((p) => norm(p.name).includes(n) || n.includes(norm(p.name)))
  );
}

function findReminderMatch(
  reminders: PaymentReminder[],
  targetId?: string,
  targetName?: string
): PaymentReminder | undefined {
  if (targetId) {
    const byId = reminders.find((r) => r.id === targetId);
    if (byId) return byId;
  }
  const n = norm(targetName);
  if (!n) return undefined;
  return (
    reminders.find((r) => norm(r.name) === n || norm(r.category) === n) ||
    reminders.find((r) => norm(`${r.name} ${r.category}`).includes(n) || n.includes(norm(r.name)))
  );
}

function findAutomationRuleMatch(
  rules: AutomationRule[],
  targetId?: string,
  targetName?: string
): AutomationRule | undefined {
  if (targetId) {
    const byId = rules.find((r) => r.id === targetId);
    if (byId) return byId;
  }
  const n = norm(targetName);
  if (!n) return undefined;
  return (
    rules.find((r) => norm(r.name) === n || norm(r.platformOrClient) === n) ||
    rules.find(
      (r) =>
        norm(`${r.name} ${r.platformOrClient}`).includes(n) ||
        (norm(r.name).length >= 3 && n.includes(norm(r.name)))
    )
  );
}

function findInvoiceMatch(
  invoices: Invoice[],
  targetId?: string,
  targetName?: string
): Invoice | undefined {
  if (targetId) {
    const byId = invoices.find((inv) => inv.id === targetId);
    if (byId) return byId;
  }
  const n = norm(targetName);
  const ordered = [...invoices].sort((a, b) => b.date.localeCompare(a.date));
  if (!n) return undefined;
  return ordered.find((inv) =>
    norm(`${inv.studioOrClient} ${inv.activity} ${inv.invoiceNumber} ${inv.description}`).includes(n)
  );
}

function inferGoalIllustration(name: string, isMercadoPago?: boolean): GoalIllustrationKey {
  const n = norm(name);
  if (/(vacacion|viaj|escapada)/.test(n)) return 'vacaciones';
  if (/(mudar|mudanza|depto|casa)/.test(n)) return 'mudarme_sola';
  if (/(jubil|retiro|futuro)/.test(n)) return 'jubilacion';
  if (/(feriad)/.test(n)) return 'feriados';
  if (/(gym|gimnasio)/.test(n)) return 'gym';
  if (/(cumple)/.test(n)) return 'cumpleanos';
  if (/(regalo|autoregalo|curso|compu|celu)/.test(n)) return 'autoregalo';
  if (isMercadoPago) return 'metas';
  return 'crear_meta';
}

const VALID_STREAMS = new Set<AutomationStreamType>([
  'finanzas_personales',
  'pilates_estudio',
  'pilates_freelance_online',
  'secretaria_async',
  'membresias_web',
  'productos_digitales_web',
]);

const VALID_KINDS = new Set<AutomationRuleKind>([
  'recurring_income',
  'recurring_expense',
  'auto_allocate',
  'web_tracker',
]);

const VALID_CADENCES = new Set<AutomationCadence>(['monthly', 'weekly', 'biweekly', 'per_sale']);

const VALID_AGENDA_KINDS = new Set<AgendaItemKind>(['event', 'task', 'reminder', 'note']);
const VALID_AGENDA_CATEGORIES = new Set<AgendaCategory>([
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
const VALID_AGENDA_PRIORITIES = new Set<AgendaPriority>(['alta', 'media', 'baja']);
const VALID_AGENDA_RECURRENCES = new Set<AgendaRecurrence>([
  'none',
  'daily',
  'weekly',
  'monthly',
  'yearly',
]);

function snapshotAgendaItem(item: AgendaItem): Omit<AgendaItem, 'createdAt' | 'updatedAt'> {
  return {
    id: item.id,
    ownerId: item.ownerId,
    kind: item.kind,
    title: item.title,
    description: item.description,
    category: item.category,
    priority: item.priority,
    date: item.date,
    startTime: item.startTime,
    endTime: item.endTime,
    completed: item.completed,
    recurrence: item.recurrence,
    source: item.source,
    externalId: item.externalId,
    externalCalendarId: item.externalCalendarId,
    syncState: item.syncState,
    location: item.location,
    parentTaskId: item.parentTaskId,
    completedAt: item.completedAt,
    updatedAtMs: item.updatedAtMs,
  };
}

function normalizeTimeHint(raw: string | undefined): string {
  if (!raw) return '';
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '';
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function findAgendaMatch(
  items: AgendaItem[],
  targetId?: string,
  targetName?: string
): AgendaItem | undefined {
  const active = items.filter((i) => i.syncState !== 'pending_delete');
  if (targetId) {
    const byId = active.find((i) => i.id === targetId);
    if (byId) return byId;
  }
  const n = normalizeAgendaText(targetName || '');
  if (!n) return undefined;
  return (
    active.find((i) => normalizeAgendaText(i.title) === n) ||
    active.find(
      (i) =>
        normalizeAgendaText(i.title).includes(n) ||
        (normalizeAgendaText(i.title).length >= 3 && n.includes(normalizeAgendaText(i.title)))
    )
  );
}

function buildAgendaCardSubtitle(item: Pick<AgendaItem, 'date' | 'startTime' | 'endTime' | 'category'>): string {
  const parts: string[] = [];
  if (item.date) parts.push(formatAgendaDateEs(item.date));
  if (item.startTime) {
    parts.push(item.endTime ? `${item.startTime}–${item.endTime}` : item.startTime);
  }
  return parts.join(' · ');
}

export async function executeClaraDataActionsAndMemories(params: {
  uid: string;
  actions: ClaraDataAction[];
  memoriesToUpsert: ClaraMemoryDraft[];
  context: ClaraExecutionContext;
  runMutation: <T>(fn: () => Promise<T>) => Promise<T>;
}): Promise<ClaraExecutionResult> {
  const { uid, actions, memoriesToUpsert, context, runMutation } = params;
  const appliedChanges: string[] = [];
  const appliedCards: ClaraActionCard[] = [];
  const memoryTopics: string[] = [];
  const failedChanges: string[] = [];

  const today = getTodayDateStr();
  const defaultPeriod = context.selectedPeriod || today.slice(0, 7);
  const defaultDate = today.startsWith(defaultPeriod) ? today : `${defaultPeriod}-15`;

  // Mutable working snapshots so chained actions inside one turn stay consistent
  let workingRates = context.serviceRates;
  const workingGoals = [...context.goals];
  const workingReminders = [...context.paymentReminders];
  const workingAgendaItems = [...context.agendaItems];

  if (actions.length > 0) {
    await runMutation(async () => {
      for (const act of actions) {
        const label = clampStr(act.summaryLabel || act.targetName || act.name || act.description, 60);
        try {
          switch (act.actionType) {
            case 'create_transaction': {
              const txType = act.txType === 'income' ? 'income' : 'expense';
              const amount = roundMoney(Number(act.amount) || 0);
              if (amount <= 0) {
                failedChanges.push(label || 'movimiento sin importe');
                break;
              }
              const category = sanitizeCategory(act.category, txType);
              const description = clampStr(act.description || category, 120);
              const currency = sanitizeCurrency(act.currency, context.defaultCurrency);
              const date = sanitizeYmd(act.date, defaultDate);
              const notes = clampStr(act.notes || 'Registrado por Clara', 300);
              await createTransaction(uid, {
                type: txType,
                description,
                amount,
                currency,
                category,
                date,
                notes,
              });
              appliedChanges.push(
                act.summaryLabel ||
                  `${txType === 'income' ? 'Ingreso' : 'Gasto'}: ${description}`
              );
              break;
            }

            case 'update_transaction': {
              const existing = findTransactionMatch(
                context.transactions,
                act.targetId,
                act.targetName || act.description
              );
              if (!existing) {
                failedChanges.push(label || 'movimiento no encontrado');
                break;
              }
              const nextType = act.txType || existing.type;
              const nextAmount =
                typeof act.amount === 'number' && act.amount > 0
                  ? roundMoney(act.amount)
                  : existing.amount;
              await updateTransaction(uid, existing.id, {
                type: nextType,
                description: clampStr(act.description || existing.description, 120),
                amount: nextAmount,
                currency: sanitizeCurrency(act.currency, existing.currency),
                category: act.category ? sanitizeCategory(act.category, nextType) : existing.category,
                date: sanitizeYmd(act.date, existing.date),
                notes: clampStr(act.notes ?? existing.notes, 300),
              });
              appliedChanges.push(
                act.summaryLabel || `Movimiento actualizado: ${existing.description}`
              );
              break;
            }

            case 'delete_transaction': {
              const existing = findTransactionMatch(
                context.transactions,
                act.targetId,
                act.targetName || act.description
              );
              if (!existing) {
                failedChanges.push(label || 'movimiento no encontrado');
                break;
              }
              await removeTransaction(uid, existing.id);
              appliedChanges.push(
                act.summaryLabel || `Movimiento eliminado: ${existing.description}`
              );
              break;
            }

            case 'update_service_rates': {
              const base: UserServiceRates = workingRates || {
                ownerId: uid,
                pilatesPresencialAmount: 0,
                pilatesPresencialCurrency: context.defaultCurrency,
                pilatesOnlineAmount: 0,
                pilatesOnlineCurrency: context.defaultCurrency,
                coachingOnlineAmount: 0,
                coachingOnlineCurrency: context.defaultCurrency,
                ratesUpdatedAt: today,
              };
              const nextRates = {
                pilatesPresencialAmount:
                  typeof act.pilatesPresencialAmount === 'number' && act.pilatesPresencialAmount >= 0
                    ? roundMoney(act.pilatesPresencialAmount)
                    : base.pilatesPresencialAmount,
                pilatesPresencialCurrency: sanitizeCurrency(
                  act.pilatesPresencialCurrency,
                  base.pilatesPresencialCurrency
                ),
                pilatesOnlineAmount:
                  typeof act.pilatesOnlineAmount === 'number' && act.pilatesOnlineAmount >= 0
                    ? roundMoney(act.pilatesOnlineAmount)
                    : base.pilatesOnlineAmount,
                pilatesOnlineCurrency: sanitizeCurrency(
                  act.pilatesOnlineCurrency,
                  base.pilatesOnlineCurrency
                ),
                coachingOnlineAmount:
                  typeof act.coachingOnlineAmount === 'number' && act.coachingOnlineAmount >= 0
                    ? roundMoney(act.coachingOnlineAmount)
                    : base.coachingOnlineAmount,
                coachingOnlineCurrency: sanitizeCurrency(
                  act.coachingOnlineCurrency,
                  base.coachingOnlineCurrency
                ),
                ratesUpdatedAt: today,
              };
              await upsertServiceRates(uid, nextRates);
              workingRates = { ...base, ...nextRates };
              appliedChanges.push(act.summaryLabel || 'Tarifas actualizadas');
              break;
            }

            case 'create_service_plan': {
              const name = clampStr(act.name || act.targetName, 80);
              const amount = roundMoney(Number(act.amount) || 0);
              if (!name || amount <= 0) {
                failedChanges.push(label || 'plan de Secretaria sin nombre o monto');
                break;
              }
              await createServicePlan(uid, {
                serviceType: 'secretaria_async',
                name,
                hoursPerMonth:
                  typeof act.hoursPerMonth === 'number' && act.hoursPerMonth > 0
                    ? act.hoursPerMonth
                    : 10,
                amount,
                currency: sanitizeCurrency(act.currency, context.defaultCurrency),
                rateUpdatedAt: today,
                notes: clampStr(act.notes || 'Plan creado desde chat con Clara', 200),
              });
              appliedChanges.push(act.summaryLabel || `Plan creado: ${name}`);
              break;
            }

            case 'update_service_plan': {
              const existing = findServicePlanMatch(
                context.servicePlans,
                act.targetId,
                act.targetName || act.name
              );
              if (!existing) {
                failedChanges.push(label || 'plan no encontrado');
                break;
              }
              const nextAmount =
                typeof act.amount === 'number' && act.amount > 0
                  ? roundMoney(act.amount)
                  : existing.amount;
              await updateServicePlan(uid, existing.id, {
                serviceType: existing.serviceType,
                name: clampStr(act.name || existing.name, 80),
                hoursPerMonth:
                  typeof act.hoursPerMonth === 'number' && act.hoursPerMonth > 0
                    ? act.hoursPerMonth
                    : existing.hoursPerMonth,
                amount: nextAmount,
                currency: sanitizeCurrency(act.currency, existing.currency),
                rateUpdatedAt: today,
                notes: clampStr(act.notes ?? existing.notes, 200),
              });
              appliedChanges.push(act.summaryLabel || `Plan actualizado: ${existing.name}`);
              break;
            }

            case 'delete_service_plan': {
              const existing = findServicePlanMatch(
                context.servicePlans,
                act.targetId,
                act.targetName || act.name
              );
              if (!existing) {
                failedChanges.push(label || 'plan no encontrado');
                break;
              }
              await removeServicePlan(uid, existing.id);
              appliedChanges.push(act.summaryLabel || `Plan eliminado: ${existing.name}`);
              break;
            }

            case 'create_goal': {
              const name = clampStr(act.name || act.targetName, 100);
              const savedAmount = Math.max(0, roundMoney(Number(act.savedAmount) || 0));
              const currency = sanitizeCurrency(act.currency, context.defaultCurrency);
              const isMP = Boolean(act.isMercadoPago) || /mercado\s*pago|frasco/i.test(name);
              const isFlex = Boolean(act.isFlexibleTarget);
              let targetAmount = roundMoney(Number(act.targetAmount) || 0);
              if (targetAmount <= 0 && isFlex) {
                const floor = currency === 'ARS' ? 100000 : 500;
                targetAmount = Math.max(floor, savedAmount > 0 ? roundMoney(savedAmount * 2) : floor);
              }
              if (!name || targetAmount <= 0) {
                failedChanges.push(label || 'meta sin nombre o monto objetivo');
                break;
              }
              const desc = buildGoalDescription(
                clampStr(
                  act.description ||
                    (isMP ? 'Frasco de ahorro en Mercado Pago' : 'Meta creada con Clara'),
                  250
                ),
                { isMercadoPago: isMP, isFlexibleTarget: isFlex }
              );
              await createGoal(uid, {
                name,
                description: desc,
                targetAmount,
                savedAmount,
                currency,
                targetDate: sanitizeYmd(act.targetDate, ''),
                illustration: inferGoalIllustration(name, isMP),
              });
              appliedChanges.push(act.summaryLabel || `Meta creada: ${name}`);
              break;
            }

            case 'update_goal': {
              const existing = findGoalMatch(workingGoals, act.targetId, act.targetName || act.name);
              if (!existing) {
                failedChanges.push(label || 'meta o frasco no encontrado');
                break;
              }
              const prevMeta = parseGoalMeta(existing.description);
              const nextName = clampStr(act.name || existing.name, 100);
              const nextTarget =
                typeof act.targetAmount === 'number' && act.targetAmount > 0
                  ? roundMoney(act.targetAmount)
                  : existing.targetAmount;
              const nextSaved =
                typeof act.savedAmount === 'number' && act.savedAmount >= 0
                  ? roundMoney(act.savedAmount)
                  : existing.savedAmount;
              const nextDesc =
                act.description !== undefined ||
                act.isMercadoPago !== undefined ||
                act.isFlexibleTarget !== undefined
                  ? buildGoalDescription(act.description || prevMeta.cleanDescription, {
                      isMercadoPago: act.isMercadoPago ?? prevMeta.isMercadoPago,
                      isFlexibleTarget: act.isFlexibleTarget ?? prevMeta.isFlexibleTarget,
                    })
                  : existing.description;

              await updateGoal(uid, existing.id, {
                name: nextName,
                description: nextDesc,
                targetAmount: nextTarget,
                savedAmount: nextSaved,
                currency: sanitizeCurrency(act.currency, existing.currency),
                targetDate:
                  act.targetDate !== undefined
                    ? sanitizeYmd(act.targetDate, '')
                    : existing.targetDate,
                illustration: existing.illustration,
              });
              appliedChanges.push(act.summaryLabel || `Meta actualizada: ${nextName}`);
              break;
            }

            case 'contribute_goal': {
              const existing = findGoalMatch(workingGoals, act.targetId, act.targetName || act.name);
              const amount = roundMoney(Number(act.amount) || 0);
              if (!existing || amount <= 0) {
                failedChanges.push(label || 'aporte a meta inválido');
                break;
              }
              const contribDate = sanitizeYmd(act.date, defaultDate);
              const note = clampStr(act.notes || 'Aporte desde chat con Clara', 200);
              const res = await contributeToGoal(uid, existing, amount, contribDate, note);
              existing.savedAmount = roundMoney(existing.savedAmount + amount);
              if (res.completedNow) {
                context.onCelebration(existing.name);
              }
              appliedChanges.push(act.summaryLabel || `Aporte a ${existing.name}`);
              break;
            }

            case 'delete_goal': {
              const existing = findGoalMatch(context.goals, act.targetId, act.targetName || act.name);
              if (!existing) {
                failedChanges.push(label || 'meta o frasco no encontrado');
                break;
              }
              await removeGoal(uid, existing.id);
              appliedChanges.push(act.summaryLabel || `Meta eliminada: ${existing.name}`);
              break;
            }

            case 'create_budget': {
              const categoryRaw = (act.category || '').trim();
              const scope: 'general' | 'category' =
                act.scope === 'general' || norm(categoryRaw) === 'general'
                  ? 'general'
                  : 'category';
              const category =
                scope === 'general' ? 'General' : sanitizeCategory(categoryRaw || act.name, 'expense');
              const name = clampStr(act.name || (scope === 'general' ? 'Presupuesto general' : category), 80);
              const limitAmount = roundMoney(Number(act.limitAmount ?? act.amount) || 0);
              const period = sanitizePeriod(act.period, defaultPeriod);
              if (!name || limitAmount <= 0) {
                failedChanges.push(label || 'presupuesto sin importe');
                break;
              }
              await createBudget(uid, {
                name,
                scope,
                category,
                limitAmount,
                currency: sanitizeCurrency(act.currency, context.defaultCurrency),
                period,
              });
              appliedChanges.push(act.summaryLabel || `Presupuesto creado: ${name}`);
              break;
            }

            case 'update_budget': {
              const existing = findBudgetMatch(
                context.budgets,
                defaultPeriod,
                act.targetId,
                act.targetName || act.name || act.category,
                act.period
              );
              if (!existing) {
                failedChanges.push(label || 'presupuesto no encontrado');
                break;
              }
              const nextLimit = roundMoney(Number(act.limitAmount ?? act.amount) || existing.limitAmount);
              await updateBudget(uid, existing.id, {
                name: clampStr(act.name || existing.name, 80),
                scope: act.scope || existing.scope,
                category: act.category
                  ? act.scope === 'general'
                    ? 'General'
                    : sanitizeCategory(act.category, 'expense')
                  : existing.category,
                limitAmount: nextLimit,
                currency: sanitizeCurrency(act.currency, existing.currency),
                period: sanitizePeriod(act.period, existing.period),
              });
              appliedChanges.push(act.summaryLabel || `Presupuesto actualizado: ${existing.name}`);
              break;
            }

            case 'delete_budget': {
              const existing = findBudgetMatch(
                context.budgets,
                defaultPeriod,
                act.targetId,
                act.targetName || act.name || act.category,
                act.period
              );
              if (!existing) {
                failedChanges.push(label || 'presupuesto no encontrado');
                break;
              }
              await removeBudget(uid, existing.id);
              appliedChanges.push(act.summaryLabel || `Presupuesto eliminado: ${existing.name}`);
              break;
            }

            case 'create_invoice': {
              const amount = roundMoney(Number(act.amount) || 0);
              if (amount <= 0) {
                failedChanges.push(label || 'factura sin importe');
                break;
              }
              const currency = sanitizeCurrency(act.currency, context.defaultCurrency);
              const activityMatched =
                INVOICE_ACTIVITIES.find((a) => norm(a) === norm(act.activity)) ||
                clampStr(act.activity || 'Otros ingresos', 50);
              const voucherMatched: InvoiceVoucherType =
                INVOICE_VOUCHER_TYPES.find((v) => norm(v) === norm(act.voucherType)) ||
                (currency === 'ARS' ? 'Factura C' : 'Factura E');
              const pilatesMode: PilatesWorkMode =
                act.pilatesMode === 'studio' ||
                act.pilatesMode === 'freelance' ||
                act.pilatesMode === 'none'
                  ? act.pilatesMode
                  : activityMatched === 'Profesora de Pilates'
                  ? 'studio'
                  : 'none';
              await createInvoice(uid, {
                activity: activityMatched,
                pilatesMode,
                studioOrClient: clampStr(act.studioOrClient || '', 80),
                voucherType: voucherMatched,
                invoiceNumber: clampStr(act.invoiceNumber || '', 40),
                amount,
                currency,
                date: sanitizeYmd(act.date, defaultDate),
                description: clampStr(act.description || `Cargada con Clara (${activityMatched})`, 200),
                file: null,
              });
              appliedChanges.push(act.summaryLabel || `Factura archivada (${voucherMatched})`);
              break;
            }

            case 'update_invoice': {
              const existing = findInvoiceMatch(
                context.invoices,
                act.targetId,
                act.targetName || act.studioOrClient || act.invoiceNumber
              );
              if (!existing) {
                failedChanges.push(label || 'factura no encontrada');
                break;
              }
              const nextCurrency = sanitizeCurrency(act.currency, existing.currency);
              const nextActivity = act.activity
                ? INVOICE_ACTIVITIES.find((a) => norm(a) === norm(act.activity)) ||
                  clampStr(act.activity, 50)
                : existing.activity;
              const nextVoucher: InvoiceVoucherType = act.voucherType
                ? INVOICE_VOUCHER_TYPES.find((v) => norm(v) === norm(act.voucherType)) ||
                  existing.voucherType
                : existing.voucherType;
              const nextPilatesMode: PilatesWorkMode =
                act.pilatesMode === 'studio' ||
                act.pilatesMode === 'freelance' ||
                act.pilatesMode === 'none'
                  ? act.pilatesMode
                  : existing.pilatesMode;
              await updateInvoice(uid, existing.id, existing, {
                activity: nextActivity,
                pilatesMode: nextPilatesMode,
                studioOrClient:
                  act.studioOrClient !== undefined
                    ? clampStr(act.studioOrClient, 80)
                    : existing.studioOrClient,
                voucherType: nextVoucher,
                invoiceNumber:
                  act.invoiceNumber !== undefined
                    ? clampStr(act.invoiceNumber, 40)
                    : existing.invoiceNumber,
                amount: roundMoney(Number(act.amount) || existing.amount),
                currency: nextCurrency,
                date: sanitizeYmd(act.date, existing.date),
                description:
                  act.description !== undefined
                    ? clampStr(act.description, 200)
                    : existing.description,
                file: null,
              });
              appliedChanges.push(act.summaryLabel || `Factura actualizada (${nextVoucher})`);
              break;
            }

            case 'set_invoice_collection_status': {
              const markCollected = Boolean(act.collected);
              const existing = findInvoiceMatch(
                context.invoices,
                act.targetId,
                act.targetName || act.studioOrClient || act.invoiceNumber
              );
              const targets = existing
                ? [existing]
                : !act.targetId && !act.targetName && !act.studioOrClient && !act.invoiceNumber
                ? context.invoices
                : [];
              if (targets.length === 0) {
                failedChanges.push(label || 'factura no encontrada');
                break;
              }
              const usedIds = new Set<string>();
              let changedCount = 0;
              for (const inv of targets) {
                const matchedTx = findMatchingIncomeForInvoice(inv, context.transactions, usedIds);
                if (markCollected) {
                  if (!matchedTx) {
                    await createTransaction(uid, buildIncomeInputFromInvoice(inv));
                    changedCount += 1;
                  }
                } else if (matchedTx) {
                  usedIds.add(matchedTx.id);
                  await removeTransaction(uid, matchedTx.id);
                  changedCount += 1;
                }
              }
              if (changedCount > 0) {
                appliedChanges.push(
                  act.summaryLabel ||
                    (markCollected
                      ? `${changedCount === 1 ? 'Factura marcada cobrada' : `${changedCount} facturas marcadas cobradas`}`
                      : `${changedCount === 1 ? 'Factura pendiente (ingreso quitado, factura intacta)' : `${changedCount} facturas pendientes (ingresos quitados, facturas intactas)`}`)
                );
              }
              break;
            }

            case 'delete_invoice': {
              const existing = findInvoiceMatch(
                context.invoices,
                act.targetId,
                act.targetName || act.studioOrClient || act.invoiceNumber
              );
              if (!existing) {
                failedChanges.push(label || 'factura no encontrada');
                break;
              }
              await removeInvoice(uid, existing.id);
              appliedChanges.push(act.summaryLabel || `Factura eliminada (${existing.voucherType})`);
              break;
            }

            case 'create_reminder': {
              const name = clampStr(act.name || act.targetName, 80);
              if (!name) {
                failedChanges.push('recordatorio sin nombre');
                break;
              }
              if (workingReminders.length === 0) {
                const incomingLower = name.toLowerCase();
                for (const def of DEFAULT_PAYMENT_REMINDERS) {
                  if (def.name.toLowerCase() === incomingLower) continue;
                  await createPaymentReminder(uid, {
                    name: def.name,
                    category: def.category,
                    dueDay: def.dueDay,
                    advanceDays: def.advanceDays,
                    requiresInvoiceCheck: def.requiresInvoiceCheck,
                    expectedAmount: def.expectedAmount,
                    currency: def.currency,
                    enabled: def.enabled,
                    notes: def.notes,
                  });
                }
              }
              const dueDay = Math.min(31, Math.max(1, Math.round(Number(act.dueDay) || 10)));
              const advanceDays = Math.min(20, Math.max(1, Math.round(Number(act.advanceDays) || 5)));
              await createPaymentReminder(uid, {
                name,
                category: sanitizeCategory(act.category || name, 'expense'),
                dueDay,
                advanceDays,
                requiresInvoiceCheck: Boolean(act.requiresInvoiceCheck),
                expectedAmount: Math.max(0, roundMoney(Number(act.expectedAmount ?? act.amount) || 0)),
                currency: sanitizeCurrency(act.currency, context.defaultCurrency),
                enabled: act.enabled !== false,
                notes: clampStr(act.notes || 'Recordatorio creado con Clara', 200),
              });
              appliedChanges.push(act.summaryLabel || `Recordatorio creado: ${name} (día ${dueDay})`);
              break;
            }

            case 'update_reminder': {
              const existing = findReminderMatch(
                workingReminders,
                act.targetId,
                act.targetName || act.name
              );
              if (!existing) {
                failedChanges.push(label || 'recordatorio no encontrado');
                break;
              }
              await updatePaymentReminder(uid, existing.id, {
                name: clampStr(act.name || existing.name, 80),
                category: act.category ? sanitizeCategory(act.category, 'expense') : existing.category,
                dueDay:
                  typeof act.dueDay === 'number'
                    ? Math.min(31, Math.max(1, Math.round(act.dueDay)))
                    : existing.dueDay,
                advanceDays:
                  typeof act.advanceDays === 'number'
                    ? Math.min(20, Math.max(1, Math.round(act.advanceDays)))
                    : existing.advanceDays,
                requiresInvoiceCheck: act.requiresInvoiceCheck ?? existing.requiresInvoiceCheck,
                expectedAmount:
                  typeof (act.expectedAmount ?? act.amount) === 'number'
                    ? Math.max(0, roundMoney(Number(act.expectedAmount ?? act.amount)))
                    : existing.expectedAmount,
                currency: sanitizeCurrency(act.currency, existing.currency),
                enabled: act.enabled ?? existing.enabled,
                notes: clampStr(act.notes ?? existing.notes, 200),
              });
              appliedChanges.push(act.summaryLabel || `Recordatorio actualizado: ${existing.name}`);
              break;
            }

            case 'delete_reminder': {
              const existing = findReminderMatch(
                workingReminders,
                act.targetId,
                act.targetName || act.name
              );
              if (!existing) {
                failedChanges.push(label || 'recordatorio no encontrado');
                break;
              }
              await removePaymentReminder(uid, existing.id);
              appliedChanges.push(act.summaryLabel || `Recordatorio eliminado: ${existing.name}`);
              break;
            }

            case 'create_automation_rule': {
              const name = clampStr(act.name || act.targetName, 80);
              if (!name) {
                failedChanges.push('automatización sin nombre');
                break;
              }
              const streamType: AutomationStreamType =
                act.streamType && VALID_STREAMS.has(act.streamType)
                  ? act.streamType
                  : 'finanzas_personales';
              const kind: AutomationRuleKind =
                act.ruleKind && VALID_KINDS.has(act.ruleKind) ? act.ruleKind : 'recurring_income';
              const cadence: AutomationCadence =
                act.cadence && VALID_CADENCES.has(act.cadence) ? act.cadence : 'monthly';
              const matchedGoal = findGoalMatch(
                workingGoals,
                act.allocateGoalId,
                act.allocateGoalName
              );
              await createAutomationRule(uid, {
                name,
                streamType,
                platformOrClient: clampStr(act.platformOrClient || 'General', 80),
                kind,
                category: sanitizeCategory(
                  act.category,
                  kind === 'recurring_expense' ? 'expense' : 'income'
                ),
                amount: Math.max(0, roundMoney(Number(act.amount) || 0)),
                currency: sanitizeCurrency(act.currency, context.defaultCurrency),
                cadence,
                dueDay: Math.min(31, Math.max(1, Math.round(Number(act.dueDay) || 10))),
                allocateGoalId: matchedGoal?.id || clampStr(act.allocateGoalId, 128),
                allocateGoalName: matchedGoal?.name || clampStr(act.allocateGoalName, 100),
                allocatePct: Math.min(100, Math.max(0, Math.round(Number(act.allocatePct) || 0))),
                requiresInvoice: act.requiresInvoice ?? kind !== 'recurring_expense',
                enabled: act.enabled !== false,
                notes: clampStr(act.notes || 'Automatización creada con Clara', 200),
              });
              appliedChanges.push(act.summaryLabel || `Automatización creada: ${name}`);
              break;
            }

            case 'update_automation_rule': {
              const existing = findAutomationRuleMatch(
                context.automationRules,
                act.targetId,
                act.targetName || act.name || act.platformOrClient
              );
              if (!existing) {
                failedChanges.push(label || 'regla automática no encontrada');
                break;
              }
              const matchedGoal =
                act.allocateGoalId || act.allocateGoalName
                  ? findGoalMatch(workingGoals, act.allocateGoalId, act.allocateGoalName)
                  : undefined;
              await updateAutomationRule(uid, existing.id, {
                name: clampStr(act.name || existing.name, 80),
                streamType:
                  act.streamType && VALID_STREAMS.has(act.streamType)
                    ? act.streamType
                    : existing.streamType,
                platformOrClient: clampStr(act.platformOrClient || existing.platformOrClient, 80),
                kind: act.ruleKind && VALID_KINDS.has(act.ruleKind) ? act.ruleKind : existing.kind,
                category: act.category
                  ? sanitizeCategory(
                      act.category,
                      (act.ruleKind || existing.kind) === 'recurring_expense' ? 'expense' : 'income'
                    )
                  : existing.category,
                amount:
                  typeof act.amount === 'number' && act.amount >= 0
                    ? roundMoney(act.amount)
                    : existing.amount,
                currency: sanitizeCurrency(act.currency, existing.currency),
                cadence:
                  act.cadence && VALID_CADENCES.has(act.cadence) ? act.cadence : existing.cadence,
                dueDay:
                  typeof act.dueDay === 'number'
                    ? Math.min(31, Math.max(1, Math.round(act.dueDay)))
                    : existing.dueDay,
                allocateGoalId: matchedGoal?.id ?? existing.allocateGoalId,
                allocateGoalName: matchedGoal?.name ?? existing.allocateGoalName,
                allocatePct:
                  typeof act.allocatePct === 'number'
                    ? Math.min(100, Math.max(0, Math.round(act.allocatePct)))
                    : existing.allocatePct,
                requiresInvoice: act.requiresInvoice ?? existing.requiresInvoice,
                enabled: act.enabled ?? existing.enabled,
                notes: clampStr(act.notes ?? existing.notes, 200),
              });
              appliedChanges.push(act.summaryLabel || `Automatización actualizada: ${existing.name}`);
              break;
            }

            case 'delete_automation_rule': {
              const existing = findAutomationRuleMatch(
                context.automationRules,
                act.targetId,
                act.targetName || act.name
              );
              if (!existing) {
                failedChanges.push(label || 'regla automática no encontrada');
                break;
              }
              await removeAutomationRule(uid, existing.id);
              appliedChanges.push(act.summaryLabel || `Automatización eliminada: ${existing.name}`);
              break;
            }

            case 'execute_pending_automations': {
              await context.runPendingAutomations();
              appliedChanges.push(act.summaryLabel || 'Automatizaciones pendientes aplicadas');
              break;
            }

            case 'update_settings': {
              await updateSettings(uid, {
                defaultCurrency: sanitizeCurrency(
                  act.defaultCurrency || act.currency,
                  context.settings.defaultCurrency
                ),
                displayName: clampStr(act.displayName || context.settings.displayName, 80) || 'Cely',
                showConvertedTotals: context.settings.showConvertedTotals,
                monthlyBudgetAlertPct:
                  typeof act.monthlyBudgetAlertPct === 'number'
                    ? Math.min(100, Math.max(50, Math.round(act.monthlyBudgetAlertPct)))
                    : context.settings.monthlyBudgetAlertPct,
              });
              appliedChanges.push(act.summaryLabel || 'Preferencias actualizadas');
              break;
            }

            case 'create_agenda_item': {
              const title = clampStr(act.agendaTitle || act.name || act.description || act.targetName, 140);
              if (!title) {
                failedChanges.push(label || 'elemento de agenda sin título');
                break;
              }
              const kind: AgendaItemKind =
                act.agendaKind && VALID_AGENDA_KINDS.has(act.agendaKind)
                  ? act.agendaKind
                  : act.startTime
                  ? 'event'
                  : 'task';
              const category: AgendaCategory =
                act.agendaCategory && VALID_AGENDA_CATEGORIES.has(act.agendaCategory)
                  ? act.agendaCategory
                  : inferAgendaCategory(`${title} ${act.agendaDescription || act.notes || ''}`);
              const priority: AgendaPriority =
                act.agendaPriority && VALID_AGENDA_PRIORITIES.has(act.agendaPriority)
                  ? act.agendaPriority
                  : 'media';
              const recurrence: AgendaRecurrence =
                act.recurrence && VALID_AGENDA_RECURRENCES.has(act.recurrence)
                  ? act.recurrence
                  : 'none';
              const date = act.date
                ? sanitizeYmd(act.date, today)
                : kind === 'event' || kind === 'reminder'
                ? today
                : '';
              const startTime = normalizeTimeHint(act.startTime);
              const endTime =
                normalizeTimeHint(act.endTime) || (startTime && kind === 'event' ? addHourToTime(startTime, 60) : '');
              const description = clampStr(act.agendaDescription || act.notes || '', 500);
              const location = clampStr(act.location || '', 160);
              const parentTaskId = clampStr(act.parentTaskId || '', 128);

              const createdItem = await createAgendaItem(uid, {
                kind,
                title,
                description,
                category,
                priority,
                date,
                startTime,
                endTime,
                completed: Boolean(act.completed),
                recurrence,
                source: 'clara',
                externalId: '',
                externalCalendarId: '',
                syncState: 'pending_push',
                location,
                parentTaskId,
                completedAt: act.completed ? new Date().toISOString() : '',
              });

              workingAgendaItems.unshift(createdItem);
              context.onSyncAgendaToGoogle?.('upsert', createdItem);

              appliedCards.push({
                id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                operation: 'created',
                entityType: 'agenda_item',
                itemId: createdItem.id,
                kind,
                title,
                subtitle: buildAgendaCardSubtitle(createdItem),
                category,
                priority,
                date,
                startTime,
                endTime,
                completed: createdItem.completed,
              });
              appliedChanges.push(
                act.summaryLabel || `${getAgendaKindLabel(kind)}: ${title}`
              );
              break;
            }

            case 'update_agenda_item': {
              const existing = findAgendaMatch(
                workingAgendaItems,
                act.targetId,
                act.targetName || act.agendaTitle || act.name
              );
              if (!existing) {
                failedChanges.push(label || 'elemento de agenda no encontrado');
                break;
              }
              const prevSnap = snapshotAgendaItem(existing);
              const nextKind: AgendaItemKind =
                act.agendaKind && VALID_AGENDA_KINDS.has(act.agendaKind)
                  ? act.agendaKind
                  : existing.kind;
              const nextTitle =
                clampStr(act.agendaTitle || act.name || existing.title, 140) || existing.title;
              const nextCategory: AgendaCategory =
                act.agendaCategory && VALID_AGENDA_CATEGORIES.has(act.agendaCategory)
                  ? act.agendaCategory
                  : existing.category;
              const nextPriority: AgendaPriority =
                act.agendaPriority && VALID_AGENDA_PRIORITIES.has(act.agendaPriority)
                  ? act.agendaPriority
                  : existing.priority;
              const nextRecurrence: AgendaRecurrence =
                act.recurrence && VALID_AGENDA_RECURRENCES.has(act.recurrence)
                  ? act.recurrence
                  : existing.recurrence;
              const nextDate = act.date ? sanitizeYmd(act.date, existing.date || today) : existing.date;
              const nextStart = act.startTime !== undefined ? normalizeTimeHint(act.startTime) : existing.startTime;
              const nextEnd =
                act.endTime !== undefined
                  ? normalizeTimeHint(act.endTime)
                  : act.startTime !== undefined && nextStart && nextKind === 'event'
                  ? addHourToTime(nextStart, 60)
                  : existing.endTime;
              const nextCompleted =
                typeof act.completed === 'boolean' ? act.completed : existing.completed;
              const nextDescription =
                act.agendaDescription !== undefined
                  ? clampStr(act.agendaDescription, 500)
                  : act.notes !== undefined
                  ? clampStr(act.notes, 500)
                  : existing.description;
              const nextLocation =
                act.location !== undefined ? clampStr(act.location, 160) : existing.location;
              const updatedAtMs = Date.now();
              const nextCompletedAt = nextCompleted
                ? existing.completedAt || new Date().toISOString()
                : '';

              const patch = {
                kind: nextKind,
                title: nextTitle,
                description: nextDescription,
                category: nextCategory,
                priority: nextPriority,
                date: nextDate,
                startTime: nextStart,
                endTime: nextEnd,
                completed: nextCompleted,
                recurrence: nextRecurrence,
                source: existing.source,
                externalId: existing.externalId,
                externalCalendarId: existing.externalCalendarId,
                syncState: 'pending_push' as const,
                location: nextLocation,
                parentTaskId: existing.parentTaskId,
                completedAt: nextCompletedAt,
                updatedAtMs,
              };
              await updateAgendaItem(uid, existing.id, patch);

              const updatedItem: AgendaItem = { ...existing, ...patch };
              const idx = workingAgendaItems.findIndex((i) => i.id === existing.id);
              if (idx >= 0) workingAgendaItems[idx] = updatedItem;
              context.onSyncAgendaToGoogle?.('upsert', updatedItem);

              appliedCards.push({
                id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                operation: 'updated',
                entityType: 'agenda_item',
                itemId: existing.id,
                kind: nextKind,
                title: nextTitle,
                subtitle: buildAgendaCardSubtitle(updatedItem),
                category: nextCategory,
                priority: nextPriority,
                date: nextDate,
                startTime: nextStart,
                endTime: nextEnd,
                completed: nextCompleted,
                previousSnapshot: prevSnap,
              });
              appliedChanges.push(
                act.summaryLabel || `Actualizado: ${nextTitle}`
              );
              break;
            }

            case 'toggle_agenda_item': {
              const existing = findAgendaMatch(
                workingAgendaItems,
                act.targetId,
                act.targetName || act.agendaTitle || act.name
              );
              if (!existing) {
                failedChanges.push(label || 'tarea o evento no encontrado');
                break;
              }
              const prevSnap = snapshotAgendaItem(existing);
              const nextCompleted =
                typeof act.completed === 'boolean' ? act.completed : !existing.completed;
              await toggleAgendaItemComplete(uid, existing.id, nextCompleted, 'pending_push');
              const updatedItem: AgendaItem = {
                ...existing,
                completed: nextCompleted,
                completedAt: nextCompleted ? new Date().toISOString() : '',
                syncState: 'pending_push',
                updatedAtMs: Date.now(),
              };
              const idx = workingAgendaItems.findIndex((i) => i.id === existing.id);
              if (idx >= 0) workingAgendaItems[idx] = updatedItem;
              context.onSyncAgendaToGoogle?.('upsert', updatedItem);

              appliedCards.push({
                id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                operation: 'toggled',
                entityType: 'agenda_item',
                itemId: existing.id,
                kind: existing.kind,
                title: existing.title,
                subtitle: buildAgendaCardSubtitle(updatedItem),
                category: existing.category,
                priority: existing.priority,
                date: existing.date,
                startTime: existing.startTime,
                endTime: existing.endTime,
                completed: nextCompleted,
                previousSnapshot: prevSnap,
              });
              appliedChanges.push(
                act.summaryLabel ||
                  `${nextCompleted ? 'Completado' : 'Reabierto'}: ${existing.title}`
              );
              break;
            }

            case 'delete_agenda_item': {
              const existing = findAgendaMatch(
                workingAgendaItems,
                act.targetId,
                act.targetName || act.agendaTitle || act.name
              );
              if (!existing) {
                failedChanges.push(label || 'elemento de agenda no encontrado');
                break;
              }
              const prevSnap = snapshotAgendaItem(existing);
              await removeAgendaItem(uid, existing.id);
              const idx = workingAgendaItems.findIndex((i) => i.id === existing.id);
              if (idx >= 0) workingAgendaItems.splice(idx, 1);
              context.onSyncAgendaToGoogle?.('delete', existing);

              appliedCards.push({
                id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                operation: 'deleted',
                entityType: 'agenda_item',
                itemId: existing.id,
                kind: existing.kind,
                title: existing.title,
                subtitle: buildAgendaCardSubtitle(existing),
                category: existing.category,
                priority: existing.priority,
                date: existing.date,
                startTime: existing.startTime,
                endTime: existing.endTime,
                completed: existing.completed,
                previousSnapshot: prevSnap,
              });
              appliedChanges.push(act.summaryLabel || `Eliminado: ${existing.title}`);
              break;
            }
          }
        } catch {
          failedChanges.push(label || act.actionType);
        }
      }
    });
  }

  for (const draft of memoriesToUpsert) {
    if (!draft?.content || !draft?.factKey) continue;
    try {
      await upsertClaraMemory(uid, draft);
      if (draft.active !== false && draft.topic) {
        memoryTopics.push(draft.topic);
      }
    } catch {
      // Memory persistence failures should never break the main chat response
    }
  }

  return {
    appliedChanges,
    appliedCards,
    memoryTopics,
    failedChanges,
  };
}

export async function undoClaraActionCard(
  uid: string,
  card: ClaraActionCard,
  onSyncAgendaToGoogle?: (op: 'upsert' | 'delete', item: AgendaItem) => void
): Promise<boolean> {
  if (card.undone || card.entityType !== 'agenda_item') return false;

  if (card.operation === 'created') {
    await removeAgendaItem(uid, card.itemId);
    onSyncAgendaToGoogle?.('delete', {
      id: card.itemId,
      ownerId: uid,
      kind: card.kind,
      title: card.title,
      description: '',
      category: card.category,
      priority: card.priority,
      date: card.date,
      startTime: card.startTime,
      endTime: card.endTime,
      completed: card.completed,
      recurrence: 'none',
      source: 'clara',
      externalId: '',
      externalCalendarId: '',
      syncState: 'pending_delete',
      location: '',
      parentTaskId: '',
      completedAt: '',
      updatedAtMs: Date.now(),
    });
    return true;
  }

  if ((card.operation === 'updated' || card.operation === 'toggled') && card.previousSnapshot) {
    const prev = card.previousSnapshot;
    const restored: AgendaItem = {
      ...prev,
      syncState: 'pending_push',
      updatedAtMs: Date.now(),
    };
    await updateAgendaItem(uid, prev.id, {
      kind: restored.kind,
      title: restored.title,
      description: restored.description,
      category: restored.category,
      priority: restored.priority,
      date: restored.date,
      startTime: restored.startTime,
      endTime: restored.endTime,
      completed: restored.completed,
      recurrence: restored.recurrence,
      source: restored.source,
      externalId: restored.externalId,
      externalCalendarId: restored.externalCalendarId,
      syncState: 'pending_push',
      location: restored.location,
      parentTaskId: restored.parentTaskId,
      completedAt: restored.completedAt,
    });
    onSyncAgendaToGoogle?.('upsert', restored);
    return true;
  }

  if (card.operation === 'deleted' && card.previousSnapshot) {
    const prev = card.previousSnapshot;
    const restored: AgendaItem = {
      ...prev,
      syncState: 'pending_push',
      updatedAtMs: Date.now(),
    };
    await restoreAgendaItem(uid, restored);
    onSyncAgendaToGoogle?.('upsert', restored);
    return true;
  }

  return false;
}
