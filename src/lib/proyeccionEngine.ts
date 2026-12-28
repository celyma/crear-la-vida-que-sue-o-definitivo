import {
  resolveGoalIllustrationKey,
  type ArgentinaBenchmarksData,
  type ExchangeRatesData,
  type Goal,
  type GoalIllustrationKey,
  type ProjectionGoal,
  type ProjectionTemplateType,
  type Transaction,
} from '../types.ts';
import { getMonthLabelEs, roundMoney } from './currency.ts';

export interface MonoambienteDetails {
  zone: 'CABA' | 'GBA' | 'Interior';
  monthlyRentCurrency: 'USD' | 'ARS';
  monthlyRentAmount: number;
  depositUsd: number;
  caucionAmount: number;
  caucionCurrency: 'USD' | 'ARS';
  movingCostArs: number;
  basicEquipmentArs: number;
}

export interface JubilacionDetails {
  currentAge: number;
  retirementAge: number;
  desiredMonthlyIncomeUsd: number;
  hasAnsesContributions: boolean;
  estimatedAnsesUsd: number;
}

export interface FondoEmergenciaDetails {
  monthsCoverage: number; // 3..12
}

export type ProjectionDetailsParsed = {
  monoambiente?: MonoambienteDetails;
  jubilacion?: JubilacionDetails;
  fondo_emergencia?: FondoEmergenciaDetails;
  /** IDs explícitos de frasquitos/metas de Sueños y metas vinculados. Si es undefined o [], se vinculan automáticamente los que coincidan (salvo autoLinkDisabled). */
  linkedGoalIds?: string[];
  /** True solo si la usuaria desmarcó manualmente todos los frasquitos coincidentes. */
  autoLinkDisabled?: boolean;
};

export interface SavingsAverages {
  periodMonths: 3 | 6 | 12;
  monthsCounted: number;
  avgMonthlyIncomeArs: number;
  avgMonthlyExpenseArs: number;
  avgMonthlyNetArs: number;
  avgMonthlyIncomeUsd: number;
  avgMonthlyExpenseUsd: number;
  avgMonthlyNetUsd: number;
  mepRate: number;
}

export interface ProjectionTimeline {
  monthsNeeded: number | null; // null = no alcanzable con ahorro <= 0 y sin interés suficiente
  alreadyReached: boolean;
  yearsPart: number;
  monthsPart: number;
  durationLabel: string;
  estimatedCompletionLabel: string;
  estimatedCompletionDate: Date | null;
}

export interface ScenarioSimulationResult {
  baseline: ProjectionTimeline;
  simulated: ProjectionTimeline;
  monthsSaved: number | null; // positivo si acelera, null si alguna no aplica
  simulatedMonthlyUsd: number;
  simulatedMonthlyArs: number;
  effectiveMonthlyRatePct: number;
  projectedBalanceAtTargetUsd: number;
}

export const RETURN_PRESETS = [
  { pct: 0, label: 'Sin invertir (0%)', desc: 'Guardado quieto en dólares' },
  { pct: 4, label: 'Conservador (4%)', desc: 'Inversión tranquila en dólares' },
  { pct: 7, label: 'Moderado (7%)', desc: 'Inversión a largo plazo en dólares' },
] as const;

export const DEFAULT_MEP_FALLBACK = 1250;
const MEP_PREF_KEY = 'cely_proyeccion_mep_v1';
const ANCHOR_PERIOD_KEY = 'cely_proyeccion_period_v1';

export function isValidYearMonth(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value.trim());
}

export function getDefaultAnchorPeriod(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function parseAnchorPeriodDate(anchorPeriod?: string): Date {
  if (isValidYearMonth(anchorPeriod)) {
    const [yStr, mStr] = anchorPeriod.trim().split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    if (Number.isFinite(y) && Number.isFinite(m) && y >= 2000 && y <= 2200) {
      return new Date(y, m - 1, 1);
    }
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export function loadSavedAnchorPeriod(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(ANCHOR_PERIOD_KEY);
    return isValidYearMonth(raw) ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function saveAnchorPeriod(period: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (period && isValidYearMonth(period)) {
      window.localStorage.setItem(ANCHOR_PERIOD_KEY, period.trim());
    } else {
      window.localStorage.removeItem(ANCHOR_PERIOD_KEY);
    }
  } catch {
    // Ignore storage quota issues
  }
}

export function getSuggestedMepRate(ratesData: ExchangeRatesData | null): number {
  const fromApi = Number(ratesData?.mepVenta || 0);
  if (Number.isFinite(fromApi) && fromApi > 100) {
    return Math.round(fromApi);
  }
  const fromRates = Number(ratesData?.rates?.ARS || 0);
  if (Number.isFinite(fromRates) && fromRates > 100) {
    return Math.round(fromRates);
  }
  return DEFAULT_MEP_FALLBACK;
}

export function loadSavedMepPreference(): number | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(MEP_PREF_KEY);
    if (!raw) return null;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 100 && num <= 10000000 ? Math.round(num) : null;
  } catch {
    return null;
  }
}

export function saveMepPreference(value: number): void {
  try {
    if (typeof window === 'undefined') return;
    if (Number.isFinite(value) && value >= 100) {
      window.localStorage.setItem(MEP_PREF_KEY, String(Math.round(value)));
    }
  } catch {
    // Ignore storage quota issues
  }
}

function getUsdToEurRate(ratesData: ExchangeRatesData | null): number {
  const eurRate = Number(ratesData?.rates?.EUR || 0);
  if (Number.isFinite(eurRate) && eurRate > 0) return eurRate;
  return 0.92;
}

/** Convierte cualquier movimiento a ARS y USD reales usando el Dólar MEP de referencia editable */
export function convertTxAmountToMepUsd(
  amount: number,
  currency: 'ARS' | 'USD' | 'EUR',
  mepRate: number,
  ratesData: ExchangeRatesData | null
): number {
  if (!Number.isFinite(amount) || amount === 0) return 0;
  const safeMep = mepRate > 0 ? mepRate : DEFAULT_MEP_FALLBACK;
  if (currency === 'USD') return amount;
  if (currency === 'ARS') return amount / safeMep;
  // EUR -> USD usando tipo de cambio EUR/USD
  const usdToEur = getUsdToEurRate(ratesData);
  return amount / usdToEur;
}

function buildRecentPeriods(months: number, anchorPeriod?: string): string[] {
  const base = parseAnchorPeriodDate(anchorPeriod);
  const list: string[] = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    list.push(`${y}-${m}`);
  }
  return list;
}

