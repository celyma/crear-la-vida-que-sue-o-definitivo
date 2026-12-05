import React, { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { formatMoney, getMonthLabelEs, roundMoney, sumMoney } from '../../lib/currency.ts';
import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  ILLUSTRATIONS,
  INCOME_CATEGORIES,
  type Budget,
  type CurrencyCode,
  type Goal,
  type GoalContribution,
  type Transaction,
} from '../../types.ts';
import { EmptyStateCard, IllustrationImg } from '../DoodleChrome.tsx';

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
        iconSrc:
          tx.type === 'income' ? ILLUSTRATIONS.agregarIngreso : ILLUSTRATIONS.agregarGasto,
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
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <IllustrationImg src={ILLUSTRATIONS.historial} alt="" className="w-16 h-16" />
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#4A2E1B]">
              Historial
            </h1>
            <p className="text-xs sm:text-sm text-[#7B583E]">
              Archivo cronológico completo de ingresos, gastos, balances, presupuestos y metas
            </p>
          </div>
        </div>
      </div>

      {/* Compact Native Filter Bar */}
      <div className="doodle-card p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por tipo de registro"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as HistoryEventType)}
            className="flex-1 min-w-[140px] rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3.5 py-1.5 text-xs sm:text-sm font-semibold"
          >
            <option value="all">Toda la actividad</option>
            <option value="income">Ingresos</option>
            <option value="expense">Gastos</option>
            <option value="contribution">Aportes a metas</option>
            <option value="completed_goal">Metas cumplidas</option>
          </select>

          <select
            aria-label="Filtrar por mes"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="flex-1 min-w-[140px] rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3.5 py-1.5 text-xs sm:text-sm font-semibold"
          >
            <option value="ALL">Todos los meses</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {getMonthLabelEs(m)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`doodle-pill-btn px-3 py-1.5 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer ${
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
          <div className="space-y-2 pt-1.5 border-t border-[#4A2E1B]/10">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                aria-label="Filtrar por categoría"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3 py-1.5 text-xs sm:text-sm font-semibold"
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
                className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3 py-1.5 text-xs sm:text-sm font-semibold"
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
                className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3 py-1.5 text-xs sm:text-sm font-semibold"
              >
                <option value="ALL">Todas las monedas</option>
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
              <div className="flex items-center gap-2">
                <label htmlFor="hist-from" className="text-xs font-bold text-[#7B583E] shrink-0">
                  Desde:
                </label>
                <input
                  id="hist-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 text-xs font-numeric"
                />
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="hist-to" className="text-xs font-bold text-[#7B583E] shrink-0">
                  Hasta:
                </label>
                <input
                  id="hist-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 text-xs font-numeric"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs font-bold underline text-[#4A2E1B] cursor-pointer"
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
        <div className="lg:hidden grid grid-cols-2 gap-1.5 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
          <button
            type="button"
            onClick={() => setMobileView('log')}
            className={`py-1.5 px-3 rounded-full text-xs font-display font-bold cursor-pointer transition-colors ${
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
            className={`py-1.5 px-3 rounded-full text-xs font-display font-bold cursor-pointer transition-colors ${
              mobileView === 'balances'
                ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
                : 'text-[#7B583E] border-2 border-transparent'
            }`}
          >
            Balances por mes
          </button>
        </div>
      )}

      {/* 2-Column Desktop View: Period Balances + Chronological Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {periodSummaries.length > 0 && (
          <section
            aria-labelledby="hist-balances-heading"
            className={`${
              mobileView === 'balances' ? 'block' : 'hidden lg:block'
            } lg:col-span-5 doodle-card p-4 space-y-2.5`}
          >
            <h2 id="hist-balances-heading" className="font-display text-base sm:text-lg font-bold text-[#4A2E1B]">
              Balances y presupuestos
            </h2>
            <div className="space-y-2.5 max-h-[52vh] overflow-y-auto pr-1">
              {periodSummaries.map((p) => (
                <div
                  key={p.period}
                  className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] p-3 space-y-2"
                >
                  <p className="font-display font-bold text-sm text-[#4A2E1B]">
                    {getMonthLabelEs(p.period)}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                    {p.currencies.map((c) => (
                      <div
                        key={c.currency}
                        className="rounded-xl border border-[#4A2E1B]/20 bg-[#FFFDF7] p-2.5 text-xs space-y-0.5"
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
                          <div className="flex justify-between text-[#7B583E] pt-1 border-t border-[#4A2E1B]/10">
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
          </section>
        )}

        <div
          className={`${
            mobileView === 'log' || periodSummaries.length === 0 ? 'block' : 'hidden lg:block'
          } ${periodSummaries.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'}`}
        >
          {filteredEvents.length === 0 ? (
            <EmptyStateCard
              title="No hay registros históricos para mostrar"
              description="A medida que registres ingresos, gastos, presupuestos y aportes a tus metas, todo quedará documentado aquí en orden cronológico."
              illustration={ILLUSTRATIONS.historial}
            />
          ) : (
            <section aria-labelledby="hist-log-heading" className="doodle-card overflow-hidden">
              <div className="px-4 py-3 border-b-2 border-[#4A2E1B]/15 bg-[#FCE79C]/40 flex items-center justify-between">
                <h2 id="hist-log-heading" className="font-display font-bold text-base text-[#4A2E1B]">
                  Registro cronológico ({filteredEvents.length})
                </h2>
                <span className="text-xs text-[#7B583E]">Solo lectura</span>
              </div>
              <div className="divide-y-2 divide-[#4A2E1B]/10 max-h-[52vh] overflow-y-auto">
                {filteredEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <IllustrationImg src={ev.iconSrc} alt="" className="w-12 h-12 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-display font-bold text-sm sm:text-base text-[#4A2E1B] truncate">
                          {ev.title}
                        </p>
                        <p className="text-xs text-[#7B583E] truncate">
                          {ev.date} · {ev.subtitle}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-numeric font-bold text-sm sm:text-base shrink-0 ${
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
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
