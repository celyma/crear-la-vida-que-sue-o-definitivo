import React, { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Globe, MessageCircle, Minus, Sparkles } from 'lucide-react';
import type { AutomationOverview } from '../../lib/automationEngine.ts';
import {
  convertAmount,
  formatMoney,
  roundMoney,
  sumMoney,
} from '../../lib/currency.ts';
import {
  CURRENCIES,
  getTransactionIconSrc,
  hasCustomTransactionIcon,
  ILLUSTRATIONS,
  parseGoalMeta,
  type CurrencyCode,
  type ExchangeRatesData,
  type Goal,
  type Transaction,
} from '../../types.ts';
import { EmptyStateCard, IllustrationImg, PhotoIllustrationImg, SlimProgressBar } from '../DoodleChrome.tsx';

interface CrecimientoSectionProps {
  transactions: Transaction[];
  goals: Goal[];
  defaultCurrency: CurrencyCode;
  ratesData: ExchangeRatesData | null;
  automationOverview?: AutomationOverview;
  onOpenAutomations?: () => void;
  onQuickAddTransaction: (type: 'income' | 'expense') => void;
  onAskClara?: (presetQuestion: string) => void;
}

type ViewMode = 'months' | 'years' | 'businesses';
type CurrencyFocus = 'ALL_ARS' | CurrencyCode;

interface GrowthBucket {
  key: string;
  label: string;
  shortLabel: string;
  income: number;
  expense: number;
  net: number;
  savingsRatePct: number;
  netDeltaPct: number | null;
}

const MONTH_SHORT_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

function getShortPeriodLabel(period: string): string {
  const [y, m] = period.split('-');
  const idx = Number(m) - 1;
  return `${MONTH_SHORT_ES[idx] || m} '${y.slice(2)}`;
}

function getFullPeriodLabel(period: string): string {
  const [y, m] = period.split('-');
  const idx = Number(m) - 1;
  return `${MONTH_SHORT_ES[idx] || m} ${y}`;
}

