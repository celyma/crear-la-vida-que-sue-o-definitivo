import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  parseGoalMeta,
  type ArgentinaBenchmarksData,
  type Budget,
  type CurrencyCode,
  type ExchangeRatesData,
  type Goal,
  type GoalContribution,
  type Invoice,
  type Transaction,
  type TransactionType,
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
  benchmarks?: ArgentinaBenchmarksData | null;
  defaultCurrency: CurrencyCode;
  question: string;
  history?: AssistantChatHistoryItem[];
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

export interface ClaraAdvisorResult {
  reply: string;
  transactionToCreate?: ClaraParsedTransactionPayload;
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
    return `**${arsTxt}** (sin cotización local cacheada aún para USD oficial/EUR)`;
  }
  const usd = convertAmount(arsAmount, 'ARS', 'USD', ratesData);
  const eur = convertAmount(arsAmount, 'ARS', 'EUR', ratesData);
  if (usd === null || eur === null) {
    return `**${arsTxt}**`;
  }
  return `**${arsTxt}** (≈ **${formatMoney(usd, 'USD')} oficial** · **${formatMoney(eur, 'EUR')}**)`;
}

function formatFxRatesLine(ratesData: ExchangeRatesData | null): string | null {
  if (!ratesData) return null;
  const arsPerUsd = ratesData.rates.ARS;
  const arsPerEur = roundMoney(ratesData.rates.ARS / ratesData.rates.EUR);
  return `Cotización oficial guardada: **1 USD = $ ${arsPerUsd.toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ARS** · **1 EUR = $ ${arsPerEur.toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ARS**`;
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

function parseMoneyMention(
  question: string,
  fallbackCurrency: CurrencyCode,
  minAmount = 100
): { amount: number; currency: CurrencyCode; matchedText?: string } | null {
  const norm = normalizeText(question);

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
  // Remove date tokens, command verbs, money tokens, type words and leading/trailing noise
  let text = strippedRaw
    .replace(/\b(20\d{2}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}(?:[/-]20\d{2})?)\b/gi, ' ')
    .replace(/\b(hoy|ayer|anteayer)\b/gi, ' ')
    .replace(
      /\b(?:el\s+)?\d{1,2}\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+(?:de\s+|del\s+)?20\d{2})?\b/gi,
      ' '
    )
    .replace(/\b(?:el\s+d[ií]a|el)\s+\d{1,2}\b/gi, ' ')
    .replace(
      /^(?:che\s+)?(?:clara[,!\s]+)?(?:porfa[,!\s]+|por favor[,!\s]+)?/i,
      ''
    )
    .replace(
      /\b(?:anotame|anota|anotá|cargame|carga|cargá|registrame|registra|registrá|agregame|agrega|agregá|sumame|suma|sumá|ingresame|ingresa|ingresá|poneme|pone|poné|guardame|guarda|guardá|meteme|mete|meté|gaste|gasté|pague|pagué|compre|compré|cobre|cobré|recibi|recibí|facture|facturé|vendi|vendí)\b/gi,
      ' '
    )
    .replace(
      /\b(?:un|una)?\s*(?:nuevo\s+|nueva\s+)?(?:gasto|egreso|ingreso|entrada|movimiento|compra|pago|cobro)\b/gi,
      ' '
    );

  if (matchedAmountText) {
    const escaped = matchedAmountText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(escaped, 'gi'), ' ');
  }

  text = text
    .replace(/(?:us\$|u\$s|usd|€|\$)\s*\d[\d.,]*(?:\s*(?:millones?|mill[oó]n|mil|k))?/gi, ' ')
    .replace(/\b\d[\d.,]*\s*(?:mil|k|millones?|usd|u\$s|us\$|d[oó]lares?|euros?|eur|pesos?|ars)\b/gi, ' ')
    .replace(/\b(?:usd|u\$s|us\$|d[oó]lares?|euros?|eur|pesos?|ars)\b/gi, ' ')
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

  if (!text || text.length < 2 || /^\d+$/.test(text)) {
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
    /\b(anotame|anota|cargame|carga|registrame|registra|agregame|agrega|sumame|suma|ingresame|ingresa|poneme|pone|guardame|guarda|meteme|mete)\b/.test(
      norm
    );
  const hasPastActionVerb =
    /\b(gaste|pague|compre|transferi|me debitaron|cobre|recibi|facture|vendi|me pagaron|me entraron|gane)\b/.test(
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
  } else if (/\b(cobre|recibi|facture|vendi|me pagaron|me entraron|gane)\b/.test(normNoDateOrNotes)) {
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
    source: 'INDEC (referencia local)',
    isLive: false,
  },
  comercio: {
    agreement: 'CCT 130/75 Empleados de Comercio (FAECYS)',
    category: 'Administrativo A (inicial conformado)',
    fullTimeGrossArs: 1_418_103,
    partTimeGrossArs: 709_051,
    periodLabel: '2026-Q4',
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
    periodLabel: '2026-12',
  },
  marketHourlyRatesArs: {
    secretariaRemota: { min: 7_500, max: 13_500 },
    pilatesPresencial: {
      min: 10_000,
      max: 20_000,
      commissionRange: '40% al 60% del abono por alumno',
    },
    pilatesOnline: { min: 11_000, max: 22_000 },
  },
};

