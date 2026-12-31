import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  parseGoalMeta,
  type ArgentinaBenchmarksData,
  type AutomationRule,
  type AutomationRuleKind,
  type AutomationStreamType,
  type Budget,
  type ClaraDataAction,
  type ClaraMemory,
  type ClaraMemoryCategory,
  type ClaraMemoryDraft,
  type CurrencyCode,
  type ExchangeRatesData,
  type FitnessCheckin,
  type FitnessProfile,
  type FitnessWorkout,
  type Goal,
  type GoalContribution,
  type Invoice,
  type InvoiceVoucherType,
  type PaymentReminder,
  type PilatesWorkMode,
  type ServicePlanRate,
  type Transaction,
  type TransactionType,
  type UserServiceRates,
} from '../types.ts';
import type { AssistantChatHistoryItem } from './assistantSummary.ts';
import {
  getLast12Periods,
  getOwnerCurrentAge,
  isRetirementGoalEntry,
} from './assistantSummary.ts';
import { evaluateAutomations, getStreamLabel } from './automationEngine.ts';
import {
  convertAmount,
  formatRawMoney as formatMoney,
  getMonthLabelEs,
  roundMoney,
  sumMoney,
} from './currency.ts';
import type { AutomationRuleInput } from './firestoreService.ts';
import { buildFitnessSummary, formatCm, formatKg, formatSignedDelta } from './fitnessEngine.ts';
import {
  evaluateUpcomingCalendarEvents,
  type CalendarEventItem,
} from './googleCalendar.ts';
import { evaluatePaymentReminders } from './paymentReminders.ts';

export interface ClaraAdvisorInput {
  selectedPeriod: string;
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  goalContributions: GoalContribution[];
  invoices: Invoice[];
  ratesData: ExchangeRatesData | null;
  benchmarks?: ArgentinaBenchmarksData | null;
  serviceRates?: UserServiceRates | null;
  servicePlans?: ServicePlanRate[];
  paymentReminders?: PaymentReminder[];
  automationRules?: AutomationRule[];
  calendarEvents?: CalendarEventItem[];
  calendarSyncedAt?: string | null;
  calendarConnected?: boolean;
  defaultCurrency: CurrencyCode;
  question: string;
  history?: AssistantChatHistoryItem[];
  memories?: ClaraMemory[];
  fitnessWorkouts?: FitnessWorkout[];
  fitnessCheckins?: FitnessCheckin[];
  fitnessProfile?: FitnessProfile | null;
  now?: Date;
}

export interface ClaraParsedTransactionPayload {
  type: TransactionType;
  description: string;
  amount: number;
  currency: CurrencyCode;
  category: string;
  date: string; // YYYY-MM-DD
  notes: string;
}

export interface ClaraParsedInvoicePayload {
  activity: string;
  pilatesMode: PilatesWorkMode;
  studioOrClient: string;
  voucherType: InvoiceVoucherType;
  invoiceNumber: string;
  amount: number;
  currency: CurrencyCode;
  date: string; // YYYY-MM-DD
  description: string;
}

export interface ClaraParsedReminderPayload {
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

export interface ClaraAdvisorResult {
  reply: string;
  transactionToCreate?: ClaraParsedTransactionPayload;
  invoiceToCreate?: ClaraParsedInvoicePayload;
  reminderToCreate?: ClaraParsedReminderPayload;
  automationRuleToCreate?: AutomationRuleInput;
  executeAutomationAction?: {
    mode: 'pending_due' | 'rule_id';
    ruleId?: string;
  };
  memoriesToUpsert?: ClaraMemoryDraft[];
  actionsToExecute?: ClaraDataAction[];
  isFallbackReply?: boolean;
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

export interface MonotributoCategoryScale {
  code: 'A' | 'B' | 'C';
  annualCapArs: number;
  monthlyAvgCapArs: number;
  integratedTaxServicesArs: number;
  integratedTaxGoodsArs: number;
  sipaArs: number;
  obraSocialArs: number;
  totalServicesArs: number;
  totalGoodsArs: number;
}

// Tabla vigente ARCA Monotributo (Categorías A, B y C) almacenada offline para consulta instantánea
export const MONOTRIBUTO_SCALES: Record<'A' | 'B' | 'C', MonotributoCategoryScale> = {
  A: {
    code: 'A',
    annualCapArs: 12_009_410.45,
    monthlyAvgCapArs: 1_000_784.2,
    integratedTaxServicesArs: 5_585.77,
    integratedTaxGoodsArs: 5_585.77,
    sipaArs: 18_246.86,
    obraSocialArs: 25_694.55,
    totalServicesArs: 49_527.18,
    totalGoodsArs: 49_527.18,
  },
  B: {
    code: 'B',
    annualCapArs: 17_595_182.74,
    monthlyAvgCapArs: 1_466_265.23,
    integratedTaxServicesArs: 10_612.98,
    integratedTaxGoodsArs: 10_612.98,
    sipaArs: 20_071.55,
    obraSocialArs: 25_694.55,
    totalServicesArs: 56_379.08,
    totalGoodsArs: 56_379.08,
  },
  C: {
    code: 'C',
    annualCapArs: 24_670_494.31,
    monthlyAvgCapArs: 2_055_874.53,
    integratedTaxServicesArs: 18_246.86,
    integratedTaxGoodsArs: 16_757.32,
    sipaArs: 22_078.71,
    obraSocialArs: 25_694.55,
    totalServicesArs: 66_020.12,
    totalGoodsArs: 64_530.58,
  },
};

const MONOTRIBUTO_DUE_DAY = 20;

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

const EXPENSE_CATEGORY_RULES: { category: string; regex: RegExp }[] = [
  { category: 'Papá', regex: /\b(papa|papi|viejo|padre)\b/ },
  { category: 'Monotributo', regex: /\b(monotributo|afip|arca|vep)\b/ },
  {
    category: 'Wifi',
    regex: /\b(wifi|wi-fi|internet|fibra|flow|telecentro|movistar fibra|personal fibra|claro hogar)\b/,
  },
  {
    category: 'Supermercado',
    regex: /\b(supermercado|super|chino|coto|carrefour|jumbo|disco|vea|changomas|despensa|almacen|verduleria|carniceria)\b/,
  },
  {
    category: 'Café y salidas',
    regex: /\b(cafe|cafecito|merienda|desayuno|salida|salidas|bar|birra|cerveza|restaurant|restaurante|cena|almuerzo|helado|cine|teatro)\b/,
  },
  {
    category: 'Alimentación',
    regex: /\b(alimentacion|comida|vianda|delivery|pedidosya|pedidos ya|rappi|empanada|empanadas|pizza)\b/,
  },
  {
    category: 'Hogar y servicios',
    regex: /\b(hogar|alquiler|expensas|luz|edenor|edesur|gas|metrogas|agua|aysa|abl|municipal|limpieza|ferreteria|casa|celular|telefono)\b/,
  },
  {
    category: 'Transporte',
    regex: /\b(transporte|sube|colectivo|bondi|subte|tren|uber|cabify|didi|taxi|remis|nafta|combustible|peaje|estacionamiento)\b/,
  },
  {
    category: 'Salud y bienestar',
    regex: /\b(salud|bienestar|farmacia|medicamento|remedio|medico|medica|doctora|prepaga|obra social|osde|swiss|terapia|psicolog|dentista|kinesiolog|skincare|peluqueria)\b/,
  },
  {
    category: 'Ropa y compras',
    regex: /\b(ropa|indumentaria|zapatillas|zapatos|remera|pantalon|jean|vestido|campera|compra|compras|mercado libre|mercadolibre|shein|zara)\b/,
  },
  {
    category: 'Educación',
    regex: /\b(educacion|curso|taller|libro|libros|facultad|universidad|ingles|capacitacion|certificacion)\b/,
  },
  {
    category: 'Ocio y viajes',
    regex: /\b(ocio|viaje|viajes|vacacion|vacaciones|vuelo|pasaje|hotel|airbnb|escapada|turismo|spotify|netflix|streaming)\b/,
  },
];

const INCOME_CATEGORY_RULES: { category: string; regex: RegExp }[] = [
  {
    category: 'Profesora de Pilates',
    regex: /\b(pilates|reformer|mat|clase|clases|alumna|alumnas|estudio pilates)\b/,
  },
  {
    category: 'Secretaria virtual',
    regex: /\b(secretaria|asistencia virtual|asistente virtual|administracion|cliente|clientes)\b/,
  },
  {
    category: 'Membresías web',
    regex: /\b(membresia|membresias|suscripcion|suscripciones|patreon|comunidad)\b/,
  },
  {
    category: 'Productos digitales',
    regex: /\b(producto digital|productos digitales|ebook|e-book|plantilla|plantillas|template|descargable|infoproducto|curso online)\b/,
  },
  {
    category: 'Sueldo',
    regex: /\b(sueldo|salario|aguinaldo|recibo de sueldo|haberes)\b/,
  },
  {
    category: 'Honorarios / Freelance',
    regex: /\b(honorario|honorarios|freelance|freelancer|consultoria|proyecto)\b/,
  },
  {
    category: 'Ventas',
    regex: /\b(venta|ventas|vendi)\b/,
  },
  {
    category: 'Reembolsos',
    regex: /\b(reembolso|reembolsos|reintegro|reintegros|devolucion|cashback)\b/,
  },
  {
    category: 'Regalos / Bonos',
    regex: /\b(regalo|regalos|bono|bonos|premio|propina)\b/,
  },
];

function normalizeText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function formatYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isValidYmdParts(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

function formatDateLabelEs(ymd: string, now: Date): string {
  const today = formatYmd(now);
  if (ymd === today) return `hoy (${ymd})`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (ymd === formatYmd(yesterday)) return `ayer (${ymd})`;
  return ymd;
}

function capitalizeFirst(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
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

function formatArsWithFx(arsAmount: number, ratesData: ExchangeRatesData | null): string {
  const arsTxt = formatMoney(arsAmount, 'ARS');
  if (!ratesData) {
    return `**${arsTxt}**`;
  }
  const usd = convertAmount(arsAmount, 'ARS', 'USD', ratesData);
  const eur = convertAmount(arsAmount, 'ARS', 'EUR', ratesData);
  if (usd === null || eur === null) {
    return `**${arsTxt}**`;
  }
  return `**${arsTxt}** (${formatMoney(usd, 'USD')} oficial / ${formatMoney(eur, 'EUR')})`;
}

function parseLocalizedNumber(rawNum: string): number {
  let clean = rawNum.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(clean)) {
    clean = clean.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(clean)) {
    clean = clean.replace(/,/g, '');
  } else {
    clean = clean.replace(',', '.');
  }
  const val = Number(clean);
  return Number.isFinite(val) ? val : 0;
}

const SPOKEN_UNITS: Record<string, number> = {
  uno: 1,
  un: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiuno: 21,
  veintiun: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
};

const SPOKEN_TENS: Record<string, number> = {
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
};

const SPOKEN_HUNDREDS: Record<string, number> = {
  cien: 100,
  ciento: 100,
  doscientos: 200,
  doscientas: 200,
  trescientos: 300,
  trescientas: 300,
  cuatrocientos: 400,
  cuatrocientas: 400,
  quinientos: 500,
  quinientas: 500,
  seiscientos: 600,
  seiscientas: 600,
  setecientos: 700,
  setecientas: 700,
  ochocientos: 800,
  ochocientas: 800,
  novecientos: 900,
  novecientas: 900,
};

function parseSpokenSpanishChunk(words: string[]): number | null {
  let total = 0;
  let current = 0;
  let consumed = false;

  for (const w of words) {
    if (w === 'y') continue;
    if (w === 'mil') {
      current = current === 0 ? 1000 : current * 1000;
      total += current;
      current = 0;
      consumed = true;
    } else if (w === 'millon' || w === 'millones') {
      current = current === 0 ? 1_000_000 : current * 1_000_000;
      total += current;
      current = 0;
      consumed = true;
    } else if (w in SPOKEN_HUNDREDS) {
      current += SPOKEN_HUNDREDS[w];
      consumed = true;
    } else if (w in SPOKEN_TENS) {
      current += SPOKEN_TENS[w];
      consumed = true;
    } else if (w in SPOKEN_UNITS) {
      current += SPOKEN_UNITS[w];
      consumed = true;
    } else {
      return null;
    }
  }
  const result = total + current;
  return consumed && result > 0 ? result : null;
}

function replaceSpokenSpanishNumbers(norm: string): string {
  const numWordSet = new Set([
    ...Object.keys(SPOKEN_UNITS),
    ...Object.keys(SPOKEN_TENS),
    ...Object.keys(SPOKEN_HUNDREDS),
    'mil',
    'millon',
    'millones',
  ]);
  const tokens = norm.split(/\s+/);
  const out: string[] = [];
  let i = 0;

  while (i < tokens.length) {
    const cleanTok = tokens[i].replace(/[.,!?;:]+$/g, '');
    if (!numWordSet.has(cleanTok)) {
      out.push(tokens[i]);
      i++;
      continue;
    }
    // Collect maximal contiguous span of number words (allowing 'y' between tens and units)
    const span: string[] = [];
    let j = i;
    while (j < tokens.length) {
      const t = tokens[j].replace(/[.,!?;:]+$/g, '');
      if (numWordSet.has(t) || (t === 'y' && span.length > 0)) {
        span.push(t);
        j++;
      } else {
        break;
      }
    }
    while (span.length > 0 && span[span.length - 1] === 'y') {
      span.pop();
      j--;
    }

    // Avoid converting lone articles "un" / "una" unless followed by mil/millon or currency
    const nextTok = (tokens[j] || '').replace(/[.,!?;:]+$/g, '');
    const isLoneArticle =
      span.length === 1 &&
      (span[0] === 'un' || span[0] === 'una') &&
      !/^(peso|pesos|dolar|dolares|usd|euro|euros|eur|ars)$/.test(nextTok);

    const parsed = isLoneArticle ? null : parseSpokenSpanishChunk(span);
    if (parsed !== null && (parsed >= 10 || /^(peso|pesos|dolar|dolares|usd|euro|euros|eur|ars)$/.test(nextTok))) {
      out.push(String(parsed));
    } else {
      for (let k = i; k < j; k++) out.push(tokens[k]);
    }
    i = j;
  }

  return out.join(' ');
}

function parseMoneyMention(
  question: string,
  fallbackCurrency: CurrencyCode,
  minAmount = 100
): { amount: number; currency: CurrencyCode; matchedText?: string } | null {
  const norm = replaceSpokenSpanishNumbers(normalizeText(question)).replace(
    /\b(\d{1,3}(?:\s\d{3})+)\b/g,
    (m) => m.replace(/\s+/g, '')
  );

  const withoutTargets = norm.replace(
    /\b(?:a|en)\s+(?:dolar(?:es)?(?:\s+oficial)?|usd|u\$s|us\$|eur(?:os)?|pesos?|ars)\b(?:\s+y\s+(?:dolar(?:es)?(?:\s+oficial)?|usd|u\$s|us\$|eur(?:os)?|pesos?|ars)\b)?/g,
    ' '
  );

  let fallbackCur: CurrencyCode = fallbackCurrency;
  if (/\b(usd|u\$s|us\$|dolar|dolares|verde|verdes)\b/.test(withoutTargets)) {
    fallbackCur = 'USD';
  } else if (/\b(eur|euro|euros)\b/.test(withoutTargets) || /€/.test(withoutTargets)) {
    fallbackCur = 'EUR';
  } else if (/\b(ars|peso|pesos)\b/.test(withoutTargets)) {
    fallbackCur = 'ARS';
  }

  const sanitized = norm
    .replace(/\b\d+\s*(horas?|hs?|h|meses?|mes|dias?|anos?|personas?)\b/g, ' ')
    .replace(/\bcat\.?\s*[a-k]\b/g, ' ');

  const patterns = [
    /(?:us\$|u\$s|usd|€|\$)?\s*(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d+)?)\s*(millones?|millon|mil|k)\b/,
    /(?:us\$|u\$s|usd|€|\$)\s*(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d+)?)/,
    /\b(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:usd|u\$s|us\$|dolares?|euros?|eur|pesos?|ars)\b/,
    /\b(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\b/,
  ];

  for (const re of patterns) {
    const m = sanitized.match(re);
    if (!m) continue;
    const base = parseLocalizedNumber(m[1]);
    if (base <= 0) continue;

    const suffix = m[2] || '';
    let multiplier = 1;
    if (/^(millon|millones)$/.test(suffix)) multiplier = 1_000_000;
    else if (/^(mil|k)$/.test(suffix)) multiplier = 1_000;

    const finalAmount = roundMoney(base * multiplier);
    if (finalAmount >= minAmount) {
      const token = m[0];
      let tokenCurrency: CurrencyCode = fallbackCur;
      if (/\b(us\$|u\$s|usd|dolar|dolares)\b/.test(token)) {
        tokenCurrency = 'USD';
      } else if (/€|\b(eur|euro|euros)\b/.test(token)) {
        tokenCurrency = 'EUR';
      } else if (/\$\s*\d/.test(token) || /\b(pesos?|ars)\b/.test(token)) {
        // Explicit "$" without "us$" / "u$s" defaults to ARS when no non-ARS source cue
        tokenCurrency =
          /\b(usd|u\$s|us\$|dolar|dolares)\b/.test(withoutTargets)
            ? 'USD'
            : /\b(eur|euro|euros)\b/.test(withoutTargets)
            ? 'EUR'
            : 'ARS';
      }
      return { amount: finalAmount, currency: tokenCurrency, matchedText: token };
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

function extractTransactionDateAndStrip(
  rawNorm: string,
  now: Date
): { date: string; stripped: string } {
  let text = rawNorm;

  // 1) YYYY-MM-DD
  const isoMatch = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidYmdParts(y, m, d)) {
      text = text.replace(isoMatch[0], ' ');
      return { date: formatYmd(new Date(y, m - 1, d)), stripped: text };
    }
  }

  // 2) DD/MM/YYYY or DD-MM-YYYY
  const dmyFull = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (dmyFull) {
    const d = Number(dmyFull[1]);
    const m = Number(dmyFull[2]);
    const y = Number(dmyFull[3]);
    if (isValidYmdParts(y, m, d)) {
      text = text.replace(dmyFull[0], ' ');
      return { date: formatYmd(new Date(y, m - 1, d)), stripped: text };
    }
  }

  // 3) DD/MM or DD-MM
  const dmShort = text.match(/\b(?:el\s+)?(\d{1,2})[/-](\d{1,2})\b/);
  if (dmShort) {
    const d = Number(dmShort[1]);
    const m = Number(dmShort[2]);
    const y = now.getFullYear();
    if (isValidYmdParts(y, m, d)) {
      text = text.replace(dmShort[0], ' ');
      return { date: formatYmd(new Date(y, m - 1, d)), stripped: text };
    }
  }

  // 4) "el 5 de diciembre" or "5 de diciembre de 2026"
  const monthNamesRe = Object.keys(MONTH_INDEX_BY_NAME).join('|');
  const namedDateRe = new RegExp(
    `\\b(?:el\\s+)?(\\d{1,2})\\s+de\\s+(${monthNamesRe})(?:\\s+(?:de\\s+|del\\s+)?(20\\d{2}))?\\b`
  );
  const namedMatch = text.match(namedDateRe);
  if (namedMatch) {
    const d = Number(namedMatch[1]);
    const m = MONTH_INDEX_BY_NAME[namedMatch[2]] + 1;
    const y = namedMatch[3] ? Number(namedMatch[3]) : now.getFullYear();
    if (isValidYmdParts(y, m, d)) {
      text = text.replace(namedMatch[0], ' ');
      return { date: formatYmd(new Date(y, m - 1, d)), stripped: text };
    }
  }

  // 5) "anteayer", "ayer", "hoy"
  if (/\banteayer\b/.test(text)) {
    text = text.replace(/\banteayer\b/g, ' ');
    return {
      date: formatYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2)),
      stripped: text,
    };
  }
  if (/\bayer\b/.test(text)) {
    text = text.replace(/\bayer\b/g, ' ');
    return {
      date: formatYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)),
      stripped: text,
    };
  }
  if (/\bhoy\b/.test(text)) {
    text = text.replace(/\bhoy\b/g, ' ');
    return { date: formatYmd(now), stripped: text };
  }

  // 6) "el 5" or "el dia 12"
  const dayOnly = text.match(/\b(?:el\s+dia|el)\s+(\d{1,2})\b/);
  if (dayOnly) {
    const d = Number(dayOnly[1]);
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    if (isValidYmdParts(y, m, d)) {
      text = text.replace(dayOnly[0], ' ');
      return { date: formatYmd(new Date(y, m - 1, d)), stripped: text };
    }
  }

  return { date: formatYmd(now), stripped: text };
}

function extractNotesAndStrip(
  originalText: string,
  normText: string
): { notes: string; strippedOrig: string; strippedNorm: string } {
  const markerRe =
    /(?:^|\s)(?:(?:con\s+)?notas?|aclaraci[oó]n|observaci[oó]n|obs|detalle)\s*[:\-]?\s+(.+)$/i;
  const origMatch = originalText.match(markerRe);
  const normMatch = normText.match(
    /(?:^|\s)(?:(?:con\s+)?notas?|aclaracion|observacion|obs|detalle)\s*[:\-]?\s+(.+)$/
  );
  if (origMatch && normMatch) {
    const cleanNote = origMatch[1].trim().slice(0, 300);
    return {
      notes: cleanNote,
      strippedOrig: originalText.slice(0, origMatch.index ?? originalText.length).trim(),
      strippedNorm: normText.slice(0, normMatch.index ?? normText.length).trim(),
    };
  }
  return { notes: '', strippedOrig: originalText, strippedNorm: normText };
}

function matchCategory(
  norm: string,
  forcedType?: TransactionType
): { category: string; inferredType?: TransactionType } | null {
  if (forcedType === 'expense') {
    for (const cat of EXPENSE_CATEGORIES) {
      if (norm.includes(normalizeText(cat))) {
        return { category: cat, inferredType: 'expense' };
      }
    }
    for (const rule of EXPENSE_CATEGORY_RULES) {
      if (rule.regex.test(norm)) {
        return { category: rule.category, inferredType: 'expense' };
      }
    }
    return null;
  }

  if (forcedType === 'income') {
    for (const cat of INCOME_CATEGORIES) {
      if (norm.includes(normalizeText(cat))) {
        return { category: cat, inferredType: 'income' };
      }
    }
    for (const rule of INCOME_CATEGORY_RULES) {
      if (rule.regex.test(norm)) {
        return { category: rule.category, inferredType: 'income' };
      }
    }
    return null;
  }

  // No forced type: check exact category names first, then keyword rules
  for (const cat of INCOME_CATEGORIES) {
    if (norm.includes(normalizeText(cat))) {
      return { category: cat, inferredType: 'income' };
    }
  }
  for (const cat of EXPENSE_CATEGORIES) {
    if (norm.includes(normalizeText(cat))) {
      return { category: cat, inferredType: 'expense' };
    }
  }
  for (const rule of INCOME_CATEGORY_RULES) {
    if (rule.regex.test(norm)) {
      return { category: rule.category, inferredType: 'income' };
    }
  }
  for (const rule of EXPENSE_CATEGORY_RULES) {
    if (rule.regex.test(norm)) {
      return { category: rule.category, inferredType: 'expense' };
    }
  }
  return null;
}

function buildCleanDescription(
  strippedRaw: string,
  matchedAmountText: string | undefined,
  category: string
): string {
  // Remove date tokens, command verbs (including accented Spanish endings), spoken numbers & money tokens
  let text = replaceSpokenSpanishNumbers(normalizeText(strippedRaw))
    .replace(/\b(\d{1,3}(?:\s\d{3})+)\b/g, (m) => m.replace(/\s+/g, ''))
    .replace(/\b(20\d{2}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}(?:[/-]20\d{2})?)\b/gi, ' ')
    .replace(/\b(hoy|ayer|anteayer)\b/gi, ' ')
    .replace(
      /\b(?:el\s+)?\d{1,2}\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+(?:de\s+|del\s+)?20\d{2})?\b/gi,
      ' '
    )
    .replace(/\b(?:el\s+dia|el)\s+\d{1,2}\b/gi, ' ')
    .replace(
      /^(?:che\s+)?(?:clara[,!\s]+)?(?:porfa[,!\s]+|por favor[,!\s]+)?/i,
      ''
    )
    .replace(
      /\b(?:anotame|anota|cargame|carga|registrame|registra|agregame|agrega|sumame|suma|ingresame|ingresa|ingresaron|poneme|pone|guardame|guarda|meteme|mete|subime|apuntame|apunta|gaste|pague|compre|transferi|transfirieron|cobre|recibi|facture|vendi|pagaron|entraron|gane)\b/gi,
      ' '
    )
    .replace(
      /\b(?:un|una)?\s*(?:nuevo\s+|nueva\s+)?(?:gasto|egreso|ingreso|entrada|movimiento|compra|pago|cobro)\b/gi,
      ' '
    );

  if (matchedAmountText) {
    const escaped = normalizeText(matchedAmountText).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(escaped, 'gi'), ' ');
  }

  text = text
    .replace(/(?:us\$|u\$s|usd|€|\$)\s*\d[\d.,]*(?:\s*(?:millones?|millon|mil|k))?/gi, ' ')
    .replace(/\b\d[\d.,]*\s*(?:mil|k|millones?|usd|u\$s|us\$|dolares?|euros?|eur|pesos?|ars)\b/gi, ' ')
    .replace(/\b(?:usd|u\$s|us\$|dolares?|euros?|eur|pesos?|ars)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip leading prepositions / connectors repeatedly
  let prev = '';
  while (prev !== text) {
    prev = text;
    text = text
      .replace(/^(?:de|del|en|por|para|con|sobre|al|el|la|los|las|un|una|que|me)\b\s*/i, '')
      .replace(/\s+(?:de|del|en|por|para|con|el|la)$/i, '')
      .trim();
  }

  text = text.replace(/^[,.\-:\s]+|[,.\-:\s]+$/g, '').trim();

  if (!text || text.length < 2 || /^\d+$/.test(text) || text === normalizeText(category)) {
    return category.slice(0, 120);
  }
  return capitalizeFirst(text).slice(0, 120);
}

type TransactionCommandOutcome =
  | { kind: 'none' }
  | { kind: 'need_info'; reply: string }
  | { kind: 'create'; payload: ClaraParsedTransactionPayload };

