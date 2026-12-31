import {
  CURRENCIES,
  parseGoalMeta,
  type AgendaItem,
  type ArgentinaBenchmarksData,
  type AutomationRule,
  type Budget,
  type ClaraMemory,
  type CurrencyCode,
  type ExchangeRatesData,
  type FitnessCheckin,
  type FitnessProfile,
  type FitnessWorkout,
  type Goal,
  type Invoice,
  type PaymentReminder,
  type ServicePlanRate,
  type Transaction,
  type UserServiceRates,
} from '../types.ts';
import {
  addDaysYmd,
  buildDailyBriefing,
  buildOverdueAndPrioritySummary,
  buildWeeklyBriefing,
  isDayOffCalendarEvent,
} from './agendaHelpers.ts';
import { evaluateAutomations } from './automationEngine.ts';
import { convertAmount, getMonthLabelEs, getTodayDateStr, roundMoney, sumMoney } from './currency.ts';
import { buildFitnessSummary, formatPaceMinPerKm } from './fitnessEngine.ts';
import { evaluateUpcomingCalendarEvents, type CalendarEventItem } from './googleCalendar.ts';
import { mapInvoicesToIncomeTransactions } from './invoiceCollection.ts';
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
  selectedPeriod?: string;
  defaultCurrency?: string;
  question?: string;
  history?: AssistantChatHistoryItem[];
  memories?: {
    factKey: string;
    category: string;
    topic: string;
    content: string;
  }[];
  recentTransactions?: {
    id: string;
    date: string;
    type: string;
    description: string;
    amount: number;
    currency: string;
    category: string;
    notes?: string;
  }[];
  recentInvoices?: {
    id: string;
    date: string;
    activity: string;
    pilatesMode: string;
    studioOrClient: string;
    voucherType: string;
    invoiceNumber: string;
    amount: number;
    currency: string;
    collected?: boolean;
    linkedIncomeId?: string;
  }[];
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
    id?: string;
    name?: string;
    scope: string;
    category: string;
    currency: string;
    limitAmount: number;
    spentAmount: number;
    period?: string;
  }[];
  exchangeRates?: {
    arsPerUsd: number;
    eurPerUsd: number;
    arsPerEur: number;
    oficialCompra?: number;
    mepVenta?: number;
    blueVenta?: number;
    eurVenta?: number;
    updatedAt?: string;
    source: string;
  } | null;
  goals: {
    id?: string;
    name: string;
    currency: string;
    savedAmount: number;
    targetAmount: number;
    remaining: number;
    targetDate?: string;
    status: string;
    illustration?: string;
    description?: string;
    isMercadoPago?: boolean;
    isFlexibleTarget?: boolean;
    isRetirementGoal?: boolean;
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
    id?: string;
    name: string;
    hoursPerMonth: number;
    amount: number;
    effectiveHourlyAmount?: number;
    currency: string;
    rateUpdatedAt: string;
    notes?: string;
  }[];
  benchmarks?: {
    fetchedAt: string;
    monotributoVigencia: string;
    monotributoSource?: string;
    monotributoIsLive?: boolean;
    monotributoCatACapArs: number;
    monotributoCatATotalArs: number;
    monotributoScales?: {
      A: { annualCapArs: number; monthlyAvgCapArs: number; totalServicesArs: number; totalGoodsArs: number; sipaArs: number; obraSocialArs: number };
      B: { annualCapArs: number; monthlyAvgCapArs: number; totalServicesArs: number; totalGoodsArs: number; sipaArs: number; obraSocialArs: number };
      C: { annualCapArs: number; monthlyAvgCapArs: number; totalServicesArs: number; totalGoodsArs: number; sipaArs: number; obraSocialArs: number };
    };
    inflationMonthlyPct: number;
    inflationMonthlyPeriod: string;
    inflationInterannualPct: number;
    inflationRecentMonths?: { period: string; pct: number }[];
    comercioFullTimeArs: number;
    cbtAdultArs: number;
    cbtFamilyArs: number;
    marketHourlyRatesArs?: {
      secretariaRemota: { min: number; max: number; usdMin?: number; usdMid?: number; usdMax?: number };
      pilatesPresencial: { min: number; max: number; commissionRange?: string };
      pilatesOnline: { min: number; max: number; usdMin?: number; usdMax?: number };
      coachingOnline?: { min: number; max: number; usdMin?: number; usdMid?: number; usdMax?: number };
    };
    retirement?: {
      femaleAge: number;
      maleAge: number;
      requiredYears: number;
      puamAge: number;
      minPensionArs: number;
      bonusArs: number;
      totalMinPensionArs: number;
      puamArs?: number;
      moratoriaStatus?: string;
      officialSources?: string[];
      periodLabel: string;
      isLive?: boolean;
    };
    realEstateGbaNorte?: {
      periodLabel: string;
      monoambienteRentArs?: number;
      dosAmbientesRentArs?: number;
      tresAmbientesRentArs?: number;
      saleUsdPerM2?: number;
      iclSummary?: string;
      zonesSummary?: string;
      sources?: string[];
      source: string;
      isLive?: boolean;
    };
  } | null;
  retirementProfile?: {
    age: number;
    targetRetirementAge: number;
    yearsRemaining: number;
    requiredContributionYears: number;
    retirementJars: {
      id?: string;
      name: string;
      savedAmount: number;
      currency: string;
      isMercadoPago: boolean;
      mixesMonotributo: boolean;
    }[];
    totalSavedArsApprox: number;
    minimumPensionTotalArs: number | null;
  };
  paymentRemindersSummary?: {
    currentPeriod: string;
    todayDay: number;
    monthInvoicesCount: number;
    monthInvoicesTotalArs: number;
    hasMonotributoInvoiceWarning: boolean;
    unbilledIncomeStreams: { category: string; incomeArs: number }[];
    briefingText: string;
    items: {
      id?: string;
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
  automationSummary?: {
    currentPeriod: string;
    enabledCount: number;
    pendingExecutableCount: number;
    dueNowNames: string[];
    unlinkedSecretariaPlans: string[];
    rulesList?: {
      id: string;
      name: string;
      streamType: string;
      platformOrClient: string;
      kind: string;
      category: string;
      amount: number;
      currency: string;
      cadence: string;
      dueDay: number;
      allocateGoalId: string;
      allocateGoalName: string;
      allocatePct: number;
      requiresInvoice: boolean;
      enabled: boolean;
    }[];
    projectedIncomeByCurrency: { currency: string; amount: number }[];
    projectedExpenseByCurrency: { currency: string; amount: number }[];
    projectedGoalAllocations: {
      goalName: string;
      currency: string;
      amount: number;
    }[];
    webAndStudioBreakdown: {
      platformOrClient: string;
      streamLabel: string;
      currency: string;
      actualThisMonth: number;
      projectedMonthly: number;
      rulesCount: number;
    }[];
    projectedMonthlyIncomeArs: number;
    projectedAnnualArs: number;
    monotributoProjectionWarning: boolean;
    briefingText: string;
  };
  agendaSummary?: {
    todayDate: string;
    dailyBriefing: string;
    tomorrowBriefing?: string;
    tomorrowFreeBlocks?: { start: string; end: string; minutes: number }[];
    weeklyBriefing?: string;
    overdueCount?: number;
    overdueItems?: { id: string; title: string; date: string; kind: string }[];
    highPriorityPending?: { id: string; title: string; date: string; kind: string }[];
    upcomingDaysOff?: string[];
    conflictsCount: number;
    freeBlocks: { start: string; end: string; minutes: number }[];
    items: {
      id: string;
      kind: string;
      title: string;
      category: string;
      priority: string;
      date: string;
      startTime: string;
      endTime: string;
      completed: boolean;
      recurrence: string;
      location: string;
    }[];
  };
  fitnessSummary?: {
    todayDate: string;
    profile: {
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
    } | null;
    week: {
      gymCount: number;
      runCount: number;
      runKm: number;
      yogaCount: number;
      meditationCount: number;
      otherMovementCount: number;
      totalMinutes: number;
    };
    month: {
      workoutsCount: number;
      runKm: number;
      totalMinutes: number;
      meditationMinutes: number;
    };
    progress: {
      latestWeightKg: number | null;
      latestWaistCm: number | null;
      latestAbdomenCm: number | null;
      weightDeltaFromPrevKg: number | null;
      weightDeltaFromStartKg: number | null;
      waistDeltaFromPrevCm: number | null;
      waistDeltaFromStartCm: number | null;
      abdomenDeltaFromStartCm: number | null;
      weightProgressPct: number | null;
      waistProgressPct: number | null;
      waistToHeightRatio: number | null;
      latestWaterL: number;
    };
    recentWorkouts: {
      date: string;
      activity: string;
      title: string;
      durationMin: number;
      distanceKm: number;
      paceMinPerKm: string;
      intensity: string;
      mood: string;
      exercisesText: string;
    }[];
    recentCheckins: {
      date: string;
      weightKg: number;
      waistCm: number;
      abdomenCm: number;
      hipCm: number;
      energy: string;
      sleepQuality: string;
      waterLiters: number;
      notes: string;
    }[];
  } | null;
}

export const OWNER_BASELINE_AGE = 44;
export const OWNER_BASELINE_YEAR = 2026;

export function getOwnerCurrentAge(now: Date = new Date()): number {
  return OWNER_BASELINE_AGE + Math.max(0, now.getFullYear() - OWNER_BASELINE_YEAR);
}

export function isRetirementGoalEntry(goal: Pick<Goal, 'name' | 'description' | 'illustration'>): boolean {
  if (goal.illustration === 'jubilacion') return true;
  const text = `${goal.name || ''} ${goal.description || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\b(jubil\w*|retiro|anses|puam|prevision\w*)\b/.test(text);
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
  defaultCurrency?: CurrencyCode;
  transactions: Transaction[];
  budgets?: Budget[];
  goals: Goal[];
  invoices: Invoice[];
  ratesData: ExchangeRatesData | null;
  serviceRates?: UserServiceRates | null;
  servicePlans?: ServicePlanRate[];
  paymentReminders?: PaymentReminder[];
  automationRules?: AutomationRule[];
  agendaItems?: AgendaItem[];
  memories?: ClaraMemory[];
  calendarEvents?: CalendarEventItem[];
  calendarSyncedAt?: string | null;
  calendarConnectedInSession?: boolean;
  benchmarks?: ArgentinaBenchmarksData | null;
  fitnessWorkouts?: FitnessWorkout[];
  fitnessCheckins?: FitnessCheckin[];
  fitnessProfile?: FitnessProfile | null;
  question?: string;
  history?: AssistantChatHistoryItem[];
}): ClientAssistantRequestPayload {
  const {
    selectedPeriod,
    defaultCurrency = 'ARS',
    transactions,
    budgets = [],
    goals,
    invoices,
    ratesData,
    serviceRates,
    servicePlans = [],
    paymentReminders = [],
    automationRules = [],
    agendaItems = [],
    memories = [],
    calendarEvents = [],
    calendarSyncedAt = null,
    calendarConnectedInSession = false,
    benchmarks,
    fitnessWorkouts = [],
    fitnessCheckins = [],
    fitnessProfile = null,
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
        id: b.id,
        name: b.name,
        scope: b.scope,
        category: b.scope === 'general' ? 'General' : b.category,
        currency: b.currency,
        limitAmount: b.limitAmount,
        spentAmount,
        period: b.period,
      };
    });

  const mappedGoals = goals.map((g) => {
    const meta = parseGoalMeta(g.description);
    const isRetirementGoal = isRetirementGoalEntry(g);
    return {
      id: g.id,
      name: g.name,
      currency: g.currency,
      savedAmount: g.savedAmount,
      targetAmount: g.targetAmount,
      remaining: meta.isFlexibleTarget ? 0 : Math.max(0, roundMoney(g.targetAmount - g.savedAmount)),
      targetDate: g.targetDate || undefined,
      status: g.status,
      illustration: g.illustration,
      description: meta.cleanDescription.slice(0, 120) || undefined,
      isMercadoPago: meta.isMercadoPago,
      isFlexibleTarget: meta.isFlexibleTarget,
      isRetirementGoal,
    };
  });

  const ownerAge = getOwnerCurrentAge();
  const targetRetirementAge = benchmarks?.retirement?.femaleAge || 60;
  const requiredContributionYears = benchmarks?.retirement?.requiredYears || 30;
  const retirementJars = mappedGoals
    .filter((g) => g.isRetirementGoal)
    .map((g) => ({
      id: g.id,
      name: g.name,
      savedAmount: g.savedAmount,
      currency: g.currency,
      isMercadoPago: Boolean(g.isMercadoPago),
      mixesMonotributo: /monotributo/i.test(`${g.name} ${g.description || ''}`),
    }));
  const totalSavedArsApprox = sumMoney(
    retirementJars.map((jar) => {
      if (jar.currency === 'ARS') return jar.savedAmount;
      if (!ratesData) return 0;
      return convertAmount(jar.savedAmount, jar.currency as CurrencyCode, 'ARS', ratesData) ?? 0;
    })
  );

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
          oficialCompra: ratesData.oficialCompra,
          mepVenta: ratesData.mepVenta,
          blueVenta: ratesData.blueVenta,
          eurVenta: ratesData.eurVenta,
          updatedAt: ratesData.updatedAt,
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

  const mappedServicePlans = servicePlans.slice(0, 16).map((pl) => ({
    id: pl.id,
    name: pl.name,
    hoursPerMonth: pl.hoursPerMonth,
    amount: pl.amount,
    effectiveHourlyAmount:
      pl.hoursPerMonth > 0 && pl.amount > 0 ? roundMoney(pl.amount / pl.hoursPerMonth) : undefined,
    currency: pl.currency,
    rateUpdatedAt: pl.rateUpdatedAt,
    notes: pl.notes || undefined,
  }));

  const mappedBenchmarks = benchmarks
    ? {
        fetchedAt: benchmarks.fetchedAt,
        monotributoVigencia: benchmarks.monotributo.vigencia,
        monotributoSource: benchmarks.monotributo.source,
        monotributoIsLive: benchmarks.monotributo.isLive,
        monotributoCatACapArs: benchmarks.monotributo.scales.A.annualCapArs,
        monotributoCatATotalArs: benchmarks.monotributo.scales.A.totalServicesArs,
        monotributoScales: {
          A: {
            annualCapArs: benchmarks.monotributo.scales.A.annualCapArs,
            monthlyAvgCapArs: benchmarks.monotributo.scales.A.monthlyAvgCapArs,
            totalServicesArs: benchmarks.monotributo.scales.A.totalServicesArs,
            totalGoodsArs: benchmarks.monotributo.scales.A.totalGoodsArs,
            sipaArs: benchmarks.monotributo.scales.A.sipaArs,
            obraSocialArs: benchmarks.monotributo.scales.A.obraSocialArs,
          },
          B: {
            annualCapArs: benchmarks.monotributo.scales.B.annualCapArs,
            monthlyAvgCapArs: benchmarks.monotributo.scales.B.monthlyAvgCapArs,
            totalServicesArs: benchmarks.monotributo.scales.B.totalServicesArs,
            totalGoodsArs: benchmarks.monotributo.scales.B.totalGoodsArs,
            sipaArs: benchmarks.monotributo.scales.B.sipaArs,
            obraSocialArs: benchmarks.monotributo.scales.B.obraSocialArs,
          },
          C: {
            annualCapArs: benchmarks.monotributo.scales.C.annualCapArs,
            monthlyAvgCapArs: benchmarks.monotributo.scales.C.monthlyAvgCapArs,
            totalServicesArs: benchmarks.monotributo.scales.C.totalServicesArs,
            totalGoodsArs: benchmarks.monotributo.scales.C.totalGoodsArs,
            sipaArs: benchmarks.monotributo.scales.C.sipaArs,
            obraSocialArs: benchmarks.monotributo.scales.C.obraSocialArs,
          },
        },
        inflationMonthlyPct: benchmarks.inflation.monthlyPct,
        inflationMonthlyPeriod: benchmarks.inflation.monthlyPeriod,
        inflationInterannualPct: benchmarks.inflation.interannualPct,
        inflationRecentMonths: (benchmarks.inflation.recentMonths || []).slice(-12),
        comercioFullTimeArs: benchmarks.comercio.fullTimeGrossArs,
        cbtAdultArs: benchmarks.costOfLiving.cbtAdultArs,
        cbtFamilyArs: benchmarks.costOfLiving.cbtFamilyArs,
        marketHourlyRatesArs: benchmarks.marketHourlyRatesArs
          ? {
              secretariaRemota: {
                min: benchmarks.marketHourlyRatesArs.secretariaRemota.min,
                max: benchmarks.marketHourlyRatesArs.secretariaRemota.max,
                usdMin: benchmarks.marketHourlyRatesArs.secretariaRemota.usdMin,
                usdMid: benchmarks.marketHourlyRatesArs.secretariaRemota.usdMid,
                usdMax: benchmarks.marketHourlyRatesArs.secretariaRemota.usdMax,
              },
              pilatesPresencial: {
                min: benchmarks.marketHourlyRatesArs.pilatesPresencial.min,
                max: benchmarks.marketHourlyRatesArs.pilatesPresencial.max,
                commissionRange: benchmarks.marketHourlyRatesArs.pilatesPresencial.commissionRange,
              },
              pilatesOnline: {
                min: benchmarks.marketHourlyRatesArs.pilatesOnline.min,
                max: benchmarks.marketHourlyRatesArs.pilatesOnline.max,
                usdMin: benchmarks.marketHourlyRatesArs.pilatesOnline.usdMin,
                usdMax: benchmarks.marketHourlyRatesArs.pilatesOnline.usdMax,
              },
              coachingOnline: benchmarks.marketHourlyRatesArs.coachingOnline
                ? {
                    min: benchmarks.marketHourlyRatesArs.coachingOnline.min,
                    max: benchmarks.marketHourlyRatesArs.coachingOnline.max,
                    usdMin: benchmarks.marketHourlyRatesArs.coachingOnline.usdMin,
                    usdMid: benchmarks.marketHourlyRatesArs.coachingOnline.usdMid,
                    usdMax: benchmarks.marketHourlyRatesArs.coachingOnline.usdMax,
                  }
                : undefined,
            }
          : undefined,
        retirement: benchmarks.retirement
          ? {
              femaleAge: benchmarks.retirement.femaleAge,
              maleAge: benchmarks.retirement.maleAge,
              requiredYears: benchmarks.retirement.requiredYears,
              puamAge: benchmarks.retirement.puamAge,
              minPensionArs: benchmarks.retirement.minPensionArs,
              bonusArs: benchmarks.retirement.bonusArs,
              totalMinPensionArs: benchmarks.retirement.totalMinPensionArs,
              puamArs:
                benchmarks.retirement.puamArs ??
                roundMoney(benchmarks.retirement.minPensionArs * 0.8 + benchmarks.retirement.bonusArs),
              moratoriaStatus: benchmarks.retirement.moratoriaStatus,
              officialSources: benchmarks.retirement.officialSources,
              periodLabel: benchmarks.retirement.periodLabel,
              isLive: benchmarks.retirement.isLive,
            }
          : undefined,
        realEstateGbaNorte: benchmarks.realEstateGbaNorte,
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

  const automationEval = evaluateAutomations({
    rules: automationRules,
    servicePlans,
    transactions,
    invoices,
    goals,
    ratesData,
    benchmarksData: benchmarks,
    targetPeriod: selectedPeriod,
  });

  const mappedMemories = memories
    .filter((m) => m.active !== false && m.content)
    .slice(0, 60)
    .map((m) => ({
      factKey: m.factKey,
      category: m.category,
      topic: m.topic,
      content: m.content,
    }));

  const mappedRecentTransactions = transactions.slice(0, 30).map((t) => ({
    id: t.id,
    date: t.date,
    type: t.type,
    description: t.description,
    amount: t.amount,
    currency: t.currency,
    category: t.category,
    notes: t.notes || undefined,
  }));

  const invoiceIncomeMap = mapInvoicesToIncomeTransactions(invoices, transactions);
  const mappedRecentInvoices = invoices.slice(0, 15).map((inv) => {
    const linked = invoiceIncomeMap.get(inv.id);
    return {
      id: inv.id,
      date: inv.date,
      activity: inv.activity,
      pilatesMode: inv.pilatesMode,
      studioOrClient: inv.studioOrClient,
      voucherType: inv.voucherType,
      invoiceNumber: inv.invoiceNumber,
      amount: inv.amount,
      currency: inv.currency,
      collected: Boolean(linked),
      linkedIncomeId: linked?.id,
    };
  });

  return {
    periodLabel: getMonthLabelEs(selectedPeriod),
    selectedPeriod,
    defaultCurrency,
    question,
    history,
    memories: mappedMemories,
    recentTransactions: mappedRecentTransactions,
    recentInvoices: mappedRecentInvoices,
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
    retirementProfile: {
      age: ownerAge,
      targetRetirementAge,
      yearsRemaining: Math.max(0, targetRetirementAge - ownerAge),
      requiredContributionYears,
      retirementJars,
      totalSavedArsApprox,
      minimumPensionTotalArs: benchmarks?.retirement?.totalMinPensionArs ?? null,
    },
    paymentRemindersSummary: {
      currentPeriod: remindersEval.currentPeriod,
      todayDay: remindersEval.todayDay,
      monthInvoicesCount: remindersEval.monthInvoicesCount,
      monthInvoicesTotalArs: remindersEval.monthInvoicesTotalArs,
      hasMonotributoInvoiceWarning: remindersEval.hasMonotributoInvoiceWarning,
      unbilledIncomeStreams: remindersEval.unbilledIncomeStreams,
      briefingText: remindersEval.briefingText,
      items: remindersEval.items.slice(0, 16).map((i) => ({
        id: i.id,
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
    automationSummary: {
      currentPeriod: automationEval.currentPeriod,
      enabledCount: automationEval.enabledCount,
      pendingExecutableCount: automationEval.pendingExecutableRules.length,
      dueNowNames: automationEval.dueNowRules.map((d) => d.rule.name).slice(0, 8),
      unlinkedSecretariaPlans: automationEval.unlinkedSecretariaPlans.map((p) => p.name).slice(0, 8),
      rulesList: automationRules.slice(0, 20).map((r) => ({
        id: r.id,
        name: r.name,
        streamType: r.streamType,
        platformOrClient: r.platformOrClient,
        kind: r.kind,
        category: r.category,
        amount: r.amount,
        currency: r.currency,
        cadence: r.cadence,
        dueDay: r.dueDay,
        allocateGoalId: r.allocateGoalId,
        allocateGoalName: r.allocateGoalName,
        allocatePct: r.allocatePct,
        requiresInvoice: r.requiresInvoice,
        enabled: r.enabled,
      })),
      projectedIncomeByCurrency: automationEval.projectedIncomeByCurrency.map((r) => ({
        currency: r.currency,
        amount: r.amount,
      })),
      projectedExpenseByCurrency: automationEval.projectedExpenseByCurrency.map((r) => ({
        currency: r.currency,
        amount: r.amount,
      })),
      projectedGoalAllocations: automationEval.projectedGoalAllocations.map((g) => ({
        goalName: g.goalName,
        currency: g.currency,
        amount: g.amount,
      })),
      webAndStudioBreakdown: automationEval.webAndStudioBreakdown.slice(0, 16).map((w) => ({
        platformOrClient: w.platformOrClient,
        streamLabel: w.streamLabel,
        currency: w.currency,
        actualThisMonth: w.actualThisMonth,
        projectedMonthly: w.projectedMonthly,
        rulesCount: w.rulesCount,
      })),
      projectedMonthlyIncomeArs: automationEval.projectedMonthlyIncomeArs,
      projectedAnnualArs: automationEval.projectedAnnualArs,
      monotributoProjectionWarning: automationEval.monotributoProjectionWarning,
      briefingText: automationEval.briefingText,
    },
    agendaSummary: (() => {
      const todayDate = getTodayDateStr();
      const tomorrowDate = addDaysYmd(todayDate, 1);
      const activeItems = agendaItems.filter((i) => i.syncState !== 'pending_delete');
      const briefing = buildDailyBriefing({
        date: todayDate,
        items: activeItems,
        calendarEvents,
        reminders: paymentReminders,
      });
      const tomorrowBriefing = buildDailyBriefing({
        date: tomorrowDate,
        items: activeItems,
        calendarEvents,
        reminders: paymentReminders,
      });
      const weekly = buildWeeklyBriefing({
        startDate: todayDate,
        items: activeItems,
        calendarEvents,
        reminders: paymentReminders,
      });
      const triage = buildOverdueAndPrioritySummary({
        todayYmd: todayDate,
        items: activeItems,
      });
      const limitDayOff = addDaysYmd(todayDate, 30);
      const upcomingDaysOff = Array.from(
        new Set([
          ...activeItems
            .filter((i) => i.category === 'franco' && i.date >= todayDate && i.date <= limitDayOff)
            .map((i) => i.date),
          ...calendarEvents
            .filter(
              (ev) =>
                ev.startDate >= todayDate &&
                ev.startDate <= limitDayOff &&
                isDayOffCalendarEvent(ev)
            )
            .map((ev) => ev.startDate),
        ])
      ).sort();
      const prioritized = [...activeItems]
        .sort((a, b) => {
          if (a.completed !== b.completed) return a.completed ? 1 : -1;
          if (a.date && b.date) return a.date.localeCompare(b.date);
          if (a.date) return -1;
          if (b.date) return 1;
          return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
        })
        .slice(0, 40)
        .map((i) => ({
          id: i.id,
          kind: i.kind,
          title: i.title,
          category: i.category,
          priority: i.priority,
          date: i.date,
          startTime: i.startTime,
          endTime: i.endTime,
          completed: i.completed,
          recurrence: i.recurrence,
          location: i.location,
        }));
      return {
        todayDate,
        dailyBriefing: briefing.summaryText,
        tomorrowBriefing: tomorrowBriefing.summaryText,
        tomorrowFreeBlocks: tomorrowBriefing.freeBlocks,
        weeklyBriefing: weekly.summaryText,
        overdueCount: triage.overdueItems.length,
        overdueItems: triage.overdueItems.slice(0, 8).map((i) => ({
          id: i.id,
          title: i.title,
          date: i.date,
          kind: i.kind,
        })),
        highPriorityPending: triage.highPriorityItems.slice(0, 8).map((i) => ({
          id: i.id,
          title: i.title,
          date: i.date,
          kind: i.kind,
        })),
        upcomingDaysOff: upcomingDaysOff.slice(0, 8),
        conflictsCount: briefing.conflictsCount,
        freeBlocks: briefing.freeBlocks,
        items: prioritized,
      };
    })(),
    fitnessSummary: (() => {
      const hasAnyFitness =
        fitnessWorkouts.length > 0 || fitnessCheckins.length > 0 || Boolean(fitnessProfile);
      if (!hasAnyFitness) return null;
      const todayDate = getTodayDateStr();
      const fs = buildFitnessSummary(fitnessWorkouts, fitnessCheckins, fitnessProfile, todayDate);
      const sortedW = [...fitnessWorkouts]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 12);
      const sortedC = [...fitnessCheckins]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 10);
      return {
        todayDate,
        profile: fitnessProfile
          ? {
              heightCm: fitnessProfile.heightCm,
              startWeightKg: fitnessProfile.startWeightKg,
              goalWeightKg: fitnessProfile.goalWeightKg,
              startWaistCm: fitnessProfile.startWaistCm,
              goalWaistCm: fitnessProfile.goalWaistCm,
              weeklyGymGoal: fitnessProfile.weeklyGymGoal,
              weeklyRunGoal: fitnessProfile.weeklyRunGoal,
              weeklyYogaGoal: fitnessProfile.weeklyYogaGoal,
              weeklyMeditationGoal: fitnessProfile.weeklyMeditationGoal,
              dailyWaterGoalL: fitnessProfile.dailyWaterGoalL,
              dailyStepsGoal: fitnessProfile.dailyStepsGoal,
              notes: (fitnessProfile.notes || '').slice(0, 200),
            }
          : null,
        week: {
          gymCount: fs.weekGymCount,
          runCount: fs.weekRunCount,
          runKm: fs.weekRunKm,
          yogaCount: fs.weekYogaCount,
          meditationCount: fs.weekMeditationCount,
          otherMovementCount: fs.weekWalkPilatesOtherCount,
          totalMinutes: fs.weekTotalMin,
        },
        month: {
          workoutsCount: fs.monthWorkoutsCount,
          runKm: fs.monthRunKm,
          totalMinutes: fs.monthTotalMin,
          meditationMinutes: fs.monthMeditationMin,
        },
        progress: {
          latestWeightKg: fs.latestCheckin ? fs.latestCheckin.weightKg : null,
          latestWaistCm: fs.latestCheckin && fs.latestCheckin.waistCm > 0 ? fs.latestCheckin.waistCm : null,
          latestAbdomenCm: fs.latestCheckin && fs.latestCheckin.abdomenCm > 0 ? fs.latestCheckin.abdomenCm : null,
          weightDeltaFromPrevKg: fs.weightDeltaFromPrev,
          weightDeltaFromStartKg: fs.weightDeltaFromStart,
          waistDeltaFromPrevCm: fs.waistDeltaFromPrev,
          waistDeltaFromStartCm: fs.waistDeltaFromStart,
          abdomenDeltaFromStartCm: fs.abdomenDeltaFromStart,
          weightProgressPct: fs.weightProgressPct,
          waistProgressPct: fs.waistProgressPct,
          waistToHeightRatio: fs.waistToHeightRatio,
          latestWaterL: fs.latestWaterL,
        },
        recentWorkouts: sortedW.map((w) => ({
          date: w.date,
          activity: w.activity,
          title: (w.title || '').slice(0, 80),
          durationMin: w.durationMin,
          distanceKm: w.distanceKm,
          paceMinPerKm: w.activity === 'correr' ? formatPaceMinPerKm(w.durationMin, w.distanceKm) : '',
          intensity: w.intensity,
          mood: w.energyMood,
          exercisesText: (w.exercisesText || '').slice(0, 160),
        })),
        recentCheckins: sortedC.map((c) => ({
          date: c.date,
          weightKg: c.weightKg,
          waistCm: c.waistCm,
          abdomenCm: c.abdomenCm,
          hipCm: c.hipCm,
          energy: c.energy,
          sleepQuality: c.sleepQuality,
          waterLiters: c.waterLiters,
          notes: (c.notes || '').slice(0, 120),
        })),
      };
    })(),
  };
}
