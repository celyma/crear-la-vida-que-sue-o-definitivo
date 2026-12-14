import {
  AUTOMATION_STREAM_OPTIONS,
  type ArgentinaBenchmarksData,
  type AutomationRule,
  type AutomationStreamType,
  type CurrencyCode,
  type ExchangeRatesData,
  type Goal,
  type Invoice,
  type ServicePlanRate,
  type Transaction,
} from '../types.ts';
import type { AutomationRuleInput } from './firestoreService.ts';
import { convertAmount, getMonthLabelEs, roundMoney, sumMoney } from './currency.ts';

export interface EvaluatedAutomationRule {
  rule: AutomationRule;
  appliedThisMonth: boolean;
  isDueOrPast: boolean;
  daysUntilDue: number;
  appliedTxAmountThisMonth: number;
  estimatedGoalAllocation: number;
  streamLabel: string;
}

export interface WebOrStudioBreakdownItem {
  platformOrClient: string;
  streamType: AutomationStreamType;
  streamLabel: string;
  currency: CurrencyCode;
  actualThisMonth: number;
  projectedMonthly: number;
  txCountThisMonth: number;
  rulesCount: number;
}

export interface AutomationOverview {
  currentPeriod: string;
  currentPeriodLabel: string;
  todayDay: number;
  enabledCount: number;
  evaluatedRules: EvaluatedAutomationRule[];
  pendingExecutableRules: EvaluatedAutomationRule[];
  dueNowRules: EvaluatedAutomationRule[];
  appliedRules: EvaluatedAutomationRule[];
  variableWebTrackers: EvaluatedAutomationRule[];
  unlinkedSecretariaPlans: ServicePlanRate[];
  projectedIncomeByCurrency: { currency: CurrencyCode; amount: number }[];
  projectedExpenseByCurrency: { currency: CurrencyCode; amount: number }[];
  projectedGoalAllocations: {
    goalId: string;
    goalName: string;
    currency: CurrencyCode;
    amount: number;
  }[];
  webAndStudioBreakdown: WebOrStudioBreakdownItem[];
  projectedMonthlyIncomeArs: number;
  projectedAnnualArs: number;
  monotributoCatACapArs: number | null;
  monotributoProjectionWarning: boolean;
  briefingText: string;
}

export interface AutomationQuickTemplate {
  id: string;
  title: string;
  subtitle: string;
  defaults: AutomationRuleInput;
}

