import React, { useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import {
  convertAmount,
  formatDateShortEs,
  formatMoney,
  getMonthLabelEs,
  roundMoney,
  sumMoney,
} from '../../lib/currency.ts';
import {
  CURRENCIES,
  getTransactionIconSrc,
  GOAL_ILLUSTRATION_OPTIONS,
  hasCustomTransactionIcon,
  ILLUSTRATIONS,
  parseGoalMeta,
  type Budget,
  type CurrencyCode,
  type ExchangeRatesData,
  type Goal,
  type SectionId,
  type Transaction,
  type TransactionType,
  type UserSettings,
} from '../../types.ts';
import {
  EmptyStateCard,
  IllustratedProgressBar,
  IllustrationImg,
  SparkleAccent,
} from '../DoodleChrome.tsx';

interface InicioSectionProps {
  selectedPeriod: string;
  onChangePeriod: (period: string) => void;
  availablePeriods: string[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  settings: UserSettings;
  ratesData: ExchangeRatesData | null;
  pinEnabled?: boolean;
  onLock?: () => void;
  onNavigate: (section: SectionId) => void;
  onQuickAddTransaction: (type: TransactionType) => void;
  onEditTransaction: (tx: Transaction) => void;
  onQuickContributeGoal: (goal: Goal) => void;
}

export function InicioSection({
  selectedPeriod,
  onChangePeriod,
  availablePeriods,
  transactions,
  budgets,
  goals,
  settings,
  ratesData,
  pinEnabled = false,
  onLock,
  onNavigate,
  onQuickAddTransaction,
  onEditTransaction,
  onQuickContributeGoal,
}: InicioSectionProps) {
  const [mobileTab, setMobileTab] = useState<'movimientos' | 'metas'>('movimientos');
  const [selectedCurrencyIdx, setSelectedCurrencyIdx] = useState(0);

  const monthTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(selectedPeriod)),
    [transactions, selectedPeriod]
  );

  const monthBudgets = useMemo(
    () => budgets.filter((b) => b.period === selectedPeriod),
    [budgets, selectedPeriod]
  );

  const currencySummaries = useMemo(() => {
    const activeCodes = new Set<CurrencyCode>();
    monthTransactions.forEach((t) => activeCodes.add(t.currency));
    monthBudgets.forEach((b) => activeCodes.add(b.currency));
    if (activeCodes.size === 0) {
      activeCodes.add(settings.defaultCurrency);
    }

    return CURRENCIES.filter((c) => activeCodes.has(c.code)).map((c) => {
      const txs = monthTransactions.filter((t) => t.currency === c.code);
      const income = sumMoney(txs.filter((t) => t.type === 'income').map((t) => t.amount));
      const expense = sumMoney(txs.filter((t) => t.type === 'expense').map((t) => t.amount));
      const balance = roundMoney(income - expense);
      const savingsCapacity = Math.max(0, balance);
      const savingsPct = income > 0 ? Math.max(0, Math.round((savingsCapacity / income) * 100)) : 0;

      const generalBudget = monthBudgets.find(
        (b) => b.currency === c.code && b.scope === 'general'
      );
      const categoryBudgetsSum = sumMoney(
        monthBudgets
          .filter((b) => b.currency === c.code && b.scope === 'category')
          .map((b) => b.limitAmount)
      );
      const budgetLimit = generalBudget
        ? generalBudget.limitAmount
        : categoryBudgetsSum > 0
        ? categoryBudgetsSum
        : 0;
      const budgetPct = budgetLimit > 0 ? roundMoney((expense / budgetLimit) * 100) : 0;

      return {
        currency: c.code,
        income,
        expense,
        balance,
        savingsCapacity,
        savingsPct,
        budgetLimit,
        budgetPct,
        hasBudget: budgetLimit > 0,
      };
    });
  }, [monthTransactions, monthBudgets, settings.defaultCurrency]);

  const safeIdx = selectedCurrencyIdx < currencySummaries.length ? selectedCurrencyIdx : 0;
  const primarySummary =
    currencySummaries.find((s) => s.currency === settings.defaultCurrency) || currencySummaries[0];
  const focusedCurrencySummary = currencySummaries[safeIdx] || primarySummary;

  const recentMovements = useMemo(() => monthTransactions.slice(0, 3), [monthTransactions]);
  const visibleGoals = useMemo(() => goals.slice(0, 2), [goals]);

  const convertedTotals = useMemo(() => {
    if (!settings.showConvertedTotals || !ratesData || currencySummaries.length <= 1) return null;
    let totalIncome = 0;
    let totalExpense = 0;
    for (const s of currencySummaries) {
      const inc = convertAmount(s.income, s.currency, settings.defaultCurrency, ratesData);
      const exp = convertAmount(s.expense, s.currency, settings.defaultCurrency, ratesData);
      if (inc === null || exp === null) return null;
      totalIncome += inc;
      totalExpense += exp;
    }
    return {
      income: roundMoney(totalIncome),
      expense: roundMoney(totalExpense),
      balance: roundMoney(totalIncome - totalExpense),
    };
  }, [settings.showConvertedTotals, settings.defaultCurrency, ratesData, currencySummaries]);

  const getGoalImg = (key: Goal['illustration']) =>
    GOAL_ILLUSTRATION_OPTIONS.find((opt) => opt.key === key)?.src || ILLUSTRATIONS.metas;

  return (
    <div className="h-full min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
      {/* Compact Native Top Header + Inline Quick Actions + Month Selector */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="font-display text-lg sm:text-2xl font-bold text-[#4A2E1B] truncate">
            Creando la vida que sueño
          </h1>
          <SparkleAccent className="w-4 h-4 hidden sm:block shrink-0" />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onQuickAddTransaction('income')}
            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 sm:px-3 py-1 flex items-center gap-1.5 text-xs font-display font-bold cursor-pointer whitespace-nowrap"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-6 h-6" />
            <span>+ Ingreso</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAddTransaction('expense')}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 sm:px-3 py-1 flex items-center gap-1.5 text-xs font-display font-bold cursor-pointer whitespace-nowrap"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-6 h-6" />
            <span>+ Gasto</span>
          </button>
          <select
            aria-label="Mes y año"
            value={selectedPeriod}
            onChange={(e) => onChangePeriod(e.target.value)}
            className="doodle-pill-btn bg-[#FFFDF7] px-3 py-1 font-display font-semibold text-xs text-[#4A2E1B] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
          >
            {availablePeriods.map((p) => (
              <option key={p} value={p}>
                {getMonthLabelEs(p)}
              </option>
            ))}
          </select>
          {pinEnabled && onLock && (
            <button
              type="button"
              onClick={onLock}
              aria-label="Bloquear con PIN"
              title="Bloquear con PIN"
              className="md:hidden doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] p-1.5 text-[#4A2E1B] cursor-pointer"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Guided Monthly Assistant Quick Strip */}
      <div className="shrink-0 rounded-2xl border-2 border-[#4A2E1B] bg-[#FCE79C]/55 px-3 py-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <IllustrationImg src={ILLUSTRATIONS.estrella} alt="" className="w-6 h-6 shrink-0" />
          <p className="text-[11px] sm:text-xs font-semibold text-[#4A2E1B] truncate">
            {primarySummary && primarySummary.income > 0
              ? `Ganaste +${formatMoney(
                  primarySummary.income,
                  primarySummary.currency
                )} · Podés ahorrar ${formatMoney(
                  primarySummary.savingsCapacity,
                  primarySummary.currency
                )} (${primarySummary.savingsPct}%)`
              : `¿Ordenamos ${getMonthLabelEs(selectedPeriod)}? Te guío paso a paso con ingresos, gastos y metas.`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('asistente')}
          className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#F6D55C] px-2.5 sm:px-3 py-1 text-[11px] font-display font-bold cursor-pointer whitespace-nowrap shrink-0"
        >
          Asistente guía →
        </button>
      </div>

      {/* Compact Resumen Mensual Card */}
      <section aria-labelledby="resumen-mensual-heading" className="shrink-0 doodle-card p-3 sm:p-3.5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 items-center">
          {/* Left: Resumen Mensual + Presupuesto General */}
          <div className="lg:col-span-6 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <IllustrationImg src={ILLUSTRATIONS.resumen} alt="" className="w-10 h-10 shrink-0" />
                <div className="min-w-0">
                  <h2
                    id="resumen-mensual-heading"
                    className="font-display text-base sm:text-lg font-bold text-[#4A2E1B] truncate"
                  >
                    Resumen Mensual
                  </h2>
                  <p className="text-[11px] text-[#7B583E] truncate">
                    {getMonthLabelEs(selectedPeriod)} · Monedas separadas
                  </p>
                </div>
              </div>
            </div>

            {primarySummary &&
              (primarySummary.hasBudget ? (
                <div className="flex items-center gap-2.5">
                  <IllustrationImg
                    src={ILLUSTRATIONS.estrella}
                    alt="Estrella presupuesto"
                    className="w-11 h-11 shrink-0 hidden sm:block"
                  />
                  <div className="flex-1 space-y-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-display text-xs sm:text-sm font-bold text-[#4A2E1B] truncate">
                        Presupuesto General ({primarySummary.currency})
                      </span>
                      <span className="font-display text-sm sm:text-base font-bold font-numeric text-[#4A2E1B] shrink-0">
                        {Math.round(primarySummary.budgetPct)}%
                      </span>
                    </div>
                    <IllustratedProgressBar
                      percent={primarySummary.budgetPct}
                      variant={
                        primarySummary.budgetPct >= 100
                          ? 'budget-over'
                          : primarySummary.budgetPct >= settings.monthlyBudgetAlertPct
                          ? 'budget-warn'
                          : 'budget-ok'
                      }
                      heightClass="h-5"
                    />
                    <div className="flex flex-wrap justify-between gap-2 text-[11px] text-[#7B583E] font-numeric">
                      <span>
                        Gastado:{' '}
                        <strong className="text-[#4A2E1B]">
                          {formatMoney(primarySummary.expense, primarySummary.currency)}
                        </strong>
                      </span>
                      <span>
                        Límite:{' '}
                        <strong className="text-[#4A2E1B]">
                          {formatMoney(primarySummary.budgetLimit, primarySummary.currency)}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-dashed border-[#4A2E1B]/40 bg-[#FBF5E6]/70 px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <IllustrationImg src={ILLUSTRATIONS.presupuesto} alt="" className="w-9 h-9 shrink-0" />
                    <p className="text-[11px] sm:text-xs font-bold text-[#4A2E1B] truncate">
                      Sin presupuesto en {getMonthLabelEs(selectedPeriod)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('presupuesto')}
                    className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 py-1 text-[11px] font-display font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Definir
                  </button>
                </div>
              ))}
          </div>

          {/* Right: Per-Currency Balances & Savings Capacity */}
          <div className="lg:col-span-6">
            {/* Mobile single focused currency card (no vertical stack overflow) */}
            {focusedCurrencySummary && (
              <div className="sm:hidden rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6]/75 px-3 py-2 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-display font-bold text-xs text-[#7B583E] truncate">
                      Ahorro ({focusedCurrencySummary.currency})
                    </span>
                    {currencySummaries.length > 1 && (
                      <div className="flex items-center gap-0.5 p-0.5 rounded-full border border-[#4A2E1B] bg-[#FFFDF7]">
                        {currencySummaries.map((c, idx) => (
                          <button
                            key={c.currency}
                            type="button"
                            onClick={() => setSelectedCurrencyIdx(idx)}
                            className={`px-1.5 py-0 rounded-full text-[9.5px] font-display font-bold cursor-pointer ${
                              safeIdx === idx ? 'bg-[#FCE79C] text-[#4A2E1B]' : 'text-[#7B583E]'
                            }`}
                          >
                            {c.currency}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <span
                    className={`font-numeric text-sm font-bold shrink-0 ${
                      focusedCurrencySummary.balance >= 0 ? 'text-[#3C6E29]' : 'text-[#C5422D]'
                    }`}
                  >
                    {formatMoney(focusedCurrencySummary.balance, focusedCurrencySummary.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#7B583E] pt-1 border-t border-[#4A2E1B]/10">
                  <span>
                    Ing:{' '}
                    <strong className="font-numeric text-[#3C6E29]">
                      +{formatMoney(focusedCurrencySummary.income, focusedCurrencySummary.currency)}
                    </strong>
                  </span>
                  <span>
                    Gas:{' '}
                    <strong className="font-numeric text-[#C5422D]">
                      -{formatMoney(focusedCurrencySummary.expense, focusedCurrencySummary.currency)}
                    </strong>
                  </span>
                </div>
              </div>
            )}

            {/* Tablet/Desktop multi-currency grid */}
            <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2">
              {currencySummaries.slice(0, 2).map((s) => (
                <div
                  key={s.currency}
                  className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6]/75 px-3 py-2 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-xs text-[#7B583E] truncate">
                      Ahorro posible ({s.currency})
                    </span>
                    <span
                      className={`font-numeric text-sm font-bold shrink-0 ${
                        s.balance >= 0 ? 'text-[#4A2E1B]' : 'text-[#C5422D]'
                      }`}
                    >
                      {formatMoney(s.balance, s.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#7B583E] pt-1 border-t border-[#4A2E1B]/10">
                    <span>
                      Ing:{' '}
                      <strong className="font-numeric text-[#3C6E29]">
                        +{formatMoney(s.income, s.currency)}
                      </strong>
                    </span>
                    <span>
                      Gas:{' '}
                      <strong className="font-numeric text-[#C5422D]">
                        -{formatMoney(s.expense, s.currency)}
                      </strong>
                    </span>
                  </div>
                  {s.income > 0 && (
                    <div className="text-[10px] text-[#7B583E] flex justify-between">
                      <span>Margen para metas:</span>
                      <strong className="font-numeric text-[#3C6E29]">{s.savingsPct}% del ingreso</strong>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {convertedTotals && ratesData && (
          <div className="mt-2 pt-1.5 border-t border-[#4A2E1B]/15 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7B583E]">
            <span>
              Consolidado est. en {settings.defaultCurrency}:{' '}
              <strong className="font-numeric text-[#4A2E1B]">
                {formatMoney(convertedTotals.balance, settings.defaultCurrency)}
              </strong>
            </span>
            <span className="truncate">
              {ratesData.source} · {new Date(ratesData.updatedAt).toLocaleString('es-AR')}
            </span>
          </div>
        )}
      </section>

      {/* Mobile/Tablet Native Segmented Switcher for Bottom Feed */}
      <div className="lg:hidden shrink-0 grid grid-cols-2 gap-1.5 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
        <button
          type="button"
          onClick={() => setMobileTab('movimientos')}
          className={`py-1 px-3 rounded-full text-xs font-display font-bold transition-colors cursor-pointer ${
            mobileTab === 'movimientos'
              ? 'bg-[#F58E3C] text-white border-2 border-[#4A2E1B]'
              : 'text-[#7B583E] border-2 border-transparent'
          }`}
        >
          Movimientos ({monthTransactions.length})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('metas')}
          className={`py-1 px-3 rounded-full text-xs font-display font-bold transition-colors cursor-pointer ${
            mobileTab === 'metas'
              ? 'bg-[#FCE79C] text-[#4A2E1B] border-2 border-[#4A2E1B]'
              : 'text-[#7B583E] border-2 border-transparent'
          }`}
        >
          Metas ({goals.length})
        </button>
      </div>

      {/* Bottom 2-Column Executive Row */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch overflow-hidden">
        {/* Left Orange Card: Movimientos Recientes */}
        <section
          aria-labelledby="movimientos-recientes-heading"
          className={`${
            mobileTab === 'movimientos' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-5 doodle-card-orange p-3.5 text-[#4A2E1B] flex-col justify-between space-y-2 min-h-0 overflow-hidden`}
        >
          <div className="shrink-0 flex items-center justify-between gap-2">
            <h2
              id="movimientos-recientes-heading"
              className="font-display text-base sm:text-lg font-bold text-[#FFFDF7] drop-shadow-[0_1.5px_0_#4A2E1B]"
            >
              Movimientos Recientes
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('movimientos')}
              className="text-xs font-display font-bold text-[#FFFDF7] underline hover:opacity-85 cursor-pointer whitespace-nowrap"
            >
              Ver todos
            </button>
          </div>

          {recentMovements.length === 0 ? (
            <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] p-3 text-center space-y-1.5 my-auto">
              <IllustrationImg
                src={ILLUSTRATIONS.estadoVacio}
                alt="Sin movimientos"
                className="w-16 h-16 mx-auto"
              />
              <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B]">
                Sin movimientos en {getMonthLabelEs(selectedPeriod)}
              </p>
              <button
                type="button"
                onClick={() => onQuickAddTransaction('expense')}
                className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3.5 py-1 text-xs font-display font-bold cursor-pointer"
              >
                Agregar gasto
              </button>
            </div>
          ) : (
            <ul className="space-y-1.5 flex-1 min-h-0 flex flex-col justify-center overflow-hidden">
              {recentMovements.map((tx) => (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    className="w-full text-left rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] hover:bg-[#FCE79C]/45 px-2.5 py-1.5 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center shrink-0 overflow-hidden ${
                          tx.type === 'income' ? 'bg-[#E8F2DF]' : 'bg-[#FCE79C]'
                        }`}
                      >
                        {hasCustomTransactionIcon(tx.type, tx.category) ? (
                          <img
                            src={getTransactionIconSrc(tx.type, tx.category)}
                            alt={`Ingreso ${tx.category}`}
                            className="w-full h-full object-cover"
                            draggable={false}
                          />
                        ) : (
                          <IllustrationImg
                            src={getTransactionIconSrc(tx.type, tx.category)}
                            alt={tx.type === 'income' ? 'Ingreso' : 'Gasto'}
                            className="w-6 h-6"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                          {tx.description}
                        </p>
                        <p className="text-[11px] text-[#7B583E] truncate">
                          {tx.category} · {formatDateShortEs(tx.date)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-numeric font-bold text-xs shrink-0 ${
                        tx.type === 'income' ? 'text-[#3C6E29]' : 'text-[#4A2E1B]'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatMoney(tx.amount, tx.currency)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Right Cream Card: Metas de Ahorro */}
        <section
          aria-labelledby="metas-ahorro-heading"
          className={`${
            mobileTab === 'metas' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-7 doodle-card p-3.5 flex-col justify-between space-y-2 min-h-0 overflow-hidden`}
        >
          <div className="shrink-0 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <IllustrationImg src={ILLUSTRATIONS.metas} alt="" className="w-9 h-9 shrink-0" />
              <h2
                id="metas-ahorro-heading"
                className="font-display text-base sm:text-lg font-bold text-[#4A2E1B] truncate"
              >
                Metas de Ahorro
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('metas')}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 py-1 text-xs font-display font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              Gestionar metas
            </button>
          </div>

          {visibleGoals.length === 0 ? (
            <div className="flex-1 min-h-0 flex items-center justify-center">
              <EmptyStateCard
                title="Tus sueños comienzan aquí"
                description="Crea tu primera meta de ahorro personal y sigue tu progreso."
                actionLabel="Crear primera meta"
                onAction={() => onNavigate('metas')}
                illustration={ILLUSTRATIONS.estadoVacio}
              />
            </div>
          ) : (
            <div className="space-y-2 flex-1 min-h-0 flex flex-col justify-center overflow-hidden">
              {visibleGoals.map((goal) => {
                const meta = parseGoalMeta(goal.description);
                const pct =
                  goal.targetAmount > 0
                    ? Math.min(100, roundMoney((goal.savedAmount / goal.targetAmount) * 100))
                    : 0;
                return (
                  <div
                    key={goal.id}
                    className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6]/65 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <IllustrationImg
                          src={
                            goal.status === 'completed'
                              ? ILLUSTRATIONS.exito
                              : getGoalImg(goal.illustration)
                          }
                          alt={goal.name}
                          className="w-10 h-10 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                              {goal.name}
                            </p>
                            {meta.isMercadoPago && (
                              <span className="rounded-full border border-[#3C6E29]/30 bg-[#E8F2DF] px-1.5 py-0 text-[9px] font-bold text-[#3C6E29] shrink-0">
                                MP
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#7B583E] font-numeric truncate">
                            {meta.isFlexibleTarget ? (
                              <>
                                Tenés hoy: {formatMoney(goal.savedAmount, goal.currency)} · Ahorro
                                libre
                              </>
                            ) : (
                              <>
                                {formatMoney(goal.savedAmount, goal.currency)} /{' '}
                                {formatMoney(goal.targetAmount, goal.currency)}
                                {goal.status !== 'completed' &&
                                goal.targetAmount > goal.savedAmount
                                  ? ` · Falta ${formatMoney(
                                      roundMoney(goal.targetAmount - goal.savedAmount),
                                      goal.currency
                                    )}`
                                  : ''}
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {goal.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => onQuickContributeGoal(goal)}
                            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2 py-0.5 text-[11px] font-display font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <IllustrationImg src={ILLUSTRATIONS.agregarAhorro} alt="" className="w-4 h-4" />
                            <span>+ Aporte</span>
                          </button>
                        )}
                        <span className="font-display font-bold text-xs sm:text-sm font-numeric text-[#4A2E1B]">
                          {meta.isFlexibleTarget ? 'Libre' : `${Math.round(pct)}%`}
                        </span>
                      </div>
                    </div>
                    <IllustratedProgressBar
                      percent={meta.isFlexibleTarget ? Math.max(18, pct) : pct}
                      variant="goal"
                      heightClass="h-4"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