/**
 * Calcula los promedios mensuales reales de ingresos, egresos y ahorro neto
 * en los últimos 3, 6 o 12 meses tomando como referencia el año y mes elegidos
 * (usando solo los meses con actividad dentro de la ventana si el usuario todavía
 * tiene pocos meses cargados, para no subestimar artificialmente su capacidad real).
 */
export function computeSavingsAverages(
  transactions: Transaction[],
  periodMonths: 3 | 6 | 12,
  mepRate: number,
  ratesData: ExchangeRatesData | null,
  anchorPeriod?: string
): SavingsAverages {
  const safeMep = mepRate > 0 ? mepRate : DEFAULT_MEP_FALLBACK;
  const windowPeriods = new Set(buildRecentPeriods(periodMonths, anchorPeriod));
  const incomeByPeriod = new Map<string, number>();
  const expenseByPeriod = new Map<string, number>();
  const activePeriods = new Set<string>();

  for (const tx of transactions) {
    if (!tx.date || tx.date.length < 7) continue;
    const p = tx.date.slice(0, 7);
    if (!windowPeriods.has(p)) continue;
    const usd = convertTxAmountToMepUsd(tx.amount, tx.currency, safeMep, ratesData);
    activePeriods.add(p);
    if (tx.type === 'income') {
      incomeByPeriod.set(p, (incomeByPeriod.get(p) || 0) + usd);
    } else {
      expenseByPeriod.set(p, (expenseByPeriod.get(p) || 0) + usd);
    }
  }

  const monthsCounted = Math.max(1, activePeriods.size || periodMonths);
  let totalIncUsd = 0;
  let totalExpUsd = 0;
  activePeriods.forEach((p) => {
    totalIncUsd += incomeByPeriod.get(p) || 0;
    totalExpUsd += expenseByPeriod.get(p) || 0;
  });

  const avgMonthlyIncomeUsd = roundMoney(totalIncUsd / monthsCounted);
  const avgMonthlyExpenseUsd = roundMoney(totalExpUsd / monthsCounted);
  const avgMonthlyNetUsd = roundMoney(avgMonthlyIncomeUsd - avgMonthlyExpenseUsd);

  return {
    periodMonths,
    monthsCounted: activePeriods.size,
    avgMonthlyIncomeUsd,
    avgMonthlyExpenseUsd,
    avgMonthlyNetUsd,
    avgMonthlyIncomeArs: Math.round(avgMonthlyIncomeUsd * safeMep),
    avgMonthlyExpenseArs: Math.round(avgMonthlyExpenseUsd * safeMep),
    avgMonthlyNetArs: Math.round(avgMonthlyNetUsd * safeMep),
    mepRate: safeMep,
  };
}

/**
 * Calcula meses necesarios con tasa efectiva anual equivalente:
 *   r_m = (1 + TEA)^(1/12) - 1
 *   FV  = saved * (1 + r_m)^n + monthly * (((1 + r_m)^n - 1) / r_m)
 * Si r_m === 0:
 *   n   = (target - saved) / monthly
 */
export function calculateMonthsToGoal(
  targetAmount: number,
  initialSaved: number,
  monthlyContribution: number,
  annualRatePct: number
): number | null {
  const target = Math.max(0, Number(targetAmount) || 0);
  const saved = Math.max(0, Number(initialSaved) || 0);
  const monthly = Number(monthlyContribution) || 0;
  const annual = Math.max(0, Number(annualRatePct) || 0);

  if (target <= 0 || saved >= target) return 0;

  // Sin rendimiento (colchón 0%)
  if (annual <= 0.0001) {
    if (monthly <= 0) return null;
    const raw = (target - saved) / monthly;
    return Number.isFinite(raw) ? Math.min(1200, Math.ceil(raw)) : null;
  }

  // Con interés compuesto (tasa efectiva mensual equivalente)
  const r = Math.pow(1 + annual / 100, 1 / 12) - 1;
  const denom = saved * r + monthly;
  if (denom <= 0) return null;

  const numer = target * r + monthly;
  if (numer <= 0) return null;

  const ratio = numer / denom;
  if (ratio <= 1) return 0;

  const n = Math.log(ratio) / Math.log(1 + r);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n > 1200) return null; // más de 100 años -> prácticamente inalcanzable sin ajustar aporte

  return Math.ceil(n);
}