function tryParseTransactionCommand(
  question: string,
  history: AssistantChatHistoryItem[] | undefined,
  defaultCurrency: CurrencyCode,
  now: Date
): TransactionCommandOutcome {
  const norm = normalizeText(question);

  // Check if this is a follow-up answer to Clara asking for missing amount or type
  const lastAssistantText = history
    ?.slice()
    .reverse()
    .find((m) => m.sender === 'assistant')?.text;
  const lastUserText = history
    ?.slice()
    .reverse()
    .find((m) => m.sender === 'user')?.text;

  const isFollowUpToMissingTx = Boolean(
    lastAssistantText &&
      lastUserText &&
      (/decime el monto y ya te lo cargo/i.test(lastAssistantText) ||
        /es un ingreso o un egreso/i.test(lastAssistantText))
  );

  const hasExplicitCreateVerb =
    /\b(anotame|anota|cargame|carga|registrame|registra|agregame|agrega|sumame|suma|ingresame|ingresa|poneme|pone|guardame|guarda|meteme|mete|subime|apuntame|apunta)\b/.test(
      norm
    );
  const hasPastActionVerb =
    /\b(gaste|pague|compre|transferi|me debitaron|cobre|recibi|facture|vendi|me pagaron|me entraron|me ingresaron|me transfirieron|gane)\b/.test(
      norm
    );

  // Guard against analytical questions or advice questions when no explicit create verb was used
  const looksLikeQuestion =
    question.includes('?') ||
    /^(cuanto|cuantos|cuanta|cuantas|como|que |cual|donde|cuando|por que|me conviene|me recomendas|puedo|deberia|tengo que|debo pagar|hay que pagar|en que)\b/.test(
      norm
    );

  if (!isFollowUpToMissingTx) {
    if (!hasExplicitCreateVerb && (!hasPastActionVerb || looksLikeQuestion)) {
      return { kind: 'none' };
    }
    if (
      hasExplicitCreateVerb &&
      looksLikeQuestion &&
      !/\b(gasto|egreso|ingreso|movimiento|cobro|pago|compra)\b/.test(norm)
    ) {
      return { kind: 'none' };
    }
    // Disambiguate "me ingresá / ingresa dinero" vs real create command:
    const hasMoneyOrTypeOrCat =
      /\b(gasto|egreso|ingreso|entrada|movimiento|compra|pago|cobro)\b/.test(norm) ||
      Boolean(parseMoneyMention(norm, defaultCurrency, 1)) ||
      Boolean(matchCategory(norm));
    if (!hasMoneyOrTypeOrCat) {
      return { kind: 'none' };
    }
  }

  // Combine previous incomplete request + current reply when completing a follow-up
  const combinedRaw = isFollowUpToMissingTx ? `${lastUserText} ${question}`.trim() : question.trim();
  const combinedNorm = normalizeText(combinedRaw);

  // 1) Notes first (so notes text doesn't confuse amount/category)
  const { notes, strippedOrig: origNoNotes, strippedNorm: normNoNotes } = extractNotesAndStrip(
    combinedRaw,
    combinedNorm
  );

  // 2) Date next (so dates like 05/12/2026 or "el 5" don't become amount!)
  const { date, stripped: normNoDateOrNotes } = extractTransactionDateAndStrip(normNoNotes, now);

  // 3) Determine TransactionType carefully (explicit noun beats verb like "ingresá")
  let txType: TransactionType | undefined;
  const hasExpenseNoun = /\b(gasto|gastos|egreso|egresos|compra|debito|salida)\b/.test(
    normNoDateOrNotes
  );
  const hasIncomeNoun =
    /\b(ingreso|ingresos|entrada|cobro|sueldo|honorario|honorarios|venta|ventas|reembolso|bono)\b/.test(
      normNoDateOrNotes
    );

  if (hasExpenseNoun && !hasIncomeNoun) {
    txType = 'expense';
  } else if (hasIncomeNoun && !hasExpenseNoun) {
    txType = 'income';
  } else if (/\b(gaste|pague|compre|transferi|me debitaron)\b/.test(normNoDateOrNotes)) {
    txType = 'expense';
  } else if (/\b(cobre|recibi|facture|vendi|me pagaron|me entraron|me ingresaron|me transfirieron|gane)\b/.test(normNoDateOrNotes)) {
    txType = 'income';
  }

  // 4) Match category
  const catMatch = matchCategory(normNoDateOrNotes, txType);
  if (!txType && catMatch?.inferredType) {
    txType = catMatch.inferredType;
  }

  // 5) Extract money mention
  const money = parseMoneyMention(normNoDateOrNotes, defaultCurrency, 1);

  if (!txType && !money) {
    return { kind: 'none' };
  }

  if (!txType) {
    return {
      kind: 'need_info',
      reply: `¿Es un **ingreso** o un **egreso**? Decime cuál es (y si querés la categoría) así te lo dejo guardado.`,
    };
  }

  const finalCategory =
    catMatch?.category || (txType === 'income' ? 'Otros ingresos' : 'Otros gastos');

  if (!money) {
    const tipoLabel = txType === 'income' ? 'ingreso' : 'gasto';
    return {
      kind: 'need_info',
      reply: `¿De cuánto fue ese **${tipoLabel}** en **${finalCategory}**? Decime el monto y ya te lo cargo.`,
    };
  }

  const description = buildCleanDescription(origNoNotes, money.matchedText, finalCategory);

  return {
    kind: 'create',
    payload: {
      type: txType,
      description,
      amount: money.amount,
      currency: money.currency,
      category: finalCategory,
      date,
      notes: notes || 'Registrado desde chat con Clara',
    },
  };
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

  const hasCurrentIncome = currentStats.incomeArs > 0;
  const hasCurrentExpenses = currentStats.expenseArs > 0;
  const refIncomeArs = hasCurrentIncome ? currentStats.incomeArs : avgIncomeArs;
  const refFixedArs = hasCurrentExpenses ? currentStats.fixedExpenseArs : avgFixedArs;
  const refVariableArs = hasCurrentExpenses ? currentStats.variableExpenseArs : avgVariableArs;
  const refExpenseArs = hasCurrentExpenses ? currentStats.expenseArs : avgExpenseArs;
  const refMarginArs = roundMoney(refIncomeArs - refExpenseArs);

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
    return /(vacacion|viaj|escapada)/.test(n);
  });
  const vacationSavedArs = sumMoney(
    vacationGoals.map((g) => toArs(g.savedAmount, g.currency, ratesData))
  );
  const mpJars = activeGoals.filter((g) => parseGoalMeta(g.description).isMercadoPago);
  const mpTotalArs = sumMoney(mpJars.map((g) => toArs(g.savedAmount, g.currency, ratesData)));

  const cushionBaseMonthlyArs =
    refFixedArs > 0 ? refFixedArs : refExpenseArs > 0 ? roundMoney(refExpenseArs * 0.65) : 0;
  const cushion2MonthsFixedArs = roundMoney(cushionBaseMonthlyArs * 2);
  const cushionReady =
    cushion2MonthsFixedArs > 0
      ? totalSavedArs >= cushion2MonthsFixedArs
      : totalSavedArs > 0;

  const last12Set = new Set(getLast12Periods(selectedPeriod));
  const monthInvoices = invoices.filter((i) => i.period === selectedPeriod);
  const last12Invoices = invoices.filter((i) => last12Set.has(i.period));
  const monthBilledArs = sumMoney(
    monthInvoices.map((i) => toArs(i.amount, i.currency, ratesData))
  );
  const last12BilledArs = sumMoney(
    last12Invoices.map((i) => toArs(i.amount, i.currency, ratesData))
  );
  const catAScale = MONOTRIBUTO_SCALES.A;
  const catAUsedPct = roundMoney((last12BilledArs / catAScale.annualCapArs) * 100);
  const catARemainingArs = Math.max(
    0,
    roundMoney(catAScale.annualCapArs - last12BilledArs)
  );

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
  | 'small_talk'
  | 'automation_advisor'
  | 'calendar_events'
  | 'payment_reminders'
  | 'educational_concept'
  | 'ontological_coaching'
  | 'life_coach'
  | 'digital_ads'
  | 'community_manager'
  | 'digital_marketing'
  | 'digital_memberships'
  | 'web_online_business'
  | 'brand_automations'
  | 'womens_fitness_nutrition'
  | 'time_organization'
  | 'business_coach'
  | 'comercio_comparison'
  | 'cost_of_living'
  | 'retirement'
  | 'hourly_rate'
  | 'monotributo'
  | 'travel_purchase'
  | 'savings_goals'
  | 'rates_currency'
  | 'expenses_budgets'
  | 'human_open';

const FALLBACK_BENCHMARKS: ArgentinaBenchmarksData = {
  fetchedAt: '',
  liveSourcesUsed: [],
  monotributo: {
    vigencia: '01/08/2026',
    source: 'ARCA (referencia local)',
    isLive: false,
    scales: MONOTRIBUTO_SCALES,
  },
  inflation: {
    monthlyPct: 2.2,
    monthlyPeriod: '2026-10',
    interannualPct: 33.1,
    interannualPeriod: '2026-10',
    recentMonths: [
      { period: '2025-11', pct: 2.4 },
      { period: '2025-12', pct: 2.7 },
      { period: '2026-01', pct: 2.2 },
      { period: '2026-02', pct: 2.4 },
      { period: '2026-03', pct: 3.1 },
      { period: '2026-04', pct: 2.8 },
      { period: '2026-05', pct: 2.4 },
      { period: '2026-06', pct: 2.1 },
      { period: '2026-07', pct: 2.3 },
      { period: '2026-08', pct: 2.1 },
      { period: '2026-09', pct: 2.2 },
      { period: '2026-10', pct: 2.2 },
    ],
    source: 'INDEC (referencia local)',
    isLive: false,
  },
  comercio: {
    agreement: 'CCT 130/75 Empleados de Comercio (FAECYS)',
    category: 'Administrativo A (inicial conformado)',
    fullTimeGrossArs: 1_391_680,
    partTimeGrossArs: 695_840,
    periodLabel: '2026-12',
  },
  costOfLiving: {
    cbtAdultArs: 546_926,
    cbaAdultArs: 246_363,
    cbtFamilyArs: 1_690_000,
    periodLabel: '2026-10',
    source: 'INDEC Canasta Básica',
  },
  retirement: {
    femaleAge: 60,
    maleAge: 65,
    requiredYears: 30,
    puamAge: 65,
    minPensionArs: 453_796.7,
    bonusArs: 70_000,
    totalMinPensionArs: 523_796.7,
    puamArs: 433_037.36,
    moratoriaStatus:
      'Verificar vigencia en anses.gob.ar (la moratoria Ley 27.705 venció en marzo de 2025; sigue vigente la PUAM a los 65 años y otras vías según normativa actual).',
    periodLabel: '2026-12',
  },
  marketHourlyRatesArs: {
    secretariaRemota: {
      min: 8_700,
      max: 15_000,
      usdMin: 8,
      usdMid: 15,
      usdMax: 25,
      source: 'Mercado freelance AR y remoto exterior (2026)',
    },
    pilatesPresencial: {
      min: 10_000,
      max: 20_000,
      commissionRange: '40% al 60% del abono por alumno',
      source: 'Estudios de Pilates AR (2026)',
    },
    pilatesOnline: {
      min: 11_000,
      max: 22_000,
      usdMin: 10,
      usdMax: 20,
      source: 'Clases particulares online AR / exterior (2026)',
    },
    coachingOnline: {
      min: 22_000,
      max: 40_000,
      usdMin: 15,
      usdMid: 25,
      usdMax: 45,
      source: 'Sesiones de coaching 1:1 online AR / exterior (2026)',
    },
  },
};

function inferTopicFromText(norm: string): IntentTopic | null {
  const asksPlainExplanation =
    /\b(que\s+es|que\s+significa|no\s+entiendo|explicame|explica\s+me|explicamelo|como\s+funciona|en\s+simple|en\s+criollo|para\s+que\s+sirve|cual\s+es\s+la\s+diferencia)\b/.test(
      norm
    );
  const mentionsComplexConcept =
    /\b(interes\s+compuesto|fci|fondo\s+comun|caucion|dolar\s+mep|mep|blue|brecha|inflacion\s+acumulada|interanual|poder\s+adquisitivo|flujo\s+de\s+caja|cash\s*flow|punto\s+de\s+equilibrio|margen\s+neto|margen\s+de\s+contribucion|capital\s+de\s+trabajo|bruto\s+y\s+neto|ingresos\s+brutos|iibb|recategorizacion|monotributo|mrr|churn|tasa\s+de\s+bajas|evergreen|valor\s+hora\s+real|time\s*block\w*|batching|80\/?20|colchon\s+de\s+emergencia|embudo|funnel|lead\s+magnet|cac|ltv|roas|mer\b|ctr|cpc|cpl|cpa|retargeting|tasa\s+de\s+conversion|ticket\s+promedio|escalera\s+de\s+valor|copywriting|cta|mvp|onboarding|arquitectura\s+de\s+oferta|sop\b|kpi|pyme|calendario\s+editorial|engagement|quiebre|juicios?\s+y\s+afirmaciones|juicio\s+y\s+afirmacion|actos?\s+linguisticos|observador|coaching\s+ontologico)\b/.test(
      norm
    );

  if (asksPlainExplanation && mentionsComplexConcept) {
    return 'educational_concept';
  }

  // Strategic automations tailored to goal & audience for a business, web, or personal brand
  // (distinct from internal finance/app automation rules handled by `automation_advisor`).
  if (
    /\b(automatiz\w*|flujo\w*\s+automatic\w*|manychat|zapier|make\.com|n8n|brevo|mailerlite|convertkit|flodesk|cal\.com|calendly|webhook\w*|crm)\b/.test(
      norm
    ) &&
    /\b(objetiv\w*|public\w*|audienci\w*|marca\w*\s+personal\w*|mis\s+marcas|diferentes\s+negocios|cada\s+negocio|negocio\w*\s+online|pagina\w*\s+web|sitio\w*\s+web|instagram|dm\w*|whatsapp|mail\w*|email\w*|newsletter|lead\w*|client\w*|alumn\w*|captar|nutrir|convertir|retener|reactivar|agendar|filtrar|bienvenida|onboarding|embudo|funnel|pilates|coaching|secretaria|venta\w*)\b/.test(
      norm
    ) &&
    !/\b(regla\w*\s+en\s+la\s+app|ejecut\w*\s+las?\s+automatiz|automatiz\w*\s+pendiente\w*|cierre\s+automatic\w*|ahorro\s+automatic\w*)\b/.test(
      norm
    )
  ) {
    return 'brand_automations';
  }

  if (
    /\b(reglas?\s+automatic\w*|cierre\s+automatic\w*|centro\s+de\s+automatiz\w*|automatiz\w*\s+(?:mis|las|los)?\s*(?:finanzas|gastos|ingresos|frascos?|ahorros?|cuotas?|cobros?|cierres?)|mis\s+membresias?\s+en\s+la\s+app)\b/.test(
      norm
    )
  ) {
    return 'automation_advisor';
  }

  // Successful websites & online business architecture/conversion
  if (
    /\b(pagina\w*\s+web\w*|sitio\w*\s+web\w*|mi\s+web|mis\s+webs|diseno\s+web|armar\s+(?:una\s+|mi\s+)?web|crear\s+(?:una\s+|mi\s+)?web|mejorar\s+(?:una\s+|mi\s+)?web|negocios?\s+online\s+exitos\w*|negocio\s+online|negocios\s+online|tienda\s+online|ecommerce|e-commerce|landing\s+page|pagina\s+de\s+(?:venta|inicio|gracias|contacto)|checkout|cro\b|ux\b|velocidad\s+de\s+carga|seo\s+local|google\s+business|search\s+console|ga4|prueba\s+social)\b/.test(
      norm
    )
  ) {
    return 'web_online_business';
  }

  // Female 44yo nutrition, gym + running + yoga + meditation & metabolism
  if (
    /\b(gym|gimnasio|correr|running|trotar|trote|yoga|meditar|meditacion|respiracion|bajar\s+de\s+peso|barriga|panza|grasa\s+abdominal|abdomen|cintura|metabolismo|perimenopausia|premenopausia|menopausia|hormona\w*|cortisol|nutricion|alimentacion|comida\s+sana|proteina|deficit\s+calorico|calorias|sentadilla|gluteos|entrenamiento|entrenar|fuerza|zona\s+2|masa\s+muscular|retencion\s+de\s+agua|hambre\s+emocional|antojos)\b/.test(
      norm
    ) &&
    !/\b(gaste|pague|abono\s+del\s+gym|cuota\s+del\s+gym|presupuesto|factura|monotributo)\b/.test(norm)
  ) {
    return 'womens_fitness_nutrition';
  }

  if (
    /\b(google\s+calendar|calendario|cumple|cumpleanos|evento\w*|agenda\s+de\s+(?:esta\s+)?semana|que\s+(?:tengo|hay)\s+esta\s+semana|regalo\w*\s+para|que\s+se\s+viene|festejo\w*|aniversario)\b/.test(
      norm
    ) &&
    !/\b(organiz\w*\s+(?:las\s+|mis\s+)?facturas|monotributo)\b/.test(norm)
  ) {
    return 'calendar_events';
  }

  if (
    /\b(que\s+tengo\s+que\s+pagar|que\s+me\s+falta\s+pagar|me\s+falta\s+pagar|pagos?\s+(?:que\s+)?(?:tengo\s+)?pendientes|pagos?\s+(?:que\s+)?(?:se\s+me\s+vienen|vienen|tengo\s+este\s+mes|del\s+mes)|cuando\s+(?:tengo\s+que\s+pagar|vence|pago)|vencimiento\w*|recordatorio\w*|avis(?:os|ame)\s+(?:de\s+pagos?|antes|cuando)|ya\s+pague\s+(?:el\s+)?(?:monotributo|wifi|wi-fi|internet)|darle\s+(?:la\s+)?plata\s+a\s+papa|plata\s+a\s+papa|si\s+ya\s+hay\s+factura|hay\s+factura|ya\s+cargue\s+factura|me\s+falta\s+facturar|tengo\s+factura\w*|organiz\w*\s+(?:las\s+|mis\s+)?facturas|orden\w*\s+(?:las\s+|mis\s+)?facturas|facturas?\s+emitidas|que\s+facturas\s+(?:emiti|tengo|cargue|me\s+faltan)|pagos\s+fijos|pagos\s+de\s+fin\s+de\s+mes)\b/.test(
      norm
    )
  ) {
    return 'payment_reminders';
  }

  const hasExplicitFinancialOrTaxQuery =
    /\b(cuanto|monotributo|afip|arca|recategor\w*|comercio|jubil\w*|anses|puam|dolar\w*|euro\w*|inflacion|indec|canasta\s+basica|cbt|gast[eao]\w*|ingres\w*|presupuesto\w*|fraccion|frasco\w*|cierre\s+del\s+mes)\b/.test(
      norm
    );

  if (
    /\b(gestion\w*\s+(?:de(?:l)?|mi)\s+tiempo|organiz\w*\s+(?:la\s+|mi\s+|tu\s+)?(?:semana|dia|agenda|rutina|tiempo)|organizar(?:me|te)?|planific\w*\s+(?:la\s+|mi\s+)?(?:semana|dia|mes|rutina|tiempo)|time\s*block\w*|bloques?\s+de\s+tiempo|prioriz\w*|procrastin\w*|rutina\w*|habito\w*|productividad|batching|agenda\s+semanal|no\s+me\s+alcanza\s+el\s+(?:dia|tiempo)|muchas\s+cosas\s+a\s+la\s+vez|concentrar\w*|lista\s+de\s+tareas)\b/.test(
      norm
    ) &&
    !/\b(pago|pagos|factura|facturas|monotributo)\b/.test(norm)
  ) {
    return 'time_organization';
  }

  if (
    /\b(coaching\s+ontol\w*|ontol\w*|quiebre\w*|observador\s+que\s+soy|hechos?\s+y\s+juicios?|juicios?\s+y\s+afirmaciones|juicio\s+limitante|creencias?\s+limitantes?|actos?\s+linguisticos|declaracion\s+de\s+quiebre|promesa\s+y\s+pedido|pedido\s+claro|conversacion\s+(?:dificil|pendiente)|escucha\s+activa|corporalidad\s+y\s+emocion|coherencia\s+entre\s+lenguaje|pregunta\w*\s+poderosa\w*|diseno\s+de\s+acciones)\b/.test(
      norm
    )
  ) {
    return 'ontological_coaching';
  }

  if (
    /\b(publicidad\s+digital|meta\s*ads|instagram\s*ads|facebook\s*ads|google\s*ads|tiktok\s*ads|ads\b|pauta(?:\s+digital|\s+paga)?|campana\w*\s+(?:de\s+)?(?:ads|pauta|publicidad|meta|google|tiktok)|anuncio\w*\s+pag\w*|retargeting|trafico\s+pago|presupuesto\s+(?:de\s+|para\s+)?(?:pauta|ads|publicidad)|ctr\b|cpc\b|cpl\b|cpa\b|roas\b|mer\b|frecuencia\s+del\s+anuncio|escalar\s+campana\w*)\b/.test(
      norm
    )
  ) {
    return 'digital_ads';
  }

  if (
    /\b(community\s*manager|comunity\s*manager|community|comunity|calendario\s+editorial|pilares?\s+de\s+contenido|grilla\s+de\s+contenido|guion\w*\s+(?:de\s+|para\s+)?(?:reel|reels|tiktok|historia|historias|carrusel)|gancho\s+para\s+reel|engagement|alcance\s+organico|guardados|compartidos|responder\s+dms?|mensajes?\s+privados?|voz\s+de\s+marca|gestion\s+de\s+comunidad|que\s+publico|ideas?\s+de\s+contenido|que\s+subo\s+a\s+redes|instagram|reels?|carrusel\w*|tiktok|historias\s+de\s+instagram)\b/.test(
      norm
    )
  ) {
    return 'community_manager';
  }

  if (
    /\b(marketing(?:\s+digital)?|embudo\w*|funnel|lead\s+magnet|recurso\s+gratuito|newsletter|email\s+marketing|lista\s+de\s+correos?|redes\s+sociales|marca\s+personal|posicionamiento|propuesta\s+de\s+valor|oferta\s+irresistible|copywriting|llamado\s+a\s+la\s+accion|cta|cac|ltv|tasa\s+de\s+conversion|trafico|seo|landing|pagina\s+de\s+venta|como\s+vender|vender\s+mas|atraer\s+clientes|mas\s+clientes|hacer\s+crecer\s+(?:mi|mis)\s+negocio\w*|crecer\s+(?:en\s+lo\s+)?digital|crecimiento\s+(?:de\s+)?(?:mis|mi)\s+(?:negocio|economia)|estrategia\s+digital|escalera\s+de\s+valor|ticket\s+promedio)\b/.test(
      norm
    )
  ) {
    return 'digital_marketing';
  }

  if (
    /\b(diseno\s+y\s+desarrollo\s+de\s+negocios?\s+digital\w*|disenar\s+(?:un\s+|mi\s+)?negocio\s+digital|desarrollar\s+(?:un\s+|mi\s+)?negocio\s+digital|armar\s+(?:un\s+|mi\s+)?negocio\s+digital|validar\s+(?:una\s+|mi\s+)?idea|mvp\b|producto\s+minimo\s+viable|onboarding|arquitectura\s+de\s+oferta|stack\s+tecnologico|automatizacion\s+de\s+ventas|negocios?\s+digital\w*|membresia\w*|suscripcion\w*|productos?\s+digital\w*|infoproducto\w*|curso\w*\s+grabado\w*|ebook\w*|plantilla\w*|comunidad\s+paga|hotmart|tiendup|kajabi|patreon|gumroad|skool|mrr|churn|retencion|bajas\s+de\s+la\s+membresia|cobro\s+recurrente|lanzamiento\w*|evergreen)\b/.test(
      norm
    )
  ) {
    return 'digital_memberships';
  }

  if (
    /\b(me\s+siento|sentirme|agotad\w*|cansad\w*|quemad\w*|burnout|estres\w*|ansiedad|angusti\w*|triste\w*|bajon\w*|desmotiv\w*|frustrad\w*|miedo\w*|insegur\w*|culpa\w*|abrumad\w*|sobrepasad\w*|tiempo\s+para\s+vivir|sin\s+tiempo|descans\w*|dormir|equilibrio|vida\s+personal|salud\s+mental|vinculo\w*|pareja|familia|amistad\w*|bloquead\w*|proposit\w*|disfrutar|coach\s+de\s+vida|charlar\s+de\s+la\s+vida|sobre\s+la\s+vida)\b/.test(
      norm
    ) &&
    !hasExplicitFinancialOrTaxQuery
  ) {
    return 'life_coach';
  }

  if (
    /\b(pyme\w*|administracion\s+(?:de\s+)?(?:mi\s+|un\s+)?(?:negocio|pyme|empresa)|ordenar\s+(?:el\s+|mi\s+|la\s+)?(?:negocio|pyme)|costos?\s+fijos|costos?\s+variables|margen\s+de\s+contribucion|capital\s+de\s+trabajo|flujo\s+de\s+caja\s+proyectado|sop\b|procesos?\s+(?:del\s+negocio|internos)|tablero\s+de\s+kpis?|kpi\w*|proveedores|mezclar\s+(?:la\s+)?plata|separar\s+(?:las\s+)?cuentas|finanzas\s+del\s+negocio|emprend\w*|escalar|delegar|conseguir\s+clientes|fidelizar|cliente\s+dificil|no\s+me\s+paga|sena|cancelacion\w*|politica\s+de\s+cancelacion|rentab\w*|modelo\s+de\s+negocio|diversificar|coach\s+de\s+negocio)\b/.test(
      norm
    )
  ) {
    return 'business_coach';
  }

  if (
    /\b(comercio|empleado de comercio|empleada de comercio|cct\s*130|faecys|part\s*time|full\s*time|medio\s*tiempo|jornada\s*completa|comparar\s+sueldo|sueldo\s+de\s+comercio)\b/.test(
      norm
    )
  ) {
    return 'comercio_comparison';
  }
  if (
    /\b(jubil\w*|retiro|anses|mi\s+anses|puam|aportes\s+jubilatorios|anos\s+de\s+aportes|historia\s+laboral|reconocimiento\s+de\s+servicios|edad\s+jubilatoria|haber\s+minimo|superar\s+la\s+minima|mas\s+que\s+la\s+minima|cobro\s+la\s+minima|tengo\s+la\s+minima|tramite\w*\s+jubil\w*|moratoria|deuda\s+previsional|44\s+anos|cuando\s+me\s+jubilo|frasc\w*\s+(?:de\s+)?(?:jubil\w*|retiro)|frasquit\w*\s+(?:de\s+)?(?:jubil\w*|retiro))\b/.test(
      norm
    )
  ) {
    return 'retirement';
  }
  if (
    /\b(valor\s+hora|valor\s+mensual|por\s+hora|la\s+hora|tarifa\w*|cobrar|honorario\w*|arancel\w*|cada\s+cuanto\s+aument|cada\s+cuantos\s+meses|frecuencia\s+de\s+aumento|cuando\s+aumento|subir\s+los\s+precios|lo\s+que\s+cobro|mis\s+valores|mis\s+precios|esta\s+bien\s+lo\s+que\s+cobro|tengo\s+que\s+aumentar|poco\s+o\s+mucho|presupuesto\s+por|precio\s+por|clientes?\s+de\s+afuera)\b/.test(
      norm
    ) ||
    (/\b(pilates|secretaria|coaching|sesion\w*|asincronic\w*)\b/.test(norm) &&
      /\b(cuanto|cobro|precio|valor|aumento|aumentar|hora|tarifa|poco|mucho|barato|caro|mes|mensual|revisar)\b/.test(
        norm
      ))
  ) {
    return 'hourly_rate';
  }
  if (
    /\b(costo\s+de\s+vida|canasta\s+basica|cbt|cba|cuanto\s+cuesta\s+vivir|cuanto\s+necesito\s+para\s+vivir|inflacion|alquil\w*|inmobili\w*|propiedad\w*|depto\w*|departamento\w*|monoambiente\w*|zona\s+norte|gran\s+buenos\s+aires|gba|san\s+isidro|vicente\s+lopez|tigre|san\s+martin|zonaprop|argenprop|metro\s+cuadrado)\b/.test(
      norm
    )
  ) {
    return 'cost_of_living';
  }
  if (
    /\b(monotributo|afip|arca|factur\w*|recategor\w*|tope\w*|categoria\s*[abc]|cat\.?\s*[abc]|ingresos\s+brutos|iibb|comprobante\w*|factura\s+[ce]|impuesto\w*)\b/.test(
      norm
    )
  ) {
    return 'monotributo';
  }
  if (
    /\b(vacacion\w*|viaj\w*|escapada\w*|verano|invierno|mudar\w*|mudanza|comprar|compro|gasto\s+grande|celular|compu|notebook|me\s+conviene\s+ir|me\s+recomendas\s+ir|puedo\s+irme)\b/.test(
      norm
    )
  ) {
    return 'travel_purchase';
  }
  if (
    /\b(ahorr\w*|meta|metas|frasco\w*|mercado\s+pago|colchon|emergencia|repart\w*|separar\s+por\s+mes|cuanto\s+guardar)\b/.test(
      norm
    )
  ) {
    return 'savings_goals';
  }
  if (/\b(dolar\w*|usd|u\$s|us\$|euro\w*|eur|cotizacion\w*|cambio|moneda\w*|oficial|divisa\w*)\b/.test(norm)) {
    return 'rates_currency';
  }
  if (
    /\b(gasto\w*|gast\w+|presupuesto\w*|papa|wifi|servicios|en\s+que\s+se\s+me\s+va|en\s+que\s+gaste|balance|cierre\s+del\s+mes|como\s+vengo\s+(?:este\s+mes|con\s+(?:la\s+plata|los\s+gastos|mis\s+numeros|las\s+finanzas))|ingres\w*|ganancia\w*|gane|me\s+alcanza\s+(?:la\s+plata|el\s+sueldo|para\s+(?:pagar|vivir|cubrir))|supermercado)\b/.test(
      norm
    )
  ) {
    return 'expenses_budgets';
  }
  return null;
}

