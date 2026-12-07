import {
  CURRENCIES,
  parseGoalMeta,
  type Budget,
  type CurrencyCode,
  type ExchangeRatesData,
  type Goal,
  type GoalContribution,
  type Invoice,
  type Transaction,
} from '../types.ts';
import type { AssistantChatHistoryItem } from './assistantSummary.ts';
import { getLast12Periods } from './assistantSummary.ts';
import {
  convertAmount,
  formatMoney,
  getMonthLabelEs,
  roundMoney,
  sumMoney,
} from './currency.ts';

export interface ClaraAdvisorInput {
  selectedPeriod: string;
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  goalContributions: GoalContribution[];
  invoices: Invoice[];
  ratesData: ExchangeRatesData | null;
  defaultCurrency: CurrencyCode;
  question: string;
  history?: AssistantChatHistoryItem[];
  now?: Date;
}

const FIXED_CATEGORY_SET = new Set([
  'Hogar y servicios',
  'Wifi',
  'Monotributo',
  'Papá',
  'Educación',
]);

const FIXED_KEYWORD_RE =
  /\b(alquiler|expensas|wifi|internet|monotributo|papa|luz|edenor|edesur|gas|metrogas|agua|aysa|abl|obra social|prepaga|celular|telefono|seguro|gym|gimnasio|yoga|abono)\b/;

// Local Argentine Monotributo Categoría A reference table (stored offline for instant consultation)
const MONOTRIBUTO_CAT_A_REF = {
  annualCapArs: 8992597.87,
  monthlyAvgCapArs: 749383.15,
  monthlyQuotaServicesArs: 37085.74,
  dueDayOfMonth: 20,
  recategorizationMonths: 'enero y julio',
};

const MONTH_INDEX_BY_NAME: Record<string, number> = {
  enero: 0,
  febrero: 1,
  marzo: 2,
  abril: 3,
  mayo: 4,
  junio: 5,
  julio: 6,
  agosto: 7,
  septiembre: 8,
  setiembre: 8,
  octubre: 9,
  noviembre: 10,
  diciembre: 11,
};

const MONTH_NAMES_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

function normalizeText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function isFixedExpense(tx: Transaction): boolean {
  if (FIXED_CATEGORY_SET.has(tx.category)) return true;
  const hay = normalizeText(`${tx.category} ${tx.description} ${tx.notes}`);
  return FIXED_KEYWORD_RE.test(hay);
}

function toArs(amount: number, currency: CurrencyCode, ratesData: ExchangeRatesData | null): number {
  if (currency === 'ARS') return amount;
  if (!ratesData) return 0;
  return convertAmount(amount, currency, 'ARS', ratesData) ?? 0;
}

function parseMoneyMention(
  question: string,
  fallbackCurrency: CurrencyCode
): { amount: number; currency: CurrencyCode } | null {
  const norm = normalizeText(question);

  let currency: CurrencyCode = fallbackCurrency;
  if (/\b(usd|u\$s|us\$|dolar|dolares)\b/.test(norm)) {
    currency = 'USD';
  } else if (/\b(eur|euro|euros)\b/.test(norm)) {
    currency = 'EUR';
  }

  // Avoid confusing hours/months/days with money
  const sanitized = norm
    .replace(/\b\d+\s*(horas?|hs?|h|meses?|mes|dias?|anos?|personas?|cuotas?)\b/g, ' ')
    .replace(/\bcat\.?\s*[a-k]\b/g, ' ');

  const patterns = [
    /(?:us\$|usd|\$|€)?\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(millones?|millon|m|mil|k)\b/,
    /(?:us\$|usd|\$|€)\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)/,
    /\b(\d{4,10}(?:[.,]\d{1,2})?)\b/,
  ];

  for (const re of patterns) {
    const m = sanitized.match(re);
    if (!m) continue;
    let rawNum = m[1];
    const suffix = m[2] || '';

    // Normalize Argentine thousand separators vs decimals: "1.500.000" -> 1500000, "1.5 millones" -> 1.5
    if (/^\d{1,3}(\.\d{3})+$/.test(rawNum)) {
      rawNum = rawNum.replace(/\./g, '');
    } else if (/^\d{1,3}(,\d{3})+$/.test(rawNum)) {
      rawNum = rawNum.replace(/,/g, '');
    } else {
      rawNum = rawNum.replace(',', '.');
    }

    const base = Number(rawNum);
    if (!Number.isFinite(base) || base <= 0) continue;

    let multiplier = 1;
    if (/^(millon|millones|m)$/.test(suffix)) multiplier = 1_000_000;
    else if (/^(mil|k)$/.test(suffix)) multiplier = 1_000;

    const finalAmount = roundMoney(base * multiplier);
    if (finalAmount >= 100) {
      return { amount: finalAmount, currency };
    }
  }
  return null;
}

function parseHoursMention(question: string): number | null {
  const norm = normalizeText(question);
  const perWeek = norm.match(/(\d+(?:[.,]\d+)?)\s*(?:horas?|hs?|clases?)\s*(?:por|a la|x)?\s*semana/);
  if (perWeek) {
    const h = Number(perWeek[1].replace(',', '.'));
    if (Number.isFinite(h) && h > 0 && h <= 80) {
      return Math.round(h * 4.33);
    }
  }
  const perMonth = norm.match(/(\d+(?:[.,]\d+)?)\s*(?:horas?|hs?|clases?)\s*(?:al|por|en el)?\s*mes/);
  if (perMonth) {
    const h = Number(perMonth[1].replace(',', '.'));
    if (Number.isFinite(h) && h > 0 && h <= 300) {
      return Math.round(h);
    }
  }
  const generic = norm.match(/\b(\d{1,3})\s*(?:horas?|hs)\b/);
  if (generic) {
    const h = Number(generic[1]);
    if (Number.isFinite(h) && h > 0) {
      return h <= 35 ? Math.round(h * 4.33) : h;
    }
  }
  return null;
}

function parseTargetMonth(
  question: string,
  now: Date
): { monthLabel: string; monthsRemaining: number } | null {
  const norm = normalizeText(question);

  if (/\beste mes\b/.test(norm)) {
    return { monthLabel: MONTH_NAMES_ES[now.getMonth()], monthsRemaining: 1 };
  }
  if (/\b(el mes que viene|proximo mes|siguiente mes)\b/.test(norm)) {
    const nextIdx = (now.getMonth() + 1) % 12;
    return { monthLabel: MONTH_NAMES_ES[nextIdx], monthsRemaining: 1 };
  }

  for (const [name, targetIdx] of Object.entries(MONTH_INDEX_BY_NAME)) {
    if (new RegExp(`\\b${name}\\b`).test(norm)) {
      const currentIdx = now.getMonth();
      let diff = targetIdx - currentIdx;
      if (diff <= 0) diff += 12;
      return { monthLabel: MONTH_NAMES_ES[targetIdx], monthsRemaining: diff };
    }
  }
  return null;
}

