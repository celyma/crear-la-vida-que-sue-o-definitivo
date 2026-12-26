import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { formatMoney, getMonthLabelEs, roundMoney, sumMoney } from '../../lib/currency.ts';
import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  getTransactionIconSrc,
  ILLUSTRATIONS,
  INCOME_CATEGORIES,
  INCOME_CATEGORY_ICONS,
  type Budget,
  type CurrencyCode,
  type Goal,
  type GoalContribution,
  type Transaction,
} from '../../types.ts';
import { EmptyStateCard, IllustrationImg, PhotoIllustrationImg } from '../DoodleChrome.tsx';

interface HistorialSectionProps {
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  goalContributions: GoalContribution[];
}

type HistoryEventType =
  | 'all'
  | 'income'
  | 'expense'
  | 'contribution'
  | 'completed_goal';

interface HistoryEvent {
  id: string;
  kind: Exclude<HistoryEventType, 'all'>;
  title: string;
  subtitle: string;
  date: string; // YYYY-MM-DD
  amount: number;
  currency: CurrencyCode;
  category: string;
  iconSrc: string;
}

function getEventsPageSize(showFilters: boolean): number {
  if (typeof window === 'undefined') return 5;
  const h = window.innerHeight;
  const w = window.innerWidth;
  if (w < 640) {
    if (h < 680) return showFilters ? 1 : 2;
    if (h < 760) return showFilters ? 2 : 3;
    return showFilters ? 3 : 4;
  }
  if (h < 760) return showFilters ? 4 : 5;
  return showFilters ? 4 : 6;
}

function getPeriodsPageSize(): number {
  if (typeof window === 'undefined') return 2;
  const h = window.innerHeight;
  const w = window.innerWidth;
  if (w < 640 && h < 740) return 1;
  return h < 760 ? 2 : 3;
}