function detectTopic(question: string, history?: AssistantChatHistoryItem[]): IntentTopic {
  const norm = normalizeText(question);

  // Pure greetings / polite closings first (never attach unsolicited stats!)
  if (
    /^(?:hola+|holi+|holis|buen\s+dia|buenos\s+dias|buenas\s+tardes|buenas\s+noches|buenas|hey|che\s+clara|clara|como\s+estas|como\s+andas|que\s+tal|todo\s+bien|gracias|mil\s+gracias|muchas\s+gracias|genial|perfecto|joya|dale|ok|okey|listo|beso|chau|hasta\s+luego|nos\s+vemos)[!.,?\s]*$/i.test(
      norm
    ) ||
    (/^(?:hola+|buen\s+dia|buenos\s+dias|buenas\s+tardes|buenas\s+noches)\b/.test(norm) &&
      norm.length <= 42 &&
      !/\b(monotributo|dolar|euro|comercio|jubil|costo|hora|pilates|secretaria|gasto|ingreso|ahorro|meta|viaj)\b/.test(
        norm
      ))
  ) {
    return 'small_talk';
  }

  // Comercio CCT 130/75 part-time / full-time salary comparison
  if (
    /\b(comercio|empleado de comercio|empleada de comercio|cct\s*130|faecys|part\s*time|full\s*time|medio\s*tiempo|jornada\s*completa|comparar\s+sueldo|sueldo\s+de\s+comercio)\b/.test(
      norm
    )
  ) {
    return 'comercio_comparison';
  }

  // Jubilación, edad, aportes ANSES y trámites
  if (
    /\b(jubil\w*|anses|puam|aportes\s+jubilatorios|edad\s+jubilatoria|haber\s+minimo|superar\s+la\s+minima|mas\s+que\s+la\s+minima|tramite\w*\s+jubil)\b/.test(
      norm
    )
  ) {
    return 'retirement';
  }

  // Costo de vida hoy e inflación
  if (
    /\b(costo\s+de\s+vida|canasta\s+basica|cbt|cba|cuanto\s+cuesta\s+vivir|cuanto\s+necesito\s+para\s+vivir|inflacion)\b/.test(
      norm
    )
  ) {
    return 'cost_of_living';
  }

  // Tarifas / valor hora de sus servicios
  if (
    /\b(pilates|secretaria|remota|remoto|presencial|online|estudio|valor\s+hora|por\s+hora|la\s+hora|tarifa|cobrar|honorario|arancel|clase|presupuesto\s+por|precio\s+por)\b/.test(
      norm
    )
  ) {
    return 'hourly_rate';
  }

  // Monotributo ARCA
  if (
    /\b(monotributo|afip|arca|factur|recategor|tope|categoria\s*[abc]|cat\.?\s*[abc]|ingresos\s+brutos|iibb|comprobante|factura\s+[ce]|impuesto)\b/.test(
      norm
    )
  ) {
    return 'monotributo';
  }

  // Viajes / compras grandes
  if (
    /\b(vacacion|viaj|escapada|verano|invierno|mudar|mudanza|comprar|compro|gasto\s+grande|celular|compu|notebook|me\s+conviene\s+ir|me\s+recomendas\s+ir|puedo\s+irme)\b/.test(
      norm
    )
  ) {
    return 'travel_purchase';
  }

  // Metas y ahorro
  if (
    /\b(ahorr|meta|metas|frasco|mercado\s+pago|colchon|emergencia|repart|separar\s+por\s+mes|cuanto\s+guardar)\b/.test(
      norm
    )
  ) {
    return 'savings_goals';
  }

  // Dólar oficial / Euro / conversión
  if (/\b(dolar|usd|euro|eur|cotizacion|cambio|moneda|oficial|divisa)\b/.test(norm)) {
    return 'rates_currency';
  }

  // Gastos / ingresos / presupuesto del mes
  if (
    /\b(gasto|gastos|presupuesto|papa|wifi|servicios|fijo|variable|en\s+que\s+se\s+me\s+va|en\s+que\s+gaste|balance|cierre|como\s+vengo|como\s+estoy|ingresos|ganancias|supermercado)\b/.test(
      norm
    )
  ) {
    return 'expenses_budgets';
  }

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

function getForeignHoldingsNote(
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
  return `Aparte tenés ${parts.join(' y ')} en metas${ratesData ? '' : ' (sin cotización local aún)'}.`;
}

export function askClaraWithActions(input: ClaraAdvisorInput): ClaraAdvisorResult {
  const question = input.question.trim();
  const s = buildBaselineSnapshot(input);
  const { ratesData } = input;
  const bm = input.benchmarks || FALLBACK_BENCHMARKS;
  const monoScales = bm.monotributo?.scales || MONOTRIBUTO_SCALES;
  const normQ = normalizeText(question);

  // 0) CHAT-DRIVEN TRANSACTION CREATION ("anotame un gasto / ingreso ...")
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
    const isSamePeriod = p.date.startsWith(input.selectedPeriod);
    const arsDelta = toArs(p.amount, p.currency, ratesData);
    const updatedMarginArs = isSamePeriod
      ? roundMoney(s.currentStats.marginArs + (p.type === 'income' ? arsDelta : -arsDelta))
      : s.currentStats.marginArs;

    const fxInline =
      p.currency === 'ARS' && ratesData
        ? ` (≈ ${formatMoney(convertAmount(p.amount, 'ARS', 'USD', ratesData) || 0, 'USD')} oficial · ${formatMoney(convertAmount(p.amount, 'ARS', 'EUR', ratesData) || 0, 'EUR')})`
        : '';

    const typeWord = p.type === 'income' ? 'ingreso' : 'egreso';
    const marginNote = isSamePeriod
      ? `Saldo de ${s.currentStats.label}: **${formatMoney(updatedMarginArs, 'ARS')}**.`
      : `Cargado en **${p.date.slice(0, 7)}**.`;

    return {
      transactionToCreate: p,
      reply: [
        `Listo, anoté tu **${typeWord}**:`,
        `• **${p.category}** · ${p.description}: **${formatMoney(p.amount, p.currency)}**${fxInline}`,
        `• **Fecha:** ${formatDateLabelEs(p.date, s.now)} · **Nota:** ${p.notes}`,
        marginNote,
      ].join('\n'),
    };
  }

  const topic = detectTopic(question, input.history);
  const monthIncomeTxt = formatMoney(s.refIncomeArs, 'ARS');
  const monthFixedTxt = formatMoney(s.refFixedArs, 'ARS');
  const monthVarTxt = formatMoney(s.refVariableArs, 'ARS');
  const monthExpTxt = formatMoney(s.refExpenseArs, 'ARS');
  const monthMarginTxt = formatMoney(s.refMarginArs, 'ARS');
  const hasAnyData =
    input.transactions.length > 0 || s.activeGoals.length > 0 || input.invoices.length > 0;

  // 1) SALUDOS Y DESPEDIDAS — BREVES Y SIN TEXTO EXTRA NO PEDIDO
  if (topic === 'small_talk') {
    if (/\b(gracias|mil gracias|muchas gracias|genial|perfecto|joya|dale|ok|okey|listo)\b/.test(normQ)) {
      return { reply: `¡De nada! Cuando necesites anotar algo o consultar un número, avisame.` };
    }
    if (/\b(chau|nos vemos|hasta luego|beso)\b/.test(normQ)) {
      return { reply: `¡Chau! Que tengas lindo día, acá estoy cuando me necesites.` };
    }
    if (/\b(buen dia|buenos dias)\b/.test(normQ)) {
      return { reply: `¡Buen día! ¿Cómo estás? Decime en qué te ayudo hoy.` };
    }
    if (/\b(buenas tardes)\b/.test(normQ)) {
      return { reply: `¡Buenas tardes! ¿Cómo venís hoy? Decime qué necesitás.` };
    }
    if (/\b(buenas noches)\b/.test(normQ)) {
      return { reply: `¡Buenas noches! ¿En qué te ayudo hoy?` };
    }
    return { reply: `¡Hola! ¿Cómo estás? Decime qué querés anotar o consultar.` };
  }

  // Topics that work cleanly with live Argentine references even with 0 user transactions
  const zeroDataOkTopics: IntentTopic[] = [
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
      reply: `Todavía no tenés movimientos en ${s.currentStats.label}. Decime *"anotame un gasto..."* o *"anotame un ingreso..."* y lo cargo en el acto.`,
    };
  }

  // 2) SUELDO EMPLEADOS DE COMERCIO (CCT 130/75 PART-TIME vs FULL-TIME + COMPARATIVA)
  if (topic === 'comercio_comparison') {
    const fullArs = bm.comercio.fullTimeGrossArs;
    const partArs = bm.comercio.partTimeGrossArs;
    const fxRates = formatFxRatesLine(ratesData);

    const lines = [
      `**Referencia Empleados de Comercio (${bm.comercio.category} · ${bm.comercio.periodLabel}):**`,
      `• **Full-Time (48 hs/sem):** ${formatArsWithFx(fullArs, ratesData)}/mes`,
      `• **Part-Time (24 hs/sem):** ${formatArsWithFx(partArs, ratesData)}/mes`,
    ];

    if (s.refIncomeArs > 0) {
      const diffPartPct = Math.round(((s.refIncomeArs - partArs) / partArs) * 100);
      const diffFullPct = Math.round(((s.refIncomeArs - fullArs) / fullArs) * 100);
      const partTxt =
        diffPartPct >= 0
          ? `**${diffPartPct}% arriba** del Part-Time`
          : `**${Math.abs(diffPartPct)}% abajo** del Part-Time`;
      const fullTxt =
        diffFullPct >= 0
          ? `**${diffFullPct}% arriba** del Full-Time`
          : `**${Math.abs(diffFullPct)}% abajo** del Full-Time`;
      lines.push(
        `• **Tu ingreso (${s.currentStats.label}):** ${formatArsWithFx(
          s.refIncomeArs,
          ratesData
        )} → estás ${partTxt} y ${fullTxt}.`
      );
    } else {
      lines.push(
        `• Cargá tus ingresos del mes para compararlos directo contra el Part-Time y el Full-Time.`
      );
    }
    if (fxRates) lines.push(`• ${fxRates}`);
    return { reply: lines.join('\n') };
  }

  // 3) COSTO DE VIDA HOY EN ARGENTINA + IPC INDEC
  if (topic === 'cost_of_living') {
    const cbtAdult = bm.costOfLiving.cbtAdultArs;
    const cbaAdult = bm.costOfLiving.cbaAdultArs;
    const cbtFamily = bm.costOfLiving.cbtFamilyArs;
    const ipcMes = bm.inflation.monthlyPct.toLocaleString('es-AR', { maximumFractionDigits: 1 });
    const ipcAnual = bm.inflation.interannualPct.toLocaleString('es-AR', { maximumFractionDigits: 1 });

    const lines = [
      `**Costo de vida hoy en Argentina (${bm.costOfLiving.source} · ${bm.costOfLiving.periodLabel}):**`,
      `• **Canasta Básica Total (1 adulto):** ${formatArsWithFx(cbtAdult, ratesData)}/mes (alimentaria CBA: ${formatMoney(cbaAdult, 'ARS')})`,
      `• **Canasta familia tipo (4 pers.):** ${formatArsWithFx(cbtFamily, ratesData)}/mes`,
      `• **Inflación IPC (${bm.inflation.isLive ? 'INDEC en vivo' : 'último dato'}):** **${ipcMes}% mensual** · **${ipcAnual}% interanual**.`,
    ];

    if (s.refExpenseArs > 0) {
      lines.push(
        `• **Tu gasto mensual real (${s.currentStats.label}):** ${formatArsWithFx(
          s.refExpenseArs,
          ratesData
        )} (fijos ${monthFixedTxt} · variables ${monthVarTxt}).`
      );
    }
    return { reply: lines.join('\n') };
  }

  // 4) JUBILACIÓN: EDAD, MÍNIMA, TRÁMITES Y FONDO PROPIO
  if (topic === 'retirement') {
    const r = bm.retirement;
    const retGoals = s.activeGoals.filter((g) => {
      const n = normalizeText(`${g.name} ${g.description}`);
      return /\b(jubil|retiro|futuro)\b/.test(n) || g.illustration === 'jubilacion';
    });
    const retSavedArs = sumMoney(retGoals.map((g) => toArs(g.savedAmount, g.currency, ratesData)));
    const monthlySuggest =
      s.refMarginArs > 0
        ? Math.max(25_000, roundMoney(s.refMarginArs * 0.25))
        : s.refIncomeArs > 0
        ? roundMoney(s.refIncomeArs * 0.1)
        : 50_000;

    const lines = [
      `**Jubilación en Argentina (${r.periodLabel}):**`,
      `• **Edad:** **${r.femaleAge} años mujeres** / **${r.maleAge} años hombres** con **${r.requiredYears} años de aportes** (o **PUAM** a los ${r.puamAge} años al 80% de la mínima).`,
      `• **Mínima ANSES + bono hoy:** ${formatArsWithFx(r.totalMinPensionArs, ratesData)}/mes.`,
      `• **Trámites para cobrar más que la mínima:**`,
      `  1. Revisá **Mi ANSES → Historia Laboral** que estén acreditados todos tus aportes SIPA del Monotributo (${formatMoney(monoScales.A.sipaArs, 'ARS')}/mes) y años en relación de dependencia.`,
      `  2. Pedí **Reconocimiento de Servicios** en ANSES 6 meses antes de la edad y presentá todos los recibos que mejoren tus últimos 10 años.`,
      `• **Fondo propio anticipado:** como en Monotributo Cat. A el haber estatal queda cerca de la mínima, separá ${formatArsWithFx(
        monthlySuggest,
        ratesData
      )}/mes en tu meta **Jubilación** (hoy llevás ${formatArsWithFx(retSavedArs, ratesData)}).`,
    ];
    return { reply: lines.join('\n') };
  }

  // 5) VALOR HORA PARA SUS 3 SERVICIOS (SECRETARIA REMOTA, PILATES PRESENCIAL ESTUDIO, PILATES ONLINE)
  if (topic === 'hourly_rate') {
    const baseCostArs =
      s.refExpenseArs > 0 ? s.refExpenseArs : bm.costOfLiving.cbtAdultArs;
    const costOriginLabel =
      s.refExpenseArs > 0
        ? `tus gastos (${monthExpTxt})`
        : `Canasta Básica adulto (${formatMoney(baseCostArs, 'ARS')}, aún sin gastos cargados)`;

    const ipcRate = Math.max(0, bm.inflation.monthlyPct) / 100;
    const inflationAdjustedCost = roundMoney(baseCostArs * (1 + ipcRate));
    const savings20 = roundMoney(inflationAdjustedCost * 0.2);
    const alreadyHasMono = input.transactions.some(
      (t) => t.type === 'expense' && (t.category === 'Monotributo' || /monotributo/i.test(t.description))
    );
    const monoProvision = alreadyHasMono ? 0 : monoScales.A.totalServicesArs;
    const totalNeededArs = roundMoney(inflationAdjustedCost + savings20 + monoProvision);

    const parsedHours = parseHoursMention(question) || 60;
    const floorHourlyArs = Math.ceil(totalNeededArs / parsedHours / 100) * 100;

    const asksSecretaria = /\b(secretaria|remota|remoto|virtual|asistente)\b/.test(normQ);
    const asksPresencial = /\b(presencial|estudio|estudios)\b/.test(normQ);
    const asksOnline = /\b(online|zoom|virtual)\b/.test(normQ) && /\bpilates\b/.test(normQ);
    const asksPilates = /\bpilates\b/.test(normQ);
    const specificCount =
      (asksSecretaria ? 1 : 0) + (asksPresencial ? 1 : 0) + (asksOnline ? 1 : 0);

    const secSuggest = Math.max(floorHourlyArs, bm.marketHourlyRatesArs.secretariaRemota.min);
    const pilEstSuggest = Math.max(
      floorHourlyArs,
      roundMoney((bm.marketHourlyRatesArs.pilatesPresencial.min + bm.marketHourlyRatesArs.pilatesPresencial.max) / 2)
    );
    const pilOnlSuggest = Math.max(
      roundMoney(floorHourlyArs * 1.1),
      roundMoney((bm.marketHourlyRatesArs.pilatesOnline.min + bm.marketHourlyRatesArs.pilatesOnline.max) / 2)
    );

    const lines = [
      `**Tu piso real por hora (${parsedHours} hs/mes · con +${bm.inflation.monthlyPct.toLocaleString('es-AR')}% IPC, 20% ahorro${
        monoProvision > 0 ? ' y Monotributo Cat. A' : ''
      } sobre ${costOriginLabel}):** ${formatArsWithFx(floorHourlyArs, ratesData)}/h.`,
    ];

    if (asksSecretaria || specificCount === 0) {
      const mkt = bm.marketHourlyRatesArs.secretariaRemota;
      lines.push(
        `• **Secretaria remota:** sugerido ${formatArsWithFx(
          secSuggest,
          ratesData
        )}/h (mercado AR: ${formatMoney(mkt.min, 'ARS')} – ${formatMoney(mkt.max, 'ARS')}/h).`
      );
    }
    if (asksPresencial || (asksPilates && !asksOnline) || specificCount === 0) {
      const mkt = bm.marketHourlyRatesArs.pilatesPresencial;
      lines.push(
        `• **Pilates presencial en estudio:** sugerido ${formatArsWithFx(
          pilEstSuggest,
          ratesData
        )}/h (mercado AR: ${formatMoney(mkt.min, 'ARS')} – ${formatMoney(
          mkt.max,
          'ARS'
        )}/h, o ${mkt.commissionRange}).`
      );
    }
    if (asksOnline || (asksPilates && !asksPresencial) || specificCount === 0) {
      const mkt = bm.marketHourlyRatesArs.pilatesOnline;
      lines.push(
        `• **Pilates online:** sugerido ${formatArsWithFx(
          pilOnlSuggest,
          ratesData
        )}/h (mercado AR: ${formatMoney(mkt.min, 'ARS')} – ${formatMoney(mkt.max, 'ARS')}/h).`
      );
    }

    lines.push(
      `Si trabajás otras horas al mes, decime *"para 80 horas al mes"* y lo recalculo.`
    );
    return { reply: lines.join('\n') };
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
    const relatedJarName = isMoving ? 'Mudarme sola' : 'Vacaciones';
    const cushionGapArs = Math.max(0, roundMoney(s.cushion2MonthsFixedArs - s.totalSavedArs));
    const safeTotalForPlanArs = Math.max(
      0,
      roundMoney(relatedJarArs + projectedFutureSaveArs - Math.min(cushionGapArs, projectedFutureSaveArs))
    );

    if (budgetArs > 0) {
      const canAfford = safeTotalForPlanArs >= budgetArs && s.cushionReady;
      const verdict = canAfford
        ? `¡Sí, llegás bien ${planLabel}!`
        : relatedJarArs + projectedFutureSaveArs >= budgetArs
        ? `Llegás justo ${planLabel}, pero cuidá no desarmar tu colchón de 2 meses.`
        : `Hoy te faltan ${formatMoney(
            Math.max(0, roundMoney(budgetArs - safeTotalForPlanArs)),
            'ARS'
          )} para hacerlo tranquila.`;
      return {
        reply: [
          verdict,
          `• **Tu cuenta:** margen libre ${monthMarginTxt}/mes × ${monthsLeft} mes/es + frasco ${relatedJarName} (${formatMoney(
            relatedJarArs,
            'ARS'
          )}) = **${formatMoney(roundMoney(relatedJarArs + projectedFutureSaveArs), 'ARS')}** (${
            s.cushionReady ? 'colchón cubierto' : `faltan ${formatMoney(cushionGapArs, 'ARS')} de colchón`
          }).`,
        ].join('\n'),
      };
    }

    return {
      reply: [
        s.refMarginArs > 0
          ? `Venís con **${monthMarginTxt}/mes** libre y **${formatMoney(
              relatedJarArs,
              'ARS'
            )}** en ${relatedJarName}. En ${monthsLeft} mes/es juntás ~**${formatMoney(
              roundMoney(relatedJarArs + projectedFutureSaveArs),
              'ARS'
            )}**.`
          : `Este mes cerraste sin margen libre (${monthIncomeTxt} vs ${monthExpTxt}).`,
        `Decime cuánto estimás gastar (ej: *"$ 800.000"*) y te confirmo exacto.`,
      ].join('\n'),
    };
  }

  // 7) METAS, FRASCOS Y AHORRO MENSUAL
  if (topic === 'savings_goals') {
    const freeArs = s.currentStats.availableAfterContribArs;
    const cushionGap = Math.max(0, roundMoney(s.cushion2MonthsFixedArs - s.totalSavedArs));
    const topGoals = s.activeGoals
      .slice(0, 3)
      .map((g) => `${g.name}: ${formatMoney(g.savedAmount, g.currency)}`)
      .join(' · ');

    return {
      reply: [
        freeArs > 0
          ? `Este mes te quedan **${formatArsWithFx(freeArs, ratesData)}** libres para metas.`
          : `Este mes no quedó margen libre sin asignar (${monthIncomeTxt} entradas vs ${monthExpTxt} salidas).`,
        `• **Tus metas:** ${formatMoney(s.totalSavedArs, 'ARS')} en total (${topGoals || 'sin metas'}). Colchón 2m: ${
          s.cushionReady ? 'cubierto' : `faltan ${formatMoney(cushionGap, 'ARS')}`
        }.`,
      ].join('\n'),
    };
  }

  // 8) MONOTRIBUTO ACTUALIZADO (ARCA) EN ARS + USD OFICIAL Y EUROS
  if (topic === 'monotributo') {
    const requestedCat: 'A' | 'B' | 'C' = /\b(cat\.?\s*c|categoria c)\b/.test(normQ)
      ? 'C'
      : /\b(cat\.?\s*b|categoria b)\b/.test(normQ)
      ? 'B'
      : s.last12BilledArs > monoScales.B.annualCapArs
      ? 'C'
      : s.last12BilledArs > monoScales.A.annualCapArs
      ? 'B'
      : 'A';

    const scale = monoScales[requestedCat];
    const usedPct = roundMoney((s.last12BilledArs / scale.annualCapArs) * 100);
    const fxRefLine = formatFxRatesLine(ratesData);

    const lines = [
      `**Monotributo Categoría ${scale.code}** (${bm.monotributo.source} · vigencia ${bm.monotributo.vigencia}):`,
      `• **Cuota mensual (servicios):** ${formatArsWithFx(scale.totalServicesArs, ratesData)}`,
      `• **Desglose:** Imp. integrado ${formatMoney(scale.integratedTaxServicesArs, 'ARS')} + SIPA ${formatMoney(
        scale.sipaArs,
        'ARS'
      )} + Obra social ${formatMoney(scale.obraSocialArs, 'ARS')}`,
      `• **Tope anual:** ${formatMoney(scale.annualCapArs, 'ARS')} (llevás **${formatMoney(
        s.last12BilledArs,
        'ARS'
      )}** · ${usedPct}% usado). Vence el día ${MONOTRIBUTO_DUE_DAY}.`,
    ];
    if (fxRefLine) lines.push(`• ${fxRefLine}`);
    return { reply: lines.join('\n') };
  }

  // 9) COTIZACIONES Y CONVERSIÓN ARS <-> USD OFICIAL / EUR
  if (topic === 'rates_currency') {
    const foreignNote = getForeignHoldingsNote(s.activeGoals, ratesData);
    if (!ratesData) {
      return {
        reply: `Sin cotización oficial guardada aún. Conectate una vez o tocá **Actualizar** en **Configuración** y la guardo para usar incluso sin internet.${
          foreignNote ? ` ${foreignNote}` : ''
        }`,
      };
    }

    const fxLine = formatFxRatesLine(ratesData);
    const mentionedMoney = parseMoneyMention(question, 'ARS', 1);

    if (mentionedMoney) {
      const amt = mentionedMoney.amount;
      const cur = mentionedMoney.currency;
      const asArs = convertAmount(amt, cur, 'ARS', ratesData) ?? 0;
      const asUsd = convertAmount(amt, cur, 'USD', ratesData) ?? 0;
      const asEur = convertAmount(amt, cur, 'EUR', ratesData) ?? 0;

      return {
        reply: [
          `**${formatMoney(amt, cur)}** hoy equivale a:`,
          `• **Pesos:** ${formatMoney(asArs, 'ARS')} · **USD oficial:** ${formatMoney(
            asUsd,
            'USD'
          )} · **Euros:** ${formatMoney(asEur, 'EUR')}`,
          fxLine || '',
        ]
          .filter(Boolean)
          .join('\n'),
      };
    }

    return {
      reply: `${fxLine} (${ratesData.source}).${foreignNote ? ` ${foreignNote}` : ''}`,
    };
  }

  // 10) GASTOS, INGRESOS Y PRESUPUESTOS DEL MES
  if (topic === 'expenses_budgets') {
    const topExp = s.currentStats.topExpenseCategories.slice(0, 3);
    const topTxt =
      topExp.length > 0
        ? topExp.map((e) => `${e.category} (${formatMoney(e.amountArs, 'ARS')})`).join(', ')
        : 'sin gastos cargados';
    const warnBudget = s.monthBudgets.find((b) => b.pct >= 80);

    const lines = [
      `**${s.currentStats.label}:** entraron **${formatMoney(
        s.currentStats.incomeArs,
        'ARS'
      )}**, salieron **${formatMoney(s.currentStats.expenseArs, 'ARS')}** → saldo **${formatArsWithFx(
        s.currentStats.marginArs,
        ratesData
      )}**.`,
      `• Fijos ${formatMoney(s.currentStats.fixedExpenseArs, 'ARS')} · Variables ${formatMoney(
        s.currentStats.variableExpenseArs,
        'ARS'
      )} · Top: ${topTxt}.`,
    ];
    if (warnBudget) {
      lines.push(`• Atención en **${warnBudget.name}**: ya usaste el ${Math.round(warnBudget.pct)}%.`);
    }
    return { reply: lines.join('\n') };
  }

  // 11) CUALQUIER OTRA CONSULTA — BREVE Y DIRECTA, SIN VOLCAR DATOS NO PEDIDOS
  const emotionalStress = /\b(cansad|estres|preocup|miedo|no llego|mal|bajon|complicad|agobiad|triste|dificil)\b/.test(
    normQ
  );
  if (emotionalStress) {
    return {
      reply: `Tranquila, lo ordenamos paso a paso. Decime qué gasto o tema querés revisar primero y lo vemos juntas.`,
    };
  }

  return {
    reply: `No estoy segura de qué dato puntual querés ver. Podés pedirme que anote un ingreso o gasto, consultar el Monotributo, comparar con Comercio, ver costo de vida, jubilación o tus tarifas por hora.`,
  };
}

export function askClaraOffline(input: ClaraAdvisorInput): string {
  return askClaraWithActions(input).reply;
}