interface PeriodNumbers {
  period: string;
  label: string;
  incomeArs: number;
  expenseArs: number;
  fixedExpenseArs: number;
  variableExpenseArs: number;
  marginArs: number;
  contributionsArs: number;
  availableAfterContribArs: number;
  byCurrency: {
    currency: CurrencyCode;
    income: number;
    expense: number;
    balance: number;
  }[];
  topExpenseCategories: { category: string; amountArs: number }[];
  topIncomeCategories: { category: string; amountArs: number }[];
}

function analyzePeriod(
  period: string,
  transactions: Transaction[],
  goalContributions: GoalContribution[],
  ratesData: ExchangeRatesData | null
): PeriodNumbers {
  const txs = transactions.filter((t) => t.date.startsWith(period));
  const contribs = goalContributions.filter((c) => c.date.startsWith(period));

  let incomeArs = 0;
  let expenseArs = 0;
  let fixedExpenseArs = 0;
  let variableExpenseArs = 0;
  const expCat = new Map<string, number>();
  const incCat = new Map<string, number>();

  for (const t of txs) {
    const ars = toArs(t.amount, t.currency, ratesData);
    if (t.type === 'income') {
      incomeArs = roundMoney(incomeArs + ars);
      incCat.set(t.category, roundMoney((incCat.get(t.category) || 0) + ars));
    } else {
      expenseArs = roundMoney(expenseArs + ars);
      if (isFixedExpense(t)) {
        fixedExpenseArs = roundMoney(fixedExpenseArs + ars);
      } else {
        variableExpenseArs = roundMoney(variableExpenseArs + ars);
      }
      expCat.set(t.category, roundMoney((expCat.get(t.category) || 0) + ars));
    }
  }

  const contributionsArs = sumMoney(
    contribs.map((c) => toArs(c.amount, c.currency, ratesData))
  );
  const marginArs = roundMoney(incomeArs - expenseArs);
  const availableAfterContribArs = Math.max(0, roundMoney(marginArs - contributionsArs));

  const byCurrency = CURRENCIES.map((c) => {
    const list = txs.filter((t) => t.currency === c.code);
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
    period,
    label: getMonthLabelEs(period),
    incomeArs,
    expenseArs,
    fixedExpenseArs,
    variableExpenseArs,
    marginArs,
    contributionsArs,
    availableAfterContribArs,
    byCurrency,
    topExpenseCategories: Array.from(expCat.entries())
      .map(([category, amountArs]) => ({ category, amountArs }))
      .sort((a, b) => b.amountArs - a.amountArs),
    topIncomeCategories: Array.from(incCat.entries())
      .map(([category, amountArs]) => ({ category, amountArs }))
      .sort((a, b) => b.amountArs - a.amountArs),
  };
}

function buildBaselineSnapshot(input: ClaraAdvisorInput) {
  const { selectedPeriod, transactions, goals, goalContributions, invoices, ratesData, budgets } =
    input;
  const now = input.now || new Date();

  const currentStats = analyzePeriod(selectedPeriod, transactions, goalContributions, ratesData);

  const activePeriods = Array.from(new Set(transactions.map((t) => t.date.slice(0, 7))))
    .filter((p) => /^\d{4}-\d{2}$/.test(p))
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 6);

  const recentAnalyses = activePeriods.map((p) =>
    analyzePeriod(p, transactions, goalContributions, ratesData)
  );

  // Use current month if it has both income and expenses; otherwise blend with recent active months so advice stays grounded
  const avgPeriods = recentAnalyses.filter((m) => m.incomeArs > 0 || m.expenseArs > 0);
  const avgIncomeArs =
    avgPeriods.length > 0
      ? roundMoney(sumMoney(avgPeriods.map((m) => m.incomeArs)) / avgPeriods.length)
      : currentStats.incomeArs;
  const avgExpenseArs =
    avgPeriods.length > 0
      ? roundMoney(sumMoney(avgPeriods.map((m) => m.expenseArs)) / avgPeriods.length)
      : currentStats.expenseArs;
  const avgFixedArs =
    avgPeriods.length > 0
      ? roundMoney(sumMoney(avgPeriods.map((m) => m.fixedExpenseArs)) / avgPeriods.length)
      : currentStats.fixedExpenseArs;
  const avgVariableArs =
    avgPeriods.length > 0
      ? roundMoney(sumMoney(avgPeriods.map((m) => m.variableExpenseArs)) / avgPeriods.length)
      : currentStats.variableExpenseArs;

  // Prefer current month numbers if current month has activity, else baseline average
  const hasCurrentIncome = currentStats.incomeArs > 0;
  const hasCurrentExpenses = currentStats.expenseArs > 0;
  const refIncomeArs = hasCurrentIncome ? currentStats.incomeArs : avgIncomeArs;
  const refFixedArs = hasCurrentExpenses ? currentStats.fixedExpenseArs : avgFixedArs;
  const refVariableArs = hasCurrentExpenses ? currentStats.variableExpenseArs : avgVariableArs;
  const refExpenseArs = hasCurrentExpenses ? currentStats.expenseArs : avgExpenseArs;
  const refMarginArs = roundMoney(refIncomeArs - refExpenseArs);

  // Goals & Mercado Pago jars analysis
  const activeGoals = goals.filter((g) => g.status !== 'completed');
  const totalSavedArs = sumMoney(
    activeGoals.map((g) => toArs(g.savedAmount, g.currency, ratesData))
  );
  const emergencyGoals = activeGoals.filter((g) => {
    const n = normalizeText(`${g.name} ${g.description}`);
    return /\b(emergencia|respaldo|colchon|feriados)\b/.test(n);
  });
  const emergencySavedArs = sumMoney(
    emergencyGoals.map((g) => toArs(g.savedAmount, g.currency, ratesData))
  );
  const vacationGoals = activeGoals.filter((g) => {
    const n = normalizeText(`${g.name} ${g.description}`);
    return /\b(vacacion|viaj|escapada)\b/.test(n);
  });
  const vacationSavedArs = sumMoney(
    vacationGoals.map((g) => toArs(g.savedAmount, g.currency, ratesData))
  );
  const mpJars = activeGoals.filter((g) => parseGoalMeta(g.description).isMercadoPago);
  const mpTotalArs = sumMoney(mpJars.map((g) => toArs(g.savedAmount, g.currency, ratesData)));

  const cushionBaseMonthlyArs =
    refFixedArs > 0 ? refFixedArs : refExpenseArs > 0 ? roundMoney(refExpenseArs * 0.65) : 0;
  const cushion2MonthsFixedArs = roundMoney(cushionBaseMonthlyArs * 2);
  const cushion2MonthsTotalArs = roundMoney(refExpenseArs * 2);
  const cushionReady =
    cushion2MonthsFixedArs > 0
      ? totalSavedArs >= cushion2MonthsFixedArs
      : totalSavedArs > 0;

  // Invoicing / Monotributo Cat. A
  const last12Set = new Set(getLast12Periods(selectedPeriod));
  const monthInvoices = invoices.filter((i) => i.period === selectedPeriod);
  const last12Invoices = invoices.filter((i) => last12Set.has(i.period));
  const monthBilledArs = sumMoney(
    monthInvoices.map((i) => toArs(i.amount, i.currency, ratesData))
  );
  const last12BilledArs = sumMoney(
    last12Invoices.map((i) => toArs(i.amount, i.currency, ratesData))
  );
  const catAUsedPct = roundMoney((last12BilledArs / MONOTRIBUTO_CAT_A_REF.annualCapArs) * 100);
  const catARemainingArs = Math.max(
    0,
    roundMoney(MONOTRIBUTO_CAT_A_REF.annualCapArs - last12BilledArs)
  );

  // Budgets status for selectedPeriod
  const monthBudgets = budgets
    .filter((b) => b.period === selectedPeriod)
    .map((b) => {
      const spent = sumMoney(
        transactions
          .filter(
            (t) =>
              t.date.startsWith(selectedPeriod) &&
              t.type === 'expense' &&
              t.currency === b.currency &&
              (b.scope === 'general' || t.category === b.category)
          )
          .map((t) => t.amount)
      );
      const pct = b.limitAmount > 0 ? roundMoney((spent / b.limitAmount) * 100) : 0;
      return { ...b, spent, pct };
    });

  return {
    now,
    currentStats,
    recentAnalyses,
    refIncomeArs,
    refFixedArs,
    refVariableArs,
    refExpenseArs,
    refMarginArs,
    activeGoals,
    totalSavedArs,
    emergencySavedArs,
    vacationSavedArs,
    mpJars,
    mpTotalArs,
    cushion2MonthsFixedArs,
    cushion2MonthsTotalArs,
    cushionReady,
    monthInvoices,
    monthBilledArs,
    last12BilledArs,
    catAUsedPct,
    catARemainingArs,
    monthBudgets,
  };
}