/** Proyecta el saldo acumulado después de `months` meses con interés compuesto */
export function calculateFutureValue(
  initialSaved: number,
  monthlyContribution: number,
  annualRatePct: number,
  months: number
): number {
  const m = Math.max(0, Math.floor(months));
  if (m === 0) return roundMoney(initialSaved);
  const r = annualRatePct > 0 ? Math.pow(1 + annualRatePct / 100, 1 / 12) - 1 : 0;
  if (r <= 0.0000001) {
    return roundMoney(initialSaved + monthlyContribution * m);
  }
  const factor = Math.pow(1 + r, m);
  return roundMoney(initialSaved * factor + monthlyContribution * ((factor - 1) / r));
}

export function formatTimelineFromMonths(
  monthsNeeded: number | null,
  anchorPeriod?: string
): ProjectionTimeline {
  if (monthsNeeded === null) {
    return {
      monthsNeeded: null,
      alreadyReached: false,
      yearsPart: 0,
      monthsPart: 0,
      durationLabel: 'Necesitás aumentar tu ahorro',
      estimatedCompletionLabel: 'Aún sin fecha estimada',
      estimatedCompletionDate: null,
    };
  }
  if (monthsNeeded === 0) {
    const base = parseAnchorPeriodDate(anchorPeriod);
    return {
      monthsNeeded: 0,
      alreadyReached: true,
      yearsPart: 0,
      monthsPart: 0,
      durationLabel: '¡Meta alcanzada!',
      estimatedCompletionLabel: 'Ya la cumpliste',
      estimatedCompletionDate: base,
    };
  }

  const yearsPart = Math.floor(monthsNeeded / 12);
  const monthsPart = monthsNeeded % 12;

  const parts: string[] = [];
  if (yearsPart > 0) parts.push(`${yearsPart} ${yearsPart === 1 ? 'año' : 'años'}`);
  if (monthsPart > 0) parts.push(`${monthsPart} ${monthsPart === 1 ? 'mes' : 'meses'}`);
  const durationLabel = parts.join(' y ');

  const base = parseAnchorPeriodDate(anchorPeriod);
  const completion = new Date(base.getFullYear(), base.getMonth() + monthsNeeded, 1);
  const periodStr = `${completion.getFullYear()}-${String(completion.getMonth() + 1).padStart(2, '0')}`;
  const estimatedCompletionLabel = getMonthLabelEs(periodStr);

  return {
    monthsNeeded,
    alreadyReached: false,
    yearsPart,
    monthsPart,
    durationLabel,
    estimatedCompletionLabel,
    estimatedCompletionDate: completion,
  };
}

/** Calcula el total de ingreso de la plantilla "Alquilar un Monoambiente" en USD y ARS */
export function calculateMonoambienteTotal(
  details: MonoambienteDetails,
  mepRate: number
): {
  adelantoUsd: number;
  depositoUsd: number;
  caucionUsd: number;
  mudanzaUsd: number;
  equipamientoUsd: number;
  totalUsd: number;
  totalArs: number;
} {
  const safeMep = mepRate > 0 ? mepRate : DEFAULT_MEP_FALLBACK;
  const adelantoUsd =
    details.monthlyRentCurrency === 'USD'
      ? Math.max(0, details.monthlyRentAmount)
      : Math.max(0, details.monthlyRentAmount) / safeMep;
  const depositoUsd = Math.max(0, details.depositUsd);
  const caucionUsd =
    details.caucionCurrency === 'USD'
      ? Math.max(0, details.caucionAmount)
      : Math.max(0, details.caucionAmount) / safeMep;
  const mudanzaUsd = Math.max(0, details.movingCostArs) / safeMep;
  const equipamientoUsd = Math.max(0, details.basicEquipmentArs) / safeMep;
  const totalUsd = roundMoney(adelantoUsd + depositoUsd + caucionUsd + mudanzaUsd + equipamientoUsd);
  return {
    adelantoUsd: roundMoney(adelantoUsd),
    depositoUsd: roundMoney(depositoUsd),
    caucionUsd: roundMoney(caucionUsd),
    mudanzaUsd: roundMoney(mudanzaUsd),
    equipamientoUsd: roundMoney(equipamientoUsd),
    totalUsd,
    totalArs: Math.round(totalUsd * safeMep),
  };
}

