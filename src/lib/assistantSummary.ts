import {
  CURRENCIES,
  parseGoalMeta,
  type ArgentinaBenchmarksData,
  type Budget,
  type ExchangeRatesData,
  type Goal,
  type Invoice,
  type PaymentReminder,
  type ServicePlanRate,
  type Transaction,
  type UserServiceRates,
} from '../types.ts';
import { convertAmount, getMonthLabelEs, roundMoney, sumMoney } from './currency.ts';
import { evaluateUpcomingCalendarEvents, type CalendarEventItem } from './googleCalendar.ts';
import { evaluatePaymentReminders } from './paymentReminders.ts';

export interface AssistantChatHistoryItem {
  sender: 'user' | 'assistant';
  text: string;
}

export interface AssistantGroundingSource {
  title: string;
  uri: string;
}

export interface ClientAssistantRequestPayload {
  periodLabel: string;
  question?: string;
  history?: AssistantChatHistoryItem[];
  currencies: {
    currency: string;
    income: number;
    expense: number;
    balance: number;
    savingsPct: number;
    incomeByCategory: { category: string; amount: number }[];
    expenseByCategory: { category: string; amount: number }[];
  }[];
  recentMonths?: {
    period: string;
    label: string;
    byCurrency: {
      currency: string;
      income: number;
      expense: number;
      balance: number;
    }[];
  }[];
  budgets?: {
    scope: string;
    category: string;
    currency: string;
    limitAmount: number;
    spentAmount: number;
  }[];
  exchangeRates?: {
    arsPerUsd: number;
    eurPerUsd: number;
    arsPerEur: number;
    source: string;
  } | null;
  goals: {
    name: string;
    currency: string;
    savedAmount: number;
    targetAmount: number;
    remaining: number;
    targetDate?: string;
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
  serviceRates?: {
    pilatesPresencialAmount: number;
    pilatesPresencialCurrency: string;
    pilatesOnlineAmount: number;
    pilatesOnlineCurrency: string;
    coachingOnlineAmount: number;
    coachingOnlineCurrency: string;
    ratesUpdatedAt: string;
  } | null;
  servicePlans?: {
    name: string;
    hoursPerMonth: number;
    amount: number;
    currency: string;
    rateUpdatedAt: string;
    notes?: string;
  }[];
  benchmarks?: {
    fetchedAt: string;
    monotributoVigencia: string;
    monotributoCatACapArs: number;
    monotributoCatATotalArs: number;
    inflationMonthlyPct: number;
    inflationMonthlyPeriod: string;
    inflationInterannualPct: number;
    inflationRecentMonths?: { period: string; pct: number }[];
    comercioFullTimeArs: number;
    cbtAdultArs: number;
    cbtFamilyArs: number;
  } | null;
  paymentRemindersSummary?: {
    currentPeriod: string;
    todayDay: number;
    monthInvoicesCount: number;
    monthInvoicesTotalArs: number;
    hasMonotributoInvoiceWarning: boolean;
    unbilledIncomeStreams: { category: string; incomeArs: number }[];
    briefingText: string;
    items: {
      name: string;
      category: string;
      dueDay: number;
      advanceDays: number;
      daysUntilDue: number;
      status: string;
      paidThisMonth: boolean;
      paidAmountThisMonth: number;
      estimatedAmount: number;
      currency: string;
      requiresInvoiceCheck: boolean;
      hasInvoicesThisMonth: boolean;
    }[];
  };
  calendarSummary?: {
    connectedInSession: boolean;
    syncedAt: string | null;
    briefingText: string;
    anticipationEvents: {
      title: string;
      kind: string;
      startDate: string;
      dateLabelEs: string;
      startTimeLabel: string;
      daysUntil: number;
      calendarName: string;
      proactiveQuestion: string;
    }[];
    laterEvents: {
      title: string;
      kind: string;
      startDate: string;
      dateLabelEs: string;
      daysUntil: number;
    }[];
  };
}

export function getLast12Periods(anchorPeriod: string): string[] {
  const [yStr, mStr] = anchorPeriod.split('-');
  let y = Number(yStr);
  let m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) {
    const now = new Date();
    y = now.getFullYear();
    m = now.getMonth() + 1;
  }
  const periods: string[] = [];
  for (let i = 0; i < 12; i++) {
    periods.push(`${y}-${String(m).padStart(2, '0')}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return periods;
}

export function buildAssistantSummaryPayload(params: {
  selectedPeriod: string;
  transactions: Transaction[];
  budgets?: Budget[];
  goals: Goal[];
  invoices: Invoice[];
  ratesData: ExchangeRatesData | null;
  serviceRates?: UserServiceRates | null;
  servicePlans?: ServicePlanRate[];
  paymentReminders?: PaymentReminder[];
  calendarEvents?: CalendarEventItem[];
  calendarSyncedAt?: string | null;
  calendarConnectedInSession?: boolean;
  benchmarks?: ArgentinaBenchmarksData | null;
  question?: string;
  history?: AssistantChatHistoryItem[];
}): ClientAssistantRequestPayload {
  const {
    selectedPeriod,
    transactions,
    budgets = [],
    goals,
    invoices,
    ratesData,
    serviceRates,
    servicePlans = [],
    paymentReminders = [],
    calendarEvents = [],
    calendarSyncedAt = null,
    calendarConnectedInSession = false,
    benchmarks,
    question,
    history,
  } = params;
  const monthTxs = transactions.filter((t) => t.date.startsWith(selectedPeriod));

  const currencies = CURRENCIES.map((c) => {
    const txs = monthTxs.filter((t) => t.currency === c.code);
    const income = sumMoney(txs.filter((t) => t.type === 'income').map((t) => t.amount));
    const expense = sumMoney(txs.filter((t) => t.type === 'expense').map((t) => t.amount));
    const balance = roundMoney(income - expense);
    const savingsCap = Math.max(0, balance);
    const savingsPct = income > 0 ? Math.max(0, Math.round((savingsCap / income) * 100)) : 0;

    const incMap = new Map<string, number>();
    txs
      .filter((t) => t.type === 'income')
      .forEach((t) => incMap.set(t.category, roundMoney((incMap.get(t.category) || 0) + t.amount)));

    const expMap = new Map<string, number>();
    txs
      .filter((t) => t.type === 'expense')
      .forEach((t) => expMap.set(t.category, roundMoney((expMap.get(t.category) || 0) + t.amount)));

    return {
      currency: c.code,
      income,
      expense,
      balance,
      savingsPct,
      incomeByCategory: Array.from(incMap.entries())
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount),
      expenseByCategory: Array.from(expMap.entries())
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount),
    };
  }).filter((c) => c.income > 0 || c.expense > 0 || c.currency === 'ARS');

  const recentPeriods = Array.from(
    new Set([selectedPeriod, ...transactions.map((t) => t.date.slice(0, 7))])
  )
    .filter((p) => /^\d{4}-\d{2}$/.test(p))
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 6);

  const recentMonths = recentPeriods
    .map((p) => {
      const pTxs = transactions.filter((t) => t.date.startsWith(p));
      const byCurrency = CURRENCIES.map((c) => {
        const list = pTxs.filter((t) => t.currency === c.code);
        const income = sumMoney(list.filter((t) => t.type === 'income').map((t) => t.amount));
        const expense = sumMoney(list.filter((t) => t.type === 'expense').map((t) => t.amount));
        return {
          currency: c.code,
          income,
          expense,
          balance: roundMoney(income - expense),
        };
      }).filter((r) => r.income > 0 || r.expense > 0);
      return {
        period: p,
        label: getMonthLabelEs(p),
        byCurrency,
      };
    })
    .filter((m) => m.byCurrency.length > 0);

  const monthBudgets = budgets
    .filter((b) => b.period === selectedPeriod)
    .map((b) => {
      const spentAmount = sumMoney(
        monthTxs
          .filter(
            (t) =>
              t.type === 'expense' &&
              t.currency === b.currency &&
              (b.scope === 'general' || t.category === b.category)
          )
          .map((t) => t.amount)
      );
      return {
        scope: b.scope,
        category: b.scope === 'general' ? 'General' : b.category,
        currency: b.currency,
        limitAmount: b.limitAmount,
        spentAmount,
      };
    });

  const mappedGoals = goals.map((g) => {
    const meta = parseGoalMeta(g.description);
    return {
      name: g.name,
      currency: g.currency,
      savedAmount: g.savedAmount,
      targetAmount: g.targetAmount,
      remaining: meta.isFlexibleTarget ? 0 : Math.max(0, roundMoney(g.targetAmount - g.savedAmount)),
      targetDate: g.targetDate || undefined,
      status: g.status,
      isMercadoPago: meta.isMercadoPago,
      isFlexibleTarget: meta.isFlexibleTarget,
    };
  });

  const last12Set = new Set(getLast12Periods(selectedPeriod));
  const monthInvoices = invoices.filter((inv) => inv.period === selectedPeriod);
  const last12Invoices = invoices.filter((inv) => last12Set.has(inv.period));

  const toArs = (inv: Invoice): number => {
    if (inv.currency === 'ARS') return inv.amount;
    if (!ratesData) return 0;
    const conv = convertAmount(inv.amount, inv.currency, 'ARS', ratesData);
    return conv ?? 0;
  };

  const monthBilledArs = sumMoney(monthInvoices.map(toArs));
  const last12MonthsBilledArs = sumMoney(last12Invoices.map(toArs));

  const activityGroupMap = new Map<
    string,
    { activity: string; detail: string; amount: number; currency: string; count: number }
  >();
  for (const inv of monthInvoices) {
    const detail =
      inv.activity === 'Profesora de Pilates'
        ? inv.pilatesMode === 'freelance'
          ? 'Freelance / Independiente'
          : inv.studioOrClient || 'Estudio de Pilates'
        : inv.studioOrClient || 'General';
    const key = `${inv.activity}__${detail}__${inv.currency}`;
    const prev = activityGroupMap.get(key);
    if (prev) {
      prev.amount = roundMoney(prev.amount + inv.amount);
      prev.count += 1;
    } else {
      activityGroupMap.set(key, {
        activity: inv.activity,
        detail,
        amount: inv.amount,
        currency: inv.currency,
        count: 1,
      });
    }
  }

  const exchangeRates =
    ratesData && ratesData.rates.ARS > 0 && ratesData.rates.EUR > 0
      ? {
          arsPerUsd: ratesData.rates.ARS,
          eurPerUsd: ratesData.rates.EUR,
          arsPerEur: roundMoney(ratesData.rates.ARS / ratesData.rates.EUR),
          source: ratesData.source,
        }
      : null;

  const mappedServiceRates =
    serviceRates &&
    (serviceRates.pilatesPresencialAmount > 0 ||
      serviceRates.pilatesOnlineAmount > 0 ||
      serviceRates.coachingOnlineAmount > 0)
      ? {
          pilatesPresencialAmount: serviceRates.pilatesPresencialAmount,
          pilatesPresencialCurrency: serviceRates.pilatesPresencialCurrency,
          pilatesOnlineAmount: serviceRates.pilatesOnlineAmount,
          pilatesOnlineCurrency: serviceRates.pilatesOnlineCurrency,
          coachingOnlineAmount: serviceRates.coachingOnlineAmount,
          coachingOnlineCurrency: serviceRates.coachingOnlineCurrency,
          ratesUpdatedAt: serviceRates.ratesUpdatedAt,
        }
      : null;

  const mappedServicePlans = servicePlans.slice(0, 12).map((pl) => ({
    name: pl.name,
    hoursPerMonth: pl.hoursPerMonth,
    amount: pl.amount,
    currency: pl.currency,
    rateUpdatedAt: pl.rateUpdatedAt,
    notes: pl.notes || undefined,
  }));

  const mappedBenchmarks = benchmarks
    ? {
        fetchedAt: benchmarks.fetchedAt,
        monotributoVigencia: benchmarks.monotributo.vigencia,
        monotributoCatACapArs: benchmarks.monotributo.scales.A.annualCapArs,
        monotributoCatATotalArs: benchmarks.monotributo.scales.A.totalServicesArs,
        inflationMonthlyPct: benchmarks.inflation.monthlyPct,
        inflationMonthlyPeriod: benchmarks.inflation.monthlyPeriod,
        inflationInterannualPct: benchmarks.inflation.interannualPct,
        inflationRecentMonths: (benchmarks.inflation.recentMonths || []).slice(-12),
        comercioFullTimeArs: benchmarks.comercio.fullTimeGrossArs,
        cbtAdultArs: benchmarks.costOfLiving.cbtAdultArs,
        cbtFamilyArs: benchmarks.costOfLiving.cbtFamilyArs,
      }
    : null;

  const remindersEval = evaluatePaymentReminders({
    reminders: paymentReminders,
    transactions,
    invoices,
  });

  const calendarEval = evaluateUpcomingCalendarEvents({
    events: calendarEvents,
    syncedAt: calendarSyncedAt,
    connectedInSession: calendarConnectedInSession,
  });

  return {
    periodLabel: getMonthLabelEs(selectedPeriod),
    question,
    history,
    currencies,
    recentMonths,
    budgets: monthBudgets,
    exchangeRates,
    goals: mappedGoals,
    invoicing: {
      monotributoCategory: 'Categoría A (menor)',
      monthBilledArs,
      last12MonthsBilledArs,
      monthInvoicesCount: monthInvoices.length,
      byActivity: Array.from(activityGroupMap.values()).sort((a, b) => b.amount - a.amount),
    },
    serviceRates: mappedServiceRates,
    servicePlans: mappedServicePlans,
    benchmarks: mappedBenchmarks,
    paymentRemindersSummary: {
      currentPeriod: remindersEval.currentPeriod,
      todayDay: remindersEval.todayDay,
      monthInvoicesCount: remindersEval.monthInvoicesCount,
      monthInvoicesTotalArs: remindersEval.monthInvoicesTotalArs,
      hasMonotributoInvoiceWarning: remindersEval.hasMonotributoInvoiceWarning,
      unbilledIncomeStreams: remindersEval.unbilledIncomeStreams,
      briefingText: remindersEval.briefingText,
      items: remindersEval.items.slice(0, 12).map((i) => ({
        name: i.name,
        category: i.category,
        dueDay: i.effectiveDueDay,
        advanceDays: i.advanceDays,
        daysUntilDue: i.daysUntilDue,
        status: i.status,
        paidThisMonth: i.paidThisMonth,
        paidAmountThisMonth: i.paidAmountThisMonth,
        estimatedAmount: i.estimatedAmount,
        currency: i.currency,
        requiresInvoiceCheck: i.requiresInvoiceCheck,
        hasInvoicesThisMonth: i.hasInvoicesThisMonth,
      })),
    },
    calendarSummary: {
      connectedInSession: calendarEval.connectedInSession,
      syncedAt: calendarEval.syncedAt,
      briefingText: calendarEval.briefingText,
      anticipationEvents: calendarEval.anticipationEvents.slice(0, 10).map((e) => ({
        title: e.title,
        kind: e.kind,
        startDate: e.startDate,
        dateLabelEs: e.dateLabelEs,
        startTimeLabel: e.startTimeLabel,
        daysUntil: e.daysUntil,
        calendarName: e.calendarName,
        proactiveQuestion: e.proactiveQuestion,
      })),
      laterEvents: calendarEval.upcomingEvents
        .filter((e) => !e.inAnticipationWindow)
        .slice(0, 8)
        .map((e) => ({
          title: e.title,
          kind: e.kind,
          startDate: e.startDate,
          dateLabelEs: e.dateLabelEs,
          daysUntil: e.daysUntil,
        })),
    },
  };
}