type IntentTopic =
  | 'travel_purchase'
  | 'hourly_rate'
  | 'savings_goals'
  | 'monotributo'
  | 'expenses_budgets'
  | 'rates_currency'
  | 'overview';

function detectTopic(question: string, history?: AssistantChatHistoryItem[]): IntentTopic {
  const norm = normalizeText(question);

  if (
    /\b(pilates|hora|tarifa|cobrar|honorario|arancel|clase|secretaria virtual|presupuesto por|cuanto sale mi|precio por)\b/.test(
      norm
    )
  ) {
    return 'hourly_rate';
  }

  if (
    /\b(monotributo|afip|arca|factur|recategor|tope|categoria a|cat a|ingresos brutos|iibb|comprobante|factura c|factura e|impuesto)\b/.test(
      norm
    )
  ) {
    return 'monotributo';
  }

  if (
    /\b(vacacion|viaj|febrero|enero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|escapada|verano|invierno|mudar|mudanza|comprar|compro|gastar|gasto grande|celular|compu|notebook|me conviene ir|me recomendas ir|puedo irme)\b/.test(
      norm
    )
  ) {
    return 'travel_purchase';
  }

  if (
    /\b(ahorr|meta|metas|frasco|mercado pago|jubil|colchon|emergencia|aguinaldo|repart|separar por mes|cuanto guardar)\b/.test(
      norm
    )
  ) {
    return 'savings_goals';
  }

  if (/\b(dolar|usd|euro|eur|cotizacion|cambio|moneda|oficial|divisa)\b/.test(norm)) {
    return 'rates_currency';
  }

  if (
    /\b(gasto|gastos|presupuesto|papa|wifi|servicios|fijo|variable|en que se me va|en que gaste|balance|cierre|como vengo|como estoy|ingresos|ganancias|supermercado)\b/.test(
      norm
    )
  ) {
    return 'expenses_budgets';
  }

  // Follow-up continuity if user only sent a number or hours after Clara asked
  if (history && history.length > 0) {
    const lastMessages = history
      .slice(-2)
      .map((m) => normalizeText(m.text))
      .join(' ');
    const hasNumber = /\d/.test(norm);
    if (hasNumber && /\b(vacacion|viaj|presupuesto estimado|cuanto pensas gastar)\b/.test(lastMessages)) {
      return 'travel_purchase';
    }
    if (hasNumber && /\b(hora|pilates|semanal|mensual|cuantas horas)\b/.test(lastMessages)) {
      return 'hourly_rate';
    }
  }

  return 'overview';
}

function getForeignHoldingsLine(
  goals: Goal[],
  ratesData: ExchangeRatesData | null
): string | null {
  const foreignTotals = (['USD', 'EUR'] as CurrencyCode[])
    .map((cur) => ({
      cur,
      total: sumMoney(
        goals.filter((g) => g.status !== 'completed' && g.currency === cur).map((g) => g.savedAmount)
      ),
    }))
    .filter((x) => x.total > 0);
  if (foreignTotals.length === 0) return null;
  const parts = foreignTotals.map((x) => formatMoney(x.total, x.cur));
  const note = ratesData ? '' : ' (sin cotización cacheada aún para convertir a ARS)';
  return `Reservas en otras monedas: ${parts.join(' y ')}${note}.`;
}