/** Calcula capital objetivo para Jubilación Argentina usando la regla del 4% anual en USD */
export function calculateJubilacionTarget(
  details: JubilacionDetails,
  benchmarksData: ArgentinaBenchmarksData | null,
  mepRate: number,
  anchorPeriod?: string
): {
  yearsToRetirement: number;
  retirementPeriodLabel: string;
  ansesMonthlyUsd: number;
  monthlyGapUsd: number;
  requiredCapitalUsd: number;
  requiredCapitalArs: number;
} {
  const safeMep = mepRate > 0 ? mepRate : DEFAULT_MEP_FALLBACK;
  const fallbackAnsesUsd = benchmarksData?.retirement?.totalMinPensionArs
    ? Math.round(benchmarksData.retirement.totalMinPensionArs / safeMep)
    : 280;
  const ansesMonthlyUsd = details.hasAnsesContributions
    ? Math.max(0, details.estimatedAnsesUsd || fallbackAnsesUsd)
    : 0;
  const desiredUsd = Math.max(0, details.desiredMonthlyIncomeUsd || 0);
  const monthlyGapUsd = Math.max(0, roundMoney(desiredUsd - ansesMonthlyUsd));
  // Regla del 4% anual sostenible: capital = ingreso anual necesario / 0.04
  const requiredCapitalUsd = Math.round((monthlyGapUsd * 12) / 0.04);
  const yearsToRetirement = Math.max(0, Math.round(details.retirementAge - details.currentAge));
  const base = parseAnchorPeriodDate(anchorPeriod);
  const retDate = new Date(base.getFullYear() + yearsToRetirement, base.getMonth(), 1);
  const retPeriodStr = `${retDate.getFullYear()}-${String(retDate.getMonth() + 1).padStart(2, '0')}`;
  const retirementPeriodLabel = getMonthLabelEs(retPeriodStr);
  return {
    yearsToRetirement,
    retirementPeriodLabel,
    ansesMonthlyUsd: roundMoney(ansesMonthlyUsd),
    monthlyGapUsd,
    requiredCapitalUsd,
    requiredCapitalArs: Math.round(requiredCapitalUsd * safeMep),
  };
}

export function parseProjectionDetails(raw: string): ProjectionDetailsParsed {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as ProjectionDetailsParsed;
    }
    return {};
  } catch {
    return {};
  }
}

export function computeProgressPct(savedUsd: number, targetUsd: number): number {
  if (!Number.isFinite(targetUsd) || targetUsd <= 0) return 0;
  if (!Number.isFinite(savedUsd) || savedUsd <= 0) return 0;
  const raw = (savedUsd / targetUsd) * 100;
  if (raw >= 100) return 100;
  if (raw >= 10) return Math.round(raw);
  if (raw >= 0.1) return Math.round(raw * 10) / 10;
  return Math.round(raw * 100) / 100;
}