export const AUTOMATION_QUICK_TEMPLATES: AutomationQuickTemplate[] = [
  {
    id: 'tpl-pilates-estudio',
    title: 'Pilates presencial (Estudio)',
    subtitle: 'Liquidación mensual automática + recordatorio de factura',
    defaults: {
      name: 'Clases Pilates presencial — Estudio',
      streamType: 'pilates_estudio',
      platformOrClient: 'Estudio Pilates',
      kind: 'recurring_income',
      category: 'Profesora de Pilates',
      amount: 160000,
      currency: 'ARS',
      cadence: 'monthly',
      dueDay: 5,
      allocateGoalId: '',
      allocateGoalName: '',
      allocatePct: 10,
      requiresInvoice: true,
      enabled: true,
      notes: 'Clases presenciales en estudio',
    },
  },
  {
    id: 'tpl-pilates-online',
    title: 'Pilates freelance online',
    subtitle: 'Abonos mensuales de alumnas online (ARS/USD)',
    defaults: {
      name: 'Pilates freelance online',
      streamType: 'pilates_freelance_online',
      platformOrClient: 'Alumnas online',
      kind: 'recurring_income',
      category: 'Profesora de Pilates',
      amount: 120000,
      currency: 'ARS',
      cadence: 'monthly',
      dueDay: 10,
      allocateGoalId: '',
      allocateGoalName: '',
      allocatePct: 15,
      requiresInvoice: true,
      enabled: true,
      notes: 'Clases online freelance',
    },
  },
  {
    id: 'tpl-secretaria-async',
    title: 'Plan asincrónico Secretaria virtual',
    subtitle: 'Cobro mensual recurrente por clienta o abono',
    defaults: {
      name: 'Abono Secretaria virtual asincrónica',
      streamType: 'secretaria_async',
      platformOrClient: 'Plan mensual clienta',
      kind: 'recurring_income',
      category: 'Secretaria virtual',
      amount: 180000,
      currency: 'ARS',
      cadence: 'monthly',
      dueDay: 5,
      allocateGoalId: '',
      allocateGoalName: '',
      allocatePct: 15,
      requiresInvoice: true,
      enabled: true,
      notes: 'Plan asincrónico mensual',
    },
  },
  {
    id: 'tpl-membresia-web',
    title: 'Membresía de web propia',
    subtitle: 'Ingresos recurrentes por sitio web (podés cargar varias webs)',
    defaults: {
      name: 'Membresías Web Principal',
      streamType: 'membresias_web',
      platformOrClient: 'Mi Web 1',
      kind: 'recurring_income',
      category: 'Membresías web',
      amount: 95000,
      currency: 'ARS',
      cadence: 'monthly',
      dueDay: 28,
      allocateGoalId: '',
      allocateGoalName: '',
      allocatePct: 20,
      requiresInvoice: true,
      enabled: true,
      notes: 'Suscripciones recurrentes de mi web',
    },
  },
  {
    id: 'tpl-digitales-web',
    title: 'Productos digitales de mis webs',
    subtitle: 'Cierre de ventas de cursos, ebooks o plantillas por web',
    defaults: {
      name: 'Ventas digitales — Tienda Web',
      streamType: 'productos_digitales_web',
      platformOrClient: 'Tienda Web 1',
      kind: 'web_tracker',
      category: 'Productos digitales',
      amount: 0,
      currency: 'ARS',
      cadence: 'monthly',
      dueDay: 28,
      allocateGoalId: '',
      allocateGoalName: '',
      allocatePct: 20,
      requiresInvoice: true,
      enabled: true,
      notes: 'Cierre mensual de productos digitales',
    },
  },
  {
    id: 'tpl-finanzas-ahorro',
    title: 'Ahorro / Gasto fijo personal',
    subtitle: 'Separar fondo personal o automatizar gasto fijo mensual',
    defaults: {
      name: 'Separación ahorro mensual personal',
      streamType: 'finanzas_personales',
      platformOrClient: 'Finanzas personales',
      kind: 'auto_allocate',
      category: 'Otros gastos',
      amount: 60000,
      currency: 'ARS',
      cadence: 'monthly',
      dueDay: 10,
      allocateGoalId: '',
      allocateGoalName: '',
      allocatePct: 100,
      requiresInvoice: false,
      enabled: true,
      notes: 'Automatización de ahorro personal',
    },
  },
];