export function CrecimientoSection({
  transactions,
  goals,
  defaultCurrency,
  ratesData,
  automationOverview,
  onOpenAutomations,
  onQuickAddTransaction,
  onAskClara,
}: CrecimientoSectionProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('months');
  const [currencyFocus, setCurrencyFocus] = useState<CurrencyFocus>(
    ratesData ? 'ALL_ARS' : defaultCurrency
  );
  const [selectedYearFilter, setSelectedYearFilter] = useState<string>('ALL');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const availableCurrencies = useMemo(() => {
    const set = new Set<CurrencyCode>([defaultCurrency]);
    transactions.forEach((t) => set.add(t.currency));
    return CURRENCIES.filter((c) => set.has(c.code));
  }, [transactions, defaultCurrency]);

  const effectiveFocus: CurrencyFocus =
    currencyFocus === 'ALL_ARS' && !ratesData ? defaultCurrency : currencyFocus;
  const displayCurrency: CurrencyCode =
    effectiveFocus === 'ALL_ARS' ? 'ARS' : effectiveFocus;

  const discoveredYears = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => {
      if (/^\d{4}/.test(t.date)) set.add(t.date.slice(0, 4));
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  const toFocusedAmount = (amount: number, currency: CurrencyCode): number | null => {
    if (effectiveFocus === 'ALL_ARS') {
      if (currency === 'ARS') return amount;
      if (!ratesData) return null;
      return convertAmount(amount, currency, 'ARS', ratesData);
    }
    return currency === effectiveFocus ? amount : null;
  };

  // Build chronological buckets (oldest -> newest) for months or years
  const buckets = useMemo<GrowthBucket[]>(() => {
    const map = new Map<string, { income: number; expense: number }>();

    for (const tx of transactions) {
      const converted = toFocusedAmount(tx.amount, tx.currency);
      if (converted === null) continue;

      if (viewMode === 'months') {
        const period = tx.date.slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(period)) continue;
        if (selectedYearFilter !== 'ALL' && !period.startsWith(selectedYearFilter)) continue;
        const prev = map.get(period) || { income: 0, expense: 0 };
        if (tx.type === 'income') prev.income = roundMoney(prev.income + converted);
        else prev.expense = roundMoney(prev.expense + converted);
        map.set(period, prev);
      } else {
        const year = tx.date.slice(0, 4);
        if (!/^\d{4}$/.test(year)) continue;
        const prev = map.get(year) || { income: 0, expense: 0 };
        if (tx.type === 'income') prev.income = roundMoney(prev.income + converted);
        else prev.expense = roundMoney(prev.expense + converted);
        map.set(year, prev);
      }
    }

    const sortedKeys = Array.from(map.keys()).sort((a, b) => a.localeCompare(b));
    const trimmedKeys = viewMode === 'months' ? sortedKeys.slice(-12) : sortedKeys.slice(-8);

    return trimmedKeys.map((key, idx) => {
      const row = map.get(key)!;
      const net = roundMoney(row.income - row.expense);
      const savingsRatePct =
        row.income > 0 ? Math.round((Math.max(0, net) / row.income) * 100) : 0;

      let netDeltaPct: number | null = null;
      if (idx > 0) {
        const prevRow = map.get(trimmedKeys[idx - 1])!;
        const prevNet = roundMoney(prevRow.income - prevRow.expense);
        if (Math.abs(prevNet) > 0) {
          netDeltaPct = Math.round(((net - prevNet) / Math.abs(prevNet)) * 100);
        } else if (net !== 0) {
          netDeltaPct = net > 0 ? 100 : -100;
        }
      }

      return {
        key,
        label: viewMode === 'months' ? getFullPeriodLabel(key) : `Año ${key}`,
        shortLabel: viewMode === 'months' ? getShortPeriodLabel(key) : key,
        income: row.income,
        expense: row.expense,
        net,
        savingsRatePct,
        netDeltaPct,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, viewMode, selectedYearFilter, effectiveFocus, ratesData]);

  // Goals saved total in displayCurrency
  const goalsSummary = useMemo(() => {
    const activeGoals = goals.filter((g) => g.status !== 'completed');
    const completedCount = goals.filter((g) => g.status === 'completed').length;
    const totalSaved = sumMoney(
      goals
        .map((g) => toFocusedAmount(g.savedAmount, g.currency))
        .filter((v): v is number => v !== null)
    );
    const mpCount = activeGoals.filter((g) => parseGoalMeta(g.description).isMercadoPago).length;
    return { totalSaved, completedCount, activeCount: activeGoals.length, mpCount };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goals, effectiveFocus, ratesData]);

  const businessStreams = useMemo(() => {
    const streamMap = new Map<
      string,
      {
        category: string;
        total: number;
        count: number;
        byMonth: Map<string, number>;
      }
    >();
    const allPeriods = new Set<string>();

    for (const tx of transactions) {
      if (tx.type !== 'income') continue;
      if (selectedYearFilter !== 'ALL' && !tx.date.startsWith(selectedYearFilter)) continue;
      const converted = toFocusedAmount(tx.amount, tx.currency);
      if (converted === null || converted <= 0) continue;
      const period = tx.date.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(period)) allPeriods.add(period);
      const entry = streamMap.get(tx.category) || {
        category: tx.category,
        total: 0,
        count: 0,
        byMonth: new Map<string, number>(),
      };
      entry.total = roundMoney(entry.total + converted);
      entry.count += 1;
      if (/^\d{4}-\d{2}$/.test(period)) {
        entry.byMonth.set(period, roundMoney((entry.byMonth.get(period) || 0) + converted));
      }
      streamMap.set(tx.category, entry);
    }

    const sortedPeriods = Array.from(allPeriods).sort((a, b) => a.localeCompare(b));
    const latestPeriod = sortedPeriods[sortedPeriods.length - 1] || null;
    const prevPeriod = sortedPeriods.length > 1 ? sortedPeriods[sortedPeriods.length - 2] : null;
    const grandTotal = sumMoney(Array.from(streamMap.values()).map((s) => s.total));

    const DIGITAL_CATS = new Set(['Membresías web', 'Productos digitales', 'Secretaria virtual']);
    let digitalTotal = 0;

    const rows = Array.from(streamMap.values())
      .map((s) => {
        const isDigital = DIGITAL_CATS.has(s.category);
        if (isDigital) digitalTotal = roundMoney(digitalTotal + s.total);
        const sharePct = grandTotal > 0 ? Math.round((s.total / grandTotal) * 100) : 0;
        const avgTicket = s.count > 0 ? roundMoney(s.total / s.count) : 0;
        const latestAmt = latestPeriod ? s.byMonth.get(latestPeriod) || 0 : 0;
        const prevAmt = prevPeriod ? s.byMonth.get(prevPeriod) || 0 : 0;
        let momPct: number | null = null;
        if (prevPeriod && prevAmt > 0) {
          momPct = Math.round(((latestAmt - prevAmt) / prevAmt) * 100);
        }
        return {
          ...s,
          isDigital,
          sharePct,
          avgTicket,
          latestAmt,
          momPct,
        };
      })
      .sort((a, b) => b.total - a.total);

    const digitalSharePct = grandTotal > 0 ? Math.round((digitalTotal / grandTotal) * 100) : 0;
    return { rows, grandTotal, digitalTotal, digitalSharePct, latestPeriod };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, selectedYearFilter, effectiveFocus, ratesData]);

  const kpis = useMemo(() => {
    if (buckets.length === 0) {
      return {
        latest: null as GrowthBucket | null,
        growthPct: null as number | null,
        bestBucket: null as GrowthBucket | null,
        totalNet: 0,
      };
    }
    const latest = buckets[buckets.length - 1];
    const first = buckets[0];
    let growthPct: number | null = latest.netDeltaPct;
    if (buckets.length > 1 && Math.abs(first.net) > 0) {
      growthPct = Math.round(((latest.net - first.net) / Math.abs(first.net)) * 100);
    }
    const bestBucket = buckets.reduce((best, cur) => (cur.net > best.net ? cur : best), buckets[0]);
    const totalNet = sumMoney(buckets.map((b) => b.net));
    return { latest, growthPct, bestBucket, totalNet };
  }, [buckets]);

  const activeHoverBucket =
    buckets.find((b) => b.key === hoveredKey) || buckets[buckets.length - 1] || null;

  // Responsive SVG chart geometry
  const svgW = 680;
  const svgH = 210;
  const padL = 16;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const maxVal = Math.max(
    1,
    ...buckets.flatMap((b) => [b.income, b.expense, Math.max(0, b.net)])
  );

  return (
    <div className="h-full min-h-0 flex flex-col gap-2 overflow-y-auto overscroll-contain md:overflow-hidden">
      {/* Header (title on md+; mobile uses unified top app bar) */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="hidden md:flex items-center gap-2.5 min-w-0">
          <PhotoIllustrationImg
            src={ILLUSTRATIONS.crecimiento}
            alt="Crecimiento económico"
            framed
            className="w-16 h-16 lg:w-20 lg:h-20"
          />
          <div className="min-w-0">
            <h1 className="font-display text-xl lg:text-2xl font-bold text-[#4A2E1B] truncate">
              Crecimiento económico
            </h1>
            <p className="text-xs text-[#7B583E] truncate">
              Evolución histórica de ingresos, gastos y ahorro por meses y años
            </p>
          </div>
        </div>

        {/* Mode & Currency Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className="flex items-center gap-0.5 p-0.5 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]"
            role="group"
            aria-label="Agrupación temporal"
          >
            <button
              type="button"
              onClick={() => setViewMode('months')}
              className={`px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-display font-bold cursor-pointer whitespace-nowrap min-h-[30px] ${
                viewMode === 'months' ? 'bg-[#FCE79C] text-[#4A2E1B]' : 'text-[#7B583E]'
              }`}
            >
              Por meses
            </button>
            <button
              type="button"
              onClick={() => setViewMode('years')}
              className={`px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-display font-bold cursor-pointer whitespace-nowrap min-h-[30px] ${
                viewMode === 'years' ? 'bg-[#FCE79C] text-[#4A2E1B]' : 'text-[#7B583E]'
              }`}
            >
              Por años
            </button>
            <button
              type="button"
              onClick={() => setViewMode('businesses')}
              className={`px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-display font-bold cursor-pointer whitespace-nowrap min-h-[30px] ${
                viewMode === 'businesses' ? 'bg-[#FCE79C] text-[#4A2E1B]' : 'text-[#7B583E]'
              }`}
            >
              Mis negocios
            </button>
          </div>

          {viewMode !== 'years' && discoveredYears.length > 1 && (
            <select
              aria-label="Filtrar por año"
              value={selectedYearFilter}
              onChange={(e) => setSelectedYearFilter(e.target.value)}
              className="doodle-pill-btn bg-[#FFFDF7] px-2.5 py-1 text-[11px] sm:text-xs font-display font-bold text-[#4A2E1B] cursor-pointer min-h-[34px]"
            >
              <option value="ALL">Todos los años</option>
              {discoveredYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Moneda de análisis"
            value={effectiveFocus}
            onChange={(e) => setCurrencyFocus(e.target.value as CurrencyFocus)}
            className="doodle-pill-btn bg-[#FFFDF7] px-2.5 py-1 text-[11px] sm:text-xs font-display font-bold text-[#4A2E1B] cursor-pointer min-h-[34px]"
          >
            {ratesData && <option value="ALL_ARS">Todo en ARS</option>}
            {availableCurrencies.map((c) => (
              <option key={c.code} value={c.code}>
                Solo {c.code}
              </option>
            ))}
          </select>
        </div>
      </div>

      {viewMode === 'businesses' ? (
        businessStreams.rows.length === 0 &&
        (!automationOverview || automationOverview.webAndStudioBreakdown.length === 0) ? (
          <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto py-1">
            <EmptyStateCard
              title="Cargá tus primeros ingresos o reglas"
              description="Cuando registres cobros o reglas automáticas de Pilates presencial/online, Secretaria virtual, Membresías web o Productos digitales, vas a ver aquí cada web y estudio por separado."
              actionLabel="Agregar ingreso"
              onAction={() => onQuickAddTransaction('income')}
              secondaryActionLabel={onOpenAutomations ? 'Automatizar negocios' : undefined}
              onSecondaryAction={onOpenAutomations}
              illustration={ILLUSTRATIONS.crecimiento}
            />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-y-auto overscroll-contain pr-0.5">
            {/* Digital vs 1:1 Summary Strip */}
            {businessStreams.rows.length > 0 && (
              <div className="shrink-0 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="doodle-card px-3 py-2 min-w-0">
                  <p className="text-[10.5px] font-semibold text-[#7B583E] truncate">
                    Ingresos analizados
                  </p>
                  <p className="font-numeric font-bold text-sm sm:text-base text-[#4A2E1B] truncate">
                    {formatMoney(businessStreams.grandTotal, displayCurrency)}
                  </p>
                  <p className="text-[10px] text-[#7B583E] truncate">
                    {businessStreams.rows.length} fuente{businessStreams.rows.length === 1 ? '' : 's'} activas
                  </p>
                </div>

                <div className="doodle-card px-3 py-2 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[10.5px] font-semibold text-[#7B583E] inline-flex items-center gap-1 truncate">
                      <Sparkles className="w-3 h-3 text-[#B85B14] shrink-0" />
                      <span>Digital & Remoto</span>
                    </p>
                    <span className="font-numeric font-bold text-xs text-[#3C6E29]">
                      {businessStreams.digitalSharePct}%
                    </span>
                  </div>
                  <SlimProgressBar
                    percent={businessStreams.digitalSharePct}
                    fillClass="bg-[#A5C48D]"
                  />
                  <p className="text-[10px] font-numeric text-[#7B583E] truncate">
                    {formatMoney(businessStreams.digitalTotal, displayCurrency)} en negocios escalables/remotos
                  </p>
                </div>

                <div className="doodle-card px-3 py-2 min-w-0 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10.5px] font-semibold text-[#7B583E] truncate">
                      Mayor fuente
                    </p>
                    <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                      {businessStreams.rows[0].category}
                    </p>
                    <p className="text-[10px] font-numeric text-[#3C6E29] truncate">
                      {businessStreams.rows[0].sharePct}% del total
                    </p>
                  </div>
                  {onAskClara && (
                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onAskClara(
                            'Analizá la mezcla de mis ingresos entre Pilates, Secretaria virtual y mis negocios digitales, y armame un plan simple para hacer crecer los ingresos digitales sin agotarme.'
                          )
                        }
                        className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-[#B85B14]" />
                        <span>Estrategia</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onAskClara(
                            'Como experta en marketing digital y negocios digitales, armame un plan práctico de contenidos, embudo y oferta para vender más mis membresías, productos digitales y servicios sin quemarme.'
                          )
                        }
                        className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#3C6E29]" />
                        <span>Marketing</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Separate Per-Website, Per-Studio & Modalidad Breakdown */}
            {automationOverview && (
              <section
                aria-label="Por cada web, estudio y modalidad"
                className="shrink-0 doodle-card p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-[#B85B14] shrink-0" />
                    <div className="min-w-0">
                      <h2 className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                        Por cada web, estudio y modalidad ({automationOverview.currentPeriodLabel})
                      </h2>
                      <p className="text-[10.5px] text-[#7B583E] truncate">
                        Compará cobrado este mes vs proyección mensual de tus reglas automáticas
                      </p>
                    </div>
                  </div>
                  {onOpenAutomations && (
                    <button
                      type="button"
                      onClick={onOpenAutomations}
                      className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3 h-3 text-[#B85B14]" />
                      <span>Gestionar automatizaciones</span>
                    </button>
                  )}
                </div>

                {automationOverview.webAndStudioBreakdown.length === 0 ? (
                  <p className="text-[11px] text-[#7B583E] rounded-xl border border-dashed border-[#4A2E1B]/25 bg-[#FBF5E6] px-3 py-2">
                    Creá reglas para tus estudios de Pilates, clases online, planes de Secretaria virtual y cada web propia para seguir su rendimiento por separado.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {automationOverview.webAndStudioBreakdown.map((item) => {
                      const pct =
                        item.projectedMonthly > 0
                          ? Math.min(100, Math.round((item.actualThisMonth / item.projectedMonthly) * 100))
                          : item.actualThisMonth > 0
                          ? 100
                          : 0;
                      return (
                        <div
                          key={`${item.streamType}-${item.platformOrClient}-${item.currency}`}
                          className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] p-2.5 space-y-1.5 min-w-0"
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <div className="min-w-0">
                              <p className="font-display font-bold text-xs text-[#4A2E1B] truncate">
                                {item.platformOrClient}
                              </p>
                              <p className="text-[10px] font-semibold text-[#7B583E] truncate">
                                {item.streamLabel}
                              </p>
                            </div>
                            <span className="rounded-full border border-[#4A2E1B]/25 bg-[#FFFDF7] px-1.5 py-0 text-[9.5px] font-numeric font-bold text-[#4A2E1B] shrink-0">
                              {pct}%
                            </span>
                          </div>
                          <SlimProgressBar
                            percent={pct}
                            fillClass={
                              item.streamType === 'membresias_web' ||
                              item.streamType === 'productos_digitales_web'
                                ? 'bg-[#A5C48D]'
                                : 'bg-[#FCE79C]'
                            }
                          />
                          <div className="flex items-center justify-between text-[10px] font-numeric text-[#7B583E]">
                            <span>
                              Mes:{' '}
                              <strong className="text-[#3C6E29]">
                                {formatMoney(item.actualThisMonth, item.currency)}
                              </strong>
                            </span>
                            <span>
                              Proy.: {formatMoney(item.projectedMonthly, item.currency)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Per-Activity Cards */}
            {businessStreams.rows.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 content-start pb-1">
                {businessStreams.rows.map((stream) => {
                  const usePhoto = hasCustomTransactionIcon('income', stream.category);
                  const iconSrc = getTransactionIconSrc('income', stream.category);
                  return (
                    <article
                      key={stream.category}
                      className="doodle-card p-2.5 min-[360px]:p-3 flex flex-col justify-between gap-2 min-w-0"
                    >
                      <div className="flex flex-wrap min-[380px]:flex-nowrap items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-[360px]:gap-2.5 min-w-0 flex-1">
                          {usePhoto ? (
                            <PhotoIllustrationImg
                              src={iconSrc}
                              alt=""
                              framed
                              className="w-16 h-16 sm:w-[72px] sm:h-[72px] shrink-0"
                            />
                          ) : (
                            <IllustrationImg src={iconSrc} alt="" className="w-16 h-16 sm:w-[72px] sm:h-[72px] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <h2 className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                              {stream.category}
                            </h2>
                            <p className="text-[10.5px] text-[#7B583E] font-numeric truncate">
                              {stream.count} {stream.count === 1 ? 'cobro' : 'cobros'} · Prom.{' '}
                              {formatMoney(stream.avgTicket, displayCurrency)}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0 ml-auto">
                          <p className="font-numeric font-bold text-xs sm:text-sm text-[#3C6E29]">
                            {formatMoney(stream.total, displayCurrency)}
                          </p>
                          <p className="text-[10px] font-numeric text-[#7B583E]">
                            {stream.sharePct}% del total
                            {stream.momPct !== null
                              ? ` · ${stream.momPct >= 0 ? '▲+' : '▼'}${stream.momPct}%`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <SlimProgressBar
                        percent={stream.sharePct}
                        fillClass={stream.isDigital ? 'bg-[#A5C48D]' : 'bg-[#FCE79C]'}
                      />

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold text-[#7B583E] truncate">
                          {stream.isDigital ? 'Negocio digital / remoto' : 'Actividad presencial / activa'}
                        </span>
                        {onAskClara && (
                          <button
                            type="button"
                            onClick={() =>
                              onAskClara(
                                stream.isDigital
                                  ? `¿Cómo puedo hacer crecer ${stream.category} con marketing digital, mejor oferta, embudo y precios según lo que vengo cobrando?`
                                  : `¿Cómo puedo optimizar precios, orden y crecimiento en ${stream.category} según lo que vengo cobrando?`
                              )
                            }
                            className="px-2.5 py-1 rounded-full border border-[#4A2E1B]/35 bg-[#FFFDF7] hover:bg-[#FCE79C] text-[10.5px] font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap"
                          >
                            Consultar a Clara
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )
      ) : buckets.length === 0 ? (
        <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto py-1">
          <EmptyStateCard
            title="Aún no hay historia para graficar"
            description="A medida que cargues tus ingresos y gastos mensuales, vas a ver aquí la curva de crecimiento de tu economía mes a mes y año a año."
            actionLabel="Agregar ingreso"
            onAction={() => onQuickAddTransaction('income')}
            secondaryActionLabel="Agregar gasto"
            onSecondaryAction={() => onQuickAddTransaction('expense')}
            illustration={ILLUSTRATIONS.crecimiento}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
          {/* 3 Clean KPI Metrics */}
          <div className="shrink-0 grid grid-cols-2 min-[420px]:grid-cols-3 gap-1.5 sm:gap-2.5">
            <div className="doodle-card px-2.5 py-1.5 sm:px-3.5 sm:py-2 min-w-0">
              <p className="text-[9.5px] sm:text-[11px] font-semibold text-[#7B583E] truncate">
                {buckets.length > 1 ? 'Evolución del período' : 'Saldo neto actual'}
              </p>
              <div className="flex items-center gap-1 min-w-0">
                {kpis.growthPct !== null && kpis.growthPct > 0 ? (
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#3C6E29] shrink-0" />
                ) : kpis.growthPct !== null && kpis.growthPct < 0 ? (
                  <ArrowDownRight className="w-3.5 h-3.5 text-[#C5422D] shrink-0" />
                ) : (
                  <Minus className="w-3.5 h-3.5 text-[#7B583E] shrink-0" />
                )}
                <p
                  className={`font-numeric font-bold text-xs sm:text-base truncate ${
                    (kpis.growthPct ?? 0) >= 0 ? 'text-[#3C6E29]' : 'text-[#C5422D]'
                  }`}
                >
                  {kpis.growthPct !== null
                    ? `${kpis.growthPct > 0 ? '+' : ''}${kpis.growthPct}%`
                    : formatMoney(kpis.totalNet, displayCurrency)}
                </p>
              </div>
              <p className="text-[9px] sm:text-[10.5px] text-[#7B583E] font-numeric truncate">
                Acum.: {formatMoney(kpis.totalNet, displayCurrency)}
              </p>
            </div>

            <div className="doodle-card px-2.5 py-1.5 sm:px-3.5 sm:py-2 min-w-0">
              <p className="text-[9.5px] sm:text-[11px] font-semibold text-[#7B583E] truncate">
                Ahorro en metas
              </p>
              <p className="font-numeric font-bold text-xs sm:text-base text-[#4A2E1B] truncate">
                {formatMoney(goalsSummary.totalSaved, displayCurrency)}
              </p>
              <p className="text-[9px] sm:text-[10.5px] text-[#7B583E] truncate">
                {goalsSummary.activeCount} activas · {goalsSummary.completedCount} logradas
              </p>
            </div>

            <div className="col-span-2 min-[420px]:col-span-1 doodle-card px-2.5 py-1.5 sm:px-3.5 sm:py-2 min-w-0">
              <p className="text-[9.5px] sm:text-[11px] font-semibold text-[#7B583E] truncate">
                Mejor resultado
              </p>
              <p className="font-numeric font-bold text-xs sm:text-base text-[#3C6E29] truncate">
                {kpis.bestBucket ? formatMoney(kpis.bestBucket.net, displayCurrency) : '-'}
              </p>
              <p className="text-[9px] sm:text-[10.5px] text-[#7B583E] truncate">
                {kpis.bestBucket ? kpis.bestBucket.label : '-'}
              </p>
            </div>
          </div>

          {/* Chart + Period Comparison Split */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 overflow-y-auto overscroll-contain lg:overflow-hidden pr-0.5 lg:pr-0">
            {/* SVG Evolution Chart Card */}
            <section
              aria-label="Gráfico de evolución económica"
              className="lg:col-span-7 doodle-card p-2.5 sm:p-4 flex flex-col justify-between gap-2 min-h-[215px] sm:min-h-[250px] lg:min-h-0 overflow-hidden"
            >
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-1.5">
                {activeHoverBucket ? (
                  <div className="text-[11px] sm:text-xs text-[#4A2E1B] font-semibold flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span className="font-display font-bold">{activeHoverBucket.label}</span>
                    <span className="font-numeric text-[#3C6E29]">
                      +{formatMoney(activeHoverBucket.income, displayCurrency)}
                    </span>
                    <span className="font-numeric text-[#C5422D]">
                      -{formatMoney(activeHoverBucket.expense, displayCurrency)}
                    </span>
                    <span className="font-numeric font-bold text-[#4A2E1B]">
                      Neto: {formatMoney(activeHoverBucket.net, displayCurrency)}
                    </span>
                  </div>
                ) : null}

                <div className="flex items-center gap-2.5 text-[10px] sm:text-[11px] font-semibold text-[#7B583E] shrink-0">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#A5C48D] border border-[#4A2E1B]" />
                    Ingresos
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#F58E3C] border border-[#4A2E1B]" />
                    Gastos
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-3 h-0.5 bg-[#4A2E1B]" />
                    Neto
                  </span>
                </div>
              </div>

              <div className="flex-1 min-h-[120px] flex items-center justify-center overflow-hidden">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-full max-h-[240px]"
                  role="img"
                  aria-label="Barras de ingresos y gastos con curva de saldo neto"
                >
                  {/* Baseline & subtle grid */}
                  {[0.25, 0.5, 0.75, 1].map((frac) => {
                    const y = padT + plotH * (1 - frac);
                    return (
                      <line
                        key={frac}
                        x1={padL}
                        y1={y}
                        x2={svgW - padR}
                        y2={y}
                        stroke="#4A2E1B"
                        strokeOpacity="0.1"
                        strokeDasharray="4 4"
                      />
                    );
                  })}
                  <line
                    x1={padL}
                    y1={padT + plotH}
                    x2={svgW - padR}
                    y2={padT + plotH}
                    stroke="#4A2E1B"
                    strokeWidth="2"
                  />

                  {/* Bars */}
                  {buckets.map((b, idx) => {
                    const step = plotW / buckets.length;
                    const groupCenter = padL + step * idx + step / 2;
                    const barW = Math.min(20, Math.max(8, step * 0.26));
                    const gap = 3;

                    const incH = Math.max(2, (b.income / maxVal) * plotH);
                    const expH = Math.max(2, (b.expense / maxVal) * plotH);
                    const incX = groupCenter - barW - gap / 2;
                    const expX = groupCenter + gap / 2;
                    const isSelected = activeHoverBucket?.key === b.key;

                    return (
                      <g
                        key={b.key}
                        onMouseEnter={() => setHoveredKey(b.key)}
                        onClick={() => setHoveredKey(b.key)}
                        className="cursor-pointer"
                      >
                        {isSelected && (
                          <rect
                            x={groupCenter - step * 0.44}
                            y={padT - 4}
                            width={step * 0.88}
                            height={plotH + 8}
                            rx="10"
                            fill="#FCE79C"
                            fillOpacity="0.38"
                          />
                        )}
                        <rect
                          x={incX}
                          y={padT + plotH - incH}
                          width={barW}
                          height={incH}
                          rx="4"
                          fill="#A5C48D"
                          stroke="#4A2E1B"
                          strokeWidth="1.5"
                        />
                        <rect
                          x={expX}
                          y={padT + plotH - expH}
                          width={barW}
                          height={expH}
                          rx="4"
                          fill="#F58E3C"
                          stroke="#4A2E1B"
                          strokeWidth="1.5"
                        />
                        <text
                          x={groupCenter}
                          y={svgH - 8}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight={isSelected ? '700' : '600'}
                          fill="#4A2E1B"
                        >
                          {b.shortLabel}
                        </text>
                      </g>
                    );
                  })}

                  {/* Net growth trend polyline */}
                  {buckets.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#4A2E1B"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={buckets
                        .map((b, idx) => {
                          const step = plotW / buckets.length;
                          const cx = padL + step * idx + step / 2;
                          const clampedNet = Math.max(0, b.net);
                          const cy = padT + plotH - (clampedNet / maxVal) * plotH;
                          return `${cx},${cy}`;
                        })
                        .join(' ')}
                    />
                  )}
                  {buckets.map((b, idx) => {
                    const step = plotW / buckets.length;
                    const cx = padL + step * idx + step / 2;
                    const clampedNet = Math.max(0, b.net);
                    const cy = padT + plotH - (clampedNet / maxVal) * plotH;
                    const isSelected = activeHoverBucket?.key === b.key;
                    return (
                      <circle
                        key={`pt-${b.key}`}
                        cx={cx}
                        cy={cy}
                        r={isSelected ? 5.5 : 4}
                        fill={b.net >= 0 ? '#F6D55C' : '#FAD3CB'}
                        stroke="#4A2E1B"
                        strokeWidth="2"
                        onClick={() => setHoveredKey(b.key)}
                        className="cursor-pointer"
                      />
                    );
                  })}
                </svg>
              </div>
            </section>

            {/* Period-by-period comparison list (newest first) */}
            <section
              aria-label="Detalle comparativo"
              className="lg:col-span-5 doodle-card p-2.5 sm:p-3.5 flex flex-col gap-1.5 min-h-[190px] lg:min-h-0 overflow-hidden"
            >
              <div className="shrink-0 flex items-center justify-between gap-2 pb-1 border-b border-[#4A2E1B]/12">
                <h2 className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B]">
                  {viewMode === 'months' ? 'Resumen mes a mes' : 'Resumen año a año'}
                </h2>
                <span className="text-[10.5px] font-semibold text-[#7B583E]">
                  {buckets.length} período{buckets.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#4A2E1B]/10 pr-0.5">
                {[...buckets].reverse().map((b) => {
                  const selected = activeHoverBucket?.key === b.key;
                  return (
                    <button
                      key={b.key}
                      type="button"
                      onClick={() => setHoveredKey(b.key)}
                      className={`w-full text-left py-1.5 px-2 rounded-xl transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        selected ? 'bg-[#FCE79C]/45' : 'hover:bg-[#FBF5E6]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-display font-bold text-xs text-[#4A2E1B] truncate">
                          {b.label}
                        </p>
                        <p className="text-[10.5px] text-[#7B583E] font-numeric truncate">
                          +{formatMoney(b.income, displayCurrency)} · -
                          {formatMoney(b.expense, displayCurrency)}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p
                          className={`font-numeric font-bold text-xs ${
                            b.net >= 0 ? 'text-[#3C6E29]' : 'text-[#C5422D]'
                          }`}
                        >
                          {formatMoney(b.net, displayCurrency)}
                        </p>
                        <p className="text-[10px] font-numeric text-[#7B583E]">
                          {b.netDeltaPct !== null
                            ? `${b.netDeltaPct >= 0 ? '▲ +' : '▼ '}${b.netDeltaPct}% vs ant.`
                            : `${b.savingsRatePct}% ahorro`}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