export function askClaraOffline(input: ClaraAdvisorInput): string {
  const question = input.question.trim();
  const s = buildBaselineSnapshot(input);
  const topic = detectTopic(question, input.history);
  const { ratesData } = input;
  const normQ = normalizeText(question);

  const monthIncomeTxt = formatMoney(s.refIncomeArs, 'ARS');
  const monthFixedTxt = formatMoney(s.refFixedArs, 'ARS');
  const monthVarTxt = formatMoney(s.refVariableArs, 'ARS');
  const monthExpTxt = formatMoney(s.refExpenseArs, 'ARS');
  const monthMarginTxt = formatMoney(s.refMarginArs, 'ARS');
  const hasAnyData =
    input.transactions.length > 0 || s.activeGoals.length > 0 || input.invoices.length > 0;

  if (!hasAnyData) {
    return [
      `**1. Respuesta directa:** Todavía no tengo movimientos ni frasquitos cargados para darte un cálculo real, pero apenas registres tus números te aconsejo al centavo.`,
      `**2. El porqué con tus números:** En ${s.currentStats.label} registrás ${formatMoney(0, 'ARS')} de ingresos, ${formatMoney(0, 'ARS')} de gastos y $ 0 en metas o frascos.`,
      `**3. Tu guía paso a paso:** 1) Entrá a **Asistente** (o usá **+ Ingreso** y **+ Gasto** arriba) y cargá tus entradas del mes junto con tus gastos fijos (Hogar y servicios, Wifi, Monotributo, Papá). 2) Si tenés frasquitos en Mercado Pago, tocá **Cargar mis frascos MP** en **Sueños y metas** y volvé a preguntarme.`,
    ].join('\n\n');
  }

  // 1) DECISIONES DE VIAJE / VACACIONES / COMPRA GRANDE
  if (topic === 'travel_purchase') {
    const targetMonth = parseTargetMonth(question, s.now);
    const monthsLeft = targetMonth ? targetMonth.monthsRemaining : 2;
    const planLabel = targetMonth
      ? `para ${targetMonth.monthLabel}`
      : /\b(mudar|mudanza)\b/.test(normQ)
      ? 'para mudarte'
      : /\b(vacacion|viaj)\b/.test(normQ)
      ? 'para tus vacaciones'
      : 'para ese gasto';

    const mentionedBudget = parseMoneyMention(question, 'ARS');
    const budgetArs = mentionedBudget
      ? mentionedBudget.currency === 'ARS'
        ? mentionedBudget.amount
        : ratesData
        ? toArs(mentionedBudget.amount, mentionedBudget.currency, ratesData)
        : 0
      : 0;

    const positiveMonthlySave = Math.max(0, s.refMarginArs);
    const projectedFutureSaveArs = roundMoney(positiveMonthlySave * monthsLeft);

    // Specific jar for travel or moving
    const isMoving = /\b(mudar|mudanza)\b/.test(normQ);
    const relatedJarArs = isMoving
      ? sumMoney(
          s.activeGoals
            .filter((g) => /mudar/i.test(g.name))
            .map((g) => toArs(g.savedAmount, g.currency, ratesData))
        )
      : s.vacationSavedArs;
    const relatedJarLabel = isMoving ? 'meta Mudarme sola' : 'frasco/meta de Vacaciones';

    // Check how much savings stays untouched if cushion is covered
    const cushionGapArs = Math.max(0, roundMoney(s.cushion2MonthsFixedArs - s.totalSavedArs));
    const safeTotalForPlanArs = Math.max(
      0,
      roundMoney(relatedJarArs + projectedFutureSaveArs - Math.min(cushionGapArs, projectedFutureSaveArs))
    );

    const foreignLine = getForeignHoldingsLine(s.goals, ratesData);
    const hasMargin = s.refMarginArs > 0;

    // Case A: User gave an estimated budget
    if (budgetArs > 0) {
      const budgetTxt = formatMoney(budgetArs, 'ARS');
      const canAffordWithSafe = safeTotalForPlanArs >= budgetArs && s.cushionReady;
      const canAffordAdjusting =
        relatedJarArs + projectedFutureSaveArs >= budgetArs && cushionGapArs > 0;

      const direct = canAffordWithSafe
        ? `**1. Respuesta directa:** ¡Sí, re va! Podés afrontar ese presupuesto de ${budgetTxt} ${planLabel} sin tocar tu colchón de emergencia.`
        : canAffordAdjusting
        ? `**1. Respuesta directa:** Vas muy cerca, pero te conviene ajustar un poco el presupuesto o reforzar tu colchón primero antes de confirmar los ${budgetTxt} ${planLabel}.`
        : !hasMargin && relatedJarArs < budgetArs
        ? `**1. Respuesta directa:** Hoy te conviene esperar o bajar el presupuesto, porque este mes tus salidas están muy justas y no conviene desarmar tu respaldo.`
        : `**1. Respuesta directa:** Con ese presupuesto de ${budgetTxt} ${planLabel} te faltaría cubrir ${formatMoney(
            Math.max(0, roundMoney(budgetArs - safeTotalForPlanArs)),
            'ARS'
          )} sin comprometer tu respaldo de 2 meses.`;

      const numbersLines = [
        `• **Margen libre mensual:** ${monthIncomeTxt} (ingresos) - ${monthFixedTxt} (fijos) - ${monthVarTxt} (variables) = **${monthMarginTxt}/mes**.`,
        `• **Tu ${relatedJarLabel} + ahorro proyectado (${monthsLeft} mes/es):** tenés ${formatMoney(
          relatedJarArs,
          'ARS'
        )} guardados hoy + ${formatMoney(projectedFutureSaveArs, 'ARS')} que podés juntar hasta esa fecha = **${formatMoney(
          roundMoney(relatedJarArs + projectedFutureSaveArs),
          'ARS'
        )}**.`,
        `• **Colchón de seguridad (mínimo 2 meses de gastos fijos):** necesitás ${formatMoney(
          s.cushion2MonthsFixedArs,
          'ARS'
        )} y hoy sumás ${formatMoney(s.totalSavedArs, 'ARS')} entre tus metas y frascos (${
          s.cushionReady
            ? 'colchón cubierto'
            : `faltan ${formatMoney(cushionGapArs, 'ARS')} para blindarlo`
        }).`,
      ];
      if (foreignLine) numbersLines.push(`• ${foreignLine}`);

      const step1 = canAffordWithSafe
        ? `1) Separà hoy ${formatMoney(
            Math.min(
              positiveMonthlySave,
              Math.max(0, roundMoney((budgetArs - relatedJarArs) / Math.max(1, monthsLeft)))
            ),
            'ARS'
          )}/mes en tu frasco de **${isMoving ? 'Mudarme sola' : 'Vacaciones'}** dentro de **Sueños y metas**.`
        : `1) Topá ese gasto en **${formatMoney(
            safeTotalForPlanArs,
            'ARS'
          )}** (o sumá ingresos extra por ${formatMoney(
            Math.max(0, roundMoney(budgetArs - safeTotalForPlanArs)),
            'ARS'
          )} antes de salir) para no quedarte sin respaldo.`;
      const step2 = `2) Cuidá en **Presupuesto** que tus gastos variables (${monthVarTxt}) no suban este mes para asegurar tu margen.`;

      return [
        direct,
        `**2. El porqué con tus números:**\n${numbersLines.join('\n')}`,
        `**3. Tu guía paso a paso:**\n${step1}\n${step2}`,
      ].join('\n\n');
    }

    // Case B: User did NOT provide the budget amount -> report current financial air + cushion, and ask for estimated budget
    const direct =
      hasMargin && s.cushionReady
        ? `**1. Respuesta directa:** ¡Vas muy bien encaminada! Tenés aire financiero real y colchón de respaldo, así que ${planLabel} es súper viable si el gasto entra dentro de tu tope disponible. Pasame el presupuesto estimado y te doy el sí definitivo al peso.`
        : relatedJarArs > 0 && hasMargin
        ? `**1. Respuesta directa:** Podría ser viable ${planLabel}, porque tenés ahorro previo y margen positivo, pero primero cuidemos completar tus 2 meses de colchón fijo. Contame cuánto estimás gastar y te hago la cuenta exacta.`
        : `**1. Respuesta directa:** Hoy te conviene mirar los números con calma antes de comprometerte ${planLabel}, porque tu margen libre mensual o tu colchón todavía están ajustados. Pasame el monto aproximado para ver cuánto te faltaría.`;

    const lines = [
      `• **Margen libre mensual:** ${monthIncomeTxt} (entradas) - ${monthFixedTxt} (fijos) - ${monthVarTxt} (variables) = **${monthMarginTxt}/mes**.`,
      `• **Tiempo y aire acumulado ${planLabel} (${monthsLeft} ${
        monthsLeft === 1 ? 'mes' : 'meses'
      }):** tenés **${formatMoney(relatedJarArs, 'ARS')}** en tu ${relatedJarLabel} + hasta **${formatMoney(
        projectedFutureSaveArs,
        'ARS'
      )}** que podrías sumar de tu margen libre (total bruto de **${formatMoney(
        roundMoney(relatedJarArs + projectedFutureSaveArs),
        'ARS'
      )}**).`,
      `• **Colchón de emergencia (2 meses de gastos fijos):** tu piso de seguridad es **${formatMoney(
        s.cushion2MonthsFixedArs,
        'ARS'
      )}** (y 2 meses totales son ${formatMoney(s.cushion2MonthsTotalArs, 'ARS')}). Hoy tenés **${formatMoney(
        s.totalSavedArs,
        'ARS'
      )}** en total en metas/frascos${s.emergencySavedArs > 0 ? ` (${formatMoney(s.emergencySavedArs, 'ARS')} en Emergencia)` : ''}.`,
    ];
    if (foreignLine) lines.push(`• ${foreignLine}`);

    const guide1 = `1) Respondeme con el **presupuesto estimado** del viaje o plan (por ejemplo: *"Calculo gastar $ 900.000"*) así te confirmo el número exacto que podés gastar sin desarmar tu colchón.`;
    const guide2 = hasMargin
      ? `2) Mientras tanto, reservá ${formatMoney(
          roundMoney(positiveMonthlySave * 0.5),
          'ARS'
        )} este mes en tu frasco de **${isMoving ? 'Mudarme sola' : 'Vacaciones'}** en **Sueños y metas**.`
      : `2) Revisá tus gastos variables en **Movimientos** (${monthVarTxt}) para liberar al menos un 15–20% de margen este mes.`;

    return [
      direct,
      `**2. El porqué con tus números:**\n${lines.join('\n')}`,
      `**3. Tu guía paso a paso:**\n${guide1}\n${guide2}`,
    ].join('\n\n');
  }

  // 2) TARIFAS Y TRABAJO INDEPENDIENTE (Ej. Pilates online, Secretaria virtual)
  if (topic === 'hourly_rate') {
    const isPilates = /\bpilates\b/.test(normQ);
    const isSecretaria = /\bsecretaria\b/.test(normQ);
    const serviceLabel = isPilates
      ? 'hora de Pilates online'
      : isSecretaria
      ? 'hora de Secretaria virtual'
      : 'hora de servicio independiente';

    if (s.refExpenseArs <= 0) {
      return [
        `**1. Respuesta directa:** Para darte tu tarifa exacta por ${serviceLabel}, primero necesito que cargues tus gastos mensuales reales en la app.`,
        `**2. El porqué con tus números:** Actualmente registrás ${formatMoney(
          0,
          'ARS'
        )} de gastos cargados. La fórmula contable profesional es: \`(Gastos fijos + Gastos variables promedio + 20% de ahorro + Monotributo) ÷ horas reales trabajables al mes\`.`,
        `**3. Tu guía paso a paso:** 1) Cargá en **Movimientos** tus gastos del mes (Hogar y servicios, Wifi, Monotributo, Papá y Supermercado). 2) Volvé a preguntarme *"¿Cuánto cobrar la ${serviceLabel}?"* (podés aclararme cuántas horas por semana trabajás).`,
      ].join('\n\n');
    }

    const monthlySavingsMargin = roundMoney(s.refExpenseArs * 0.2);
    const alreadyHasMonoExpense = input.transactions.some(
      (t) =>
        t.type === 'expense' &&
        (t.category === 'Monotributo' || /monotributo/i.test(t.description))
    );
    const monoProvision = alreadyHasMonoExpense
      ? 0
      : MONOTRIBUTO_CAT_A_REF.monthlyQuotaServicesArs;
    const totalNeededMonthlyArs = roundMoney(
      s.refExpenseArs + monthlySavingsMargin + monoProvision
    );

    const parsedHours = parseHoursMention(question);
    const baseHours = parsedHours || 60;
    const recommendedRate = roundMoney(totalNeededMonthlyArs / baseHours);
    const rateWithHolidayBuffer = roundMoney((recommendedRate * 1.1) / 500) * 500;
    const projectedAnnualBilling = roundMoney(recommendedRate * baseHours * 12);
    const fitsCatA = projectedAnnualBilling <= MONOTRIBUTO_CAT_A_REF.annualCapArs;

    const tableLines = parsedHours
      ? `• Con **${parsedHours} hs trabajables al mes**: tarifa piso **${formatMoney(
          recommendedRate,
          'ARS'
        )}/h** (sugerida con 10% respaldo por feriados/cancelaciones: **${formatMoney(
          rateWithHolidayBuffer,
          'ARS'
        )}/h**).`
      : [
          `• **40 hs/mes** (~10 hs/sem): **${formatMoney(
            roundMoney(totalNeededMonthlyArs / 40),
            'ARS'
          )}/h**`,
          `• **60 hs/mes** (~15 hs/sem): **${formatMoney(
            roundMoney(totalNeededMonthlyArs / 60),
            'ARS'
          )}/h**`,
          `• **80 hs/mes** (~20 hs/sem): **${formatMoney(
            roundMoney(totalNeededMonthlyArs / 80),
            'ARS'
          )}/h**`,
        ].join('\n');

    return [
      `**1. Respuesta directa:** Para vivir cubierta, ahorrar un 20% y pagar Monotributo, tu ${serviceLabel} no debería bajar de **${formatMoney(
        recommendedRate,
        'ARS'
      )}** (y con un 10% de respaldo por feriados/suspensiones, apuntá a **${formatMoney(
        rateWithHolidayBuffer,
        'ARS'
      )}/h**).`,
      `**2. El porqué con tus números:**\n• **Tu costo de vida mensual:** ${monthFixedTxt} (fijos) + ${monthVarTxt} (variables) = **${monthExpTxt}**.\n• **+ 20% margen de ahorro:** ${formatMoney(
        monthlySavingsMargin,
        'ARS'
      )}.\n• **+ Monotributo Cat. A:** ${
        alreadyHasMonoExpense
          ? 'ya incluido dentro de tus gastos cargados'
          : `${formatMoney(monoProvision, 'ARS')} estimados`
      }.\n• **Total mensual a generar:** **${formatMoney(
        totalNeededMonthlyArs,
        'ARS'
      )}/mes**.\n${tableLines}\n• **Control Monotributo Cat. A:** a ${baseHours} hs/mes, esa tarifa proyecta ${formatMoney(
        projectedAnnualBilling,
        'ARS'
      )}/año (${
        fitsCatA
          ? 'entra cómodo en Categoría A'
          : 'superaría el tope orientativo de Cat. A si es tu único ingreso facturado — revisá recategorización'
      }).`,
      `**3. Tu guía paso a paso:**\n1) Si ya cobrás por debajo de **${formatMoney(
        recommendedRate,
        'ARS'
      )}/h**, armá un ajuste gradual o paquetes mensuales de 4 u 8 clases para estabilizar horas.\n2) Si tu actividad tiene cancelaciones o feriados, separá un 10% de cada cobro en tu frasco **FERIADOS PILATES** en **Sueños y metas**.`,
    ].join('\n\n');
  }

  // 3) METAS, FRASCOS MERCADO PAGO Y AHORRO MENSUAL
  if (topic === 'savings_goals') {
    const freeArs = s.currentStats.availableAfterContribArs;
    const refCap = s.refMarginArs > 0 ? s.refMarginArs : 0;
    const cushionGap = Math.max(0, roundMoney(s.cushion2MonthsFixedArs - s.totalSavedArs));

    const goalLines = s.activeGoals
      .slice(0, 5)
      .map((g) => {
        const meta = parseGoalMeta(g.description);
        const info = meta.isFlexibleTarget
          ? 'ahorro libre'
          : `falta ${formatMoney(Math.max(0, roundMoney(g.targetAmount - g.savedAmount)), g.currency)}`;
        return `• **${g.name}${meta.isMercadoPago ? ' (MP)' : ''}:** ${formatMoney(
          g.savedAmount,
          g.currency
        )} (${info})`;
      })
      .join('\n');

    const arsGoalsCount = Math.max(1, s.activeGoals.filter((g) => g.currency === 'ARS').length);
    const suggestedPerGoal =
      freeArs > 0
        ? roundMoney(freeArs / Math.min(3, arsGoalsCount))
        : refCap > 0
        ? roundMoney(refCap / Math.min(3, arsGoalsCount))
        : 0;

    const direct =
      freeArs > 0
        ? `**1. Respuesta directa:** Este mes todavía podés ahorrar **${formatMoney(
            freeArs,
            'ARS'
          )}** reales (después de tus gastos y los ${formatMoney(
            s.currentStats.contributionsArs,
            'ARS'
          )} que ya apartaste).`
        : refCap > 0
        ? `**1. Respuesta directa:** Tu capacidad de ahorro mensual habitual ronda los **${formatMoney(
            refCap,
            'ARS'
          )}**, aunque en ${s.currentStats.label} ya asignaste o empataste tu margen.`
        : `**1. Respuesta directa:** Hoy tu prioridad no es repartir de más, sino liberar margen bajando gastos variables para volver a ahorrar al menos un 15–20% de tus ingresos.`;

    const analysis = [
      `• **Balance del mes (${s.currentStats.label}):** +${formatMoney(
        s.currentStats.incomeArs,
        'ARS'
      )} entradas · -${formatMoney(s.currentStats.expenseArs, 'ARS')} salidas · margen ${formatMoney(
        s.currentStats.marginArs,
        'ARS'
      )}.`,
      `• **Total en metas y frasquitos MP:** **${formatMoney(
        s.totalSavedArs,
        'ARS'
      )}** en ARS${s.mpJars.length > 0 ? ` (${s.mpJars.length} frasco/s MP por ${formatMoney(s.mpTotalArs, 'ARS')})` : ''}.`,
      `• **Colchón de emergencia (2 meses fijos = ${formatMoney(s.cushion2MonthsFixedArs, 'ARS')}):** ${
        s.cushionReady
          ? '¡lo tenés cubierto! Podés enfocar el ahorro mensual en Vacaciones, Mudanza o Jubilación.'
          : `te faltan **${formatMoney(cushionGap, 'ARS')}** para completarlo; priorizá el 50% de tu ahorro mensual ahí.`
      }`,
      goalLines ? `**Tus metas principales:**\n${goalLines}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const guide1 =
      suggestedPerGoal > 0
        ? `1) Destiná este mes ~**${formatMoney(
            suggestedPerGoal,
            'ARS'
          )}** a tus ${Math.min(3, arsGoalsCount)} metas prioritarias usando el botón **Registrar aporte** en **Sueños y metas**.`
        : `1) Revisá en **Movimientos** tus 2 categorías variables más altas y poné un tope en **Presupuesto** para generar margen nuevo.`;
    const guide2 = `2) Mantené separado el frasco **Jubilación MONOTRIBUTO** para que tus impuestos y futuro nunca compitan con tus gastos del día a día.`;

    return [direct, `**2. El porqué con tus números:**\n${analysis}`, `**3. Tu guía paso a paso:**\n${guide1}\n${guide2}`].join(
      '\n\n'
    );
  }

  // 4) MONOTRIBUTO CATEGORÍA A / FACTURACIÓN / ARCA
  if (topic === 'monotributo') {
    const pctStr = `${s.catAUsedPct}%`;
    const isNearCap = s.catAUsedPct >= 80;
    const isOverCap = s.catAUsedPct >= 100;

    const activityLines =
      s.monthInvoices.length > 0
        ? s.monthInvoices
            .slice(0, 5)
            .map(
              (inv) =>
                `• ${inv.activity}${inv.studioOrClient ? ` (${inv.studioOrClient})` : ''}: ${inv.voucherType} por **${formatMoney(
                  inv.amount,
                  inv.currency
                )}**`
            )
            .join('\n')
        : '• Todavía no cargaste comprobantes en este período.';

    const monoExpenses = sumMoney(
      input.transactions
        .filter(
          (t) =>
            t.type === 'expense' &&
            t.date.startsWith(input.selectedPeriod) &&
            (t.category === 'Monotributo' || /monotributo/i.test(t.description))
        )
        .map((t) => toArs(t.amount, t.currency, ratesData))
    );

    const direct = isOverCap
      ? `**1. Respuesta directa:** ¡Ojo con el tope! Con tus últimas facturas superás la referencia anual de **Categoría A** (${pctStr}), así que conviene revisar recategorización.`
      : isNearCap
      ? `**1. Respuesta directa:** Venís usando el **${pctStr}** del tope anual de referencia de Categoría A. Estás dentro, pero tenés que seguir de cerca lo que facturás en los próximos meses.`
      : `**1. Respuesta directa:** Venís súper tranquila dentro de **Monotributo Categoría A**: usaste apenas el **${pctStr}** del tope anual móvil de referencia.`;

    const analysis = [
      `• **Facturación últimos 12 meses:** **${formatMoney(
        s.last12BilledArs,
        'ARS'
      )}** sobre un tope orientativo Cat. A de ${formatMoney(
        MONOTRIBUTO_CAT_A_REF.annualCapArs,
        'ARS'
      )} (te quedan **${formatMoney(s.catARemainingArs, 'ARS')}** de margen anual).`,
      `• **Facturado en ${s.currentStats.label}:** **${formatMoney(
        s.monthBilledArs,
        'ARS'
      )}** (${s.monthInvoices.length} comprobante/s) vs promedio mensual de Cat. A (~${formatMoney(
        MONOTRIBUTO_CAT_A_REF.monthlyAvgCapArs,
        'ARS'
      )}/mes).`,
      `• **Cuota del mes:** ${
        monoExpenses > 0
          ? `ya registraste **${formatMoney(monoExpenses, 'ARS')}** de Monotributo en tus gastos del mes.`
          : `referencia mensual orientativa Cat. A servicios ~**${formatMoney(
              MONOTRIBUTO_CAT_A_REF.monthlyQuotaServicesArs,
              'ARS'
            )}** (vence el día **${MONOTRIBUTO_CAT_A_REF.dueDayOfMonth}** de cada mes).`
      }`,
      `**Comprobantes del mes:**\n${activityLines}`,
    ].join('\n');

    const guide1 = `1) Usá **Factura C** para tus estudios de Pilates y clientes de Argentina, y **Factura E** si cobrás servicios de Secretaria virtual o productos digitales al exterior.`;
    const guide2 = `2) Subí cada comprobante en **Facturación** y anotá el pago mensual en la categoría **Monotributo** (y recordá revisar recategorización en **${MONOTRIBUTO_CAT_A_REF.recategorizationMonths}**).`;

    return [direct, `**2. El porqué con tus números:**\n${analysis}`, `**3. Tu guía paso a paso:**\n${guide1}\n${guide2}`].join(
      '\n\n'
    );
  }

  // 5) COTIZACIONES USD / EUR
  if (topic === 'rates_currency') {
    const foreignHoldings = getForeignHoldingsLine(s.goals, ratesData);
    const multiCurTx = s.currentStats.byCurrency
      .map(
        (c) =>
          `• **${c.currency}:** +${formatMoney(c.income, c.currency)} ingresos / -${formatMoney(
            c.expense,
            c.currency
          )} gastos (saldo ${formatMoney(c.balance, c.currency)})`
      )
      .join('\n');

    if (!ratesData) {
      return [
        `**1. Respuesta directa:** Estás en modo sin conexión y todavía no tengo una cotización guardada en caché local, pero tus saldos en cada moneda siguen intactos en su moneda original.`,
        `**2. El porqué con tus números:**\n${
          multiCurTx || '• No hay movimientos en divisas este mes.'
        }${foreignHoldings ? `\n• ${foreignHoldings}` : ''}`,
        `**3. Tu guía paso a paso:** 1) Cuando vuelvas a tener internet, abrí **Configuración → Actualizar cotizaciones** para guardar el valor oficial en tu teléfono.\n2) Seguí cargando tus ingresos en USD o EUR en **Movimientos** sin convertirlos manualmente.`,
      ].join('\n\n');
    }

    const arsPerEur = roundMoney(ratesData.rates.ARS / ratesData.rates.EUR);
    return [
      `**1. Respuesta directa:** Tengo guardada la última cotización local de referencia (**1 USD = $ ${ratesData.rates.ARS.toLocaleString(
        'es-AR'
      )}** y **1 EUR = $ ${arsPerEur.toLocaleString(
        'es-AR'
      )}**) para ayudarte a comparar tus monedas incluso sin internet.`,
      `**2. El porqué con tus números:**\n• **Fuente guardada:** ${ratesData.source}.\n${
        multiCurTx || `• Movimientos del mes en ARS: saldo ${monthMarginTxt}.`
      }${foreignHoldings ? `\n• ${foreignHoldings}` : ''}`,
      `**3. Tu guía paso a paso:**\n1) Registrá cada cobro o gasto en su moneda original (**ARS**, **USD** o **EUR**).\n2) Si querés ver el consolidado estimado en **Inicio**, activá la casilla en **Configuración**.`,
    ].join('\n\n');
  }

  // 6) ANÁLISIS DE GASTOS, PRESUPUESTOS, PAPÁ, WIFI, CIERRE DE MES
  if (topic === 'expenses_budgets') {
    const topExp = s.currentStats.topExpenseCategories.length
      ? s.currentStats.topExpenseCategories
      : [];
    const topExpLines =
      topExp.length > 0
        ? topExp
            .slice(0, 5)
            .map((e) => `• **${e.category}:** ${formatMoney(e.amountArs, 'ARS')}`)
            .join('\n')
        : '• Todavía no hay gastos cargados en este mes.';

    const budgetWarnings = s.monthBudgets.filter((b) => b.pct >= 80);
    const budgetLines =
      s.monthBudgets.length > 0
        ? s.monthBudgets
            .slice(0, 3)
            .map(
              (b) =>
                `• **${b.name}:** llevás ${formatMoney(b.spent, b.currency)} de ${formatMoney(
                  b.limitAmount,
                  b.currency
                )} (**${Math.round(b.pct)}%**)`
            )
            .join('\n')
        : '• Todavía no definiste topes en **Presupuesto** para este mes.';

    const top1 = topExp[0];
    const isSurplus = s.currentStats.marginArs > 0;
    const direct =
      s.currentStats.expenseArs === 0 && s.currentStats.incomeArs === 0
        ? `**1. Respuesta directa:** En ${s.currentStats.label} aún no cargaste movimientos, así que tomo tu promedio reciente (${monthIncomeTxt} ingresos / ${monthExpTxt} gastos) como referencia.`
        : isSurplus
        ? `**1. Respuesta directa:** Tu mes viene ordenado y con saldo positivo: te quedan **${formatMoney(
            s.currentStats.marginArs,
            'ARS'
          )}** libres${top1 ? `, y tu mayor salida hoy es **${top1.category}**` : ''}.`
        : `**1. Respuesta directa:** ¡Ojo en ${s.currentStats.label}! Tus gastos (${formatMoney(
            s.currentStats.expenseArs,
            'ARS'
          )}) igualan o superan tus ingresos (${formatMoney(
            s.currentStats.incomeArs,
            'ARS'
          )}), así que conviene frenar variables hoy.`;

    const analysis = [
      `• **Entradas vs Salidas (${s.currentStats.label}):** +${formatMoney(
        s.currentStats.incomeArs,
        'ARS'
      )} ingresos - ${formatMoney(s.currentStats.fixedExpenseArs, 'ARS')} fijos - ${formatMoney(
        s.currentStats.variableExpenseArs,
        'ARS'
      )} variables = **${formatMoney(s.currentStats.marginArs, 'ARS')}**.`,
      `**Principales categorías de gasto:**\n${topExpLines}`,
      `**Control de presupuestos:**\n${budgetLines}`,
    ].join('\n');

    const guide1 =
      budgetWarnings.length > 0
        ? `1) Revisá **${budgetWarnings[0].name}** en **Presupuesto** (ya está al ${Math.round(
            budgetWarnings[0].pct
          )}%) antes de sumar nuevos gastos variables.`
        : `1) Cargá todos tus fijos del mes en sus categorías (**Wifi**, **Monotributo**, **Papá**, **Hogar y servicios**) para ver cuánto te queda realmente libre.`;
    const guide2 = isSurplus
      ? `2) Pasá aunque sea **${formatMoney(
          roundMoney(s.currentStats.availableAfterContribArs * 0.6),
          'ARS'
        )}** a tus frascos en **Sueños y metas** para que ese excedente no se diluya.`
      : `2) Revisá si faltó registrar algún cobro de Pilates, Secretaria virtual o webs en **Movimientos**.`;

    return [direct, `**2. El porqué con tus números:**\n${analysis}`, `**3. Tu guía paso a paso:**\n${guide1}\n${guide2}`].join(
      '\n\n'
    );
  }

  // 7) SALUDOS Y CONSULTA ABIERTA GENERAL
  const savingsPct =
    s.currentStats.incomeArs > 0
      ? Math.max(0, Math.round((s.currentStats.marginArs / s.currentStats.incomeArs) * 100))
      : 0;
  const topIncome = s.currentStats.topIncomeCategories[0];

  const direct =
    s.currentStats.marginArs > 0
      ? `**1. Respuesta directa:** ¡Hola! Mirando tus finanzas de **${s.currentStats.label}**, venís con viento a favor: tenés un margen positivo de **${formatMoney(
          s.currentStats.marginArs,
          'ARS'
        )}** (${savingsPct}% de ahorro potencial).`
      : `**1. Respuesta directa:** ¡Hola! En **${s.currentStats.label}** todavía estamos equilibrando las cuentas entre tus ingresos y tus salidas, pero tus frascos guardados te dan respaldo.`;

  const lines = [
    `• **Mes actual (${s.currentStats.label}):** +${formatMoney(
      s.currentStats.incomeArs,
      'ARS'
    )} ingresos · -${formatMoney(s.currentStats.expenseArs, 'ARS')} gastos (fijos ${formatMoney(
      s.currentStats.fixedExpenseArs,
      'ARS'
    )} / variables ${formatMoney(s.currentStats.variableExpenseArs, 'ARS')}).`,
    topIncome
      ? `• **Actividad principal este mes:** ${topIncome.category} (${formatMoney(
          topIncome.amountArs,
          'ARS'
        )}).`
      : `• **Promedio de meses recientes:** +${monthIncomeTxt} entradas / -${monthExpTxt} salidas.`,
    `• **Metas y frascos MP:** ${formatMoney(s.totalSavedArs, 'ARS')} guardados hoy (colchón de 2 meses fijos: ${
      s.cushionReady
        ? 'cubierto'
        : `objetivo ${formatMoney(s.cushion2MonthsFixedArs, 'ARS')}`
    }).`,
    `• **Monotributo Cat. A (12m):** ${formatMoney(s.last12BilledArs, 'ARS')} facturados (${s.catAUsedPct}% del tope orientativo).`,
  ];

  const guide = [
    `1) Preguntame lo que quieras con tus propias palabras: si te conviene viajar en un mes puntual, cuánto cobrar la hora de Pilates u otro servicio, cómo repartir ahorros o cómo venís con el Monotributo.`,
    s.currentStats.availableAfterContribArs > 0
      ? `2) Hoy te quedan **${formatMoney(
          s.currentStats.availableAfterContribArs,
          'ARS'
        )}** libres sin asignar: podés separarlos en **Sueños y metas**.`
      : `2) Mantené al día tus cargas en **Movimientos** y **Facturación** para que cada cálculo salga exacto.`,
  ].join('\n');

  return [
    direct,
    `**2. El porqué con tus números:**\n${lines.join('\n')}`,
    `**3. Tu guía paso a paso:**\n${guide}`,
  ].join('\n\n');
}