function inferLastTopic(history?: AssistantChatHistoryItem[]): IntentTopic | null {
  if (!history || history.length === 0) return null;
  for (let i = history.length - 1; i >= 0; i--) {
    const inferred = inferTopicFromText(normalizeText(history[i].text));
    if (inferred) return inferred;
  }
  return null;
}

type ServiceFocus = 'secretaria' | 'pilates_presencial' | 'pilates_online' | 'coaching_online';

function inferServiceFocusFromHistory(history?: AssistantChatHistoryItem[]): ServiceFocus | null {
  if (!history || history.length === 0) return null;
  for (let i = history.length - 1; i >= 0; i--) {
    const n = normalizeText(history[i].text);
    if (/\b(coaching|sesion\w*\s+de\s+coaching)\b/.test(n)) return 'coaching_online';
    if (/\b(secretaria|asistente\s+virtual|remota|remoto|asincronic\w*)\b/.test(n)) return 'secretaria';
    if (/\bpilates\b/.test(n) && /\b(online|zoom|virtual)\b/.test(n)) return 'pilates_online';
    if (/\bpilates\b/.test(n) && /\b(presencial|estudio\w*)\b/.test(n)) return 'pilates_presencial';
  }
  return null;
}

function isFollowUpCuestionamiento(norm: string): boolean {
  return /\b(por\s*que|porque|de\s+donde|como\s+lo\s+calcul|como\s+lleg|en\s+base\s+a\s+que|explica\w*|fundament\w*|fuente\w*|internet|me\s+parece\s+poco|muy\s+poco|poco|barat\w*|muy\s+bajo|bajo|se\s+puede\s+cobrar\s+mas|puedo\s+cobrar\s+mas|subir|aument\w*|me\s+parece\s+mucho|muy\s+caro|caro|alto|no\s+me\s+lo\s+pagan|no\s+me\s+cierra|no\s+me\s+da|esta\s+mal|segura|seguro|y\s+si\s+no|y\s+si\s+me|y\s+si\s+le|y\s+si\s+trabaj|y\s+por\s+mes|al\s+mes|por\s+semana|mensual|semanal|cuanto\s+seria|en\s+dolares|en\s+usd|en\s+euros|en\s+pesos|para\s+afuera|exterior|extranjero|bilingue|ingles|y\s+la\s+[bc]|y\s+en\s+[bc]|que\s+incluye|cuando\s+vence|cuando\s+recategor|no\s+tengo\s+los\s+30|que\s+opinas|y\s+entonces|pero\s+yo|conviene|mejor|diferencia)\b/.test(
    norm
  );
}

function pickNatural(options: string[], history?: AssistantChatHistoryItem[]): string {
  if (options.length === 0) return '';
  if (options.length === 1) return options[0];
  const lastAssistant = [...(history || [])]
    .reverse()
    .find((m) => m.sender === 'assistant')?.text;
  const lastPrefix = lastAssistant ? normalizeText(lastAssistant).slice(0, 26) : '';
  const filtered = lastPrefix
    ? options.filter((opt) => normalizeText(opt).slice(0, 26) !== lastPrefix)
    : options;
  const pool = filtered.length > 0 ? filtered : options;
  const idx = (history?.length || 0) % pool.length;
  return pool[idx];
}

function detectTopic(question: string, history?: AssistantChatHistoryItem[]): IntentTopic {
  const norm = normalizeText(question);
  const lastTopic = inferLastTopic(history);

  // Pure greetings, how-are-you, reciprocations, holiday wishes & polite closings first (never attach unsolicited stats!)
  if (
    /^(?:hola+|holi+|holis|buen\s+dia|buenos\s+dias|buenas\s+tardes|buenas\s+noches|buenas|hey|che\s+clara|clara|como\s+estas|como\s+andas|como\s+va|que\s+tal|que\s+contas|que\s+haces|todo\s+bien|yo\s+bien|bien\s+y\s+vos|bien\s+gracias|bien\s+por\s+suerte|muy\s+bien|excelente\s+y\s+vos|gracias|mil\s+gracias|muchas\s+gracias|sos\s+un\s+sol|sos\s+una\s+genia|te\s+quiero|genial|perfecto|joya|dale|ok|okey|listo|beso|besos|abrazos?|chau|hasta\s+luego|hasta\s+pronto|nos\s+vemos|feliz\s+navidad|feliz\s+ano(?:\s+nuevo)?|felices\s+fiestas|lindo\s+dia)[!.,?\s]*$/i.test(
      norm
    ) ||
    (/^(?:hola+|holi+|holis|buen\s+dia|buenos\s+dias|buenas\s+tardes|buenas\s+noches|buenas|como\s+estas|como\s+andas|feliz\s+navidad|feliz\s+ano|felices\s+fiestas)\b/.test(
      norm
    ) &&
      norm.length <= 64 &&
      !/\b(monotributo|dolar\w*|euro\w*|comercio|jubil\w*|costo|hora\w*|pilates|secretaria|gast\w*|ingres\w*|ahorr\w*|meta\w*|viaj\w*|agenda\w*|tarea\w*|reunion\w*|recorda\w*|anota\w*|pag\w*|factur\w*)\b/.test(
        norm
      ))
  ) {
    return 'small_talk';
  }

  // Follow-ups on FX while actively discussing hourly rates stay in hourly_rate
  if (
    lastTopic === 'hourly_rate' &&
    /\b(en\s+dolares|en\s+usd|en\s+euros|en\s+eur|para\s+afuera|exterior|por\s+mes|al\s+mes|por\s+semana|semanal|horas)\b/.test(
      norm
    ) &&
    !parseMoneyMention(question, 'ARS', 1)
  ) {
    return 'hourly_rate';
  }

  // Follow-up cuestionamientos without explicit new topic stay on the active topic
  if (lastTopic && isFollowUpCuestionamiento(norm)) {
    const explicit = inferTopicFromText(norm);
    // Allow explicit topic switch only if they named a clearly different main domain (not just generic words like 'afuera'/'dolares'/'internet')
    if (explicit && explicit !== 'rates_currency') {
      return explicit;
    }
    if (!explicit) {
      return lastTopic;
    }
    // If they just said "en dolares?" / "y en euros?" while discussing rates/monotributo/cost_of_living, convert/keep context
    if (
      lastTopic === 'hourly_rate' ||
      lastTopic === 'cost_of_living' ||
      lastTopic === 'monotributo' ||
      lastTopic === 'comercio_comparison'
    ) {
      return lastTopic;
    }
  }

  const direct = inferTopicFromText(norm);
  if (direct) return direct;

  if (history && history.length > 0) {
    const lastMessages = history
      .slice(-2)
      .map((m) => normalizeText(m.text))
      .join(' ');
    const hasNumber = /\d/.test(norm);
    if (hasNumber && /\b(vacacion|viaj|presupuesto\s+estimado|cuanto\s+pensas\s+gastar)\b/.test(lastMessages)) {
      return 'travel_purchase';
    }
    if (hasNumber && /\b(hora|pilates|secretaria|semanal|mensual|cuantas\s+horas)\b/.test(lastMessages)) {
      return 'hourly_rate';
    }
  }

  return 'human_open';
}

export interface AccumulatedInflationResult {
  monthsElapsed: number;
  pctAccumulated: number;
  factor: number;
}

export function computeAccumulatedInflationSince(
  updatedYmd: string,
  benchmarks?: ArgentinaBenchmarksData | null,
  now: Date = new Date()
): AccumulatedInflationResult | null {
  if (!updatedYmd || !/^\d{4}-\d{2}-\d{2}$/.test(updatedYmd)) return null;
  const bm = benchmarks || FALLBACK_BENCHMARKS;
  const startYm = updatedYmd.slice(0, 7);
  const currentYm = formatYmd(now).slice(0, 7);
  if (startYm >= currentYm) {
    return { monthsElapsed: 0, pctAccumulated: 0, factor: 1 };
  }
  const series = (bm.inflation?.recentMonths || []).filter(
    (m) => m.period > startYm && m.period <= currentYm
  );
  const startYear = Number(startYm.slice(0, 4));
  const startMonth = Number(startYm.slice(5, 7));
  const endYear = Number(currentYm.slice(0, 4));
  const endMonth = Number(currentYm.slice(5, 7));
  const totalMonthsDiff = Math.max(0, (endYear - startYear) * 12 + (endMonth - startMonth));

  let factor = 1;
  let countedMonths = 0;
  for (const m of series) {
    factor *= 1 + Math.max(0, m.pct) / 100;
    countedMonths += 1;
  }
  const missingMonths = Math.max(0, totalMonthsDiff - countedMonths);
  const fallbackMonthly = Math.max(0, bm.inflation?.monthlyPct || 2.2) / 100;
  for (let i = 0; i < missingMonths; i++) {
    factor *= 1 + fallbackMonthly;
  }
  return {
    monthsElapsed: totalMonthsDiff,
    pctAccumulated: Math.round((factor - 1) * 1000) / 10,
    factor,
  };
}

export interface RaiseCadenceRecommendation {
  cadenceLabel: string;
  everyMonthsLabel: string;
  shortNote: string;
  fxNote: string;
}

export function getRaiseCadenceRecommendation(
  monthlyPct: number,
  interannualPct?: number
): RaiseCadenceRecommendation {
  const m = Number.isFinite(monthlyPct) ? Math.max(0, monthlyPct) : 2.2;
  const mFmt = m.toLocaleString('es-AR');
  const yFmt =
    typeof interannualPct === 'number' && Number.isFinite(interannualPct) && interannualPct > 0
      ? ` (${interannualPct.toLocaleString('es-AR')}% anual)`
      : '';

  const fxNote = 'Si cobrás en USD o EUR, revisá valores cada 6 a 12 meses.';

  if (m >= 5) {
    return {
      cadenceLabel: 'mensual',
      everyMonthsLabel: 'todos los meses',
      shortNote: `Con inflación de ${mFmt}% mensual${yFmt}, conviene ajustar tarifas en pesos todos los meses para no perder más del 10% en 60 días.`,
      fxNote,
    };
  }
  if (m >= 2.8) {
    return {
      cadenceLabel: 'bimestral',
      everyMonthsLabel: 'cada 2 meses',
      shortNote: `Con inflación de ${mFmt}% mensual${yFmt}, conviene aumentar tarifas en pesos cada 2 meses (bimestral) según el IPC acumulado.`,
      fxNote,
    };
  }
  if (m >= 1.5) {
    return {
      cadenceLabel: 'trimestral',
      everyMonthsLabel: 'cada 3 meses',
      shortNote: `Con inflación de ${mFmt}% mensual${yFmt}, conviene ajustar tarifas en pesos cada 3 meses (trimestral) acompañando el IPC acumulado de INDEC.`,
      fxNote,
    };
  }
  return {
    cadenceLabel: 'cuatrimestral',
    everyMonthsLabel: 'cada 3 a 4 meses',
    shortNote: `Con inflación de ${mFmt}% mensual${yFmt}, podés ajustar tarifas en pesos cada 3 a 4 meses, revisando si el IPC vuelve a acelerarse.`,
    fxNote,
  };
}