export function formatProgressPctEs(pct: number): string {
  if (!Number.isFinite(pct) || pct <= 0) return '0%';
  if (pct >= 100) return '100%';
  if (pct < 0.1) return '< 0,1%';
  if (pct < 10) {
    const fixed = pct.toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${fixed}%`;
  }
  return `${Math.round(pct)}%`;
}

export function getGoalAmountsInUsd(
  goal: Pick<ProjectionGoal, 'targetAmount' | 'savedAmount' | 'currency' | 'mepRateRef'>,
  currentMepRate: number
): { targetUsd: number; savedUsd: number; progressPct: number } {
  const safeMep = currentMepRate > 0 ? currentMepRate : goal.mepRateRef || DEFAULT_MEP_FALLBACK;
  const targetUsd = goal.currency === 'USD' ? goal.targetAmount : goal.targetAmount / safeMep;
  const savedUsd = goal.currency === 'USD' ? goal.savedAmount : goal.savedAmount / safeMep;
  const progressPct = computeProgressPct(savedUsd, targetUsd);
  return {
    targetUsd: roundMoney(targetUsd),
    savedUsd: roundMoney(savedUsd),
    progressPct,
  };
}

function normalizeForMatch(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const MATCH_STOPWORDS = new Set([
  'para',
  'como',
  'meta',
  'metas',
  'sueno',
  'suenos',
  'frasco',
  'frasquito',
  'mercado',
  'pago',
  'ahorro',
  'ahorros',
  'propio',
  'propia',
  'fondo',
  'plan',
  'solo',
  'sola',
  'quiero',
  'primer',
  'primera',
  'tranquila',
  'tranquilo',
  'mi',
  'mis',
  'los',
  'las',
  'del',
  'con',
  'por',
  'usd',
  'ars',
  'eur',
]);

function extractMatchTokens(value: string): string[] {
  return normalizeForMatch(value)
    .split(' ')
    .filter((tok) => tok.length >= 4 && !MATCH_STOPWORDS.has(tok));
}

type GoalTheme = 'jubilacion' | 'monoambiente' | 'fondo_emergencia' | 'vacaciones' | 'autoregalo' | 'cumpleanos';

const HOUSING_THEME_RE =
  /\b(mudar\w*|mudanza\w*|monoambiente|alquil\w*|depto\w*|departamento\w*|vivienda\w*|casa\s+propia|mi\s+casa|vivir\s+sol[ao]|independiz\w*|hogar)\b/;
const RETIREMENT_THEME_RE = /\b(jubil\w*|retiro\w*|pension\w*)\b/;
const EMERGENCY_THEME_RE = /\b(emergencia\w*|colchon\w*|respaldo|imprevist\w*)\b/;
const VACATION_THEME_RE = /\b(vacacion\w*|viaje\w*|viajar|escapada\w*)\b/;
const SELF_GIFT_THEME_RE = /\b(autoregal\w*|auto\s+regal\w*)\b/;
const BIRTHDAY_THEME_RE = /\b(cumplean\w*|cumple\b)\b/;

function detectThemesFromText(
  normalizedText: string,
  illustration?: GoalIllustrationKey
): Set<GoalTheme> {
  const themes = new Set<GoalTheme>();
  if (illustration === 'jubilacion' || RETIREMENT_THEME_RE.test(normalizedText)) {
    themes.add('jubilacion');
  }
  if (illustration === 'mudarme_sola' || HOUSING_THEME_RE.test(normalizedText)) {
    themes.add('monoambiente');
  }
  if (
    EMERGENCY_THEME_RE.test(normalizedText) &&
    !/\bferiad\w*\b/.test(normalizedText)
  ) {
    themes.add('fondo_emergencia');
  }
  if (illustration === 'vacaciones' || VACATION_THEME_RE.test(normalizedText)) {
    themes.add('vacaciones');
  }
  if (illustration === 'autoregalo' || SELF_GIFT_THEME_RE.test(normalizedText)) {
    themes.add('autoregalo');
  }
  if (illustration === 'cumpleanos' || BIRTHDAY_THEME_RE.test(normalizedText)) {
    themes.add('cumpleanos');
  }
  return themes;
}

export function inferMatchingGoalIds(
  projectionLike: Pick<ProjectionGoal, 'templateType' | 'name'>,
  goals: Goal[],
  excludeGoalIds?: Set<string>
): string[] {
  if (!goals || goals.length === 0) return [];
  const activeGoals = goals.filter(
    (g) => g.status !== 'completed' && !(excludeGoalIds && excludeGoalIds.has(g.id))
  );
  const projNormName = normalizeForMatch(projectionLike.name);
  const projTokens = extractMatchTokens(projectionLike.name);
  const projThemes = detectThemesFromText(projNormName);
  if (
    projectionLike.templateType === 'jubilacion' ||
    projectionLike.templateType === 'monoambiente' ||
    projectionLike.templateType === 'fondo_emergencia'
  ) {
    projThemes.add(projectionLike.templateType);
  }
  const matched: string[] = [];

  for (const g of activeGoals) {
    const gName = normalizeForMatch(g.name);
    const gText = `${gName} ${normalizeForMatch(g.description)}`;
    const gIllustration = resolveGoalIllustrationKey(g);
    const gThemes = detectThemesFromText(gText, gIllustration);

    // 1) Coincidencia por plantilla o tema (incluye ícono de Metas y sueños: mudarme_sola, jubilacion, etc.)
    if (projThemes.size > 0) {
      let themeMatch = false;
      for (const t of projThemes) {
        if (gThemes.has(t)) {
          themeMatch = true;
          break;
        }
      }
      if (themeMatch) {
        matched.push(g.id);
        continue;
      }
      // Para plantillas específicas, no mezclar frasquitos de otros temas solo por palabras sueltas
      if (projectionLike.templateType !== 'personalizada') {
        continue;
      }
    }

    // 2) Meta personalizada: coincidencia clara con el nombre de la meta/frasco
    if (
      gName.length >= 4 &&
      projNormName.length >= 4 &&
      (projNormName.includes(gName) || gName.includes(projNormName))
    ) {
      matched.push(g.id);
      continue;
    }

    if (projTokens.length > 0) {
      const gTokens = extractMatchTokens(g.name);
      const matchesToken = projTokens.some((pt) =>
        gTokens.some(
          (gt) =>
            pt === gt ||
            (pt.length >= 5 && gt.length >= 5 && pt.slice(0, 5) === gt.slice(0, 5))
        )
      );
      if (matchesToken) {
        matched.push(g.id);
      }
    }
  }

  return matched.slice(0, 20);
}

export function resolveProjectionLinkedGoals(
  projectionLike: Pick<ProjectionGoal, 'templateType' | 'name' | 'detailsJson'>,
  goals: Goal[],
  mepRate: number,
  ratesData: ExchangeRatesData | null
): {
  linkedGoals: Goal[];
  linkedSavedUsd: number;
  isAutoLinked: boolean;
  details: ProjectionDetailsParsed;
} {
  const safeMep = mepRate > 0 ? mepRate : DEFAULT_MEP_FALLBACK;
  const details = parseProjectionDetails(projectionLike.detailsJson);
  const explicitIds = Array.isArray(details.linkedGoalIds)
    ? details.linkedGoalIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];
  const activeGoalIdSet = new Set(goals.filter((g) => g.status !== 'completed').map((g) => g.id));
  const validExplicitIds = explicitIds.filter((id) => activeGoalIdSet.has(id));

  // Si la usuaria desmarcó manualmente todos los frascos coincidentes, respetamos esa elección.
  // Si linkedGoalIds nunca se guardó, está vacío [] (p.ej. antes de crear el frasco) o quedó con IDs viejos,
  // auto-vinculamos los frasquitos de Metas y sueños que coincidan por tema o ícono.
  const useExplicit = !details.autoLinkDisabled && validExplicitIds.length > 0;
  const ids = details.autoLinkDisabled
    ? []
    : useExplicit
    ? validExplicitIds
    : inferMatchingGoalIds(projectionLike, goals);

  const idSet = new Set(ids);
  const linkedGoals = goals.filter((g) => idSet.has(g.id) && g.status !== 'completed');
  const linkedSavedUsd = roundMoney(
    linkedGoals.reduce(
      (sum, g) => sum + convertTxAmountToMepUsd(Math.max(0, g.savedAmount), g.currency, safeMep, ratesData),
      0
    )
  );
  return {
    linkedGoals,
    linkedSavedUsd,
    isAutoLinked: !useExplicit && linkedGoals.length > 0,
    details,
  };
}

export function getGoalAmountsWithLinkedUsd(
  goal: Pick<
    ProjectionGoal,
    'templateType' | 'name' | 'detailsJson' | 'targetAmount' | 'savedAmount' | 'currency' | 'mepRateRef'
  >,
  goals: Goal[],
  currentMepRate: number,
  ratesData: ExchangeRatesData | null
): {
  targetUsd: number;
  baseSavedUsd: number;
  linkedSavedUsd: number;
  linkedGoals: Goal[];
  isAutoLinked: boolean;
  savedUsd: number;
  progressPct: number;
} {
  const safeMep = currentMepRate > 0 ? currentMepRate : goal.mepRateRef || DEFAULT_MEP_FALLBACK;
  const base = getGoalAmountsInUsd(goal, safeMep);
  const linked = resolveProjectionLinkedGoals(goal, goals, safeMep, ratesData);
  // Fuente única de verdad: si hay frasquitos vinculados, se usa SOLO el saldo real del frasco
  // (nunca se suma encima del número manual para evitar contar el mismo dinero dos veces).
  const savedUsd =
    linked.linkedGoals.length > 0 ? linked.linkedSavedUsd : base.savedUsd;
  const progressPct = computeProgressPct(savedUsd, base.targetUsd);
  return {
    targetUsd: base.targetUsd,
    baseSavedUsd: linked.linkedGoals.length > 0 ? 0 : base.savedUsd,
    linkedSavedUsd: linked.linkedSavedUsd,
    linkedGoals: linked.linkedGoals,
    isAutoLinked: linked.isAutoLinked,
    savedUsd,
    progressPct,
  };
}

export function getGoalEffectiveMonthlyUsd(
  goal: Pick<ProjectionGoal, 'analysisPeriodMonths' | 'manualMonthlySavingsUsd'>,
  transactions: Transaction[],
  mepRate: number,
  ratesData: ExchangeRatesData | null,
  anchorPeriod?: string
): { monthlyUsd: number; avgExpenseUsd: number; avgIncomeUsd: number; isManual: boolean } {
  if (goal.analysisPeriodMonths === 0) {
    const averages = computeSavingsAverages(transactions, 6, mepRate, ratesData, anchorPeriod);
    return {
      monthlyUsd: Math.max(0, roundMoney(goal.manualMonthlySavingsUsd || 0)),
      avgExpenseUsd: averages.avgMonthlyExpenseUsd,
      avgIncomeUsd: averages.avgMonthlyIncomeUsd,
      isManual: true,
    };
  }
  const p: 3 | 6 | 12 =
    goal.analysisPeriodMonths === 3 || goal.analysisPeriodMonths === 12
      ? goal.analysisPeriodMonths
      : 6;
  const averages = computeSavingsAverages(transactions, p, mepRate, ratesData, anchorPeriod);
  return {
    monthlyUsd: averages.avgMonthlyNetUsd,
    avgExpenseUsd: averages.avgMonthlyExpenseUsd,
    avgIncomeUsd: averages.avgMonthlyIncomeUsd,
    isManual: false,
  };
}

export function simulateScenario(params: {
  targetUsd: number;
  savedUsd: number;
  baseMonthlyUsd: number;
  baseAnnualRatePct: number;
  avgExpenseUsd: number;
  extraMonthlyArs: number;
  variableExpenseCutPct: number;
  simulatedAnnualRatePct: number;
  mepRate: number;
  anchorPeriod?: string;
}): ScenarioSimulationResult {
  const safeMep = params.mepRate > 0 ? params.mepRate : DEFAULT_MEP_FALLBACK;
  const baseMonths = calculateMonthsToGoal(
    params.targetUsd,
    params.savedUsd,
    params.baseMonthlyUsd,
    params.baseAnnualRatePct
  );
  const baseline = formatTimelineFromMonths(baseMonths, params.anchorPeriod);

  const extraUsd = Math.max(0, params.extraMonthlyArs) / safeMep;
  const savedFromCutsUsd = (Math.max(0, params.avgExpenseUsd) * Math.max(0, params.variableExpenseCutPct)) / 100;
  const simulatedMonthlyUsd = roundMoney(params.baseMonthlyUsd + extraUsd + savedFromCutsUsd);

  const simMonths = calculateMonthsToGoal(
    params.targetUsd,
    params.savedUsd,
    simulatedMonthlyUsd,
    params.simulatedAnnualRatePct
  );
  const simulated = formatTimelineFromMonths(simMonths, params.anchorPeriod);

  let monthsSaved: number | null = null;
  if (baseMonths !== null && simMonths !== null) {
    monthsSaved = baseMonths - simMonths;
  }

  const effectiveMonthlyRatePct =
    params.simulatedAnnualRatePct > 0
      ? roundMoney((Math.pow(1 + params.simulatedAnnualRatePct / 100, 1 / 12) - 1) * 100)
      : 0;

  const projectedBalanceAtTargetUsd =
    simMonths !== null
      ? calculateFutureValue(params.savedUsd, simulatedMonthlyUsd, params.simulatedAnnualRatePct, simMonths)
      : roundMoney(params.savedUsd);

  return {
    baseline,
    simulated,
    monthsSaved,
    simulatedMonthlyUsd,
    simulatedMonthlyArs: Math.round(simulatedMonthlyUsd * safeMep),
    effectiveMonthlyRatePct,
    projectedBalanceAtTargetUsd,
  };
}

export interface ClaraDiagnostic {
  headline: string;
  body: string;
  tip: string;
  tone: 'warm' | 'celebrate' | 'caution';
}

export function buildClaraProyeccionDiagnostic(params: {
  goal: ProjectionGoal;
  targetUsd: number;
  savedUsd: number;
  monthlyUsd: number;
  avgExpenseUsd: number;
  mepRate: number;
  timeline: ProjectionTimeline;
  benchmarksData: ArgentinaBenchmarksData | null;
}): ClaraDiagnostic {
  const { goal, targetUsd, savedUsd, monthlyUsd, avgExpenseUsd, mepRate, timeline, benchmarksData } = params;
  const remainingUsd = Math.max(0, roundMoney(targetUsd - savedUsd));
  const fmtUsd = (n: number) =>
    `US$ ${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Math.round(n))}`;
  const fmtArs = (n: number) =>
    `$ ${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Math.round(n))}`;
  const fmtDual = (usd: number) => `${fmtArs(usd * mepRate)} (≈ ${fmtUsd(usd)})`;

  if (timeline.alreadyReached) {
    return {
      headline: '¡Lo lograste! Esta meta ya está cubierta',
      body: `Ya tenés ${fmtDual(savedUsd)} acumulados sobre un objetivo de ${fmtDual(targetUsd)}. ¡Qué orgullo enorme ver tu constancia traducida en números reales!`,
      tip: 'Si todavía no la vas a usar hoy, mantenela protegida en una alternativa conservadora en USD para que no pierda poder adquisitivo.',
      tone: 'celebrate',
    };
  }

  // Caso 1: ahorro promedio negativo o cero
  if (monthlyUsd <= 0) {
    const deficitUsd = Math.abs(monthlyUsd);
    const minCutPct =
      avgExpenseUsd > 0
        ? Math.min(90, Math.ceil(((deficitUsd + Math.max(50, remainingUsd / 36)) / avgExpenseUsd) * 100))
        : 15;
    const unlockCutPct =
      avgExpenseUsd > 0 ? Math.min(90, Math.ceil((deficitUsd / avgExpenseUsd) * 100)) : 10;

    return {
      headline: 'Primero destrabemos tu flujo del mes, sin culpa',
      body:
        monthlyUsd < 0
          ? `Hoy tu promedio mensual da ${fmtDual(monthlyUsd)}. Con recortar apenas un ${unlockCutPct}% de tus gastos promedio ya salís de rojo, y con un ${minCutPct}% ya empezás a empujar "${goal.name}".`
          : `Tu promedio mensual quedó empatado en cero. Si liberás un pequeño porcentaje de gastos hormiga (o sumás una clase extra online), esta meta empieza a avanzar sola.`,
      tip: 'Probá el slider de reducción de gastos variables acá arriba: vas a ver cómo pequeños ajustes destraban meses enteros.',
      tone: 'caution',
    };
  }

  // Caso 2: Alquiler Monoambiente
  if (goal.templateType === 'monoambiente') {
    const parsed = parseProjectionDetails(goal.detailsJson);
    const zone = parsed.monoambiente?.zone || 'CABA';
    return {
      headline: `Tu mudanza a un monoambiente en ${zone} está en camino`,
      body: `A tu ritmo actual de ${fmtDual(monthlyUsd)}/mes te faltan ${fmtDual(remainingUsd)} y llegarías en ${timeline.durationLabel} (${timeline.estimatedCompletionLabel}). Recordá sumar siempre un margen extra para expensas, alta de servicios y primeros gastos de cocina.`,
      tip: 'En Argentina cuidá que tu depósito quede pactado en USD (para recuperarlo con su valor real) y presupuestá los ajustes periódicos por ICL o IPC para no desordenarte después.',
      tone: 'warm',
    };
  }

  // Caso 3: Jubilación Argentina
  if (goal.templateType === 'jubilacion') {
    const parsed = parseProjectionDetails(goal.detailsJson);
    const jub = parsed.jubilacion;
    const ansesLine = benchmarksData?.retirement?.totalMinPensionArs
      ? `Hoy la jubilación mínima ANSES ronda los ${fmtArs(benchmarksData.retirement.totalMinPensionArs)} (${fmtUsd(benchmarksData.retirement.totalMinPensionArs / mepRate)} MEP).`
      : 'La jubilación estatal en Argentina suele quedar lejos del nivel de vida que una quiere sostener.';
    const yearsNote = jub
      ? `Planeás retirarte a los ${jub.retirementAge} años (te quedan ${Math.max(0, jub.retirementAge - jub.currentAge)} años de horizonte). `
      : '';

    return {
      headline: 'Tu retiro tranquilo se arma de a poco',
      body: `${yearsNote}${ansesLine} Sumar un fondo propio te cuida de la inflación y te da tranquilidad cuando quieras bajar el ritmo.`,
      tip:
        goal.annualReturnPct < 4
          ? 'A muchos años, invertir tus ahorros en dólares (en lugar de dejarlos quietos) puede ahorrarte varios años de espera.'
          : `Con un ${goal.annualReturnPct}% anual estimado, tus ahorros trabajan por vos mientras pasan los años.`,
      tone: 'warm',
    };
  }

  // Caso 4: Fondo de emergencia
  if (goal.templateType === 'fondo_emergencia') {
    const parsed = parseProjectionDetails(goal.detailsJson);
    const monthsCov = parsed.fondo_emergencia?.monthsCoverage || 6;
    return {
      headline: `Tu colchón de tranquilidad de ${monthsCov} meses`,
      body: `Con ${fmtDual(monthlyUsd)}/mes, completás tus ${fmtDual(targetUsd)} de respaldo en ${timeline.durationLabel} (${timeline.estimatedCompletionLabel}). Este fondo es el escudo que evita endeudarte ante cualquier imprevisto.`,
      tip: 'A diferencia de una meta de largo plazo, guardalo con liquidez rápida y bajo riesgo (por ejemplo una parte en dinero inmediato en pesos y otra en USD) para poder usarlo sin vender en mal momento.',
      tone: 'warm',
    };
  }

  // Caso 5: Meta personalizada
  return {
    headline: `Vas súper bien hacia "${goal.name}"`,
    body: `Te faltan ${fmtDual(remainingUsd)} y con tu ahorro estimado de ${fmtDual(monthlyUsd)}/mes llegás en ${timeline.durationLabel} (${timeline.estimatedCompletionLabel}).`,
    tip:
      goal.annualReturnPct === 0
        ? 'Si lo invertís de forma tranquila, llegás antes sin tener que ahorrar más por mes.'
        : `Invertirlo al ${goal.annualReturnPct}% anual te ayuda a que tu plata no pierda valor en el camino.`,
    tone: 'warm',
  };
}

export function buildClaraChatPromptForGoal(params: {
  goal: ProjectionGoal;
  targetUsd: number;
  savedUsd: number;
  monthlyUsd: number;
  mepRate: number;
  timeline: ProjectionTimeline;
  extraMonthlyArs?: number;
  variableExpenseCutPct?: number;
  simulatedAnnualRatePct?: number;
  linkedGoalsSummary?: string;
}): string {
  const { goal, targetUsd, savedUsd, monthlyUsd, mepRate, timeline } = params;
  const parsed = parseProjectionDetails(goal.detailsJson);
  const templateLabel: Record<ProjectionTemplateType, string> = {
    monoambiente: 'Alquilar un Monoambiente',
    jubilacion: 'Jubilación Argentina (Plan Retiro)',
    fondo_emergencia: 'Fondo de Emergencia',
    personalizada: 'Meta Personalizada',
  };

  let extraContext = '';
  if (goal.templateType === 'monoambiente' && parsed.monoambiente) {
    extraContext = ` Zona: ${parsed.monoambiente.zone}. Alquiler ref: ${parsed.monoambiente.monthlyRentAmount} ${parsed.monoambiente.monthlyRentCurrency}, depósito: US$ ${parsed.monoambiente.depositUsd}.`;
  } else if (goal.templateType === 'jubilacion' && parsed.jubilacion) {
    extraContext = ` Edad actual: ${parsed.jubilacion.currentAge}, retiro deseado: ${parsed.jubilacion.retirementAge}, ingreso deseado: US$ ${parsed.jubilacion.desiredMonthlyIncomeUsd}/mes, incluye ANSES: ${parsed.jubilacion.hasAnsesContributions ? 'Sí' : 'No'}.`;
  } else if (goal.templateType === 'fondo_emergencia' && parsed.fondo_emergencia) {
    extraContext = ` Cobertura: ${parsed.fondo_emergencia.monthsCoverage} meses de egresos promedio.`;
  }

  const linkedContext = params.linkedGoalsSummary
    ? ` Incluye frasquitos/metas vinculadas: ${params.linkedGoalsSummary}.`
    : '';

  const simContext =
    (params.extraMonthlyArs && params.extraMonthlyArs > 0) ||
    (params.variableExpenseCutPct && params.variableExpenseCutPct > 0) ||
    (params.simulatedAnnualRatePct !== undefined && params.simulatedAnnualRatePct !== goal.annualReturnPct)
      ? ` Escenario simulado: +$${Math.round(params.extraMonthlyArs || 0)}/mes extra, -${params.variableExpenseCutPct || 0}% gastos variables, tasa ${params.simulatedAnnualRatePct ?? goal.annualReturnPct}% anual en USD.`
      : '';

  const fmtArsInline = (usd: number) =>
    `$ ${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Math.round(usd * mepRate))}`;
  return `Clara, quiero charlar sobre mi meta de Proyección "${goal.name}" (${templateLabel[goal.templateType]}). Mi moneda base es pesos argentinos (ARS). Objetivo: ${fmtArsInline(targetUsd)} ARS (≈ US$ ${Math.round(targetUsd)} MEP, ref: $${Math.round(mepRate)}). Acumulado hoy: ${fmtArsInline(savedUsd)} ARS (≈ US$ ${Math.round(savedUsd)}).${linkedContext} Capacidad de ahorro estimada: ${fmtArsInline(monthlyUsd)} ARS/mes (≈ US$ ${Math.round(monthlyUsd)}/mes). Tasa actual: ${goal.annualReturnPct}% anual. Tiempo estimado: ${timeline.durationLabel} (${timeline.estimatedCompletionLabel}).${extraContext}${simContext} Recordá darme siempre los valores primero en pesos argentinos y luego traducidos a USD. ¿Cómo me recomendás optimizarla en el contexto de Argentina?`;
}