function normalize(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function getStreamLabel(streamType: AutomationStreamType): string {
  return AUTOMATION_STREAM_OPTIONS.find((s) => s.id === streamType)?.label || 'Automatización';
}

export function buildAutoTag(ruleId: string): string {
  return `[AUTO:${ruleId}]`;
}

export function buildRuleExecutionDescription(rule: AutomationRule): string {
  const site = rule.platformOrClient.trim();
  if (site && !normalize(rule.name).includes(normalize(site))) {
    return `${rule.name} (${site})`.slice(0, 120);
  }
  return rule.name.slice(0, 120);
}

export function buildRuleExecutionDate(period: string, dueDay: number): string {
  const [yStr, mStr] = period.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const maxDay = new Date(y, m, 0).getDate();
  const clampedDay = Math.min(maxDay, Math.max(1, Math.round(dueDay || 1)));
  return `${y}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function evaluateAutomations(params: {
  rules: AutomationRule[];
  servicePlans: ServicePlanRate[];
  transactions: Transaction[];
  invoices?: Invoice[];
  goals: Goal[];
  ratesData: ExchangeRatesData | null;
  benchmarksData?: ArgentinaBenchmarksData | null;
  targetPeriod?: string;
  now?: Date;
}): AutomationOverview {
  const now = params.now || new Date();
  const currentPeriod =
    params.targetPeriod && /^\d{4}-\d{2}$/.test(params.targetPeriod)
      ? params.targetPeriod
      : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const currentPeriodLabel = getMonthLabelEs(currentPeriod);
  const [pYear, pMonth] = currentPeriod.split('-').map(Number);
  const daysInPeriod = new Date(pYear, pMonth, 0).getDate();
  const isCurrentCalendarMonth =
    now.getFullYear() === pYear && now.getMonth() + 1 === pMonth;
  const todayDay = isCurrentCalendarMonth ? now.getDate() : daysInPeriod;

  const monthTxs = params.transactions.filter((t) => t.date.startsWith(currentPeriod));

  const evaluatedRules: EvaluatedAutomationRule[] = params.rules
    .filter((r) => r.enabled)
    .map((rule) => {
      const effectiveDueDay = Math.min(daysInPeriod, Math.max(1, rule.dueDay));
      const daysUntilDue = effectiveDueDay - todayDay;
      const autoTag = buildAutoTag(rule.id);

      const matchingTxs = monthTxs.filter((tx) => {
        if ((tx.notes || '').includes(autoTag)) return true;
        const normName = normalize(rule.name);
        const normPlatform = normalize(rule.platformOrClient || '');
        const normDesc = normalize(tx.description || '');
        const sameCategory = normalize(tx.category) === normalize(rule.category);
        if (!sameCategory) return false;
        if (normPlatform.length >= 3 && normDesc.includes(normPlatform)) return true;
        if (normName.length >= 4 && normDesc.includes(normName)) return true;
        return false;
      });

      const appliedThisMonth =
        rule.lastAppliedPeriod === currentPeriod || matchingTxs.length > 0;
      const appliedTxAmountThisMonth = sumMoney(matchingTxs.map((t) => t.amount));

      let estimatedGoalAllocation = 0;
      if (rule.allocateGoalId && rule.allocatePct > 0 && rule.amount > 0) {
        estimatedGoalAllocation = roundMoney((rule.amount * rule.allocatePct) / 100);
      } else if (rule.kind === 'auto_allocate' && rule.amount > 0) {
        estimatedGoalAllocation = roundMoney(rule.amount);
      }

      return {
        rule,
        appliedThisMonth,
        isDueOrPast: !appliedThisMonth && daysUntilDue <= 2,
        daysUntilDue,
        appliedTxAmountThisMonth,
        estimatedGoalAllocation,
        streamLabel: getStreamLabel(rule.streamType),
      };
    });

  const pendingExecutableRules = evaluatedRules.filter(
    (e) =>
      !e.appliedThisMonth &&
      e.rule.amount > 0 &&
      (e.rule.kind === 'recurring_income' ||
        e.rule.kind === 'recurring_expense' ||
        e.rule.kind === 'auto_allocate')
  );

  const dueNowRules = pendingExecutableRules.filter((e) => e.isDueOrPast);
  const appliedRules = evaluatedRules.filter((e) => e.appliedThisMonth);
  const variableWebTrackers = evaluatedRules.filter(
    (e) => e.rule.kind === 'web_tracker' || e.rule.amount === 0
  );

  // Detect Secretaria Virtual plans not yet covered by any automation rule
  const unlinkedSecretariaPlans = params.servicePlans.filter((plan) => {
    const planNorm = normalize(plan.name);
    return !params.rules.some(
      (r) =>
        r.streamType === 'secretaria_async' &&
        (normalize(r.name).includes(planNorm) ||
          normalize(r.platformOrClient).includes(planNorm) ||
          planNorm.includes(normalize(r.platformOrClient || r.name)))
    );
  });

  // Projected totals per currency
  const incMap = new Map<CurrencyCode, number>();
  const expMap = new Map<CurrencyCode, number>();
  const goalAllocMap = new Map<
    string,
    { goalId: string; goalName: string; currency: CurrencyCode; amount: number }
  >();

  for (const ev of evaluatedRules) {
    const { rule, estimatedGoalAllocation } = ev;
    if (rule.amount > 0) {
      if (rule.kind === 'recurring_income' || rule.kind === 'web_tracker') {
        incMap.set(rule.currency, roundMoney((incMap.get(rule.currency) || 0) + rule.amount));
      } else if (rule.kind === 'recurring_expense') {
        expMap.set(rule.currency, roundMoney((expMap.get(rule.currency) || 0) + rule.amount));
      }
    }
    if (estimatedGoalAllocation > 0 && (rule.allocateGoalId || rule.allocateGoalName)) {
      const targetGoal = params.goals.find((g) => g.id === rule.allocateGoalId);
      const goalCurrency = targetGoal?.currency || rule.currency;
      const convertedAlloc =
        goalCurrency === rule.currency
          ? estimatedGoalAllocation
          : params.ratesData
          ? convertAmount(estimatedGoalAllocation, rule.currency, goalCurrency, params.ratesData) ??
            0
          : 0;
      if (convertedAlloc > 0) {
        const gKey = `${targetGoal?.id || rule.allocateGoalId || rule.allocateGoalName}_${goalCurrency}`;
        const prev = goalAllocMap.get(gKey);
        if (prev) {
          prev.amount = roundMoney(prev.amount + convertedAlloc);
        } else {
          goalAllocMap.set(gKey, {
            goalId: targetGoal?.id || rule.allocateGoalId,
            goalName: targetGoal?.name || rule.allocateGoalName || 'Meta de ahorro',
            currency: goalCurrency,
            amount: roundMoney(convertedAlloc),
          });
        }
      }
    }
  }

  const projectedIncomeByCurrency = Array.from(incMap.entries()).map(([currency, amount]) => ({
    currency,
    amount,
  }));
  const projectedExpenseByCurrency = Array.from(expMap.entries()).map(([currency, amount]) => ({
    currency,
    amount,
  }));

  // Per-web / per-studio breakdown across rules AND actual month transactions
  const breakdownMap = new Map<string, WebOrStudioBreakdownItem>();
  for (const ev of evaluatedRules) {
    const { rule, appliedTxAmountThisMonth } = ev;
    if (rule.kind === 'recurring_expense' || rule.kind === 'auto_allocate') continue;
    const label = rule.platformOrClient.trim() || rule.name;
    const key = `${rule.streamType}__${normalize(label)}__${rule.currency}`;
    const existing = breakdownMap.get(key);
    if (existing) {
      existing.projectedMonthly = roundMoney(existing.projectedMonthly + rule.amount);
      existing.actualThisMonth = roundMoney(existing.actualThisMonth + appliedTxAmountThisMonth);
      existing.rulesCount += 1;
    } else {
      breakdownMap.set(key, {
        platformOrClient: label,
        streamType: rule.streamType,
        streamLabel: ev.streamLabel,
        currency: rule.currency,
        actualThisMonth: appliedTxAmountThisMonth,
        projectedMonthly: rule.amount,
        txCountThisMonth: appliedTxAmountThisMonth > 0 ? 1 : 0,
        rulesCount: 1,
      });
    }
  }

  // Also include month transactions in Membresías web / Productos digitales / Pilates not matched to a rule
  for (const tx of monthTxs) {
    if (tx.type !== 'income') continue;
    if (
      tx.category !== 'Membresías web' &&
      tx.category !== 'Productos digitales' &&
      tx.category !== 'Profesora de Pilates' &&
      tx.category !== 'Secretaria virtual'
    ) {
      continue;
    }
    const alreadyCovered = Array.from(breakdownMap.values()).some((b) => {
      const pNorm = normalize(b.platformOrClient);
      const dNorm = normalize(tx.description);
      return b.currency === tx.currency && pNorm.length >= 3 && dNorm.includes(pNorm);
    });
    if (alreadyCovered) continue;

    const inferredStream: AutomationStreamType =
      tx.category === 'Membresías web'
        ? 'membresias_web'
        : tx.category === 'Productos digitales'
        ? 'productos_digitales_web'
        : tx.category === 'Secretaria virtual'
        ? 'secretaria_async'
        : /\b(online|zoom|freelance|particular)\b/.test(normalize(tx.description))
        ? 'pilates_freelance_online'
        : 'pilates_estudio';

    const label = tx.description.trim() || tx.category;
    const key = `${inferredStream}__${normalize(label)}__${tx.currency}`;
    const existing = breakdownMap.get(key);
    if (existing) {
      existing.actualThisMonth = roundMoney(existing.actualThisMonth + tx.amount);
      existing.txCountThisMonth += 1;
    } else {
      breakdownMap.set(key, {
        platformOrClient: label,
        streamType: inferredStream,
        streamLabel: getStreamLabel(inferredStream),
        currency: tx.currency,
        actualThisMonth: tx.amount,
        projectedMonthly: 0,
        txCountThisMonth: 1,
        rulesCount: 0,
      });
    }
  }

  const webAndStudioBreakdown = Array.from(breakdownMap.values()).sort(
    (a, b) =>
      b.actualThisMonth + b.projectedMonthly - (a.actualThisMonth + a.projectedMonthly)
  );

  // Monotributo projection check
  let projectedMonthlyIncomeArs = 0;
  for (const item of projectedIncomeByCurrency) {
    if (item.currency === 'ARS') {
      projectedMonthlyIncomeArs += item.amount;
    } else if (params.ratesData) {
      projectedMonthlyIncomeArs += convertAmount(item.amount, item.currency, 'ARS', params.ratesData) ?? 0;
    }
  }
  projectedMonthlyIncomeArs = roundMoney(projectedMonthlyIncomeArs);
  const projectedAnnualArs = roundMoney(projectedMonthlyIncomeArs * 12);
  const monotributoCatACapArs =
    params.benchmarksData?.monotributo?.scales?.A?.annualCapArs ?? null;
  const monotributoProjectionWarning = Boolean(
    monotributoCatACapArs && projectedAnnualArs > monotributoCatACapArs * 0.85
  );

  const briefingParts: string[] = [];
  if (evaluatedRules.length === 0) {
    briefingParts.push(
      'Todavía no hay reglas automáticas activas. Podés activar plantillas para Pilates estudio, Pilates online, Secretaria asincrónica, Membresías webs, Productos digitales y finanzas personales.'
    );
  } else {
    briefingParts.push(
      `${evaluatedRules.length} regla(s) activa(s) en ${currentPeriodLabel}: ${appliedRules.length} aplicada(s), ${pendingExecutableRules.length} pendiente(s) de cobro/gasto fijo.`
    );
    if (dueNowRules.length > 0) {
      briefingParts.push(
        `Ya vencen o están en fecha: ${dueNowRules.map((d) => d.rule.name).slice(0, 4).join(', ')}.`
      );
    }
    if (unlinkedSecretariaPlans.length > 0) {
      briefingParts.push(
        `Tenés ${unlinkedSecretariaPlans.length} plan(es) de Secretaria virtual listo(s) para automatizar.`
      );
    }
  }

  return {
    currentPeriod,
    currentPeriodLabel,
    todayDay,
    enabledCount: evaluatedRules.length,
    evaluatedRules,
    pendingExecutableRules,
    dueNowRules,
    appliedRules,
    variableWebTrackers,
    unlinkedSecretariaPlans,
    projectedIncomeByCurrency,
    projectedExpenseByCurrency,
    projectedGoalAllocations: Array.from(goalAllocMap.values()),
    webAndStudioBreakdown,
    projectedMonthlyIncomeArs,
    projectedAnnualArs,
    monotributoCatACapArs,
    monotributoProjectionWarning,
    briefingText: briefingParts.join(' '),
  };
}