export function askClaraWithActions(input: ClaraAdvisorInput): ClaraAdvisorResult {
  const question = input.question.trim();
  const s = buildBaselineSnapshot(input);
  const { ratesData } = input;
  const bm = input.benchmarks || FALLBACK_BENCHMARKS;
  const monoScales = bm.monotributo?.scales || MONOTRIBUTO_SCALES;
  const normQ = normalizeText(question);
  const lastTopic = inferLastTopic(input.history);
  const lastServiceFocus = inferServiceFocusFromHistory(input.history);
  const lastAssistantText = [...(input.history || [])]
    .reverse()
    .find((m) => m.sender === 'assistant')?.text;
  const asksWhy = /\b(por\s*que|porque|de\s+donde|como\s+lo\s+calcul|como\s+lleg|en\s+base\s+a\s+que|explica\w*|fundament\w*)\b/.test(
    normQ
  );
  const saysTooLow = /\b(poco|barat\w*|bajo|queda\s+corto|se\s+puede\s+cobrar\s+mas|puedo\s+cobrar\s+mas|cobrar\s+mas|subir)\b/.test(
    normQ
  );
  const saysTooHigh = /\b(mucho|caro|alto|no\s+me\s+lo\s+pagan|bajar|cobrar\s+menos)\b/.test(normQ);

  // Add INDEC inflation compounding helper for rate evaluation
  const calcInflationSince = (updatedYmd: string): AccumulatedInflationResult | null =>
    computeAccumulatedInflationSince(updatedYmd, bm, s.now);

  // 0a) CHAT-DRIVEN EMITTED INVOICE FILING ("anotame una factura de 120000 de Pilates para Estudio Sol")
  const hasInvoiceFilingVerb =
    /\b(anota(?:me|r)?|carga(?:me|r)?|agrega(?:me|r)?|guarda(?:me|r)?|registra(?:me|r)?|subi(?:me|r)?|emiti|hice|facture)\b/.test(
      normQ
    );
  const mentionsInvoiceDoc = /\b(factura\s+[cbea]?|comprobante|recibo\s+de\s+honorarios)\b/.test(normQ);
  if (hasInvoiceFilingVerb && mentionsInvoiceDoc && !/\b(monotributo\s+cuota|pagar\s+el\s+monotributo)\b/.test(normQ)) {
    const money = parseMoneyMention(question, input.defaultCurrency);
    if (money && money.amount > 0) {
      const dateStr = extractTransactionDateAndStrip(normQ, s.now).date;
      let voucherType: InvoiceVoucherType = money.currency === 'ARS' ? 'Factura C' : 'Factura E';
      if (/\bfactura\s+e\b/.test(normQ)) voucherType = 'Factura E';
      else if (/\bfactura\s+c\b/.test(normQ)) voucherType = 'Factura C';
      else if (/\bfactura\s+b\b/.test(normQ)) voucherType = 'Factura B';
      else if (/\bfactura\s+a\b/.test(normQ)) voucherType = 'Factura A';
      else if (/\brecibo\b/.test(normQ)) voucherType = 'Recibo';

      let activity = 'Otros ingresos';
      let pilatesMode: PilatesWorkMode = 'none';
      if (/\b(pilates|reformer|clase\w*)\b/.test(normQ)) {
        activity = 'Profesora de Pilates';
        pilatesMode = /\b(freelance|independiente|particular|online)\b/.test(normQ) ? 'freelance' : 'studio';
      } else if (/\b(secretaria|asistente\s+virtual|asincronic\w*|coaching)\b/.test(normQ)) {
        activity = 'Secretaria virtual';
      } else if (/\b(membresia\w*|suscripcion\w*|web)\b/.test(normQ)) {
        activity = 'Membresías web';
      } else if (/\b(producto\w*\s+digital\w*|curso\w*|ebook\w*|plantilla\w*)\b/.test(normQ)) {
        activity = 'Productos digitales';
      }

      const clientMatch = question.match(
        /\b(?:para|a\s+nombre\s+de|estudio|cliente|clienta|a)\s+([A-ZÁÉÍÓÚÑa-záéíóúñ0-9][A-ZÁÉÍÓÚÑa-záéíóúñ0-9\s.&-]{1,45})/i
      );
      let studioOrClient = '';
      if (clientMatch && clientMatch[1]) {
        const cleanedClient = clientMatch[1]
          .replace(/\b(hoy|ayer|de\s+pilates|de\s+secretaria|por\s+\d+.*|en\s+pesos|en\s+dolares)\b.*$/i, '')
          .trim();
        if (cleanedClient.length >= 2 && !/^(un|una|el|la|los|las|mi|mis|este|esta)$/i.test(cleanedClient)) {
          studioOrClient = cleanedClient.charAt(0).toUpperCase() + cleanedClient.slice(1);
        }
      }

      const numMatch = question.match(/\b(?:n[uú]mero|nro\.?|#)\s*([0-9-]{3,20})/i);
      const invoiceNumber = numMatch ? numMatch[1] : '';
      const periodLabel = getMonthLabelEs(dateStr.slice(0, 7));

      return {
        invoiceToCreate: {
          activity,
          pilatesMode,
          studioOrClient,
          voucherType,
          invoiceNumber,
          amount: money.amount,
          currency: money.currency,
          date: dateStr,
          description: `Organizada por Clara (${activity}${studioOrClient ? ` · ${studioOrClient}` : ''})`,
        },
        reply: `Listo, ya guardé y organicé tu **${voucherType}** de **${formatMoney(
          money.amount,
          money.currency
        )}** en tu carpeta de **${periodLabel} → ${activity}**${
          studioOrClient ? ` (${studioOrClient})` : ''
        }. Ya queda sumada para el control de tu Monotributo.`,
      };
    }
  }

  // 0b) CHAT-DRIVEN PAYMENT REMINDER CREATION ("recordame pagar la luz el día 25")
  const hasReminderCreateVerb =
    /\b(recorda(?:me|r)?|avisa(?:me|r)?|agrega(?:me)?\s+un\s+recordatorio|crea(?:me)?\s+un\s+recordatorio)\b/.test(
      normQ
    );
  const dueDayMatch = normQ.match(/\b(?:el\s+dia|dia|el)\s+(\d{1,2})\b/);
  if (
    hasReminderCreateVerb &&
    dueDayMatch &&
    /\b(pagar|pago|vence|vencimiento|darle|transferir|cuota|monotributo|wifi|wi-fi|papa|luz|gas|agua|alquiler|celular|expensas|obra\s+social)\b/.test(
      normQ
    )
  ) {
    const dueDay = Number(dueDayMatch[1]);
    if (Number.isFinite(dueDay) && dueDay >= 1 && dueDay <= 31) {
      let name = 'Pago mensual';
      let category = 'Hogar y servicios';
      let requiresInvoiceCheck = false;
      if (/\bmonotributo\b/.test(normQ)) {
        name = 'Monotributo';
        category = 'Monotributo';
        requiresInvoiceCheck = true;
      } else if (/\b(wi[\s-]?fi|internet)\b/.test(normQ)) {
        name = 'Wi-Fi';
        category = 'Wifi';
      } else if (/\bpapa\b/.test(normQ)) {
        name = 'Plata a papá';
        category = 'Papá';
      } else {
        const subjectMatch = question.match(
          /\b(?:pagar|darle|transferir)\s+(?:el|la|los|las)?\s*([a-záéíóúñ0-9\s]{2,35}?)(?:\s+(?:el\s+d[ií]a|d[ií]a|el\s+\d|todos\s+los\s+meses|cada\s+mes)|$)/i
        );
        if (subjectMatch && subjectMatch[1]) {
          const cleanName = subjectMatch[1].trim();
          if (cleanName.length >= 2) {
            name = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
          }
        }
      }
      const money = parseMoneyMention(question, input.defaultCurrency);
      const expectedAmount =
        money && money.amount > 31 && money.amount !== dueDay ? money.amount : 0;

      return {
        reminderToCreate: {
          name,
          category,
          dueDay,
          advanceDays: requiresInvoiceCheck ? 7 : 5,
          requiresInvoiceCheck,
          expectedAmount,
          currency: money?.currency || input.defaultCurrency,
          enabled: true,
          notes: 'Recordatorio creado con Clara',
        },
        reply: `¡Listo! Ya agendé el recordatorio de **${name}** para el **día ${dueDay}** de cada mes. Te voy a avisar **${
          requiresInvoiceCheck ? '7' : '5'
        } días antes**${
          requiresInvoiceCheck ? ' y voy a chequear si ya cargaste facturas ese mes' : ''
        }.`,
      };
    }
  }

  // 0b-2) CHAT-DRIVEN AUTOMATION EXECUTION ("ejecutá las automatizaciones pendientes")
  if (
    /\b(ejecuta(?:r|me)?|aplica(?:r|me)?|corre(?:r|me)?|registra(?:me|r)?|hace(?:me)?\s+el\s+cierre)\b/.test(
      normQ
    ) &&
    /\b(automatizacion\w*|reglas?|pendientes?\s+automatic\w*|cobros?\s+automatic\w*|cierre\s+automatic\w*)\b/.test(
      normQ
    )
  ) {
    const evalAuto = evaluateAutomations({
      rules: input.automationRules || [],
      servicePlans: input.servicePlans || [],
      transactions: input.transactions,
      invoices: input.invoices,
      goals: input.goals,
      ratesData,
      benchmarksData: bm,
      targetPeriod: input.selectedPeriod,
      now: s.now,
    });
    if (evalAuto.pendingExecutableRules.length === 0) {
      return {
        reply:
          evalAuto.enabledCount === 0
            ? 'Todavía no tenés reglas automáticas creadas. Podés activar plantillas en **Automatizar** o pedirme acá por ejemplo: *"automatizá mi membresía de web YogaClub por 55000 el día 10 y separá 20% para Viajar"*.'
            : `Ya tenés todas tus reglas automáticas ejecutables al día en **${evalAuto.currentPeriodLabel}**.${
                evalAuto.variableWebTrackers.length > 0
                  ? ` Solo quedan **${evalAuto.variableWebTrackers.length}** cierres variables de productos digitales para registrar cuando cierres tus webs.`
                  : ''
              }`,
      };
    }
    const previewNames = evalAuto.pendingExecutableRules
      .slice(0, 4)
      .map((e) => `**${e.rule.name}** (${formatMoney(e.rule.amount, e.rule.currency)})`)
      .join(', ');
    return {
      executeAutomationAction: { mode: 'pending_due' },
      reply: `¡Listo! Ejecuté **${evalAuto.pendingExecutableRules.length}** automatización(es) pendiente(s) de **${evalAuto.currentPeriodLabel}**: ${previewNames}${
        evalAuto.pendingExecutableRules.length > 4 ? ' y más' : ''
      }. Ya quedaron registradas en tus movimientos y metas.`,
    };
  }

  // 0b-3) CHAT-DRIVEN AUTOMATION RULE CREATION ("automatizá mi membresía de web X por 55000 el día 10 y separá 20% para Viajar")
  const hasAutoCreateVerb =
    /\b(automatiz(?:a|á|ame|ar|arme)|programa(?:me|r)?\s+(?:un\s+)?(?:cobro|ingreso|gasto|ahorro|regla)|crea(?:me)?\s+(?:una\s+)?regla\s+automatica)\b/.test(
      normQ
    );
  const looksLikeAutoQuestion =
    question.includes('?') ||
    /^(como|que|cuales|cuanto|puedo|me\s+conviene|tengo|explicame|quiero\s+saber|necesito\s+saber|necesito\s+ayuda|me\s+gustaria|quiero\s+automatizar|ideas?\s+para)\b/.test(
      normQ
    );
  const looksLikeMarketingOrBrandAuto =
    /\b(instagram|dm\w*|whatsapp|mail\w*|email\w*|newsletter|manychat|zapier|make\.com|n8n|brevo|mailerlite|convertkit|flodesk|cal\.com|calendly|webhook\w*|crm|publico|audiencia|marca\s+personal|mis\s+marcas|diferentes\s+negocios|captar|nutrir|convertir|retener|reactivar|embudo|funnel|lead\w*|bienvenida|onboarding|pagina\s+web|sitio\s+web)\b/.test(
      normQ
    );
  const hasConcreteAutoRuleParams =
    /\b(?:el\s+dia|dia)\s+\d{1,2}\b|\b\d{1,2}\s*%|\b(?:por|de)\s+\$?\s*\d{3,}/i.test(normQ);

  if (
    hasAutoCreateVerb &&
    !looksLikeAutoQuestion &&
    !looksLikeMarketingOrBrandAuto &&
    hasConcreteAutoRuleParams
  ) {
    // Strip day & percentage phrases before extracting money amount
    const pctMatch = normQ.match(/(\d{1,2})\s*%/);
    const allocPctRaw = pctMatch ? Math.min(100, Math.max(0, Number(pctMatch[1]))) : 0;
    const autoDayMatch = normQ.match(/\b(?:el\s+dia|dia|los)\s+(\d{1,2})\b/);
    const dueDayParsed =
      autoDayMatch && Number(autoDayMatch[1]) >= 1 && Number(autoDayMatch[1]) <= 31
        ? Number(autoDayMatch[1])
        : 0;

    const cleanedForMoney = question
      .replace(/\b(?:el\s+d[ií]a|d[ií]a|los)\s+\d{1,2}\b/gi, ' ')
      .replace(/\d{1,2}\s*%/g, ' ');
    const money = parseMoneyMention(cleanedForMoney, input.defaultCurrency, 100);

    let streamType: AutomationStreamType = 'finanzas_personales';
    let category = 'Otros gastos';
    let kind: AutomationRuleKind = 'recurring_expense';
    let requiresInvoice = false;
    let defaultName = 'Automatización mensual';
    let defaultPlatform = 'Personal';

    if (/\bpilates\b/.test(normQ) && /\b(online|freelance|zoom|virtual|particular\w*)\b/.test(normQ)) {
      streamType = 'pilates_freelance_online';
      category = 'Profesora de Pilates';
      kind = 'recurring_income';
      requiresInvoice = true;
      defaultName = 'Pilates freelance online';
      defaultPlatform = 'Alumnas online';
    } else if (/\b(pilates|reformer|estudio)\b/.test(normQ)) {
      streamType = 'pilates_estudio';
      category = 'Profesora de Pilates';
      kind = 'recurring_income';
      requiresInvoice = true;
      defaultName = 'Clases Pilates presencial — Estudio';
      defaultPlatform = 'Estudio Pilates';
    } else if (/\b(secretaria|asistente\s+virtual|asincronic\w*)\b/.test(normQ)) {
      streamType = 'secretaria_async';
      category = 'Secretaria virtual';
      kind = 'recurring_income';
      requiresInvoice = true;
      defaultName = 'Plan asincrónico Secretaria virtual';
      defaultPlatform = 'Plan mensual clienta';
    } else if (/\b(membresia\w*|suscripcion\w*)\b/.test(normQ)) {
      streamType = 'membresias_web';
      category = 'Membresías web';
      kind = 'recurring_income';
      requiresInvoice = true;
      defaultName = 'Membresías Web';
      defaultPlatform = 'Mi Web';
    } else if (/\b(productos?\s+digital\w*|curso\w*|ebook\w*|plantilla\w*|tienda\w*)\b/.test(normQ)) {
      streamType = 'productos_digitales_web';
      category = 'Productos digitales';
      kind = money && money.amount > 0 ? 'recurring_income' : 'web_tracker';
      requiresInvoice = true;
      defaultName = 'Ventas Productos digitales';
      defaultPlatform = 'Tienda Web';
    } else {
      const expCat = matchCategory(normQ, 'expense');
      const isSavingsOnly =
        /\b(ahorr\w*|separa\w*|meta\w*|frasco\w*|fondo)\b/.test(normQ) && !expCat;
      streamType = 'finanzas_personales';
      category = expCat?.category || 'Otros gastos';
      kind = isSavingsOnly ? 'auto_allocate' : 'recurring_expense';
      requiresInvoice = false;
      defaultName = isSavingsOnly
        ? 'Ahorro automático mensual'
        : `${category} mensual automático`;
      defaultPlatform = 'Finanzas personales';
    }

    // Extract specific website domain, store, studio, or client name
    const domainMatch = question.match(
      /\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com(?:\.ar)?|net|org|io|ar|shop|store|academy|club|app))\b/i
    );
    const siteOrClientMatch = question.match(
      /\b(?:de\s+(?:la\s+|mi\s+)?(?:web|tienda|estudio|plataforma)|web|tienda|estudio|para\s+(?:clienta|estudio)?)\s+([a-záéíóúñ0-9][a-záéíóúñ0-9._-]{1,40}(?:\s+[a-záéíóúñ0-9._-]{1,25})?)/i
    );
    let platformOrClient = defaultPlatform;
    if (domainMatch && domainMatch[1]) {
      platformOrClient = domainMatch[1].toLowerCase();
    } else if (siteOrClientMatch && siteOrClientMatch[1]) {
      const candidate = siteOrClientMatch[1]
        .replace(/\b(?:por|el|d[ií]a|de|en|y|con|para|que|separa|separar|\d+.*)\b.*$/i, '')
        .trim();
      if (
        candidate.length >= 2 &&
        !/^(viajar|jubilarme|mudarme|emergencia|ahorro|pesos|dolares|euros|ars|usd|eur)$/i.test(
          candidate
        )
      ) {
        platformOrClient = candidate.charAt(0).toUpperCase() + candidate.slice(1);
      }
    }

    // Match goal if percentage or goal name is mentioned
    let allocateGoalId = '';
    let allocateGoalName = '';
    for (const g of s.activeGoals) {
      const gNorm = normalizeText(g.name);
      if (gNorm.length >= 3 && normQ.includes(gNorm)) {
        allocateGoalId = g.id;
        allocateGoalName = g.name;
        break;
      }
    }
    const allocatePct =
      kind === 'auto_allocate'
        ? 100
        : allocPctRaw > 0
        ? allocPctRaw
        : allocateGoalId
        ? 15
        : 0;
    if ((allocatePct > 0 || kind === 'auto_allocate') && !allocateGoalId && s.activeGoals.length > 0) {
      allocateGoalId = s.activeGoals[0].id;
      allocateGoalName = s.activeGoals[0].name;
    }

    const finalDueDay =
      dueDayParsed > 0
        ? dueDayParsed
        : streamType === 'productos_digitales_web' || streamType === 'membresias_web'
        ? 28
        : 10;
    const ruleAmount = money?.amount ? roundMoney(money.amount) : 0;
    const ruleCurrency: CurrencyCode = money?.currency || input.defaultCurrency;
    const finalName =
      platformOrClient !== defaultPlatform
        ? `${defaultName.split('—')[0].trim()} — ${platformOrClient}`.slice(0, 90)
        : defaultName;

    return {
      automationRuleToCreate: {
        name: finalName,
        streamType,
        platformOrClient,
        kind,
        category,
        amount: ruleAmount,
        currency: ruleCurrency,
        cadence: 'monthly',
        dueDay: finalDueDay,
        allocateGoalId,
        allocateGoalName,
        allocatePct,
        requiresInvoice,
        enabled: true,
        notes: 'Automatización creada con Clara',
      },
      reply: `¡Hecho! Creé la automatización **${finalName}** (${getStreamLabel(streamType)}${
        platformOrClient ? ` · ${platformOrClient}` : ''
      }) para el **día ${finalDueDay}** de cada mes${
        ruleAmount > 0 ? ` por **${formatMoney(ruleAmount, ruleCurrency)}**` : ' (cierre variable mensual)'
      }${
        allocatePct > 0 && allocateGoalName
          ? ` con separación automática del **${allocatePct}%** hacia tu meta **${allocateGoalName}**`
          : ''
      }.`,
    };
  }

  // 0b-4) CHAT-DRIVEN DIRECT DATA UPDATES (tarifas, metas/frascos, presupuestos, borrar movimiento, moneda)
  const isUpdateOrCreateQuestion =
    question.includes('?') ||
    /^(cuanto|que |cual|donde|cuando|como|por que|me conviene|puedo|deberia)\b/.test(normQ);

  if (!isUpdateOrCreateQuestion) {
    // 0b-4a) Update service hourly rates ("actualizá mi hora de pilates presencial a 18000")
    const hasRateUpdateVerb =
      /\b(actualiza(?:me|r)?|cambia(?:me|r)?|pone(?:me|r)?|subi(?:me|r)?|deja(?:me|r)?|ajusta(?:me|r)?|fija(?:me|r)?|cobra(?:ndo)?)\b/.test(
        normQ
      );
    const mentionsServiceRateTarget =
      /\b(pilates\s+(?:presencial|estudio|online|virtual)|coaching(?:\s+online)?|valor\s+(?:de\s+)?hora|tarifa\s+de\s+(?:pilates|coaching))\b/.test(
        normQ
      );
    if (hasRateUpdateVerb && mentionsServiceRateTarget) {
      const money = parseMoneyMention(question, input.defaultCurrency, 100);
      if (money && money.amount > 0) {
        const isCoaching = /\bcoaching\b/.test(normQ);
        const isOnlinePilates = /\bpilates\b/.test(normQ) && /\b(online|virtual|zoom)\b/.test(normQ);
        const isPresencialPilates =
          /\bpilates\b/.test(normQ) && (/\b(presencial|estudio)\b/.test(normQ) || !isOnlinePilates);

        const rateAction: ClaraDataAction = {
          actionType: 'update_service_rates',
          summaryLabel: isCoaching
            ? 'Tarifa Coaching actualizada'
            : isOnlinePilates
            ? 'Tarifa Pilates online actualizada'
            : 'Tarifa Pilates presencial actualizada',
        };
        let label = 'Pilates presencial';
        if (isCoaching) {
          rateAction.coachingOnlineAmount = money.amount;
          rateAction.coachingOnlineCurrency = money.currency;
          label = 'Coaching online';
        } else if (isOnlinePilates && !isPresencialPilates) {
          rateAction.pilatesOnlineAmount = money.amount;
          rateAction.pilatesOnlineCurrency = money.currency;
          label = 'Pilates online';
        } else {
          rateAction.pilatesPresencialAmount = money.amount;
          rateAction.pilatesPresencialCurrency = money.currency;
          label = 'Pilates presencial';
        }
        return {
          actionsToExecute: [rateAction],
          reply: `¡Listo! Ya actualicé tu tarifa de **${label}** a **${formatMoney(
            money.amount,
            money.currency
          )}** en tu perfil para los próximos cálculos y recomendaciones.`,
        };
      }
    }

    // 0b-4b) Delete last or matching transaction ("borrá el último gasto", "eliminá el gasto de café")
    if (
      /\b(borra(?:me|r)?|elimina(?:me|r)?|saca(?:me|r)?|anula(?:me|r)?)\b/.test(normQ) &&
      /\b(gasto|egreso|ingreso|movimiento|cobro|pago|compra)\b/.test(normQ)
    ) {
      const wantsExpense = /\b(gasto|egreso|compra|pago)\b/.test(normQ);
      const wantsIncome = /\b(ingreso|cobro)\b/.test(normQ);
      const ordered = [...input.transactions]
        .filter((t) => (wantsExpense && !wantsIncome ? t.type === 'expense' : wantsIncome && !wantsExpense ? t.type === 'income' : true))
        .sort((a, b) => b.date.localeCompare(a.date));

      const specificMatch = question.match(/\b(?:de|del|que\s+dice|llamado)\s+([a-záéíóúñ0-9\s]{2,40})/i);
      const keyword = specificMatch?.[1] ? normalizeText(specificMatch[1]).replace(/\b(hoy|ayer|mes)\b/g, '').trim() : '';
      const targetTx =
        (keyword.length >= 2
          ? ordered.find((t) => normalizeText(`${t.description} ${t.category}`).includes(keyword))
          : undefined) || (/ultimo|ultima|reciente/.test(normQ) ? ordered[0] : undefined);

      if (targetTx) {
        return {
          actionsToExecute: [
            {
              actionType: 'delete_transaction',
              targetId: targetTx.id,
              targetName: targetTx.description,
              summaryLabel: `Eliminado: ${targetTx.description}`,
            },
          ],
          reply: `Listo, eliminé el movimiento **${targetTx.description}** (**${formatMoney(
            targetTx.amount,
            targetTx.currency
          )}** del ${targetTx.date}).`,
        };
      }
    }

    // 0b-4c) Contribute to, update, or create a goal / Mercado Pago jar
    const mentionsGoalWord = /\b(meta|frasco|frasquito|ahorro|alcancia|mercado\s+pago)\b/.test(normQ);
    if (mentionsGoalWord) {
      const matchedGoal = s.activeGoals.find((g) => {
        const gNorm = normalizeText(g.name);
        return gNorm.length >= 3 && normQ.includes(gNorm);
      });
      const money = parseMoneyMention(question, input.defaultCurrency, 100);

      if (
        matchedGoal &&
        money &&
        /\b(aporta(?:me|r)?|separa(?:me|r)?|pone(?:me|r)?|suma(?:me|r)?|mete(?:me|r)?|agrega(?:me|r)?)\b/.test(
          normQ
        )
      ) {
        return {
          actionsToExecute: [
            {
              actionType: 'contribute_goal',
              targetId: matchedGoal.id,
              targetName: matchedGoal.name,
              amount: money.amount,
              currency: matchedGoal.currency,
              date: formatYmd(s.now),
              summaryLabel: `Aporte a ${matchedGoal.name}`,
            },
          ],
          reply: `¡Genial! Ya sumé **${formatMoney(
            money.amount,
            matchedGoal.currency
          )}** a tu ${parseGoalMeta(matchedGoal.description).isMercadoPago ? 'frasco' : 'meta'} **${
            matchedGoal.name
          }**.`,
        };
      }

      if (
        matchedGoal &&
        money &&
        /\b(actualiza(?:me|r)?|cambia(?:me|r)?|subi(?:me|r)?|baja(?:me|r)?|edita(?:me|r)?|pone(?:me|r)?)\b/.test(
          normQ
        )
      ) {
        const updatesSaved = /\b(llevo|tengo|acumulado|saldo|ahora\s+tiene)\b/.test(normQ);
        return {
          actionsToExecute: [
            {
              actionType: 'update_goal',
              targetId: matchedGoal.id,
              targetName: matchedGoal.name,
              ...(updatesSaved ? { savedAmount: money.amount } : { targetAmount: money.amount }),
              summaryLabel: `Meta actualizada: ${matchedGoal.name}`,
            },
          ],
          reply: `¡Listo! Actualicé ${updatesSaved ? 'lo ahorrado en' : 'el objetivo de'} **${
            matchedGoal.name
          }** a **${formatMoney(money.amount, matchedGoal.currency)}**.`,
        };
      }

      if (
        !matchedGoal &&
        money &&
        /\b(crea(?:me|r)?|agrega(?:me|r)?|arma(?:me|r)?|abrite|abrime)\b/.test(normQ)
      ) {
        const nameMatch = question.match(
          /\b(?:meta|frasco|frasquito|ahorro)\s+(?:de\s+|para\s+|llamad[oa]\s+)?([A-ZÁÉÍÓÚÑa-záéíóúñ0-9\s]{2,40}?)(?:\s+(?:de|por|con|a|en|objetivo|\d)|$)/i
        );
        const cleanName = nameMatch?.[1]
          ? nameMatch[1].replace(/\b(mercado\s+pago|libre|sin\s+tope)\b/gi, '').trim()
          : '';
        if (cleanName.length >= 2) {
          const finalName = capitalizeFirst(cleanName);
          const isMP = /\bmercado\s*pago\b|\bfrasco\b|\bfrasquito\b/.test(normQ);
          return {
            actionsToExecute: [
              {
                actionType: 'create_goal',
                name: finalName,
                targetAmount: money.amount,
                savedAmount: 0,
                currency: money.currency,
                isMercadoPago: isMP,
                summaryLabel: `Meta creada: ${finalName}`,
              },
            ],
            reply: `¡Listo! Creé tu ${isMP ? 'frasco' : 'meta'} **${finalName}** con objetivo de **${formatMoney(
              money.amount,
              money.currency
            )}**.`,
          };
        }
      }
    }

    // 0b-4d) Create or update budget ("poné un presupuesto de Supermercado de 180000")
    if (
      /\b(crea(?:me|r)?|actualiza(?:me|r)?|cambia(?:me|r)?|pone(?:me|r)?|fija(?:me|r)?|subi(?:me|r)?)\b/.test(
        normQ
      ) &&
      /\bpresupuesto\b/.test(normQ)
    ) {
      const money = parseMoneyMention(question, input.defaultCurrency, 100);
      if (money && money.amount > 0) {
        const catMatch = matchCategory(normQ, 'expense');
        const isGeneral = /\bgeneral\b/.test(normQ) || !catMatch;
        const targetCat = isGeneral ? 'General' : catMatch.category;
        const existingBudget = input.budgets.find(
          (b) =>
            b.period === input.selectedPeriod &&
            (isGeneral ? b.scope === 'general' : normalizeText(b.category) === normalizeText(targetCat))
        );
        if (existingBudget) {
          return {
            actionsToExecute: [
              {
                actionType: 'update_budget',
                targetId: existingBudget.id,
                targetName: existingBudget.name,
                limitAmount: money.amount,
                currency: money.currency,
                summaryLabel: `Presupuesto actualizado: ${existingBudget.name}`,
              },
            ],
            reply: `¡Listo! Actualicé el presupuesto **${existingBudget.name}** de ${getMonthLabelEs(
              input.selectedPeriod
            )} a **${formatMoney(money.amount, money.currency)}**.`,
          };
        }
        return {
          actionsToExecute: [
            {
              actionType: 'create_budget',
              name: isGeneral ? 'Presupuesto general' : targetCat,
              scope: isGeneral ? 'general' : 'category',
              category: targetCat,
              limitAmount: money.amount,
              currency: money.currency,
              period: input.selectedPeriod,
              summaryLabel: `Presupuesto creado: ${isGeneral ? 'General' : targetCat}`,
            },
          ],
          reply: `¡Listo! Creé el presupuesto de **${
            isGeneral ? 'Presupuesto general' : targetCat
          }** para ${getMonthLabelEs(input.selectedPeriod)} con tope de **${formatMoney(
            money.amount,
            money.currency
          )}**.`,
        };
      }
    }

    // 0b-4e) Default currency setting change
    if (
      /\b(cambia(?:me|r)?|pone(?:me|r)?|usa(?:r)?)\b/.test(normQ) &&
      /\bmoneda\s+(?:principal|por\s+defecto|predeterminada)\b/.test(normQ)
    ) {
      const nextCur: CurrencyCode | null = /\b(usd|dolar(?:es)?)\b/.test(normQ)
        ? 'USD'
        : /\b(eur|euro(?:s)?)\b/.test(normQ)
        ? 'EUR'
        : /\b(ars|peso(?:s)?)\b/.test(normQ)
        ? 'ARS'
        : null;
      if (nextCur) {
        return {
          actionsToExecute: [
            {
              actionType: 'update_settings',
              defaultCurrency: nextCur,
              summaryLabel: `Moneda principal: ${nextCur}`,
            },
          ],
          reply: `¡Listo! Cambié tu moneda principal predeterminada a **${nextCur}**.`,
        };
      }
    }
    // 0b-4f) Delete goal / frasquito, budget, service plan, or reminder offline
    if (/\b(borr(?:a|ame|ar)?|elimin(?:a|ame|ar)?|sac(?:a|ame|ar)?|quit(?:a|ame|ar)?)\b/.test(normQ)) {
      if (/\b(meta|frasco|frasquito)\b/.test(normQ)) {
        const matchedGoal = input.goals.find((g) => {
          const gn = normalizeText(g.name);
          return gn.length >= 2 && normQ.includes(gn);
        });
        if (matchedGoal) {
          return {
            actionsToExecute: [
              {
                actionType: 'delete_goal',
                targetId: matchedGoal.id,
                targetName: matchedGoal.name,
                summaryLabel: `Meta eliminada: ${matchedGoal.name}`,
              },
            ],
            reply: `¡Listo! Eliminé **${matchedGoal.name}**.`,
          };
        }
      }

      if (/\bpresupuesto\b/.test(normQ)) {
        const matchedBudget = input.budgets.find((b) => {
          const bn = normalizeText(b.name);
          const bc = normalizeText(b.category);
          return (bn.length >= 2 && normQ.includes(bn)) || (bc.length >= 2 && normQ.includes(bc));
        });
        if (matchedBudget) {
          return {
            actionsToExecute: [
              {
                actionType: 'delete_budget',
                targetId: matchedBudget.id,
                targetName: matchedBudget.name,
                summaryLabel: `Presupuesto eliminado: ${matchedBudget.name}`,
              },
            ],
            reply: `¡Listo! Eliminé el presupuesto **${matchedBudget.name}**.`,
          };
        }
      }

      if (/\bplan\b/.test(normQ)) {
        const matchedPlan = (input.servicePlans || []).find((p) => {
          const pn = normalizeText(p.name);
          return pn.length >= 2 && normQ.includes(pn);
        });
        if (matchedPlan) {
          return {
            actionsToExecute: [
              {
                actionType: 'delete_service_plan',
                targetId: matchedPlan.id,
                targetName: matchedPlan.name,
                summaryLabel: `Plan eliminado: ${matchedPlan.name}`,
              },
            ],
            reply: `¡Listo! Eliminé el plan **${matchedPlan.name}**.`,
          };
        }
      }

      if (/\brecordatorio\b/.test(normQ)) {
        const matchedReminder = (input.paymentReminders || []).find((r) => {
          const rn = normalizeText(r.name);
          return rn.length >= 2 && normQ.includes(rn);
        });
        if (matchedReminder) {
          return {
            actionsToExecute: [
              {
                actionType: 'delete_reminder',
                targetId: matchedReminder.id,
                targetName: matchedReminder.name,
                summaryLabel: `Recordatorio eliminado: ${matchedReminder.name}`,
              },
            ],
            reply: `¡Listo! Eliminé el recordatorio **${matchedReminder.name}**.`,
          };
        }
      }
    }
    // 0b-4g) Mark invoices as pending collection or collected (keeping invoices intact)
    if (
      /\b(factur\w*|ningun[ao]\s+de\s+las\s+dos)\b/.test(normQ) &&
      /\b(no\s+(?:la|las|lo|los)?\s*cobr\w*|sin\s+cobrar|pendiente\w*\s+de\s+cobro|todavia\s+no\s+cobr\w*|ya\s+(?:la|las|lo|los)?\s*cobr\w*|cobre\s+la|cobre\s+las)\b/.test(
        normQ
      )
    ) {
      const markUncollected = /\b(no\s+(?:la|las|lo|los)?\s*cobr\w*|sin\s+cobrar|pendiente\w*|todavia\s+no)\b/.test(
        normQ
      );
      const matchedInv = (input.invoices || []).find((inv) => {
        const numN = normalizeText(inv.invoiceNumber);
        const cliN = normalizeText(inv.studioOrClient);
        return (
          (numN.length >= 2 && normQ.includes(numN)) ||
          (cliN.length >= 3 && normQ.includes(cliN))
        );
      });
      if (input.invoices && input.invoices.length > 0) {
        if (matchedInv) {
          return {
            actionsToExecute: [
              {
                actionType: 'set_invoice_collection_status',
                targetId: matchedInv.id,
                targetName: matchedInv.studioOrClient || matchedInv.invoiceNumber || matchedInv.activity,
                collected: !markUncollected,
                summaryLabel: markUncollected
                  ? `Pendiente (factura intacta): ${matchedInv.voucherType}`
                  : `Marcada cobrada: ${matchedInv.voucherType}`,
              },
            ],
            reply: markUncollected
              ? `¡Listo! Marqué la factura **${matchedInv.voucherType}${
                  matchedInv.invoiceNumber ? ` N° ${matchedInv.invoiceNumber}` : ''
                }** como **pendiente de cobro** (la saqué del disponible, pero la factura quedó intacta).`
              : `¡Listo! Marqué la factura **${matchedInv.voucherType}${
                  matchedInv.invoiceNumber ? ` N° ${matchedInv.invoiceNumber}` : ''
                }** como **cobrada** y sumé el ingreso.`,
          };
        }
        return {
          actionsToExecute: [
            {
              actionType: 'set_invoice_collection_status',
              collected: !markUncollected,
              summaryLabel: markUncollected
                ? 'Facturas pendientes (intactas)'
                : 'Facturas marcadas cobradas',
            },
          ],
          reply: markUncollected
            ? '¡Listo! Dejé tus facturas **intactas** y quité sus ingresos del dinero disponible porque todavía están **pendientes de cobro**. Cuando las cobres, marcalas como cobradas o avisame.'
            : '¡Listo! Marqué tus facturas como **cobradas** y registré los ingresos en tus movimientos.',
        };
      }
    }
  }

  // 0c) CHAT-DRIVEN TRANSACTION CREATION ("anotame un gasto / ingreso ...")
  const txCmd = tryParseTransactionCommand(
    question,
    input.history,
    input.defaultCurrency,
    s.now
  );
  if (txCmd.kind === 'need_info') {
    return { reply: txCmd.reply };
  }
  if (txCmd.kind === 'create') {
    const p = txCmd.payload;
    const fxInline =
      p.currency === 'ARS' && ratesData
        ? ` (${formatMoney(convertAmount(p.amount, 'ARS', 'USD', ratesData) || 0, 'USD')} oficial / ${formatMoney(convertAmount(p.amount, 'ARS', 'EUR', ratesData) || 0, 'EUR')})`
        : '';

    const typeWord = p.type === 'income' ? 'ingreso' : 'egreso';
    const whenText = formatDateLabelEs(p.date, s.now).toLowerCase();

    return {
      transactionToCreate: p,
      reply: pickNatural(
        [
          `Listo, anoté tu ${typeWord} de **${formatMoney(p.amount, p.currency)}**${fxInline} en **${p.category}** (${p.description}, ${whenText}).`,
          `Ya quedó guardado ese ${typeWord} de **${formatMoney(p.amount, p.currency)}**${fxInline} en **${p.category}** (${p.description}, ${whenText}).`,
        ],
        input.history
      ),
    };
  }

  // 0d) EXPLICIT MEMORY CAPTURE ("acordate que...", "tené en cuenta que...", "mis webs son...")
  const offlineMem = tryExtractOfflineMemoryNote(question);
  if (offlineMem) {
    return {
      memoriesToUpsert: [offlineMem],
      reply: `¡Anotado! Voy a recordar esto para nuestras próximas charlas (**${offlineMem.topic}**): ${offlineMem.content}.`,
    };
  }

  // 0e) EXPLICIT MEMORY RECALL ("¿qué te conté de...?", "¿te acordás...?", "¿qué sabés de mí?")
  const memoryRecallReply = tryAnswerFromSavedMemories(question, input.memories, true);
  if (memoryRecallReply) {
    return { reply: memoryRecallReply };
  }

  const topic = detectTopic(question, input.history);
  const monthIncomeTxt = formatMoney(s.refIncomeArs, 'ARS');
  const monthExpTxt = formatMoney(s.refExpenseArs, 'ARS');
  const hasAnyData =
    input.transactions.length > 0 || s.activeGoals.length > 0 || input.invoices.length > 0;

  // 1) SALUDOS, CHARLA AMABLE Y DESPEDIDAS — CÁLIDOS, HUMANOS Y VARIADOS
  if (topic === 'small_talk') {
    if (/\b(feliz\s+navidad|nochebuena)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡Muy feliz Navidad! Ojalá disfrutes un momento hermoso, tranquilo y rodeada de cariño. Acá estoy si necesitás algo.`,
            `¡Feliz Navidad para vos y los tuyos! Que tengas una noche linda, relajada y llena de buena energía.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(feliz\s+ano|felices\s+fiestas|fin\s+de\s+ano)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡Feliz Año y muy felices fiestas! Brindo por que este año que arranca te encuentre tranquila, contenta y cumpliendo todo lo que soñás.`,
            `¡Muy felices fiestas! Que disfrutes un cierre hermoso y arranques el año con paz y lindas noticias.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(sos\s+un\s+sol|sos\s+una\s+genia|te\s+quiero|gracias\s+por\s+estar)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡Ay, qué linda! Muchas gracias, sabés que siempre estoy acá para acompañarte.`,
            `¡Gracias a vos por la confianza! Me alegra un montón poder darte una mano.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(gracias|mil gracias|muchas gracias)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡De nada, un placer! Cuando necesites algo o simplemente quieras charlar, escribime.`,
            `¡Por nada! Me alegra haberte ayudado. Cualquier otra cosa, acá estoy.`,
            `¡De nada! Que sigas teniendo un día re lindo.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(genial|perfecto|joya|dale|ok|okey|listo)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡Bárbaro! Cualquier cosa que necesites, avisame.`,
            `¡Buenísimo! Quedo acá si surge otra cosa.`,
            `¡De una! Me encanta que vayamos ordenadas así.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(chau|nos vemos|hasta luego|hasta pronto|beso|besos|abrazos?)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡Un beso grande! Que tengas un día hermoso, acá estoy cuando vuelvas.`,
            `¡Chau! Descansá y disfrutá tu día. Cualquier cosa me escribís.`,
            `¡Nos vemos pronto! Te mando un abrazo y lindo resto del día.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(yo\s+bien|bien\s+y\s+vos|bien\s+gracias|bien\s+por\s+suerte|muy\s+bien|excelente\s+y\s+vos)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡Qué alegría leerte así! Por acá todo tranquilo y con ganas de acompañarte. ¿Cómo viene tu día hoy?`,
            `¡Me alegro mucho! Yo muy bien por acá. Contame, ¿tenés algo lindo en mente para hoy o te doy una mano con algo?`,
          ],
          input.history
        ),
      };
    }
    if (/\b(hola+|holi+|holis|buenas)\b/.test(normQ) && /\b(como\s+estas|como\s+andas|como\s+va|que\s+tal|todo\s+bien|que\s+contas)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡Hola! Qué lindo saludarte. Yo estoy muy bien por acá, contenta de charlar con vos. ¿Vos cómo estás hoy?`,
            `¡Hola! Todo muy bien por acá, gracias por preguntar. ¿Cómo venís con tu día?`,
            `¡Buenas! Muy bien, lista para escucharte. ¿Cómo andás vos?`,
          ],
          input.history
        ),
      };
    }
    if (/\b(buen dia|buenos dias)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡Muy buen día! Qué lindo arrancar a charlar con vos. ¿Cómo amaneciste hoy?`,
            `¡Buen día! Yo muy bien por acá. ¿Cómo estás y qué planes tenés para hoy?`,
            `¡Buen día! Ojalá venga siendo una linda mañana. ¿Cómo venís?`,
          ],
          input.history
        ),
      };
    }
    if (/\b(buenas tardes)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡Buenas tardes! Todo re bien por acá. ¿Cómo viene tu tarde?`,
            `¡Hola, buenas tardes! Qué gusto saludarte. ¿Cómo estás hoy?`,
          ],
          input.history
        ),
      };
    }
    if (/\b(buenas noches)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡Buenas noches! Ojalá hayas tenido un día lindo. ¿Cómo estás?`,
            `¡Buenas noches! ¿Todo tranquilo por ahí? Si querés cerrar algún pendiente o simplemente charlar, acá estoy.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(como\s+estas|como\s+andas|como\s+va|que\s+tal|todo\s+bien|que\s+contas|que\s+haces)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `¡Muy bien por acá, gracias por preguntar! Con mucha energía y lista para acompañarte. ¿Vos cómo estás hoy?`,
            `¡Todo muy bien! Qué amable que me preguntes. ¿Cómo venís con tu semana?`,
            `¡Super bien por acá! Contame, ¿vos cómo andás?`,
          ],
          input.history
        ),
      };
    }
    return {
      reply: pickNatural(
        [
          `¡Hola! Qué lindo leerte. ¿Cómo estás hoy?`,
          `¡Hola! ¿Todo bien? Contame cómo viene tu día o en qué te puedo acompañar.`,
          `¡Holis! Acá estoy, ¿cómo andás?`,
        ],
        input.history
      ),
    };
  }

  const zeroDataOkTopics: IntentTopic[] = [
    'automation_advisor',
    'calendar_events',
    'payment_reminders',
    'educational_concept',
    'life_coach',
    'digital_marketing',
    'digital_memberships',
    'web_online_business',
    'brand_automations',
    'womens_fitness_nutrition',
    'time_organization',
    'business_coach',
    'monotributo',
    'rates_currency',
    'comercio_comparison',
    'cost_of_living',
    'retirement',
    'hourly_rate',
    'human_open',
  ];

  if (!hasAnyData && !zeroDataOkTopics.includes(topic)) {
    return {
      reply: `Todavía no tenés movimientos cargados en ${s.currentStats.label}.`,
    };
  }

  // 1-auto) AUTOMATIZACIÓN DE FINANZAS PERSONALES, PILATES, SECRETARIA, MEMBRESÍAS Y PRODUCTOS DIGITALES
  if (topic === 'automation_advisor') {
    const evalAuto = evaluateAutomations({
      rules: input.automationRules || [],
      servicePlans: input.servicePlans || [],
      transactions: input.transactions,
      invoices: input.invoices,
      goals: input.goals,
      ratesData,
      benchmarksData: bm,
      targetPeriod: input.selectedPeriod,
      now: s.now,
    });

    if (evalAuto.enabledCount === 0) {
      const planTip =
        evalAuto.unlinkedSecretariaPlans.length > 0
          ? ` Además detecté **${evalAuto.unlinkedSecretariaPlans.length} plan(es) de Secretaria virtual** (${evalAuto.unlinkedSecretariaPlans
              .map((p) => p.name)
              .slice(0, 3)
              .join(', ')}) listos para automatizar con un toque.`
          : '';
      return {
        reply: `Todavía no activaste reglas en tu **Centro de Automatización**. Podés separar automáticamente tus 6 pilares sin mezclar cajas: **Finanzas personales** (gastos fijos + % a frascos), **Pilates estudio**, **Pilates online**, **Planes asincrónicos de Secretaria**, **Membresías de cada web** y **Productos digitales de cada tienda**.${planTip} Tocá **Automatizar** o pedímelo por acá (ej. *"automatizá mi membresía de web YogaClub por 55000 el día 10 y separá 20% para Viajar"*).`,
      };
    }

    const parts: string[] = [];
    parts.push(
      `En **${evalAuto.currentPeriodLabel}** tenés **${evalAuto.enabledCount}** automatización(es) activa(s): **${evalAuto.appliedRules.length}** ya aplicada(s) y **${evalAuto.pendingExecutableRules.length}** pendiente(s) de cobro o ahorro fijo.`
    );

    if (evalAuto.webAndStudioBreakdown.length > 0) {
      const topSites = evalAuto.webAndStudioBreakdown
        .slice(0, 5)
        .map(
          (w) =>
            `**${w.platformOrClient}** (${w.streamLabel}: ${formatMoney(
              w.actualThisMonth > 0 ? w.actualThisMonth : w.projectedMonthly,
              w.currency
            )}${w.actualThisMonth > 0 ? ' real' : ' proyectado'})`
        )
        .join(', ');
      parts.push(`Por web y modalidad: ${topSites}.`);
    }

    if (evalAuto.projectedGoalAllocations.length > 0) {
      const allocTxt = evalAuto.projectedGoalAllocations
        .map((g) => `**${formatMoney(g.amount, g.currency)}** a **${g.goalName}**`)
        .join(' y ');
      parts.push(`Tus reglas separan automáticamente ${allocTxt} este mes.`);
    }

    if (evalAuto.unlinkedSecretariaPlans.length > 0) {
      parts.push(
        `Tenés **${evalAuto.unlinkedSecretariaPlans.length}** plan(es) de **Secretaria virtual** (${evalAuto.unlinkedSecretariaPlans
          .map((p) => p.name)
          .slice(0, 3)
          .join(', ')}) sin regla automática todavía.`
      );
    }

    if (evalAuto.monotributoProjectionWarning && evalAuto.monotributoCatACapArs) {
      parts.push(
        `Ojo Monotributo: con tus ingresos proyectados llegarías a **${formatMoney(
          evalAuto.projectedAnnualArs,
          'ARS'
        )}/año**, cerca o arriba del tope Categoría A (**${formatMoney(
          evalAuto.monotributoCatACapArs,
          'ARS'
        )}**).`
      );
    }

    if (evalAuto.pendingExecutableRules.length > 0) {
      parts.push(
        `Si querés aplicar ahora las pendientes, decime *"ejecutá las automatizaciones pendientes"* o tocalo directo en el panel **Automatizar**.`
      );
    }

    return { reply: parts.join(' ') };
  }

  // 1a) GOOGLE CALENDAR: CUMPLEAÑOS Y EVENTOS CON 1 SEMANA DE ANTICIPACIÓN
  if (topic === 'calendar_events') {
    const calEval = evaluateUpcomingCalendarEvents({
      events: input.calendarEvents || [],
      syncedAt: input.calendarSyncedAt || null,
      connectedInSession: Boolean(input.calendarConnected),
      now: s.now,
    });

    if (calEval.upcomingEvents.length === 0) {
      if (!calEval.connectedInSession) {
        return {
          reply:
            'Todavía no veo eventos sincronizados de tu Google Calendar en esta sesión. Tocá **Conectar Google Calendar** acá arriba o en **Ajustes → Pagos** así puedo revisar tus cumpleaños y eventos una semana antes para ayudarte a preparar regalos o gastos.',
        };
      }
      return {
        reply:
          'Revisé tu Google Calendar y no encontré cumpleaños ni eventos en los próximos 35 días. Si cargás alguno nuevo allá, actualizalo con un toque y te aviso una semana antes.',
      };
    }

    const soon = calEval.anticipationEvents;
    const later = calEval.upcomingEvents.filter((e) => !e.inAnticipationWindow).slice(0, 3);
    const balanceHint =
      s.currentStats.availableAfterContribArs > 0
        ? ` Tu disponible actual del mes es **${formatMoney(
            s.currentStats.availableAfterContribArs,
            'ARS'
          )}** por si querés separar algo para regalo o salidas.`
        : '';

    if (soon.length > 0) {
      const lines = soon.slice(0, 5).map(
        (ev) => `• **${ev.anticipateHeadline}** — ${ev.proactiveQuestion}`
      );
      const laterNote =
        later.length > 0
          ? `\n\nMás adelante también tenés: ${later
              .map((l) => `**${l.title}** (${l.dateLabelEs})`)
              .join(', ')}.`
          : '';
      return {
        reply: `Esto se viene en tu **Google Calendar** dentro de los próximos 7 días:\n${lines.join(
          '\n'
        )}${laterNote}${balanceHint}`,
      };
    }

    const nextLines = later.map((ev) => `• **${ev.title}** (${ev.dateLabelEs}, en ${ev.daysUntil} días)`);
    return {
      reply: `En los próximos 7 días no tenés eventos cargados en Google Calendar. Lo próximo que aparece es:\n${nextLines.join(
        '\n'
      )}\nApenas falte una semana para cualquiera de ellos te aviso acá para ver si querés comprar algo o prepararte.`,
    };
  }

  // 1b) RECORDATORIOS DE PAGOS FIJOS Y ORGANIZACIÓN DE FACTURAS EMITIDAS
  if (topic === 'payment_reminders') {
    const evalRem = evaluatePaymentReminders({
      reminders: input.paymentReminders || [],
      transactions: input.transactions,
      invoices: input.invoices,
      now: s.now,
    });

    const asksInvoiceOrganize =
      /\b(organiz\w*\s+(?:las\s+|mis\s+)?facturas|orden\w*\s+(?:las\s+|mis\s+)?facturas|que\s+facturas\s+(?:emiti|tengo|cargue|me\s+faltan)|hay\s+factura|tengo\s+factura\w*)\b/.test(
        normQ
      );

    if (asksInvoiceOrganize) {
      const monthInvs = s.monthInvoices;
      const catA = monoScales.A;
      const capUsedPct = roundMoney((s.last12BilledArs / catA.annualCapArs) * 100);
      const capRemainingArs = Math.max(0, roundMoney(catA.annualCapArs - s.last12BilledArs));

      if (monthInvs.length === 0) {
        const unbilledText =
          evalRem.unbilledIncomeStreams.length > 0
            ? ` Veo que este mes cargaste ingresos en **${evalRem.unbilledIncomeStreams
                .map((u) => u.category)
                .join(' y ')}** sin factura asociada todavía.`
            : '';
        return {
          reply: `En **${s.currentStats.label}** todavía no hay facturas cargadas.${unbilledText} En los últimos 12 meses acumulás **${formatMoney(
            s.last12BilledArs,
            'ARS'
          )}** (${capUsedPct}% del tope de Categoría A; quedan **${formatMoney(
            capRemainingArs,
            'ARS'
          )}** de margen).`,
        };
      }

      const byAct = new Map<string, { count: number; totalArs: number; clients: Set<string> }>();
      for (const inv of monthInvs) {
        const entry = byAct.get(inv.activity) || { count: 0, totalArs: 0, clients: new Set<string>() };
        entry.count += 1;
        entry.totalArs = roundMoney(entry.totalArs + toArs(inv.amount, inv.currency, ratesData));
        if (inv.studioOrClient) entry.clients.add(inv.studioOrClient);
        byAct.set(inv.activity, entry);
      }

      const detailLines = Array.from(byAct.entries())
        .map(([act, info]) => {
          const clients = info.clients.size > 0 ? ` (${Array.from(info.clients).slice(0, 3).join(', ')})` : '';
          return `**${act}**: ${info.count} factura${info.count === 1 ? '' : 's'} por **${formatMoney(
            info.totalArs,
            'ARS'
          )}**${clients}`;
        })
        .join('; ');

      const unbilledNotice =
        evalRem.unbilledIncomeStreams.length > 0
          ? ` Falta facturar ingresos en **${evalRem.unbilledIncomeStreams
              .map((u) => u.category)
              .join(' y ')}**.`
          : '';

      return {
        reply: `Tenés **${monthInvs.length} facturas en ${s.currentStats.label}** por **${formatMoney(
          s.monthBilledArs,
          'ARS'
        )}**: ${detailLines}.${unbilledNotice} En 12 meses llevás **${formatMoney(
          s.last12BilledArs,
          'ARS'
        )}** (${capUsedPct}% de Cat. A).`,
      };
    }

    const lines = evalRem.items.map((item) => `• ${item.shortAlertText}`);

    return {
      reply: `Pagos y vencimientos de **${evalRem.currentPeriodLabel}** (día ${evalRem.todayDay}):\n${lines.join(
        '\n'
      )}`,
    };
  }

  // 2) SUELDO EMPLEADOS DE COMERCIO (PART-TIME / FULL-TIME / COMPARATIVA / CUESTIONAMIENTOS)
  if (topic === 'comercio_comparison') {
    const fullArs = bm.comercio.fullTimeGrossArs;
    const partArs = bm.comercio.partTimeGrossArs;
    const comHourArs = roundMoney(fullArs / 160);

    if (/\b(por\s+hora|la\s+hora|valor\s+hora)\b/.test(normQ)) {
      return {
        reply: `Si dividís el sueldo full-time de Comercio (**${formatMoney(
          fullArs,
          'ARS'
        )}**) en unas 160 horas reales al mes, te da cerca de ${formatArsWithFx(
          comHourArs,
          ratesData
        )} la hora brutos.`,
      };
    }

    if (asksWhy && lastTopic === 'comercio_comparison') {
      return {
        reply: `Es el básico vigente de **${bm.comercio.agreement}** para **${bm.comercio.category}** (${bm.comercio.periodLabel}): incluye el sueldo base más las sumas fijas del acuerdo, y el part-time se liquida al 50% por media jornada.`,
      };
    }

    const wantsCompare = /\b(compar\w*|mio|mia|conmigo|respecto|frente|arriba|abajo|cuanto gano|conviene)\b/.test(
      normQ
    );
    const onlyPart = /\b(part\s*time|medio\s*tiempo)\b/.test(normQ) && !/\b(full\s*time|jornada\s*completa)\b/.test(normQ);
    const onlyFull = /\b(full\s*time|jornada\s*completa)\b/.test(normQ) && !/\b(part\s*time|medio\s*tiempo)\b/.test(normQ);

    const salarySentence = onlyPart
      ? `Hoy un empleado de Comercio (${bm.comercio.category}) gana ${formatArsWithFx(partArs, ratesData)} part-time por mes.`
      : onlyFull
      ? `Hoy un empleado de Comercio (${bm.comercio.category}) gana ${formatArsWithFx(fullArs, ratesData)} full-time por mes.`
      : pickNatural(
          [
            `Hoy en Comercio (${bm.comercio.category}) están en ${formatArsWithFx(partArs, ratesData)} part-time y ${formatArsWithFx(fullArs, ratesData)} full-time por mes.`,
            `La escala actual de Comercio (${bm.comercio.category}) paga ${formatArsWithFx(partArs, ratesData)} por media jornada y ${formatArsWithFx(fullArs, ratesData)} por jornada completa.`,
          ],
          input.history
        );

    if (!wantsCompare) {
      return { reply: salarySentence };
    }

    if (s.refIncomeArs <= 0) {
      return {
        reply: `${salarySentence} Todavía no tenés ingresos cargados este mes para compararlo.`,
      };
    }

    const diffPartPct = Math.round(((s.refIncomeArs - partArs) / partArs) * 100);
    const diffFullPct = Math.round(((s.refIncomeArs - fullArs) / fullArs) * 100);
    const partTxt =
      diffPartPct >= 0 ? `un **${diffPartPct}% arriba** del part-time` : `un **${Math.abs(diffPartPct)}% abajo** del part-time`;
    const fullTxt =
      diffFullPct >= 0 ? `un **${diffFullPct}% arriba** del full-time` : `un **${Math.abs(diffFullPct)}% abajo** del full-time`;

    return {
      reply: `${salarySentence} Con lo que ganaste en ${s.currentStats.label} (${formatMoney(
        s.refIncomeArs,
        'ARS'
      )}), estás ${partTxt} y ${fullTxt}.`,
    };
  }

  // 3) COSTO DE VIDA HOY EN ARGENTINA / INFLACIÓN + CUESTIONAMIENTOS
  if (topic === 'cost_of_living') {
    const asksRealEstate =
      /\b(alquil\w*|inmobili\w*|propiedad\w*|depto\w*|departamento\w*|monoambiente\w*|zona\s+norte|gran\s+buenos\s+aires|gba|san\s+isidro|vicente\s+lopez|tigre|san\s+martin|zonaprop|argenprop|metro\s+cuadrado|venta)\b/.test(
        normQ
      );
    if (asksRealEstate) {
      const re = bm.realEstateGbaNorte;
      if (re && (re.monoambienteRentArs || re.dosAmbientesRentArs || re.saleUsdPerM2)) {
        const parts: string[] = [];
        if (re.monoambienteRentArs) {
          parts.push(`monoambiente desde ~**${formatMoney(re.monoambienteRentArs, 'ARS')}**/mes`);
        }
        if (re.dosAmbientesRentArs) {
          parts.push(`2 ambientes ~**${formatMoney(re.dosAmbientesRentArs, 'ARS')}**/mes`);
        }
        if (re.tresAmbientesRentArs) {
          parts.push(`3 ambientes ~**${formatMoney(re.tresAmbientesRentArs, 'ARS')}**/mes`);
        }
        if (re.saleUsdPerM2) {
          parts.push(`venta promedio ~**US$ ${Math.round(re.saleUsdPerM2)}/m²**`);
        }
        const iclNote = re.iclSummary ? ` ${re.iclSummary}` : '';
        return {
          reply: `Según mi última referencia guardada de **GBA Norte** (${re.periodLabel}): ${parts.join(', ')}.${iclNote} Cuando vuelvas a tener Wi-Fi te lo chequeo actualizado al día en Zonaprop y Argenprop.`,
        };
      }
      return {
        reply: `Para darte valores precisos y actuales de alquiler o venta en **Gran Buenos Aires Norte** necesito buscar en vivo con Wi-Fi; apenas tengas conexión te reviso monoambientes, 2 y 3 ambientes y el USD/m² en Zonaprop y Argenprop.`,
      };
    }

    const cbtAdult = bm.costOfLiving.cbtAdultArs;
    const cbtFamily = bm.costOfLiving.cbtFamilyArs;
    const ipcMes = bm.inflation.monthlyPct.toLocaleString('es-AR', { maximumFractionDigits: 1 });
    const ipcAnual = bm.inflation.interannualPct.toLocaleString('es-AR', { maximumFractionDigits: 1 });

    if (lastTopic === 'cost_of_living' && /\b(alcanza|me da|cuanto necesito|mi caso|con lo que gano)\b/.test(normQ)) {
      if (s.refIncomeArs <= 0) {
        return {
          reply: `Sin ingresos cargados este mes no te lo puedo comparar directo, pero necesitás cubrir al menos ${formatArsWithFx(cbtAdult, ratesData)} para una persona adulta.`,
        };
      }
      const diffAdult = roundMoney(s.refIncomeArs - cbtAdult);
      return {
        reply:
          diffAdult >= 0
            ? `Con los **${monthIncomeTxt}** de ${s.currentStats.label}, cubrís la canasta individual y te sobran **${formatMoney(diffAdult, 'ARS')}** por encima.`
            : `Con **${monthIncomeTxt}** hoy quedás **${formatMoney(Math.abs(diffAdult), 'ARS')}** abajo de la canasta básica individual.`,
      };
    }

    if (asksWhy && lastTopic === 'cost_of_living') {
      return {
        reply: `Son los valores de la **Canasta Básica Total del INDEC** (${bm.costOfLiving.periodLabel}), que suma alimentos y servicios esenciales; la inflación más reciente fue del **${ipcMes}%** mensual.`,
      };
    }

    const asksInflation = /\binflacion\b/.test(normQ);
    const asksCostOfLiving = /\b(costo\s+de\s+vida|canasta\s+basica|cbt|cba|vivir)\b/.test(normQ);

    if (asksInflation && !asksCostOfLiving) {
      return {
        reply: pickNatural(
          [
            `La inflación más reciente del INDEC es de **${ipcMes}%** en el mes y **${ipcAnual}%** anual.`,
            `El último dato oficial de inflación marcó **${ipcMes}%** mensual (**${ipcAnual}%** interanual).`,
          ],
          input.history
        ),
      };
    }

    const inflationNote = asksInflation
      ? ` La inflación del último mes fue del **${ipcMes}%** (**${ipcAnual}%** anual).`
      : '';

    return {
      reply: pickNatural(
        [
          `Hoy vivir en Argentina cuesta alrededor de ${formatArsWithFx(
            cbtAdult,
            ratesData
          )} al mes para una persona adulta y ${formatArsWithFx(
            cbtFamily,
            ratesData
          )} para una familia tipo.${inflationNote}`,
          `Según la canasta básica actual, una persona adulta necesita unos ${formatArsWithFx(
            cbtAdult,
            ratesData
          )} por mes y una familia tipo ${formatArsWithFx(
            cbtFamily,
            ratesData
          )}.${inflationNote}`,
        ],
        input.history
      ),
    };
  }

  // 4) JUBILACIÓN + EDAD 44 + CHEQUEO DE FRASQUITO MERCADO PAGO
  if (topic === 'retirement') {
    const r = bm.retirement;
    const currentAge = getOwnerCurrentAge();
    const yearsLeft = Math.max(0, r.femaleAge - currentAge);
    const puamArs = r.puamArs ?? roundMoney(r.minPensionArs * 0.8 + r.bonusArs);
    const retirementJars = input.goals.filter((g) => isRetirementGoalEntry(g));
    const jarTotalArs = sumMoney(
      retirementJars.map((g) => {
        if (g.currency === 'ARS') return g.savedAmount;
        if (!ratesData) return 0;
        return convertAmount(g.savedAmount, g.currency, 'ARS', ratesData) ?? 0;
      })
    );
    const jarSummary = (() => {
      if (retirementJars.length === 0) {
        return `Todavía no veo un frasquito marcado para **Jubilación** en tus metas: te conviene crear uno en **Metas** (ej. "Retiro jubilación") separado del pago mensual de Monotributo.`;
      }
      const primary = retirementJars[0];
      const meta = parseGoalMeta(primary.description);
      const mpLabel = meta.isMercadoPago ? ' de Mercado Pago' : '';
      const mixesMono = /monotributo/i.test(`${primary.name} ${primary.description || ''}`);
      const baseText = `En tu frasquito${mpLabel} **${primary.name}** tenés ${formatArsWithFx(
        primary.currency === 'ARS' ? primary.savedAmount : jarTotalArs,
        ratesData
      )}.`;
      if (mixesMono) {
        return `${baseText} Como ese frasco mezcla **Monotributo** y jubilación, separá cuánto es la cuota del mes para ver tu ahorro real de retiro.`;
      }
      return baseText;
    })();

    const asksNoYears = /\b(no\s+tengo\s+los\s+30|sin\s+aportes|faltan\s+aportes|puam|moratoria|deuda\s+previsional|no\s+llego\s+a\s+los\s+30)\b/.test(
      normQ
    );
    if (asksNoYears) {
      return {
        reply: `A tus **${currentAge} años** todavía tenés **${yearsLeft} años** para ordenar tus aportes. Si no llegás a los **${r.requiredYears} años**, a los **${r.puamAge}** existe la **PUAM** (hoy unos ${formatArsWithFx(
          puamArs,
          ratesData
        )}, 80% de la mínima más bono); la moratoria Ley 27.705 venció en marzo de 2025, así que conviene chequear **Mi ANSES → Historia Laboral** y la normativa vigente en anses.gob.ar. ${jarSummary}`,
      };
    }

    const asksAge = /\b(edad|cuando|anos|requisitos|aportes|44)\b/.test(normQ);
    const asksMin = /\b(minima|haber|cuanto\s+cobra)\b/.test(normQ);
    const asksTramites = /\b(tramite\w*|paso\w*|que\s+hacer|anses|mas\s+que\s+la\s+minima|superar|historia\s+laboral)\b/.test(
      normQ
    );
    const asksFondo = /\b(fondo|frasc\w*|frasquit\w*|mercado\s+pago|retiro|anticipar\w*|ahorr\w*|separar|cuanto\s+guardar|meta)\b/.test(
      normQ
    );
    const specificFlags = [asksAge, asksMin, asksTramites, asksFondo].filter(Boolean).length;

    const monthlySuggest =
      s.refMarginArs > 0
        ? Math.max(25_000, roundMoney(s.refMarginArs * 0.25))
        : s.refIncomeArs > 0
        ? roundMoney(s.refIncomeArs * 0.1)
        : 50_000;

    if (asksWhy && lastTopic === 'retirement') {
      return {
        reply: `Porque en relación de dependencia o Monotributo suelen faltar períodos cargados en ANSES; revisar **Historia Laboral** ahora a tus **${currentAge} años** y pedir el **Reconocimiento de Servicios** 6 a 12 meses antes de los **${r.femaleAge}** evita demoras, y tu fondo propio compensa si la mínima (${formatMoney(
          r.totalMinPensionArs,
          'ARS'
        )}) te queda justa.`,
      };
    }

    const pieces: string[] = [];

    if (asksAge || specificFlags === 0) {
      pieces.push(
        `Hoy tenés **${currentAge} años**: en Argentina las mujeres se jubilan a los **${r.femaleAge}** con **${r.requiredYears} años de aportes**, así que te faltan **${yearsLeft} años** (siempre verificando cambios en anses.gob.ar).`
      );
    }
    if (asksMin || specificFlags === 0) {
      pieces.push(
        `La jubilación mínima con bono está en ${formatArsWithFx(r.totalMinPensionArs, ratesData)}.`
      );
    }
    if (asksTramites || specificFlags === 0) {
      pieces.push(
        `Pasos clave: 1) entrá a **Mi ANSES → Historia Laboral** y contá tus años aportados (relación de dependencia + Monotributo); 2) guardá recibos y comprobantes de pago; 3) entre 6 y 12 meses antes de los **${r.femaleAge}** pedí el **Reconocimiento de Servicios**.`
      );
    }
    if (asksFondo || specificFlags === 0) {
      pieces.push(
        `${jarSummary} Para complementar una jubilación mínima, te recomiendo sumar al menos ${formatArsWithFx(
          monthlySuggest,
          ratesData
        )} por mes a tu retiro (Mercado Pago sirve para liquidez, pero a **${yearsLeft} años** conviene proteger parte en dólares o instrumentos que le ganen a la inflación).`
      );
    }

    return { reply: pieces.join(' ') };
  }

  // 5) VALOR HORA PARA SUS SERVICIOS + EVALUACIÓN DE TARIFAS Y PLANES SEGÚN INFLACIÓN DE INTERNET
  if (topic === 'hourly_rate') {
    const baseCostArs =
      s.refExpenseArs > 0 ? s.refExpenseArs : bm.costOfLiving.cbtAdultArs;
    const ipcRate = Math.max(0, bm.inflation.monthlyPct) / 100;
    const inflationAdjustedCost = roundMoney(baseCostArs * (1 + ipcRate));
    const savings20 = roundMoney(inflationAdjustedCost * 0.2);
    const alreadyHasMono = input.transactions.some(
      (t) => t.type === 'expense' && (t.category === 'Monotributo' || /monotributo/i.test(t.description))
    );
    const monoProvision = alreadyHasMono ? 0 : monoScales.A.totalServicesArs;
    const totalNeededArs = roundMoney(inflationAdjustedCost + savings20 + monoProvision);

    const parsedHours = parseHoursMention(question) || 60;
    const isWeeklyHours = /\b(semana\w*|semanal\w*|por\s+semana)\b/.test(normQ) && parsedHours <= 50;
    const monthlyHours = isWeeklyHours ? roundMoney(parsedHours * 4.33) : parsedHours;
    const floorHourlyArs = Math.ceil(totalNeededArs / Math.max(1, monthlyHours) / 100) * 100;

    const asksCoachingExplicit = /\b(coaching|sesion\w*\s+online|sesion\w*)\b/.test(normQ);
    const asksSecretariaExplicit = /\b(secretaria|remota|remoto|asistente|asincronic\w*|plan(?:es)?)\b/.test(
      normQ
    );
    const asksPresencialExplicit = /\b(presencial|estudio|estudios)\b/.test(normQ);
    const asksOnlineExplicit = /\b(online|zoom|virtual)\b/.test(normQ) && /\bpilates\b/.test(normQ);
    const asksPilatesExplicit = /\bpilates\b/.test(normQ);
    const explicitCount =
      (asksSecretariaExplicit ? 1 : 0) +
      (asksPresencialExplicit ? 1 : 0) +
      (asksOnlineExplicit ? 1 : 0) +
      (asksCoachingExplicit ? 1 : 0);

    // If follow-up question didn't repeat the service name, keep the service they were just asking about
    const useHistoryFocus =
      explicitCount === 0 && !asksPilatesExplicit && lastTopic === 'hourly_rate';
    const focusCoaching =
      asksCoachingExplicit || (useHistoryFocus && lastServiceFocus === 'coaching_online');
    const focusSecretaria =
      asksSecretariaExplicit || (useHistoryFocus && lastServiceFocus === 'secretaria');
    const focusPresencial =
      asksPresencialExplicit ||
      (asksPilatesExplicit && !asksOnlineExplicit) ||
      (useHistoryFocus && lastServiceFocus === 'pilates_presencial');
    const focusOnline =
      asksOnlineExplicit ||
      (asksPilatesExplicit && !asksPresencialExplicit) ||
      (useHistoryFocus && lastServiceFocus === 'pilates_online');
    const focusCount =
      (focusSecretaria ? 1 : 0) +
      (focusPresencial ? 1 : 0) +
      (focusOnline ? 1 : 0) +
      (focusCoaching ? 1 : 0);

    const secMarket = bm.marketHourlyRatesArs.secretariaRemota;
    const secMin = secMarket.min || 8_700;
    const secMax = secMarket.max || 15_000;
    const secMarketMid = Math.ceil(((secMin + secMax) / 2) / 500) * 500;
    const secSuggest = Math.max(secMarketMid, Math.min(secMax + 3_000, floorHourlyArs));
    const secUsdMin = secMarket.usdMin ?? 8;
    const secUsdMid = secMarket.usdMid ?? 15;
    const secUsdMax = secMarket.usdMax ?? 25;

    const pilEstMin = bm.marketHourlyRatesArs.pilatesPresencial.min || 10_000;
    const pilEstMax = bm.marketHourlyRatesArs.pilatesPresencial.max || 20_000;
    const pilEstMid = Math.ceil(((pilEstMin + pilEstMax) / 2) / 500) * 500;
    const pilEstSuggest = Math.max(floorHourlyArs, pilEstMid);

    const pilOnlMin = bm.marketHourlyRatesArs.pilatesOnline.min || 11_000;
    const pilOnlMax = bm.marketHourlyRatesArs.pilatesOnline.max || 22_000;
    const pilOnlMid = Math.ceil(((pilOnlMin + pilOnlMax) / 2) / 500) * 500;
    const pilOnlSuggest = Math.max(roundMoney(floorHourlyArs * 1.1), pilOnlMid);

    const coachBench = bm.marketHourlyRatesArs.coachingOnline || {
      min: 22_000,
      max: 40_000,
      usdMin: 15,
      usdMid: 25,
      usdMax: 45,
    };
    const coachMin = coachBench.min || 22_000;
    const coachMax = coachBench.max || 40_000;
    const coachMid = Math.ceil(((coachMin + coachMax) / 2) / 500) * 500;
    const coachSuggest = Math.max(roundMoney(floorHourlyArs * 1.25), coachMid);
    const coachUsdMin = coachBench.usdMin ?? 15;
    const coachUsdMax = coachBench.usdMax ?? 45;

    const myRates = input.serviceRates;
    const myPlans = input.servicePlans || [];
    const matchedPlan = myPlans.find((pl) => {
      const n = normalizeText(pl.name);
      return n.length >= 3 && normQ.includes(n);
    });

    const asksCadence = /\b(cada\s+cuanto|cada\s+cuantos\s+meses|frecuencia|cuando\s+aumento|cuando\s+aumentar|cuando\s+subir|cada\s+que\s+tiempo)\b/.test(
      normQ
    );
    const asksEvaluationOrRaise =
      asksCadence ||
      Boolean(matchedPlan) ||
      /\b(aument\w*|aumento|subir|subo|ajusto|ajustar|actualiz\w*|reajust\w*|quede|quedo|poco o mucho|es poco|es mucho|esta bien|lo que cobro|mis valores|mis tarifas|mis precios|mis planes|segun inflacion|con la inflacion|por la inflacion)\b/.test(
        normQ
      );
    const cadence = getRaiseCadenceRecommendation(
      bm.inflation.monthlyPct,
      bm.inflation.interannualPct
    );

    const formatEvaluationLine = (opts: {
      label: string;
      amount: number;
      currency: CurrencyCode;
      updatedAt: string;
      marketMin: number;
      marketMax: number;
      hoursPerMonth?: number;
      usdRange?: string;
    }): string => {
      const { label, amount, currency, updatedAt, marketMin, marketMax, hoursPerMonth, usdRange } = opts;
      const arsValue = currency === 'ARS' ? amount : ratesData ? toArs(amount, currency, ratesData) : 0;
      const effectiveHourlyArs =
        hoursPerMonth && hoursPerMonth > 0 && arsValue > 0 ? roundMoney(arsValue / hoursPerMonth) : arsValue;

      if (currency !== 'ARS') {
        const arsLabel = arsValue > 0 ? ` (hoy ${formatMoney(arsValue, 'ARS')})` : '';
        if (hoursPerMonth && hoursPerMonth > 0 && effectiveHourlyArs > 0) {
          const verdict =
            effectiveHourlyArs < marketMin
              ? 'te quedó bajo frente al mercado local; conviene subirlo'
              : effectiveHourlyArs <= marketMax
              ? 'está bien ubicado en rango'
              : 'está muy bien posicionado';
          return `**${label}**: cobrás **${formatMoney(amount, currency)}** (${hoursPerMonth}h = ${formatMoney(
            effectiveHourlyArs,
            'ARS'
          )}/h${arsLabel}) → ${verdict}.`;
        }
        return `**${label}**: al cobrar **${formatMoney(amount, currency)}**${arsLabel} ya acompañás el tipo de cambio${
          usdRange ? ` (en internet está en ${usdRange})` : ''
        }.`;
      }

      const inf = calcInflationSince(updatedAt);
      const ipcMsg =
        inf && inf.monthsElapsed > 0
          ? `desde ${updatedAt.slice(0, 7)} acumuló **${inf.pctAccumulated}%** de inflación INDEC (para empatar hoy serían **${formatMoney(
              Math.ceil((amount * inf.factor) / 500) * 500,
              'ARS'
            )}**)`
          : `con la última inflación del **${bm.inflation.monthlyPct.toLocaleString('es-AR')}%** mensual, un ajuste base lo llevaría a **${formatMoney(
              Math.ceil((amount * (1 + Math.max(0, bm.inflation.monthlyPct) / 100)) / 500) * 500,
              'ARS'
            )}**`;

      if (hoursPerMonth && hoursPerMonth > 0) {
        const effHour = roundMoney(amount / hoursPerMonth);
        const marketState =
          effHour < marketMin
            ? `te queda **poco** (${formatMoney(effHour, 'ARS')}/h contra ${formatMoney(marketMin, 'ARS')}–${formatMoney(
                marketMax,
                'ARS'
              )}/h en internet)`
            : effHour <= marketMax
            ? `está **en rango** (${formatMoney(effHour, 'ARS')}/h vs ${formatMoney(marketMin, 'ARS')}–${formatMoney(
                marketMax,
                'ARS'
              )}/h)`
            : `está **muy bien** arriba del piso (${formatMoney(effHour, 'ARS')}/h)`;
        return `**${label}** (${formatMoney(amount, 'ARS')} por ${hoursPerMonth}h): ${marketState} y ${ipcMsg}.`;
      }

      const pos =
        amount < marketMin
          ? `es **poco** frente a internet (**${formatMoney(marketMin, 'ARS')}–${formatMoney(
              marketMax,
              'ARS'
            )}**); conviene aumentar`
          : amount <= marketMax
          ? `está **en rango** de mercado (**${formatMoney(marketMin, 'ARS')}–${formatMoney(
              marketMax,
              'ARS'
            )}**)`
          : `está **por encima** del promedio base (**${formatMoney(marketMin, 'ARS')}–${formatMoney(
              marketMax,
              'ARS'
            )}**); solo ajustalo por inflación si querés`;

      return `**${label}** (**${formatMoney(amount, 'ARS')}**): ${pos}, y ${ipcMsg}.`;
    };

    if (asksEvaluationOrRaise) {
      if (matchedPlan) {
        return {
          reply: formatEvaluationLine({
            label: matchedPlan.name,
            amount: matchedPlan.amount,
            currency: matchedPlan.currency,
            updatedAt: matchedPlan.rateUpdatedAt,
            marketMin: secMin,
            marketMax: secMax,
            hoursPerMonth: matchedPlan.hoursPerMonth,
          }),
        };
      }

      const lines: string[] = [];
      const addPresencial =
        (focusPresencial || focusCount === 0) && (myRates?.pilatesPresencialAmount || 0) > 0;
      const addOnline = (focusOnline || focusCount === 0) && (myRates?.pilatesOnlineAmount || 0) > 0;
      const addCoach = (focusCoaching || focusCount === 0) && (myRates?.coachingOnlineAmount || 0) > 0;
      const addSecPlans = (focusSecretaria || focusCount === 0) && myPlans.length > 0;

      if (addPresencial && myRates) {
        lines.push(
          formatEvaluationLine({
            label: 'Pilates presencial',
            amount: myRates.pilatesPresencialAmount,
            currency: myRates.pilatesPresencialCurrency,
            updatedAt: myRates.ratesUpdatedAt,
            marketMin: pilEstMin,
            marketMax: pilEstMax,
          })
        );
      }
      if (addOnline && myRates) {
        lines.push(
          formatEvaluationLine({
            label: 'Pilates online',
            amount: myRates.pilatesOnlineAmount,
            currency: myRates.pilatesOnlineCurrency,
            updatedAt: myRates.ratesUpdatedAt,
            marketMin: pilOnlMin,
            marketMax: pilOnlMax,
          })
        );
      }
      if (addCoach && myRates) {
        lines.push(
          formatEvaluationLine({
            label: 'Coaching online',
            amount: myRates.coachingOnlineAmount,
            currency: myRates.coachingOnlineCurrency,
            updatedAt: myRates.ratesUpdatedAt,
            marketMin: coachMin,
            marketMax: coachMax,
            usdRange: `US$ ${coachUsdMin}–${coachUsdMax}`,
          })
        );
      }
      if (addSecPlans) {
        for (const pl of myPlans.slice(0, 12)) {
          lines.push(
            formatEvaluationLine({
              label: pl.name,
              amount: pl.amount,
              currency: pl.currency,
              updatedAt: pl.rateUpdatedAt || myRates?.ratesUpdatedAt || '',
              marketMin: secMin,
              marketMax: secMax,
              hoursPerMonth: pl.hoursPerMonth,
            })
          );
        }
      }

      const cadenceLine = `**Cada cuánto aumentar**: ${cadence.shortNote} ${cadence.fxNote}`;
      if (lines.length >= 1) {
        return {
          reply: `${lines.join('\n')}\n${cadenceLine}`,
        };
      }
      if (asksCadence) {
        return {
          reply: `${cadenceLine} Si cargás tus valores actuales en **Ajustes → Tarifas**, también te digo cuáles conviene subir ahora.`,
        };
      }

      // No saved rates yet for what she asked
      if (focusCount === 1 && focusCoaching) {
        return {
          reply: `Todavía no cargaste tu valor actual de **Coaching online** en **Ajustes → Tarifas**. Hoy en internet una sesión 1:1 está entre **${formatMoney(
            coachMin,
            'ARS'
          )}** y **${formatMoney(coachMax, 'ARS')}** (o **US$ ${coachUsdMin}–${coachUsdMax}**); cargalo así te digo si quedó corto por la inflación (**${bm.inflation.monthlyPct.toLocaleString(
            'es-AR'
          )}%** el último mes).`,
        };
      }
      if (focusCount === 1 && focusPresencial) {
        return {
          reply: `Todavía no cargaste cuánto cobrás hoy la hora de **Pilates presencial** en **Ajustes → Tarifas**. En estudios hoy pagan entre **${formatMoney(
            pilEstMin,
            'ARS'
          )}** y **${formatMoney(pilEstMax, 'ARS')}**/h; cargalo ahí con la fecha de tu último aumento y lo evaluamos al toque.`,
        };
      }
      if (focusCount === 1 && focusOnline) {
        return {
          reply: `Cargá tu valor actual de **Pilates online** en **Ajustes → Tarifas** para compararlo contra el **${bm.inflation.monthlyPct.toLocaleString(
            'es-AR'
          )}%** de inflación e internet (hoy entre **${formatMoney(pilOnlMin, 'ARS')}** y **${formatMoney(
            pilOnlMax,
            'ARS'
          )}**/h).`,
        };
      }
      if (focusCount === 1 && focusSecretaria) {
        return {
          reply: `Todavía no cargaste tus **planes asincrónicos de Secretaria virtual** en **Ajustes → Tarifas**. Con las referencias de internet (**${formatMoney(
            secMin,
            'ARS'
          )}–${formatMoney(secMax, 'ARS')}/h** o **US$ ${secUsdMin}–${secUsdMid}/h**), cargalos ahí así te digo cuáles conviene aumentar.`,
        };
      }
      return {
        reply: `Para decirte si tenés que aumentar, cargá primero tus valores actuales en **Ajustes → Tarifas** (Pilates, Coaching y tus planes de Secretaria). Mientras tanto, el último IPC de INDEC fue **${bm.inflation.monthlyPct.toLocaleString(
          'es-AR'
        )}%** mensual (**${bm.inflation.interannualPct.toLocaleString('es-AR')}%** anual).`,
      };
    }

    const primaryRate =
      focusCount === 1 && focusCoaching
        ? coachSuggest
        : focusCount === 1 && focusPresencial
        ? pilEstSuggest
        : focusCount === 1 && focusOnline
        ? pilOnlSuggest
        : secSuggest;
    const primaryLabel =
      focusCount === 1 && focusCoaching
        ? 'Sesión online de Coaching'
        : focusCount === 1 && focusPresencial
        ? 'Pilates presencial en estudio'
        : focusCount === 1 && focusOnline
        ? 'Pilates online'
        : 'Secretaria virtual';
    const primaryMin =
      focusCount === 1 && focusCoaching
        ? coachMin
        : focusCount === 1 && focusPresencial
        ? pilEstMin
        : focusCount === 1 && focusOnline
        ? pilOnlMin
        : secMin;
    const primaryMax =
      focusCount === 1 && focusCoaching
        ? coachMax
        : focusCount === 1 && focusPresencial
        ? pilEstMax
        : focusCount === 1 && focusOnline
        ? pilOnlMax
        : secMax;

    // Follow-up cuestionamiento 1: Exterior / en dólares / bilingüe
    const asksAbroad = /\b(afuera|exterior|extranjero|cliente\s+de\s+afuera|en\s+dolares|en\s+usd|bilingue|ingles)\b/.test(
      normQ
    );
    if (asksAbroad && (focusSecretaria || focusCount === 0 || focusOnline || focusCoaching)) {
      if (focusCoaching && !focusSecretaria) {
        const eqMidArs = ratesData ? convertAmount(coachBench.usdMid ?? 25, 'USD', 'ARS', ratesData) : null;
        return {
          reply: `Para sesiones de **Coaching online** al exterior, en internet se cobra entre **US$ ${coachUsdMin} y US$ ${coachUsdMax}** por sesión${
            eqMidArs
              ? ` (US$ ${coachBench.usdMid ?? 25} hoy son **${formatMoney(eqMidArs, 'ARS')}** al oficial)`
              : ''
          }.`,
        };
      }
      if (focusOnline && !focusSecretaria) {
        const usdOnMin = bm.marketHourlyRatesArs.pilatesOnline.usdMin ?? 10;
        const usdOnMax = bm.marketHourlyRatesArs.pilatesOnline.usdMax ?? 20;
        const eqMidArs = ratesData ? convertAmount(15, 'USD', 'ARS', ratesData) : null;
        return {
          reply: `Para clientes de afuera en **Pilates online**, en internet se cobra entre **US$ ${usdOnMin} y US$ ${usdOnMax}** la hora${
            eqMidArs ? ` (US$ 15 hoy son **${formatMoney(eqMidArs, 'ARS')}** al oficial)` : ''
          }.`,
        };
      }
      const eqBegArs = ratesData ? convertAmount(secUsdMin, 'USD', 'ARS', ratesData) : null;
      const eqMidArs = ratesData ? convertAmount(secUsdMid, 'USD', 'ARS', ratesData) : null;
      return {
        reply: `Para clientes del exterior como **Secretaria virtual**, las referencias de internet arrancan en **US$ ${secUsdMin}–${secUsdMid}** la hora (y **US$ ${secUsdMid}–${secUsdMax}** con experiencia o inglés)${
          eqBegArs && eqMidArs
            ? ` — hoy **US$ ${secUsdMin}** son **${formatMoney(eqBegArs, 'ARS')}** y **US$ ${secUsdMid}** son **${formatMoney(eqMidArs, 'ARS')}** al dólar oficial`
            : ''
        }.`,
      };
    }

    // Follow-up cuestionamiento 2: "¿Cuánto sería por mes / por semana?" o cambió cantidad de horas
    const asksMonthlyOrCustomHours =
      parseHoursMention(question) !== null ||
      /\b(por\s+mes|al\s+mes|mensual|por\s+semana|semanal|cuanto\s+seria)\b/.test(normQ);
    if (asksMonthlyOrCustomHours && lastTopic === 'hourly_rate') {
      const monthlyEarned = roundMoney(primaryRate * monthlyHours);
      const label = focusCount === 1 || useHistoryFocus ? primaryLabel : 'Secretaria virtual';
      return {
        reply: `Si trabajás **${monthlyHours} horas al mes** como **${label}** a **${formatMoney(
          primaryRate,
          'ARS'
        )}** la hora, facturarías ${formatArsWithFx(monthlyEarned, ratesData)} por mes.`,
      };
    }

    // Follow-up cuestionamiento 3: "¿Por qué ese valor / de dónde sale?"
    if (asksWhy && lastTopic === 'hourly_rate') {
      const comercioRef = formatMoney(roundMoney(bm.comercio.fullTimeGrossArs / 160), 'ARS');
      return {
        reply: `Para **${primaryLabel}** tomo los valores actuales de internet en Argentina (**${formatMoney(
          primaryMin,
          'ARS'
        )} a ${formatMoney(
          primaryMax,
          'ARS'
        )}**, tomando de base Comercio a ${comercioRef}/h más Monotributo) y la inflación más reciente (${bm.inflation.monthlyPct.toLocaleString(
          'es-AR'
        )}% mensual).`,
      };
    }

    // Follow-up cuestionamiento 4: "Me parece poco / puedo cobrar más?"
    if (saysTooLow) {
      return {
        reply:
          focusCoaching
            ? `Totalmente podés cobrar más: **${formatMoney(
                coachSuggest,
                'ARS'
              )}** es el promedio local, y sesiones 1:1 consolidadas llegan a **${formatMoney(
                coachMax,
                'ARS'
              )}** acá o **US$ ${coachUsdMax}** afuera.`
            : focusSecretaria || (!focusPresencial && !focusOnline)
            ? `Sí, podés cobrar más: **${formatMoney(
                secSuggest,
                'ARS'
              )}** es el punto medio local. Si armás planes asincrónicos completos o atendés clientes de afuera, se cobra hasta **${formatMoney(
                secMax,
                'ARS'
              )}/h** acá o **US$ ${secUsdMid}–${secUsdMax}/h** afuera.`
            : `Totalmente podés pedir más: **${formatMoney(
                primaryRate,
                'ARS'
              )}** es un promedio, y en estudios o clases personalizadas con experiencia se llega a **${formatMoney(
                primaryMax,
                'ARS'
              )}** la hora.`,
      };
    }

    // Follow-up cuestionamiento 5: "Me parece mucho / caro / no me lo van a pagar"
    if (saysTooHigh) {
      return {
        reply: `Si querés arrancar más accesible para cerrar clientes rápido, el piso razonable en internet hoy está cerca de ${formatArsWithFx(
          primaryMin,
          ratesData
        )}, o podés armar paquetes mensuales cerrados de horas para que al cliente le cierre mejor.`,
      };
    }

    // Follow-up cuestionamiento 6: "Solo en euros / en dólares cuánto es?"
    if (lastTopic === 'hourly_rate' && /\b(en\s+euros|en\s+eur|en\s+dolares|en\s+usd)\b/.test(normQ)) {
      return {
        reply: `Para **${primaryLabel}**, esos **${formatMoney(
          primaryRate,
          'ARS'
        )}** equivalen hoy a ${formatArsWithFx(primaryRate, ratesData)}.`,
      };
    }

    // Main answers grounded in internet market ranges
    if (focusCoaching && focusCount === 1) {
      const savedNote =
        (myRates?.coachingOnlineAmount || 0) > 0 && myRates
          ? ` Vos hoy tenés cargado **${formatMoney(
              myRates.coachingOnlineAmount,
              myRates.coachingOnlineCurrency
            )}**.`
          : '';
      return {
        reply: `Para una **sesión online de Coaching**, en internet se cobra entre **${formatMoney(
          coachMin,
          'ARS'
        )}** y **${formatMoney(
          coachMax,
          'ARS'
        )}** en Argentina (o **US$ ${coachUsdMin}–${coachUsdMax}** afuera). Un valor equilibrado hoy ronda ${formatArsWithFx(
          coachSuggest,
          ratesData
        )}.${savedNote}`,
      };
    }

    if (focusSecretaria && focusCount === 1) {
      const wasSameQuestion =
        lastTopic === 'hourly_rate' &&
        lastServiceFocus === 'secretaria' &&
        Boolean(lastAssistantText);

      if (wasSameQuestion) {
        return {
          reply: `Como referencia para negociar en Argentina: el mínimo razonable está en **${formatMoney(
            secMin,
            'ARS'
          )}/h**, un valor equilibrado en **${formatMoney(
            secSuggest,
            'ARS'
          )}/h**, y si armás planes asincrónicos completos podés pedir hasta **${formatMoney(
            secMax,
            'ARS'
          )}/h** (o **US$ ${secUsdMin}–${secUsdMid}/h** afuera).`,
        };
      }

      return {
        reply: pickNatural(
          [
            `Según valores actuales de internet en Argentina, una **secretaria virtual** cobra entre **${formatMoney(
              secMin,
              'ARS'
            )}** y **${formatMoney(
              secMax,
              'ARS'
            )}** la hora para clientes locales (y **US$ ${secUsdMin} a US$ ${secUsdMid}** para el exterior). Con tus números, te conviene apuntar a ${formatArsWithFx(
              secSuggest,
              ratesData
            )} la hora acá.`,
            `Hoy en el mercado online de Argentina la hora de **secretaria virtual** se mueve entre **${formatMoney(
              secMin,
              'ARS'
            )}** y **${formatMoney(
              secMax,
              'ARS'
            )}** (y **US$ ${secUsdMin}–${secUsdMid}/h** afuera). Para cubrir bien tus costos e inflación, te conviene cobrar alrededor de ${formatArsWithFx(
              secSuggest,
              ratesData
            )} la hora.`,
          ],
          input.history
        ),
      };
    }

    if (focusPresencial && focusCount === 1) {
      const savedNote =
        (myRates?.pilatesPresencialAmount || 0) > 0 && myRates
          ? ` Hoy tenés cargado **${formatMoney(
              myRates.pilatesPresencialAmount,
              myRates.pilatesPresencialCurrency
            )}/h**.`
          : '';
      return {
        reply: `En estudios de Argentina hoy se paga entre **${formatMoney(
          pilEstMin,
          'ARS'
        )}** y **${formatMoney(
          pilEstMax,
          'ARS'
        )}** la hora de **Pilates presencial** (o ${bm.marketHourlyRatesArs.pilatesPresencial.commissionRange}). Con tus costos actuales, te conviene cobrar ${formatArsWithFx(
          pilEstSuggest,
          ratesData
        )} la hora.${savedNote}`,
      };
    }

    if (focusOnline && focusCount === 1) {
      const savedNote =
        (myRates?.pilatesOnlineAmount || 0) > 0 && myRates
          ? ` Hoy tenés cargado **${formatMoney(
              myRates.pilatesOnlineAmount,
              myRates.pilatesOnlineCurrency
            )}/h**.`
          : '';
      return {
        reply: `Para **Pilates online**, en internet el rango hoy está entre **${formatMoney(
          pilOnlMin,
          'ARS'
        )}** y **${formatMoney(
          pilOnlMax,
          'ARS'
        )}** la hora en Argentina. Te conviene ubicarte cerca de ${formatArsWithFx(
          pilOnlSuggest,
          ratesData
        )} la hora.${savedNote}`,
      };
    }

    const parts: string[] = [];
    if (focusSecretaria || focusCount === 0) {
      parts.push(`**Secretaria virtual**: ${formatArsWithFx(secSuggest, ratesData)}/h`);
    }
    if (focusPresencial || focusCount === 0) {
      parts.push(`**Pilates presencial**: ${formatArsWithFx(pilEstSuggest, ratesData)}/h`);
    }
    if (focusOnline || focusCount === 0) {
      parts.push(`**Pilates online**: ${formatArsWithFx(pilOnlSuggest, ratesData)}/h`);
    }
    if (focusCoaching || focusCount === 0) {
      parts.push(`**Coaching online**: ${formatArsWithFx(coachSuggest, ratesData)}/sesión`);
    }

    const ratesText =
      parts.length === 1
        ? parts[0]
        : parts.length === 2
        ? `${parts[0]} y ${parts[1]}`
        : `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;

    return {
      reply: `Tomando las referencias de mercado de internet y la inflación actual, te conviene cobrar ${ratesText}.`,
    };
  }

  // 6) VIAJES, VACACIONES O COMPRA IMPORTANTE
  if (topic === 'travel_purchase') {
    const targetMonth = parseTargetMonth(question, s.now);
    const monthsLeft = targetMonth ? targetMonth.monthsRemaining : 2;
    const planLabel = targetMonth
      ? `para ${targetMonth.monthLabel}`
      : /\b(mudar|mudanza)\b/.test(normQ)
      ? 'para mudarte'
      : 'para ese plan';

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
    const isMoving = /\b(mudar|mudanza)\b/.test(normQ);
    const relatedJarArs = isMoving
      ? sumMoney(
          s.activeGoals
            .filter((g) => /mudar/i.test(g.name))
            .map((g) => toArs(g.savedAmount, g.currency, ratesData))
        )
      : s.vacationSavedArs;
    const cushionGapArs = Math.max(0, roundMoney(s.cushion2MonthsFixedArs - s.totalSavedArs));
    const safeTotalForPlanArs = Math.max(
      0,
      roundMoney(relatedJarArs + projectedFutureSaveArs - Math.min(cushionGapArs, projectedFutureSaveArs))
    );

    if (budgetArs > 0) {
      if (safeTotalForPlanArs >= budgetArs && s.cushionReady) {
        return {
          reply: `Sí, llegás tranquila ${planLabel} (juntarías **${formatMoney(
            roundMoney(relatedJarArs + projectedFutureSaveArs),
            'ARS'
          )}**).`,
        };
      }
      if (relatedJarArs + projectedFutureSaveArs >= budgetArs) {
        return {
          reply: `Con los números de hoy llegás justo ${planLabel}, porque tocaría tu respaldo.`,
        };
      }
      return {
        reply: `Hoy te faltarían **${formatMoney(
          Math.max(0, roundMoney(budgetArs - safeTotalForPlanArs)),
          'ARS'
        )}** ${planLabel}.`,
      };
    }

    return {
      reply:
        s.refMarginArs > 0
          ? `En ${monthsLeft} meses juntarías cerca de **${formatMoney(
              roundMoney(relatedJarArs + projectedFutureSaveArs),
              'ARS'
            )}** entre lo apartado y lo que venís ahorrando.`
          : `Este mes cerraste justo (${monthIncomeTxt} contra ${monthExpTxt}), sin margen extra para sumar.`,
    };
  }

  // 7) METAS, FRASCOS Y AHORRO MENSUAL
  if (topic === 'savings_goals') {
    const freeArs = s.currentStats.availableAfterContribArs;
    const totalSavedTxt = formatArsWithFx(s.totalSavedArs, ratesData);
    const asksThisMonth = /\b(este mes|libre|quedan|disponible|puedo ahorrar)\b/.test(normQ);

    if (asksThisMonth) {
      return {
        reply:
          freeArs > 0
            ? `Este mes te quedan ${formatArsWithFx(freeArs, ratesData)} libres para ahorrar.`
            : `Este mes ya usaste todo lo disponible (${monthIncomeTxt} contra ${monthExpTxt}).`,
      };
    }

    return {
      reply: `Tenés ${totalSavedTxt} ahorrados en tus metas.`,
    };
  }

  // 8) MONOTRIBUTO ACTUALIZADO (ARCA) + CUESTIONAMIENTOS
  if (topic === 'monotributo') {
    const lastMonoText = lastTopic === 'monotributo' && lastAssistantText ? normalizeText(lastAssistantText) : '';
    const inheritedCat: 'A' | 'B' | 'C' | null = /\bcategoria\s*c\b/.test(lastMonoText)
      ? 'C'
      : /\bcategoria\s*b\b/.test(lastMonoText)
      ? 'B'
      : /\bcategoria\s*a\b/.test(lastMonoText)
      ? 'A'
      : null;

    const requestedCat: 'A' | 'B' | 'C' = /\b(cat\.?\s*c|categoria c|y\s+la\s+c|la\s+c)\b/.test(normQ)
      ? 'C'
      : /\b(cat\.?\s*b|categoria b|y\s+la\s+b|la\s+b)\b/.test(normQ)
      ? 'B'
      : /\b(cat\.?\s*a|categoria a|y\s+la\s+a|la\s+a)\b/.test(normQ)
      ? 'A'
      : inheritedCat
      ? inheritedCat
      : s.last12BilledArs > monoScales.B.annualCapArs
      ? 'C'
      : s.last12BilledArs > monoScales.A.annualCapArs
      ? 'B'
      : 'A';

    const scale = monoScales[requestedCat];
    const usedPct = roundMoney((s.last12BilledArs / scale.annualCapArs) * 100);

    if (/\b(que\s+incluye|que\s+paga|composicion|detalle)\b/.test(normQ)) {
      return {
        reply: `La cuota de **Categoría ${scale.code}** (**${formatMoney(
          scale.totalServicesArs,
          'ARS'
        )}**) incluye **${formatMoney(scale.integratedTaxServicesArs, 'ARS')}** de impuesto integrado, **${formatMoney(
          scale.sipaArs,
          'ARS'
        )}** de aporte jubilatorio (SIPA) y **${formatMoney(scale.obraSocialArs, 'ARS')}** de obra social.`,
      };
    }

    if (/\b(cuando\s+recategor|recategoriz\w*|me\s+paso|si\s+me\s+paso)\b/.test(normQ)) {
      return {
        reply: `La recategorización del Monotributo es en **enero** y **julio** mirando lo facturado en los últimos 12 meses; si superás los **${formatMoney(
          scale.annualCapArs,
          'ARS'
        )}** de la Categoría ${scale.code}, pasás a la siguiente escala en esa ventana.`,
      };
    }

    const asksCapOrBilled = /\b(tope\w*|limite|factur\w*|como\s+vengo)\b/.test(normQ);

    if (asksCapOrBilled) {
      return {
        reply: `El tope anual del **Monotributo Categoría ${scale.code}** es **${formatMoney(
          scale.annualCapArs,
          'ARS'
        )}** y llevás facturado **${formatMoney(s.last12BilledArs, 'ARS')}** (**${usedPct}%**).`,
      };
    }

    const asksMultipleLower =
      /\b(menores|primeras|todas|cuadro|tabla|escalas|a\s*,?\s*b\s*(?:y|,)?\s*c)\b/.test(normQ) &&
      !/\b(cat\.?\s*c|categoria c|cat\.?\s*b|categoria b|cat\.?\s*a|categoria a)\b/.test(normQ);

    if (asksMultipleLower) {
      return {
        reply: `En el **Monotributo categorías menores** (vigencia ${bm.monotributo.vigencia}, vence el ${MONOTRIBUTO_DUE_DAY}) los valores mensuales de servicios son: **Cat. A** ${formatMoney(
          monoScales.A.totalServicesArs,
          'ARS'
        )} (tope anual ${formatMoney(monoScales.A.annualCapArs, 'ARS')}), **Cat. B** ${formatMoney(
          monoScales.B.totalServicesArs,
          'ARS'
        )} (tope ${formatMoney(monoScales.B.annualCapArs, 'ARS')}) y **Cat. C** ${formatMoney(
          monoScales.C.totalServicesArs,
          'ARS'
        )} (tope ${formatMoney(monoScales.C.annualCapArs, 'ARS')}).`,
      };
    }

    return {
      reply: pickNatural(
        [
          `La cuota del **Monotributo Categoría ${scale.code}** hoy es de ${formatArsWithFx(
            scale.totalServicesArs,
            ratesData
          )} por mes y vence el día ${MONOTRIBUTO_DUE_DAY}.`,
          `Hoy la **Categoría ${scale.code}** del Monotributo está en ${formatArsWithFx(
            scale.totalServicesArs,
            ratesData
          )} mensuales (vence el ${MONOTRIBUTO_DUE_DAY}).`,
        ],
        input.history
      ),
    };
  }

  // 9) COTIZACIONES Y CONVERSIÓN ARS <-> USD OFICIAL / EUR
  if (topic === 'rates_currency') {
    if (!ratesData) {
      return {
        reply: `Todavía no tengo la cotización oficial guardada.`,
      };
    }

    const arsPerUsd = formatMoney(ratesData.rates.ARS, 'ARS');
    const arsPerEur = formatMoney(roundMoney(ratesData.rates.ARS / ratesData.rates.EUR), 'ARS');
    const mepText = ratesData.mepVenta ? ` · Dólar MEP: **${formatMoney(ratesData.mepVenta, 'ARS')}**` : '';
    const blueText = ratesData.blueVenta ? ` · Dólar Blue: **${formatMoney(ratesData.blueVenta, 'ARS')}**` : '';
    const compraText =
      ratesData.oficialCompra && ratesData.oficialCompra > 0
        ? ` (compra ${formatMoney(ratesData.oficialCompra, 'ARS')} / venta ${arsPerUsd})`
        : '';
    const mentionedMoney = parseMoneyMention(question, 'ARS', 1);

    if (mentionedMoney) {
      const amt = mentionedMoney.amount;
      const cur = mentionedMoney.currency;
      const asArs = convertAmount(amt, cur, 'ARS', ratesData) ?? 0;
      const asUsd = convertAmount(amt, cur, 'USD', ratesData) ?? 0;
      const asEur = convertAmount(amt, cur, 'EUR', ratesData) ?? 0;

      return {
        reply: `**${formatMoney(amt, cur)}** hoy equivalen a **${formatMoney(asArs, 'ARS')}**, **${formatMoney(
          asUsd,
          'USD'
        )} oficial** o **${formatMoney(asEur, 'EUR')}**.`,
      };
    }

    const asksWhichBetter = /\b(conviene|conveniente|mejor|diferencia|cual\s+(?:uso|me\s+conviene|elegir)|mep\s+o\s+oficial|oficial\s+o\s+mep|mep\s+u\s+oficial)\b/.test(
      normQ
    );
    if (asksWhichBetter) {
      const ofVenta = ratesData.rates.ARS;
      const mepVenta = ratesData.mepVenta || 0;
      const spreadNote =
        mepVenta > 0 && ofVenta > 0
          ? ` (hoy Oficial **${arsPerUsd}** vs MEP **${formatMoney(mepVenta, 'ARS')}**, brecha del **${Math.round(((mepVenta - ofVenta) / ofVenta) * 100)}%**)`
          : ` (hoy Oficial **${arsPerUsd}**${mepText})`;
      return {
        reply: `Para **ahorrar, proyectar metas y depósitos en dólares**, en general te conviene el **Dólar MEP** porque es legal, sin tope y refleja el valor real de compra${spreadNote}. Usá el **Oficial** solo como referencia contable o de facturación exterior; y para compras con tarjeta afuera, casi siempre rinde comprar MEP y pagar el resumen en dólares.`,
      };
    }

    const asksUsd = /\b(dolar\w*|usd|u\$s|us\$|oficial|mep|blue)\b/.test(normQ);
    const asksEur = /\b(euro\w*|eur)\b/.test(normQ);

    if (asksUsd && !asksEur) {
      return {
        reply: `Hoy el dólar oficial está en **${arsPerUsd}**${compraText}${mepText}${blueText}.`,
      };
    }
    if (asksEur && !asksUsd) {
      return { reply: `Hoy el euro está en **${arsPerEur}**.` };
    }

    return {
      reply: `Hoy el dólar oficial está en **${arsPerUsd}**${compraText}${mepText}${blueText} y el euro en **${arsPerEur}**.`,
    };
  }

  // 10) GASTOS, INGRESOS Y PRESUPUESTOS DEL MES + CUESTIONAMIENTOS
  if (topic === 'expenses_budgets') {
    if (/\b(en\s+que\s+se\s+me\s+va|en\s+que\s+gaste|mayor\s+gasto|bajar\s+gastos|por\s+que\s+me\s+queda\s+poco)\b/.test(normQ)) {
      const topExp = s.currentStats.topExpenseCategories[0];
      if (!topExp) {
        return { reply: `Todavía no tenés gastos cargados en ${s.currentStats.label}.` };
      }
      return {
        reply: `Tu gasto más fuerte en ${s.currentStats.label} fue **${topExp.category}** con **${formatMoney(
          topExp.amountArs,
          'ARS'
        )}** (${s.currentStats.fixedExpenseArs > 0 ? `${formatMoney(s.currentStats.fixedExpenseArs, 'ARS')} son gastos fijos y ${formatMoney(s.currentStats.variableExpenseArs, 'ARS')} variables` : 'todo en gastos variables'}).`,
      };
    }

    const asksSpent = /\b(gasto\w*|gast\w+)\b/.test(normQ);
    const asksIncome = /\b(ingres\w*|ganancia\w*|gane|entro)\b/.test(normQ);
    const asksBudget = /\b(presupuesto\w*)\b/.test(normQ);

    if (asksBudget && !asksSpent && !asksIncome) {
      if (s.monthBudgets.length === 0) {
        return { reply: `Todavía no creaste presupuestos para ${s.currentStats.label}.` };
      }
      const summary = s.monthBudgets
        .slice(0, 2)
        .map((b) => `**${b.name}** (${Math.round(b.pct)}%)`)
        .join(' y ');
      return { reply: `En ${s.currentStats.label} llevás usado: ${summary}.` };
    }

    if (asksSpent && !asksIncome && !/\b(alcanza|quedan|balance|cierre|como\s+vengo|como\s+estoy)\b/.test(normQ)) {
      return {
        reply: `En ${s.currentStats.label} gastaste ${formatArsWithFx(s.currentStats.expenseArs, ratesData)}.`,
      };
    }

    if (asksIncome && !asksSpent && !/\b(alcanza|quedan|balance|cierre|como\s+vengo|como\s+estoy)\b/.test(normQ)) {
      return {
        reply: `En ${s.currentStats.label} te entraron ${formatArsWithFx(s.currentStats.incomeArs, ratesData)}.`,
      };
    }

    return {
      reply: `En ${s.currentStats.label} te entraron **${formatMoney(
        s.currentStats.incomeArs,
        'ARS'
      )}** y gastaste **${formatMoney(
        s.currentStats.expenseArs,
        'ARS'
      )}**, así que te quedan ${formatArsWithFx(s.currentStats.marginArs, ratesData)}.`,
    };
  }

  // 11) MENTORÍA EDUCATIVA EN SIMPLE (conceptos complejos explicados en criollo y con ejemplo)
  if (topic === 'educational_concept') {
    if (/\b(interes\s+compuesto|fci|fondo\s+comun|caucion|billetera)\b/.test(normQ)) {
      return {
        reply: `Esto suena re técnico, pero en simple es así: el **interés compuesto** es cuando la ganancia que genera tu plata se suma a la plata original y al día siguiente empieza a generar más ganancia también. Por ejemplo, en un Fondo Común de Inversión (como los rendimientos diarios de Mercado Pago), ponés $ 100.000, mañana tenés un poquito más y pasado te pagan sobre ese nuevo total. No te hace rica de golpe, pero evita que tus pesos pierdan tanto valor mientras los tenés quietos.`,
      };
    }
    if (/\b(dolar\s+mep|mep|blue|brecha|oficial)\b/.test(normQ)) {
      return {
        reply: `En criollo, hay varios tipos de dólar porque cambian el camino por el que los comprás: el **oficial** es el de los bancos, el **MEP** es 100% legal y se compra desde una app financiera o banco comprando y vendiendo un bono en un clic, y el **blue** es el billete informal. Para vos, lo más sano es usar siempre canales formales (banco o dólar MEP) para que tus ahorros queden respaldados con tus facturas.`,
      };
    }
    if (/\b(inflacion\s+acumulada|interanual|poder\s+adquisitivo)\b/.test(normQ)) {
      return {
        reply: `Esto confunde mucho, pero miralo así: la **inflación mensual** es cuánto subieron los precios en un solo mes, la **acumulada** es el efecto bola de nieve de varios meses seguidos (si subió 3% por mes durante 4 meses, no es 12% sino un poquito más porque cada aumento se calcula sobre el anterior), y la **interanual** compara hoy contra el mismo mes del año pasado. En tu vida práctica: si hace 6 meses no aumentás tus clases o packs, tu plata te compra menos cosas aunque cobres el mismo número.`,
      };
    }
    if (/\b(flujo\s+de\s+caja|cash\s*flow|punto\s+de\s+equilibrio|margen\s+neto|margen\s+de\s+contribucion|capital\s+de\s+trabajo|bruto\s+y\s+neto|pyme|sop\b|kpi)\b/.test(normQ)) {
      return {
        reply: `Te lo traduzco a castellano simple: **bruto** es todo lo que te transfieren y **neto** lo que te queda limpio después de impuestos y gastos. El **margen de contribución** es lo que sobra de cada venta tras pagar costos variables para cubrir los **costos fijos** (como alquiler o herramientas); el **punto de equilibrio** es cuánto necesitás facturar para salir empatada, y el **capital de trabajo** es el aire de caja para operar y pagar proveedores sin ahogarte.`,
      };
    }
    if (/\b(ingresos\s+brutos|iibb|recategorizacion|monotributo)\b/.test(normQ)) {
      return {
        reply: `Suena enredado, pero en simple son dos cosas distintas: el **Monotributo** es una cuota fija mensual nacional que junta impuesto, jubilación y obra social, y dos veces al año (enero y julio) se hace la **recategorización**, que es simplemente sumar cuánto facturaste en los últimos 12 meses para confirmar si seguís en tu categoría o pasás a la siguiente. **Ingresos Brutos** es aparte y depende de tu provincia (algunas provincias lo tienen unificado con el Monotributo y otras piden declararlo aparte).`,
      };
    }
    if (/\b(mrr|churn|tasa\s+de\s+bajas|evergreen|mvp|onboarding|arquitectura\s+de\s+oferta)\b/.test(normQ)) {
      return {
        reply: `Estos nombres vienen del inglés pero son súper simples: **MRR** es tu ingreso fijo mensual por membresías, **churn** es cuánta gente se da de baja cada mes y **evergreen** es un curso o guía grabada que se vende todo el año. **MVP** es lanzar una versión chiquita y real antes de producir de más, y **onboarding** es la bienvenida clara para que cada clienta empiece rápido y no abandone.`,
      };
    }
    if (/\b(valor\s+hora\s+real)\b/.test(normQ)) {
      return {
        reply: `El **valor hora real** no es solo lo que te pagan por 60 minutos de clase o trabajo: es dividir lo que ganaste neto por TODAS las horas que te llevó (incluido viajar al estudio, armar rutinas, responder mensajes y facturar). Por eso a veces una hora que parece bien paga rinde menos si te consume mucho tiempo invisible alrededor.`,
      };
    }
    if (/\b(time\s*block\w*|batching|80\/?20)\b/.test(normQ)) {
      return {
        reply: `Dicho en criollo: **time-blocking** es ponerle horario en el calendario a tus tareas como si fueran turnos médicos (por ejemplo, martes de 9 a 11 solo Secretaría virtual), **batching** es juntar tareas parecidas para hacerlas de una sola vez (como grabar 3 videos juntos en vez de uno por día), y la **regla 80/20** significa que pocas tareas clave (tus 2 o 3 prioridades) generan casi todo tu resultado.`,
      };
    }
    if (/\b(colchon\s+de\s+emergencia)\b/.test(normQ)) {
      return {
        reply: `El **colchón de emergencia** es plata apartada que no se toca para gastos comunes ni caprichos: sirve para dormir tranquila si un mes bajan las clases, se rompe la compu o aparece un imprevisto. La meta simple es juntar de a poco el equivalente a 2 o 3 meses de tus gastos básicos en un lugar seguro y fácil de retirar.`,
      };
    }
    if (/\b(ctr|cpc|cpl|cpa|mer\b|retargeting)\b/.test(normQ)) {
      return {
        reply: `En publicidad digital las siglas son más fáciles de lo que parecen: **CTR** es qué porcentaje hace clic en tu anuncio, **CPC** cuánto te sale cada clic, **CPL** cuánto pagás por cada persona que deja sus datos y **CPA** cuánto cuesta una venta. **Retargeting** es volver a mostrarle el anuncio a alguien que ya te visitó, y **MER** compara tu venta total contra toda la inversión en pauta.`,
      };
    }
    if (/\b(quiebre|juicios?\s+y\s+afirmaciones|juicio\s+y\s+afirmacion|actos?\s+linguisticos|observador|coaching\s+ontologico)\b/.test(normQ)) {
      return {
        reply: `En coaching ontológico, una **afirmación** es un hecho comprobable y un **juicio** es tu interpretación sobre ese hecho; un **quiebre** es el momento en que algo frena tu rutina y te invita a elegir distinto. Trabajar sobre el **observador** que sos y tus actos lingüísticos (pedidos claros, promesas y declaraciones) cambia lo que creés posible y las acciones que tomás.`,
      };
    }
    if (/\b(calendario\s+editorial|engagement)\b/.test(normQ)) {
      return {
        reply: `Un **calendario editorial** es tu mapa simple de qué vas a publicar cada semana alternando educar, conectar y vender para no improvisar a último momento. El **engagement** mide cuánto interactúa tu comunidad real con vos (comentarios, guardados, compartidos y mensajes) mucho más allá de los likes sueltos.`,
      };
    }
    if (/\b(embudo|funnel|lead\s+magnet|cac|ltv|roas|tasa\s+de\s+conversion|ticket\s+promedio|escalera\s+de\s+valor|copywriting|cta)\b/.test(normQ)) {
      return {
        reply: `En criollo, el marketing digital usa nombres raros para cosas simples: un **embudo (funnel)** es el camino ordenado desde que alguien te descubre en un video o recomendación hasta que te compra; el **lead magnet** es un regalo útil (una mini guía o clase gratis) a cambio de su mail o WhatsApp para no depender del algoritmo; **CAC** es cuánto te cuesta conseguir una clienta nueva y **LTV** cuánta plata te deja en total mientras sigue con vos; y **ROAS** es cuántos pesos vuelven por cada peso que ponés en publicidad.`,
      };
    }
    return {
      reply: `Si algo suena enredado, lo desarmamos juntas en criollo y con ejemplos de tu día a día. Decime exactamente qué palabra o tema querés que te explique en simple.`,
    };
  }

  // 11b) COACHING ONTOLÓGICO (observador, quiebres, hechos vs. juicios, actos lingüísticos)
  if (topic === 'ontological_coaching') {
    if (/\b(juicio\w*|afirmacion\w*|hechos?\s+y\s+juicios?|creencia\w*\s+limitante\w*)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Separá el hecho del cuento: una **afirmación** es lo que pasó y se puede probar, y un **juicio** es la interpretación que armás arriba (como "no sirvo para vender"). ¿En qué hechos concretos se apoya ese juicio, y qué otra interpretación te abriría más posibilidades hoy?`,
            `Las creencias limitantes suelen ser juicios repetidos que empezaste a tratar como verdad fija. Preguntate: ¿si este juicio fuera solo una opinión y no un hecho, qué paso distinto te animarías a dar esta semana?`,
          ],
          input.history
        ),
      };
    }
    if (/\b(conversacion\s+(?:dificil|pendiente)|pedido\s+claro|promesa|oferta|escucha\s+activa|decir\s+que\s+no)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `En coaching ontológico una buena conversación difícil arranca con hechos concretos, sigue con cómo te impacta y cierra con un **pedido claro** (qué necesitás, para cuándo y bajo qué acuerdo). Escribirlo antes en tres líneas te saca la carga emocional de encima.`,
            `Cuando no ponés un pedido o un límite a tiempo, el resentimiento se acumula en silencio. ¿Qué promesa necesitás revisar hoy y qué te gustaría pedir concretamente para sentir coherencia?`,
          ],
          input.history
        ),
      };
    }
    if (/\b(quiebre\w*|observador|corporalidad|lenguaje|emocion|diseno\s+de\s+acciones)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Un **quiebre** no es un fracaso: es el momento en que lo que venías haciendo dejó de alcanzarte y aparece una oportunidad de rediseñar. Mirá tu coherencia hoy: qué estás diciendo en tu lenguaje, qué emoción te acompaña y qué postura física sostenés.`,
            `Cambiar tus resultados empieza por cambiar el **observador** que estás siendo frente al problema. ¿Qué estás viendo hoy que antes no veías, y qué acción chiquita y concreta te compromete esta semana?`,
          ],
          input.history
        ),
      };
    }
    return {
      reply: pickNatural(
        [
          `Miremos la situación desde el coaching ontológico: primero separá qué pasó realmente (hechos) de qué te estás contando (juicios), y después elegí un pedido o una acción nueva. ¿Qué escena puntual te está generando quiebre hoy?`,
          `Toda transformación empieza con una buena pregunta: ¿qué querés que sea distinto en esta situación y qué conversación o declaración te está faltando hacer?`,
        ],
        input.history
      ),
    };
  }

  // 12) COACH DE VIDA (charlas personales, energía, miedos, equilibrio y propósito)
  if (topic === 'life_coach') {
    if (/\b(culpa\w*|miedo\w*\s+a?\s*(?:cobrar|aument|subir)|no\s+me\s+animo\s+a\s+cobrar)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Es re normal sentir vértigo al poner límites o actualizar lo que cobrás, pero tu tiempo, formación y energía valen. Si no actualizás tus honorarios, terminás financiando vos la inflación con tu cansancio.`,
            `Cobrar bien no es codicia: es lo que te permite sostener tus proyectos, descansar sin culpa y dar un mejor servicio.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(agotad\w*|cansad\w*|quemad\w*|burnout|sin\s+tiempo|tiempo\s+para\s+vivir|descans\w*|dormir|equilibrio)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Cuando sentís que corrés todo el día y no te queda aire para vos, la salida casi nunca es esforzarte más sino frenar y recortar. Bloqueá primero en tu agenda tus horas de descanso como un turno sagrado, y revisemos qué actividad te consume más energía por menos retorno.`,
            `Te escucho: vivir a mil cansa hasta lo que amás hacer. Elegí esta semana una sola obligación que puedas soltar, postergar o delegar, y guardate un rato real sin pantallas ni pendientes.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(miedo\w*|ansiedad|bloquead\w*|insegur\w*|no\s+se\s+por\s+donde)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `El bloqueo suele aparecer cuando querés resolver todo junto en la cabeza. Achicá el paso de hoy a algo mínimo que te lleve 15 minutos, sin exigirte tener el mapa entero resuelto ahora.`,
            `Tener miedo antes de un cambio no quiere decir que vayas mal, sino que te importa. ¿Qué parte puntual es la que más te frena hoy? Lo desarmamos en chiquito juntas.`,
          ],
          input.history
        ),
      };
    }
    return {
      reply: pickNatural(
        [
          `Te leo con calma: no todo en la vida se mide en productividad o planillas. Contame qué te está pesando o qué tenés ganas de ordenar hoy y lo charlamos.`,
          `Qué bueno que te frenes a registrarte cómo estás. ¿Sentís que es cansancio físico, cabeza saturada o ganas de cambiar algo de tu rutina?`,
        ],
        input.history
      ),
    };
  }

  // 12a) PUBLICIDAD DIGITAL (Meta Ads, Google Ads, TikTok Ads, métricas y retargeting)
  if (topic === 'digital_ads') {
    if (/\b(meta\s*ads|instagram\s*ads|facebook\s*ads|tiktok\s*ads)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `En Meta o TikTok Ads mantené la estructura simple: una campaña de tráfico/mensajes o conversión con **2 o 3 creativos distintos** (un problema directo, una demostración real y un testimonio) y un presupuesto chico fijo para testear 7 días sin tocar nada antes.`,
            `Para pautar en Instagram/Facebook o TikTok empezá por el formato que ya funcionó orgánicamente: los primeros 3 segundos tienen que frenar el scroll con un dolor claro y cerrar con un llamado a la acción único.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(google\s*ads|busqueda|palabras?\s+clave)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Google Ads rinde muy bien cuando ya te buscan (por ejemplo "clases de pilates online" o "secretaria virtual"): usá palabras clave de intención alta, cargá palabras negativas para no tirar plata en búsquedas gratis y mandá a una página clara con un solo botón.`,
            `En Google Ads la clave no es traer mil clics, sino los clics con intención real de compra: medí cuántas consultas calificadas llegan y ajustá los términos cada semana.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(ctr|cpc|cpl|cpa|roas|mer\b|frecuencia|escalar|pausar|metrica\w*|retargeting)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Mirá el semáforo de anuncios en orden: si el **CTR** (porcentaje de clics) es bajo, cambiá el gancho creativo; si el **CTR** es bueno pero no venden, revisá la página u oferta. Pausá lo que supera tu costo máximo por venta (**CPA**) y escalá subiendo solo 20% cada pocos días.`,
            `Sumá siempre una campaña chica de **retargeting** (volver a mostrarle el anuncio a quienes ya visitaron tu web o interactuaron): suele ser el anuncio con mejor **ROAS** (retorno sobre la pauta) y menor costo por clienta.`,
          ],
          input.history
        ),
      };
    }
    return {
      reply: pickNatural(
        [
          `Invertí en publicidad digital solo sobre una oferta que ya vendió de forma orgánica: arrancá con un presupuesto chico de prueba que no comprometa tu caja ni tu Monotributo, separá público frío de **retargeting** y medí siempre costo por consulta (**CPL**) y retorno (**ROAS**).`,
          `En pauta digital el 70% del resultado sale del anuncio (el mensaje y el gancho) y la oferta, no de tocar mil botones técnicos. Contame qué querés promocionar y armamos el ángulo y la métrica clave.`,
        ],
        input.history
      ),
    };
  }

  // 12ab) COMMUNITY MANAGER (pilares, calendario editorial, guiones, comunidad y métricas orgánicas)
  if (topic === 'community_manager') {
    if (/\b(calendario\s+editorial|grilla|pilares?\s+de\s+contenido|que\s+publico|ideas?\s+de\s+contenido|que\s+subo)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Armá tu semana con **4 pilares simples**: 1 pieza para **educar** (un tip aplicable), 1 para **conectar** (historia o detrás de escena), 1 de **prueba/autoridad** (caso o resultado real) y 1 de **venta** directa con llamado a la acción claro. Con eso no dependés de la inspiración del día.`,
            `Un calendario editorial realista para vos: 3 publicaciones fijas por semana preparadas juntas en un solo bloque (batching) e historias cortas 3 o 4 días mostrando tu trabajo real y abriendo conversación.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(guion\w*|reel|reels|tiktok|carrusel\w*|gancho|historia\w*)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Usá la fórmula de 3 partes para Reels, TikTok o carruseles: **gancho** en los primeros 3 segundos nombrando un problema real, **desarrollo** en 2 o 3 puntos concretos sin relleno y **CTA** (llamado a la acción) simple al final ("comentá GUÍA" o "mirá el link de mi bio").`,
            `En historias vendé con secuencia de 3 placas: contexto real de algo que te preguntaron hoy, mini solución práctica y una encuesta o cajita para que te respondan por mensaje privado.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(engagement|alcance|guardados|compartidos|dm\w*|mensajes?\s+privados?|comunidad|voz\s+de\s+marca)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Como community manager no mires solo seguidores: las métricas que de verdad predicen ventas son **guardados** (valor útil), **compartidos** (alcance nuevo), **retención** del video y respuestas en **DM** (mensajes privados). Respondé cada comentario con una pregunta corta para sostener la charla.`,
            `Tu voz de marca funciona mejor cuando suena igual en redes que en un audio tuyo: cercana, clara y coherente. Cada mensaje privado respondido a tiempo vale mucho más que un reel viral vacío.`,
          ],
          input.history
        ),
      };
    }
    return {
      reply: pickNatural(
        [
          `Para gestionar tus redes como community manager sin vivir pegada al celular: definí tus 4 pilares (educar, conectar, autoridad y venta), grabá por lotes una vez por semana y dedicá 15 minutos fijos al día a responder DMs y comentarios.`,
          `Contame para qué proyecto necesitás el contenido —Pilates, Coaching, Secretaría o digitales— y te armo pilares, ideas y un guion corto listo para grabar.`,
        ],
        input.history
      ),
    };
  }

  // 12b) MARKETING DIGITAL Y CRECIMIENTO DE NEGOCIOS DIGITALES
  if (topic === 'digital_marketing') {
    const digitalCats = new Set(['Membresías web', 'Productos digitales', 'Secretaria virtual']);
    const digitalMonthArs = s.currentStats.topIncomeCategories
      .filter((c) => digitalCats.has(c.category))
      .reduce((sum, c) => sum + c.amountArs, 0);
    const digitalPct =
      s.currentStats.incomeArs > 0
        ? Math.round((digitalMonthArs / s.currentStats.incomeArs) * 100)
        : 0;

    if (/\b(embudo\w*|funnel|lead\s+magnet|recurso\s+gratuito|newsletter|email\s+marketing|lista\s+de\s+correos?|landing)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Armá un embudo de 3 pasos: contenido que atrae -> un regalo útil (mini clase o checklist) a cambio del mail -> 3 mails cortos que llevan a tu oferta de entrada o membresía.`,
            `Captar mails propios con un recurso gratuito te permite vender tus productos digitales y membresías todas las semanas sin depender del algoritmo.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(copywriting|propuesta\s+de\s+valor|oferta\s+irresistible|posicionamiento|marca\s+personal|escalera\s+de\s+valor|ticket\s+promedio|vender\s+mas)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Ordená tu **escalera de valor**: un producto digital accesible para empezar, una membresía mensual constante y tus servicios 1:1 como opción premium con cupos limitados.`,
            `Vendé primero el resultado concreto que obtiene la clienta (menos dolor, más orden o más calma) antes de detallar horas o formato.`,
          ],
          input.history
        ),
      };
    }

    const mixLine =
      s.currentStats.incomeArs > 0
        ? `Hoy tus ingresos digitales/remotos representan el **${digitalPct}%** de ${s.currentStats.label} (${formatMoney(digitalMonthArs, 'ARS')}). `
        : '';

    return {
      reply: pickNatural(
        [
          `${mixLine}Para escalar sin agotarte: elegí una oferta digital estrella este mes, captá mails con un recurso gratis de entrada y automatizá el cobro recurrente.`,
          `${mixLine}Subí de a poco tu tarifa 1:1 y empujá ventas repetibles en tus webs (membresías y productos digitales) con un llamado a la acción claro cada semana.`,
        ],
        input.history
      ),
    };
  }

  // 13) DISEÑO Y DESARROLLO DE NEGOCIOS DIGITALES Y MEMBRESÍAS RECURRENTES
  if (topic === 'digital_memberships') {
    if (/\b(diseno\s+y\s+desarrollo|disenar|desarrollar|armar\s+(?:un\s+|mi\s+)?negocio\s+digital|validar|mvp\b|producto\s+minimo\s+viable|onboarding|arquitectura\s+de\s+oferta|stack\s+tecnologico|automatizacion\s+de\s+ventas)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Diseñá tu negocio digital en 4 pasos livianos: 1) elegí un problema puntual y un cliente ideal (**ICP**), 2) validalo con un **MVP** (versión mínima) o preventa antes de producir todo, 3) armá un **onboarding** (bienvenida) y entrega simple automatizada, y 4) usá herramientas livianas que cobren solas.`,
            `No inviertas meses desarrollando un curso o web gigante antes de vender: probá primero la promesa con un grupo beta de 5 a 10 personas, escuchá qué trabas reales tienen y recién después automatizá la entrega y el cobro.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(plataforma\w*|cobro\w*|comision\w*|hotmart|tiendup|kajabi|patreon|stripe|paypal|mercado\s+pago)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Para cobrar en pesos en Argentina lo más directo es **Mercado Pago Suscripciones** o **Tiendup**; para clientes del exterior, **Hotmart**, **PayPal** o **Stripe**. Un hábito clave: restá siempre la comisión de la plataforma y tus herramientas fijas para saber cuánta plata limpia te queda en mano.`,
            `Elegí la plataforma más simple que cobre sola todos los meses para no perseguir transferencias a mano: en Argentina suele rendir **Mercado Pago Suscripciones** o **Tiendup**, y para dólares **Hotmart** o **Patreon**.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(retencion|churn|baja\w*|renuev\w*|mantener|no\s+se\s+vayan|administr\w*|gestion\w*|organiz\w*)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Para administrar una membresía sin quemarte, mantené una promesa simple y repetible (por ejemplo, una clase o guía clave por semana) y mirá solo tres números al cerrar el mes: cuánta gente sigue activa, cuánta plata fija entra cada mes (en marketing le dicen MRR) y cuántas personas se dieron de baja (el famoso churn).`,
            `La clave para que la gente se quede en tu membresía no es subir mil videos: es dar poco contenido súper aplicable, recibirlas bien en los primeros 7 días y tener el cobro automático para que no dependas de recordar pagos.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(precio\w*|cobrar|cuanto|valor|plan\s+anual|mensual)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `En membresías conviene ofrecer un plan mensual accesible que se actualice cada 3 o 4 meses por inflación (si cobrás en pesos) o un valor fijo en dólares para afuera, más un plan anual con 2 meses de regalo: así asegurás plata por adelantado y bajás cancelaciones.`,
            `Para ponerle precio a un producto digital o membresía, pensá en el problema concreto que le ahorrás a tu clienta y chequeá que te alcance para cubrir plataforma, comisiones, Monotributo y tus horas de mantenimiento con ganancia real.`,
          ],
          input.history
        ),
      };
    }
    return {
      reply: pickNatural(
        [
          `En simple, un negocio digital sano se apoya en dos patas: productos digitales grabados que se venden todo el año sin entregar tu hora en vivo, y una membresía liviana que te da ingresos previsibles todos los meses. Separando su caja y restando las herramientas vas a ver clarito cuánto te rinde.`,
          `Para que tus productos digitales y membresías funcionen sin robarte la vida, probá la idea primero con un grupo chico de clientas que ya te conocen, automatizá el cobro y reservá un solo bloque fijo al mes para crear el contenido.`,
        ],
        input.history
      ),
    };
  }

  // 13b) PÁGINAS WEB Y NEGOCIOS ONLINE EXITOSOS
  if (topic === 'web_online_business') {
    if (/\b(seo|google|trafico\s+organico|buscadores|search\s+console|ga4|analitic\w*|metrica\w*)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Para que tu web traiga consultas sola desde Google (**SEO**, posicionamiento en buscadores): usá títulos claros con lo que busca tu clienta real, cargá tu ficha de **Google Business** si tenés servicio local, cuidá que cargue rápido en celular y medí en **GA4** (analítica gratuita de Google) cuántos clics llegan a tu botón principal o formulario.`,
            `En una web no hace falta mirar cien gráficos: solo controlá tres cosas al mes — cuántas personas entran desde el celular, cuántas hacen clic en tu llamado a la acción (**CTA**) y cuántas terminan reservando o comprando.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(checkout|pago\w*|comprar|carrito|no\s+vende|conversion|cro\b|landing|pagina\s+de\s+venta)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Una página de venta que convierte (**CRO**, mejora de conversión) se apoya en cuatro pilares: promesa clara arriba del todo en 5 segundos, prueba social real (testimonios o resultados), respuestas breves a las dudas más frecuentes y un único botón de compra o consulta bien visible desde el celular.`,
            `Si tu web recibe visitas pero pocas ventas, revisá tres frenos comunes: demasiados botones que distraen, formulario o pago con pasos de más, o falta de claridad sobre qué incluye y para quién es la oferta.`,
          ],
          input.history
        ),
      };
    }
    return {
      reply: pickNatural(
        [
          `Para construir una web y un negocio online exitosos, mantenela simple y pensada primero para celular (**UX**, experiencia de usuario): inicio que diga en 5 segundos qué hacés y a quién ayudás, prueba social real, un llamado a la acción claro y un camino corto hasta el pago o turno. Contame de cuál de tus negocios o webs hablamos y la revisamos paso a paso.`,
          `Una web rentable no es la más cargada, sino la más clara: página de inicio enfocada en tu propuesta de valor, sección sobre vos que genere confianza, oferta concreta con preguntas frecuentes y cobro sin fricción. ¿Cuál es el objetivo principal de la web que querés potenciar hoy?`,
        ],
        input.history
      ),
    };
  }

  // 13c) AUTOMATIZACIONES SEGÚN OBJETIVO Y PÚBLICO (POR NEGOCIO Y MARCA PERSONAL)
  if (topic === 'brand_automations') {
    if (/\b(pilates|alumn\w*|clase\w*)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Para tu marca de **Pilates**, lo que mejor funciona según el objetivo es: si buscás **captar**, DM automático en Instagram (con ManyChat) entregando una mini rutina gratis o info de horarios hacia WhatsApp; si buscás **retener**, recordatorio automático de clase/pago y bienvenida de los primeros 7 días para cada alumna nueva.`,
            `Con alumnas de Pilates conviene automatizar lo repetitivo (horarios, precios, turnos y recordatorio de renovación) y dejar siempre el toque humano en el seguimiento de cómo se sintieron después de clase.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(secretaria|coaching|client\w*|sesion\w*|b2b|emprended\w*)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Para **Secretaría virtual o Coaching**, un público ocupado valora rapidez y orden: armá un formulario corto que filtre necesidad + presupuesto, dispará un turno automático (**Calendly/Cal.com**) y enviá una confirmación con qué preparar antes de la llamada. Así solo atendés consultas calificadas sin perder horas en idas y vueltas.`,
            `El flujo ideal para servicios 1:1 es: contenido o web -> formulario breve de filtro -> agenda automática -> mail/WhatsApp de bienvenida con enlace y contrato o seña. Dejá sin automatizar la propuesta final y la charla humana.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(membresia|producto\w*\s+digital\w*|curso\w*|ebook\w*|tienda|evergreen)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Para **membresías y productos digitales**, automatizá el ciclo completo: recurso gratis -> secuencia de 3 a 5 mails que educa y resuelve objeciones (**Brevo o MailerLite**) -> cobro automático (**Mercado Pago/Hotmart/Stripe**) -> correo de bienvenida (**onboarding**) inmediato con el acceso.`,
            `Si tu objetivo es vender en piloto automático sin depender del algoritmo, conectá el pago con un **webhook** (aviso automático entre apps) que entregue el acceso y sume a la clienta a tu lista de seguimiento para retenerla o recomendarle el siguiente paso.`,
          ],
          input.history
        ),
      };
    }
    return {
      reply: pickNatural(
        [
          `Para elegir la automatización justa en cada uno de tus negocios o marcas personales, partí siempre de dos cosas: tu **objetivo** (captar consultas, filtrar y agendar, vender, dar bienvenida o retener) y tu **público** (qué canal usa más: Instagram DM, WhatsApp, email o web). Decime qué negocio o marca querés automatizar y qué querés lograr, y te armo el flujo con disparador, pasos y herramienta liviana.`,
          `No todas tus marcas necesitan la misma automatización: para públicos de redes rinde respuesta automática en DM hacia WhatsApp o recurso gratis; para clientes ejecutivos o 1:1, formulario filtro + agenda automática; y para productos digitales, mails de bienvenida + cobro recurrente. ¿Con cuál de tus negocios empezamos?`,
        ],
        input.history
      ),
    };
  }

  // 13d) NUTRICIÓN, FITNESS (GYM + CORRER + YOGA + MEDITACIÓN) Y METABOLISMO +40 (44 AÑOS)
  if (topic === 'womens_fitness_nutrition') {
    const fs = buildFitnessSummary(
      input.fitnessWorkouts || [],
      input.fitnessCheckins || [],
      input.fitnessProfile || null
    );
    const statsSnippet = (() => {
      const bits: string[] = [];
      if (fs.latestCheckin) {
        bits.push(`tu último registro marca **${formatKg(fs.latestCheckin.weightKg)}**`);
        if (fs.latestCheckin.waistCm > 0) bits.push(`cintura **${formatCm(fs.latestCheckin.waistCm)}**`);
        if (fs.weightDeltaFromStart !== null) {
          bits.push(`(${formatSignedDelta(fs.weightDeltaFromStart, 'kg')} desde el inicio)`);
        }
      }
      if (fs.weekWorkouts.length > 0) {
        bits.push(
          `esta semana llevás **${fs.weekGymCount}** gym, **${fs.weekRunCount}** corridas, **${fs.weekYogaCount}** yoga y **${fs.weekMeditationCount}** meditaciones`
        );
      }
      return bits.length > 0 ? ` Viendo tus datos: ${bits.join(', ')}.` : '';
    })();

    if (/\b(yoga|meditar|meditacion|respiracion|cortisol|estres|ansiedad|dormir|sueno|hambre\s+emocional)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Hacer **yoga y meditar** a los 44 años no es un "extra": es parte directa de bajar barriga. Cuando dormís poco o vivís acelerada sube el **cortisol** (hormona del estrés), y eso favorece grasa abdominal y antojos dulces; 10 a 15 minutos de respiración 4-6 o yoga suave bajan revoluciones y ayudan a que el cuerpo responda mejor al gym y al running.${statsSnippet}`,
            `Combinar **yoga y meditación** con tu fuerza y corridas protege tu sistema nervioso y evita quemarte. Usá los días de yoga para soltar cadera y espalda baja después de correr, y la meditación corta a la noche para mejorar el descanso.${statsSnippet}`,
          ],
          input.history
        ),
      };
    }

    if (/\b(nutricion|alimentacion|comer|comida|proteina|deficit|calorias|barriga|panza|grasa|antojos)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Para bajar de peso y grasa abdominal a los 44 sin perder músculo, priorizá tres cosas: **proteína en cada comida** (huevos, pollo, pescado, carne magra, yogur griego, legumbres), **mucha fibra** en verduras/semillas y un **déficit calórico suave** (no comas de menos, porque eso frena energía y sube antojos).${statsSnippet} Con gym y running, hidratate bien y dormí 7 a 8 horas.`,
            `A esta edad la barriga responde mucho mejor a **estabilidad glucémica** que a pasar hambre: armá platos con buena proteína primero, vegetales de colores, una porción justa de carbohidratos cerca del entrenamiento y grasas sanas (oliva, palta, nueces). Cuidar el alcohol y los dulces nocturnos acelera mucho el cambio en cintura.${statsSnippet}`,
          ],
          input.history
        ),
      };
    }

    return {
      reply: pickNatural(
        [
          `A los 44 años la combinación que tenés (**gym de fuerza + correr + yoga + meditación**) es ideal para bajar peso y cintura protegiendo tu metabolismo: priorizá 2 a 3 días de fuerza con sobrecarga progresiva, 2 trotes suaves en **zona 2** (ritmo que te deje hablar), y sumá yoga y meditación para bajar estrés y recuperar mejor.${statsSnippet} Acordate de mirar **cintura, abdomen, fuerza y cómo te queda la ropa**, no solo la balanza.`,
          `Si querés bajar barriga sin quemarte, alterná días exigentes de gym con trotes suaves, **yoga** para movilidad y 10–15 minutos de **meditación** para regular el cortisol.${statsSnippet} Y si sentís estancamiento o mucho cansancio, conviene charlar con tu médica sobre tiroides, hierro/ferritina, vitamina D y glucemia/insulina en ayunas.`,
        ],
        input.history
      ),
    };
  }

  // 14) ORGANIZACIÓN Y GESTIÓN DEL TIEMPO
  if (topic === 'time_organization') {
    if (/\b(procrastin\w*|cuesta\s+arrancar|pospong\w*|dejo\s+para\s+despues|bloqueo)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Cuando procrastinás casi nunca es vagancia: pasa porque la tarea se ve gigante o confusa y el cerebro la esquiva. Partila en un paso chiquitito de **10 o 15 minutos** con temporizador; una vez que arrancás, casi toda la resistencia desaparece.`,
            `Para cortar la procrastinación, elegí esa sola cosa que venís esquivando, definí el primer micro-paso concreto (abrir el archivo o escribir tres líneas) y hacelo antes de mirar WhatsApp o redes.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(semana|agenda|muchas\s+cosas|varios\s+trabajos|bloques|time\s*block\w*|planificar|rutina\w*)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Cuando combinás varios sombreros (clases, trabajo asincrónico, coaching y proyectos digitales), lo que mejor funciona es armar **bloques por tipo de tarea** (en inglés le dicen time-blocking): por ejemplo, clases en horarios fijos, otro bloque cerrado para Secretaría virtual sin interrupciones, y un rato semanal intocable para crear tus digitales y ordenar números.`,
            `Planificá tu semana el domingo o lunes temprano en 15 minutos: primero reservá tus horarios fijos y descansos, después elegí solo **3 prioridades reales por día** y juntá tareas parecidas (como responder mensajes, facturar o grabar) para hacerlas todas juntas de una vez.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(prioriz\w*|pendientes|lista\s+de\s+tareas|no\s+me\s+alcanza|foco|concentrar\w*)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Si tenés una lista eterna de pendientes, usá una regla muy simple (la llaman 80/20): casi siempre hay solo **2 o 3 tareas clave** que realmente mueven tus ingresos o tu tranquilidad. Hacé esas primero y el resto pasalo para otro día sin culpa.`,
            `Para cuidar tu foco, trabajá en bloques de **45 a 60 minutos** con el celular boca abajo y una sola tarea abierta; cortar cada 10 minutos a mirar mensajes te hace perder más de un tercio del día.`,
          ],
          input.history
        ),
      };
    }
    return {
      reply: pickNatural(
        [
          `Organizarte bien no es llenar cada minuto libre, sino darle un lugar claro a lo importante: **3 prioridades por día**, bloques temáticos para no saltar de una cosa a otra y 15 minutos a fin de semana para acomodar la siguiente.`,
          `Contame qué parte de tu semana sentís más desordenada —clases, Secretaría, crear contenido o descansos— y armamos juntas un esquema simple que puedas sostener de verdad.`,
        ],
        input.history
      ),
    };
  }

  // 15) ADMINISTRACIÓN DE NEGOCIOS, PYMES Y COACH DE NEGOCIOS
  if (topic === 'business_coach') {
    if (/\b(pyme\w*|costos?\s+fijos|costos?\s+variables|margen\s+de\s+contribucion|capital\s+de\s+trabajo|flujo\s+de\s+caja\s+proyectado|proveedores|kpi\w*|tablero)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `En una PyME la salud financiera se ordena con tres números fijos: **costos fijos** (lo que pagás aunque no vendas), **margen de contribución** (lo que deja cada venta tras costos variables) para calcular tu **punto de equilibrio**, y un **flujo de caja proyectado** a 30 y 90 días para negociar con proveedores y no quedarte sin liquidez.`,
            `Armá un tablero mínimo mensual con 4 **KPIs** (indicadores clave): facturación neta, margen real por servicio o línea, costo fijo sobre ingresos y días de caja disponibles (**capital de trabajo**). Con esos cuatro ves rápido si la PyME gana plata de verdad o solo mueve volumen.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(sop\b|procesos?\s+(?:del\s+negocio|internos)|estandariz\w*)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Para dejar de resolver todo de memoria y poder delegar en una PyME o negocio propio, documentá **SOPs** (procesos paso a paso) solo de lo que repetís todas las semanas: alta de clientes, cobranza, facturación y entrega.`,
            `Empezá por un checklist corto de 5 pasos en un documento compartido para la tarea que más tiempo te consume; cuando está escrito, cualquiera puede ayudarte sin depender de que le expliques todo de cero.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(mezclar|separar|administracion\s+(?:de\s+)?(?:mi\s+|un\s+)?(?:negocio|pyme|empresa)|ordenar\s+(?:el\s+|mi\s+|la\s+)?(?:negocio|pyme)|finanzas\s+del\s+negocio)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `La regla más simple y sanadora para tu negocio o PyME es separar dos bolsillos: todo lo que cobrás entra a la cuenta del negocio, de ahí pagás herramientas, proveedores, Monotributo y apartás un 10 o 15% de respaldo, y un día fijo del mes te transferís tu propio "sueldo" a tu cuenta personal.`,
            `Para ordenar tu negocio sin marearte, no gastes directo desde la cuenta donde te pagan las clientas: definí un día fijo para pasarte tu sueldo personal, dejá separado el Monotributo y mirá qué actividad te deja mejor ganancia por hora trabajada.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(cliente\w*|no\s+me\s+paga|sena|cancelacion\w*|politica|fidelizar|conseguir\s+clientes)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `En servicios como Pilates, Coaching o Secretaría virtual te cuida muchísimo acordar reglas simples por escrito antes de arrancar: pago adelantado del pack o seña para guardar el turno, y aviso mínimo de 24 horas para reprogramar sin perder la clase.`,
            `Para atraer mejores clientes sin regalar tu hora, mostrá resultados concretos y ofrecé paquetes cerrados (un abono mensual o un pack asincrónico) en lugar de vender horas sueltas.`,
          ],
          input.history
        ),
      };
    }
    if (/\b(escalar|delegar|diversificar|rentab\w*|modelo\s+de\s+negocio)\b/.test(normQ)) {
      return {
        reply: pickNatural(
          [
            `Escalar no es trabajar el doble de horas: es ganar más sin depender solo de tu reloj. Para eso conviene ordenar tus procesos repetitivos (**SOPs**), subir de a poco el valor de tu tiempo uno a uno y sumar membresías o productos digitales que se vendan varias veces con el mismo esfuerzo.`,
            `Cada tres meses mirá qué actividad te deja más plata limpia por cada hora real que le dedicás y poné ahí el foco; lo que te cansa mucho y deja poco conviene subirlo de precio o rearmarlo en paquete.`,
          ],
          input.history
        ),
      };
    }
    return {
      reply: pickNatural(
        [
          `Como dueña de tu propio trabajo o PyME, tu mayor capital es cuidar tu ganancia limpia, tu caja y tu energía. ¿Querés que revisemos precios, costos/punto de equilibrio, procesos, reglas con clientes o cómo escalar un servicio?`,
          `Contame qué parte de tu negocio o PyME querés destrabar hoy —precios, flujo de caja, delegación, clientes o digitales— y lo bajamos a un paso simple y concreto.`,
        ],
        input.history
      ),
    };
  }

  // 13) CONVERSACIÓN ABIERTA, MEMORIA CONTEXTUAL Y DUDAS HUMANAS
  const fallbackMemoryReply = tryAnswerFromSavedMemories(question, input.memories, false);
  if (fallbackMemoryReply) {
    return { reply: fallbackMemoryReply };
  }

  if (/\b(que\s+opinas|que\s+hago|ayud\w*|no\s+se\s+que|decime|vos\s+que\s+decis|como\s+ves)\b/.test(normQ)) {
    return {
      isFallbackReply: true,
      reply: pickNatural(
        [
          `Sin conexión no puedo analizar bien ese caso puntual. Contame en una frase corta si es sobre tus números, precios, agenda, webs o automatizaciones — o volvé a preguntármelo cuando tengas internet así te respondo en detalle.`,
          `Ahora estoy sin internet y necesito leer mejor tu duda para no responderte cualquier cosa. Cuando vuelva la conexión mandámela tal cual, o decime en breve qué tema querés ver.`,
        ],
        input.history
      ),
    };
  }

  return {
    isFallbackReply: true,
    reply: pickNatural(
      [
        `Sin internet solo tengo respuestas puntuales de tus datos cargados y no llegué a responder exacto eso que me preguntaste. Volvé a preguntármelo cuando tengas conexión o decime en una frase corta si es sobre tus números, precios, agenda, webs o automatizaciones.`,
        `No quiero responderte cualquier cosa: ahora estoy en modo sin conexión y esta consulta necesita lectura completa. Reintentala con internet o contame brevemente qué tema puntual necesitás.`,
      ],
      input.history
    ),
  };
}