export function HistorialSection({
  transactions,
  budgets,
  goals,
  goalContributions,
}: HistorialSectionProps) {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [kindFilter, setKindFilter] = useState<HistoryEventType>('all');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | CurrencyCode>('ALL');
  const [showFilters, setShowFilters] = useState(false);
  const [mobileView, setMobileView] = useState<'log' | 'balances'>('log');
  const [eventsPage, setEventsPage] = useState(1);
  const [periodsPage, setPeriodsPage] = useState(1);
  const [viewportTick, setViewportTick] = useState(0);

  useEffect(() => {
    const onResize = () => setViewportTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Unified read-only chronological event list
  const allEvents = useMemo<HistoryEvent[]>(() => {
    const list: HistoryEvent[] = [];

    for (const tx of transactions) {
      list.push({
        id: `tx_${tx.id}`,
        kind: tx.type,
        title: tx.description,
        subtitle: `${tx.type === 'income' ? 'Ingreso' : 'Gasto'} · ${tx.category}${
          tx.notes ? ` · ${tx.notes}` : ''
        }`,
        date: tx.date,
        amount: tx.amount,
        currency: tx.currency,
        category: tx.category,
        iconSrc: getTransactionIconSrc(tx.type, tx.category),
      });
    }

    for (const c of goalContributions) {
      list.push({
        id: `cnt_${c.id}`,
        kind: 'contribution',
        title: `Aporte a "${c.goalName}"`,
        subtitle: `Aporte a meta${c.note ? ` · ${c.note}` : ''}`,
        date: c.date,
        amount: c.amount,
        currency: c.currency,
        category: 'Aportes a metas',
        iconSrc: ILLUSTRATIONS.agregarAhorro,
      });
    }

    for (const g of goals) {
      if (g.status === 'completed') {
        const compDate = g.completedAt ? g.completedAt.slice(0, 10) : '';
        list.push({
          id: `goal_${g.id}`,
          kind: 'completed_goal',
          title: `Meta cumplida: ${g.name}`,
          subtitle: 'Meta de ahorro alcanzada',
          date: /^\d{4}-\d{2}-\d{2}$/.test(compDate) ? compDate : '2026-01-01',
          amount: g.savedAmount,
          currency: g.currency,
          category: 'Metas cumplidas',
          iconSrc: ILLUSTRATIONS.exito,
        });
      }
    }

    list.sort((a, b) => b.date.localeCompare(a.date));
    return list;
  }, [transactions, goalContributions, goals]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    allEvents.forEach((e) => set.add(e.date.slice(0, 4)));
    budgets.forEach((b) => set.add(b.period.slice(0, 4)));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allEvents, budgets]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    allEvents.forEach((e) => set.add(e.date.slice(0, 7)));
    budgets.forEach((b) => set.add(b.period));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allEvents, budgets]);

  const allCategories = useMemo(() => {
    const set = new Set<string>([
      ...EXPENSE_CATEGORIES,
      ...INCOME_CATEGORIES,
      'Aportes a metas',
      'Metas cumplidas',
    ]);
    allEvents.forEach((e) => set.add(e.category));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allEvents]);

  const filteredEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      if (kindFilter !== 'all' && ev.kind !== kindFilter) return false;
      if (categoryFilter !== 'ALL' && ev.category !== categoryFilter) return false;
      if (currencyFilter !== 'ALL' && ev.currency !== currencyFilter) return false;
      if (yearFilter !== 'ALL' && !ev.date.startsWith(yearFilter)) return false;
      if (monthFilter !== 'ALL' && !ev.date.startsWith(monthFilter)) return false;
      if (dateFrom && ev.date < dateFrom) return false;
      if (dateTo && ev.date > dateTo) return false;
      return true;
    });
  }, [allEvents, kindFilter, categoryFilter, currencyFilter, yearFilter, monthFilter, dateFrom, dateTo]);

  // Period balances & budgets summary matching filters
  const periodSummaries = useMemo(() => {
    const periods = new Set<string>();
    transactions.forEach((t) => periods.add(t.date.slice(0, 7)));
    budgets.forEach((b) => periods.add(b.period));
    const sorted = Array.from(periods)
      .filter((p) => {
        if (yearFilter !== 'ALL' && !p.startsWith(yearFilter)) return false;
        if (monthFilter !== 'ALL' && p !== monthFilter) return false;
        return true;
      })
      .sort((a, b) => b.localeCompare(a));

    return sorted.map((p) => {
      const pTxs = transactions.filter(
        (t) =>
          t.date.startsWith(p) &&
          (currencyFilter === 'ALL' || t.currency === currencyFilter)
      );
      const pBudgets = budgets.filter(
        (b) =>
          b.period === p &&
          (currencyFilter === 'ALL' || b.currency === currencyFilter)
      );
      const byCur = CURRENCIES.filter(
        (c) => pTxs.some((t) => t.currency === c.code) || pBudgets.some((b) => b.currency === c.code)
      ).map((c) => {
        const inc = sumMoney(
          pTxs.filter((t) => t.currency === c.code && t.type === 'income').map((t) => t.amount)
        );
        const exp = sumMoney(
          pTxs.filter((t) => t.currency === c.code && t.type === 'expense').map((t) => t.amount)
        );
        const generalB = pBudgets.find((b) => b.currency === c.code && b.scope === 'general');
        const catSum = sumMoney(
          pBudgets.filter((b) => b.currency === c.code && b.scope === 'category').map((b) => b.limitAmount)
        );
        const budgetLimit = generalB ? generalB.limitAmount : catSum;
        return {
          currency: c.code,
          income: inc,
          expense: exp,
          balance: roundMoney(inc - exp),
          budgetLimit,
        };
      });
      return { period: p, currencies: byCur };
    });
  }, [transactions, budgets, yearFilter, monthFilter, currencyFilter]);

  const eventsPageSize = useMemo(() => {
    void viewportTick;
    return getEventsPageSize(showFilters);
  }, [showFilters, viewportTick]);
  const totalEventsPages = Math.max(1, Math.ceil(filteredEvents.length / eventsPageSize));
  const currentEventsPage = Math.min(eventsPage, totalEventsPages);
  const pagedEvents = useMemo(
    () =>
      filteredEvents.slice(
        (currentEventsPage - 1) * eventsPageSize,
        currentEventsPage * eventsPageSize
      ),
    [filteredEvents, currentEventsPage, eventsPageSize]
  );

  const periodsPageSize = useMemo(() => {
    void viewportTick;
    return getPeriodsPageSize();
  }, [viewportTick]);
  const totalPeriodsPages = Math.max(1, Math.ceil(periodSummaries.length / periodsPageSize));
  const currentPeriodsPage = Math.min(periodsPage, totalPeriodsPages);
  const pagedPeriods = useMemo(
    () =>
      periodSummaries.slice(
        (currentPeriodsPage - 1) * periodsPageSize,
        currentPeriodsPage * periodsPageSize
      ),
    [periodSummaries, currentPeriodsPage, periodsPageSize]
  );

  useEffect(() => {
    setEventsPage(1);
    setPeriodsPage(1);
  }, [kindFilter, categoryFilter, currencyFilter, yearFilter, monthFilter, dateFrom, dateTo]);

  const clearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setMonthFilter('ALL');
    setYearFilter('ALL');
    setKindFilter('all');
    setCategoryFilter('ALL');
    setCurrencyFilter('ALL');
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-2 overflow-y-auto overscroll-contain md:overflow-hidden">
      {/* Header (title on md+; mobile uses unified top app bar) */}
      <div className="hidden md:flex shrink-0 items-center gap-2">
        <IllustrationImg src={ILLUSTRATIONS.historial} alt="" className="w-16 h-16 lg:w-20 lg:h-20" />
        <div className="min-w-0">
          <h1 className="font-display text-xl lg:text-2xl font-bold text-[#4A2E1B] truncate">
            Historial
          </h1>
          <p className="text-xs text-[#7B583E] truncate">
            Archivo cronológico de ingresos, gastos, balances y metas
          </p>
        </div>
      </div>

      {/* Compact Native Filter Bar */}
      <div className="shrink-0 doodle-card p-2 sm:p-2.5 space-y-1.5 sm:space-y-2">
        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
          <select
            aria-label="Filtrar por tipo de registro"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as HistoryEventType)}
            className="flex-1 min-w-[96px] rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 text-[11px] sm:text-xs font-semibold"
          >
            <option value="all">Todo</option>
            <option value="income">Ingresos</option>
            <option value="expense">Gastos</option>
            <option value="contribution">Aportes a metas</option>
            <option value="completed_goal">Metas cumplidas</option>
          </select>

          <select
            aria-label="Filtrar por mes"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="flex-1 min-w-[96px] rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 text-[11px] sm:text-xs font-semibold"
          >
            <option value="ALL">Meses</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {getMonthLabelEs(m)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`doodle-pill-btn px-2.5 py-1 text-[11px] sm:text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 ${
              showFilters ||
              categoryFilter !== 'ALL' ||
              yearFilter !== 'ALL' ||
              currencyFilter !== 'ALL' ||
              dateFrom ||
              dateTo
                ? 'bg-[#FCE79C]'
                : 'bg-[#FFFDF7]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filtros</span>
          </button>
        </div>

        {showFilters && (
          <div className="space-y-1.5 pt-1 border-t border-[#4A2E1B]/10">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <select
                aria-label="Filtrar por categoría"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 text-xs font-semibold"
              >
                <option value="ALL">Todas las categorías</option>
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por año"
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 text-xs font-semibold"
              >
                <option value="ALL">Todos los años</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por moneda"
                value={currencyFilter}
                onChange={(e) => setCurrencyFilter(e.target.value as 'ALL' | CurrencyCode)}
                className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 text-xs font-semibold"
              >
                <option value="ALL">Todas las monedas</option>
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 gap-1.5 items-center">
              <div className="flex items-center gap-1.5">
                <label htmlFor="hist-from" className="text-[11px] font-bold text-[#7B583E] shrink-0">
                  Desde:
                </label>
                <input
                  id="hist-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full min-w-0 rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2 py-0.5 text-[11px] font-numeric"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <label htmlFor="hist-to" className="text-[11px] font-bold text-[#7B583E] shrink-0">
                  Hasta:
                </label>
                <input
                  id="hist-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full min-w-0 rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2 py-0.5 text-[11px] font-numeric"
                />
              </div>
              <div className="col-span-2 sm:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-[11px] font-bold underline text-[#4A2E1B] cursor-pointer"
                >
                  Restablecer filtros
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile/Tablet Native Segmented View Switcher */}
      {periodSummaries.length > 0 && (
        <div className="lg:hidden shrink-0 grid grid-cols-2 gap-1.5 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
          <button
            type="button"
            onClick={() => setMobileView('log')}
            className={`py-1 px-3 rounded-full text-xs font-display font-bold cursor-pointer transition-colors ${
              mobileView === 'log'
                ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
                : 'text-[#7B583E] border-2 border-transparent'
            }`}
          >
            Actividad ({filteredEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setMobileView('balances')}
            className={`py-1 px-3 rounded-full text-xs font-display font-bold cursor-pointer transition-colors ${
              mobileView === 'balances'
                ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
                : 'text-[#7B583E] border-2 border-transparent'
            }`}
          >
            Balances por mes
          </button>
        </div>
      )}

      {/* 2-Column Desktop View */}
      <div className="flex-1 min-h-[240px] md:min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch overflow-hidden">
        {periodSummaries.length > 0 && (
          <section
            aria-labelledby="hist-balances-heading"
            className={`${
              mobileView === 'balances' ? 'flex' : 'hidden lg:flex'
            } lg:col-span-5 doodle-card p-2.5 sm:p-3.5 flex-col justify-between space-y-2 min-h-0 overflow-hidden`}
          >
            <h2 id="hist-balances-heading" className="shrink-0 font-display text-sm sm:text-base font-bold text-[#4A2E1B]">
              Balances y presupuestos
            </h2>
            <div className="space-y-1.5 sm:space-y-2 flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5">
              {pagedPeriods.map((p) => (
                <div
                  key={p.period}
                  className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] p-2 sm:p-2.5 space-y-1"
                >
                  <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B]">
                    {getMonthLabelEs(p.period)}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
                    {p.currencies.slice(0, 2).map((c) => (
                      <div
                        key={c.currency}
                        className="rounded-xl border border-[#4A2E1B]/20 bg-[#FFFDF7] p-1.5 sm:p-2 text-[11px] space-y-0.5"
                      >
                        <div className="flex justify-between font-bold">
                          <span>{c.currency}</span>
                          <span className="font-numeric">{formatMoney(c.balance, c.currency)}</span>
                        </div>
                        <div className="flex justify-between text-[#7B583E]">
                          <span>Ingresos:</span>
                          <span className="font-numeric text-[#3C6E29]">
                            +{formatMoney(c.income, c.currency)}
                          </span>
                        </div>
                        <div className="flex justify-between text-[#7B583E]">
                          <span>Gastos:</span>
                          <span className="font-numeric text-[#C5422D]">
                            -{formatMoney(c.expense, c.currency)}
                          </span>
                        </div>
                        {c.budgetLimit > 0 && (
                          <div className="flex justify-between text-[#7B583E] pt-0.5 border-t border-[#4A2E1B]/10">
                            <span>Presupuesto:</span>
                            <span className="font-numeric">
                              {formatMoney(c.budgetLimit, c.currency)}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {totalPeriodsPages > 1 && (
              <div className="shrink-0 flex items-center justify-between pt-1 border-t border-[#4A2E1B]/10">
                <button
                  type="button"
                  disabled={currentPeriodsPage <= 1}
                  onClick={() => setPeriodsPage((p) => Math.max(1, p - 1))}
                  className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Anterior
                </button>
                <span className="text-[11px] font-numeric font-bold text-[#4A2E1B]">
                  {currentPeriodsPage} / {totalPeriodsPages}
                </span>
                <button
                  type="button"
                  disabled={currentPeriodsPage >= totalPeriodsPages}
                  onClick={() => setPeriodsPage((p) => Math.min(totalPeriodsPages, p + 1))}
                  className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  Siguiente
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </section>
        )}

        <div
          className={`${
            mobileView === 'log' || periodSummaries.length === 0 ? 'flex' : 'hidden lg:flex'
          } ${periodSummaries.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'} flex-col min-h-0 overflow-hidden`}
        >
          {filteredEvents.length === 0 ? (
            <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto py-1">
              <EmptyStateCard
                title="No hay registros históricos para mostrar"
                description="A medida que registres ingresos, gastos, presupuestos y aportes a tus metas, todo quedará documentado aquí en orden cronológico."
                illustration={ILLUSTRATIONS.historial}
              />
            </div>
          ) : (
            <section
              aria-labelledby="hist-log-heading"
              className="flex-1 min-h-0 doodle-card flex flex-col justify-between overflow-hidden"
            >
              <div className="shrink-0 px-2.5 sm:px-3.5 py-1.5 sm:py-2 border-b-2 border-[#4A2E1B]/15 bg-[#FCE79C]/40 flex items-center justify-between">
                <h2 id="hist-log-heading" className="font-display font-bold text-xs sm:text-base text-[#4A2E1B]">
                  Registro cronológico ({filteredEvents.length})
                </h2>
                <span className="text-[10.5px] sm:text-[11px] text-[#7B583E]">Solo lectura</span>
              </div>
              <div className="divide-y-2 divide-[#4A2E1B]/10 flex-1 min-h-0 overflow-y-auto overscroll-contain">
                {pagedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {Object.values(INCOME_CATEGORY_ICONS).includes(ev.iconSrc) ? (
                        <PhotoIllustrationImg
                          src={ev.iconSrc}
                          alt=""
                          framed
                          className="w-14 h-14 sm:w-16 sm:h-16 shrink-0"
                        />
                      ) : (
                        <IllustrationImg src={ev.iconSrc} alt="" className="w-14 h-14 sm:w-16 sm:h-16 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                          {ev.title}
                        </p>
                        <p className="text-[10.5px] sm:text-[11px] text-[#7B583E] truncate">
                          {ev.date} · {ev.subtitle}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-numeric font-bold text-xs sm:text-sm shrink-0 ${
                        ev.kind === 'expense'
                          ? 'text-[#C5422D]'
                          : ev.kind === 'income'
                          ? 'text-[#3C6E29]'
                          : 'text-[#4A2E1B]'
                      }`}
                    >
                      {ev.kind === 'expense' ? '-' : ev.kind === 'income' ? '+' : ''}
                      {formatMoney(ev.amount, ev.currency)}
                    </span>
                  </div>
                ))}
              </div>
              {totalEventsPages > 1 && (
                <div className="shrink-0 px-3.5 py-1.5 border-t-2 border-[#4A2E1B]/10 bg-[#FBF5E6]/70 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={currentEventsPage <= 1}
                    onClick={() => setEventsPage((p) => Math.max(1, p - 1))}
                    className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Anterior
                  </button>
                  <span className="text-[11px] font-numeric font-bold text-[#4A2E1B]">
                    Página {currentEventsPage} de {totalEventsPages}
                  </span>
                  <button
                    type="button"
                    disabled={currentEventsPage >= totalEventsPages}
                    onClick={() => setEventsPage((p) => Math.min(totalEventsPages, p + 1))}
                    className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    Siguiente
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