function sanitizeMemoryFactKeyLocal(raw: string): string {
  const clean = normalizeText(raw)
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return clean || `nota_${Date.now().toString(36)}`;
}

function tryExtractOfflineMemoryNote(question: string): ClaraMemoryDraft | null {
  const trimmed = question.trim();
  if (!trimmed || trimmed.includes('?') || trimmed.length < 10) return null;
  const norm = normalizeText(trimmed);

  // Only capture explicit memory-saving requests; never swallow declarative questions, problems, or advice requests.
  const explicitLead = trimmed.match(
    /^(?:che\s+)?(?:clara[,!\s]+)?(?:acordate|acuerdate|recorda|recordá|anota|anotá|tene\s+en\s+cuenta|tené\s+en\s+cuenta|no\s+te\s+olvides|para\s+futuras\s+(?:consultas|charlas)|para\s+que\s+sepas)\s+(?:que\s+)?(.+)$/i
  );
  if (!explicitLead?.[1]) return null;

  const looksLikeProblemOrQuestion =
    /\b(no\s+se|que\s+hago|que\s+me\s+conviene|no\s+funciona|no\s+convierte|no\s+vende|no\s+me\s+pagan|me\s+cuesta|necesito\s+ayuda|necesito\s+saber|ayuda(?:me)?|como\s+puedo|como\s+hago|conviene|recomendas|sugeris|opinas|pocas\s+visitas|pocas\s+ventas|no\s+se\s+como)\b/.test(
      norm
    );
  if (looksLikeProblemOrQuestion) return null;

  const rawContent = explicitLead[1].trim();
  if (!rawContent || rawContent.length < 8) return null;

  const contentNorm = normalizeText(rawContent);
  let category: ClaraMemoryCategory = 'otro';
  let topic = 'Nota guardada';

  if (/\b(web|sitio|pagina|pilates|estudio|secretaria|clienta|alumna|membresia|tienda|producto|coaching|marca\s+personal|marcas?|publico|audiencia|objetivo|automatiz)\b/.test(contentNorm)) {
    category = 'negocio';
    if (/\b(automatiz)\b/.test(contentNorm)) topic = 'Automatizaciones por marca';
    else if (/\b(web|sitio|tienda|membresia|marca\s+personal|marcas?)\b/.test(contentNorm)) topic = 'Webs y marcas personales';
    else if (/\bpilates|estudio\b/.test(contentNorm)) topic = 'Clases de Pilates';
    else if (/\bsecretaria\b/.test(contentNorm)) topic = 'Secretaria virtual';
    else topic = 'Negocio y servicios';
  } else if (/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo|horario|turno|semana|cumple)\b/.test(contentNorm)) {
    category = 'agenda';
    topic = 'Agenda y horarios';
  } else if (/\b(prefiero|me gusta|no quiero|siempre prefiero)\b/.test(contentNorm)) {
    category = 'preferencia';
    topic = 'Preferencia personal';
  } else if (/\b(ahorr|dolar|peso|euro|banco|mercado pago|monotributo|sueldo|meta|viaj)\b/.test(contentNorm)) {
    category = 'finanzas';
    topic = 'Contexto financiero';
  } else {
    category = 'personal';
    topic = 'Contexto personal';
  }

  const keyWords = contentNorm
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !/^(para|como|pero|donde|cuando|porque|estos|estas|tengo|sobre|entre)$/.test(w))
    .slice(0, 4);
  const factKey = sanitizeMemoryFactKeyLocal(`${category}_${keyWords.join('_') || topic}`);

  return {
    factKey,
    category,
    topic,
    content: rawContent.slice(0, 300),
    sourceSnippet: trimmed.slice(0, 160),
    active: true,
  };
}

function tryAnswerFromSavedMemories(
  question: string,
  memories: ClaraMemory[] | undefined,
  requireExplicitRecallCue: boolean
): string | null {
  const activeMemories = (memories || []).filter((m) => m.active !== false && m.content);
  if (activeMemories.length === 0) return null;

  const norm = normalizeText(question);
  const isExplicitRecall =
    /\b(te\s+acordas|acordas|que\s+sabes\s+de\s+mi|que\s+te\s+conte|que\s+recordas|que\s+anotaste|lo\s+que\s+te\s+dije|cuales\s+eran\s+mis|como\s+se\s+llamaba|donde\s+daba|que\s+te\s+hable)\b/.test(
      norm
    );

  if (requireExplicitRecallCue && !isExplicitRecall) {
    return null;
  }

  const stopWords = new Set([
    'para', 'como', 'cual', 'cuales', 'donde', 'cuando', 'porque', 'sobre', 'entre',
    'tengo', 'tenia', 'acordas', 'recordas', 'conte', 'dije', 'sabes', 'clara', 'hola',
    'esto', 'esta', 'este', 'unos', 'unas', 'eran', 'llamaba', 'queria', 'quiero',
  ]);
  const tokens = norm
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t));

  const minMatches = requireExplicitRecallCue ? 1 : 2;
  const filteredTokens = requireExplicitRecallCue ? tokens : tokens.filter((t) => t.length >= 4);

  const scored = activeMemories
    .map((m) => {
      const hay = normalizeText(`${m.topic} ${m.content} ${m.category}`);
      let score = 0;
      for (const tok of filteredTokens) {
        if (hay.includes(tok)) score += 1;
      }
      return { m, score };
    })
    .filter((entry) => entry.score >= minMatches)
    .sort((a, b) => b.score - a.score);

  if (scored.length > 0) {
    const top = scored.slice(0, 3).map((e) => `• **${e.m.topic}**: ${e.m.content}`);
    return `Sí, me acuerdo de esto que charlamos:\n${top.join('\n')}`;
  }

  if (isExplicitRecall) {
    const top = activeMemories.slice(0, 5).map((m) => `• **${m.topic}**: ${m.content}`);
    return `Esto es lo que tengo guardado de nuestras charlas anteriores:\n${top.join('\n')}`;
  }

  return null;
}

export function askClaraOffline(input: ClaraAdvisorInput): string {
  return askClaraWithActions(input).reply;
}
