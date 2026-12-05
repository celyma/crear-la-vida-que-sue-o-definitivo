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
  ILLUSTRATIONS,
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
        budgetLimit,
        budgetPct,
        hasBudget: budgetLimit > 0,
      };
    });
  }, [monthTransactions, monthBudgets, settings.defaultCurrency]);

  const primarySummary =
    currencySummaries.find((s) => s.currency === settings.defaultCurrency) || currencySummaries[0];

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

  const getGoalImg = (key: Goal['illustration']) => {
    if (key === 'vacaciones') return ILLUSTRATIONS.vacaciones;
    if (key === 'mudarme_sola') return ILLUSTRATIONS.agregarAhorro;
    if (key === 'crear_meta') return ILLUSTRATIONS.crearMeta;
    return ILLUSTRATIONS.metas;
  };

  return (
    <div className="space-y-4">
      {/* Compact Native Top Header + Inline Quick Actions + Month Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="font-display text-xl sm:text-3xl font-bold text-[#4A2E1B] text-balance">
            Creando la vida que sueño
          </h1>
          <SparkleAccent className="w-5 h-5 hidden sm:block" />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onQuickAddTransaction('income')}
            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1.5 flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold cursor-pointer"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-7 h-7" />
            <span>+ Ingreso</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAddTransaction('expense')}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 py-1.5 flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold cursor-pointer"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-7 h-7" />
            <span>+ Gasto</span>
          </button>
          <select
            aria-label="Mes y año"
            value={selectedPeriod}
            onChange={(e) => onChangePeriod(e.target.value)}
            className="doodle-pill-btn bg-[#FFFDF7] px-3.5 py-1.5 font-display font-semibold text-xs sm:text-sm text-[#4A2E1B] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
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
              className="md:hidden doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] p-2 text-[#4A2E1B] cursor-pointer"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Compact Resumen Mensual Card (Budget + Per-Currency Balance side-by-side on lg:) */}
      <section aria-labelledby="resumen-mensual-heading" className="doodle-card p-4 sm:p-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Left: Resumen Mensual + Presupuesto General */}
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center gap-3">
              <IllustrationImg src={ILLUSTRATIONS.resumen} alt="" className="w-14 h-14 shrink-0" />
              <div>
                <h2
                  id="resumen-mensual-heading"
                  className="font-display text-lg sm:text-xl font-bold text-[#4A2E1B]"
                >
                  Resumen Mensual
                </h2>
                <p className="text-xs text-[#7B583E]">
                  {getMonthLabelEs(selectedPeriod)} · Monedas separadas
                </p>
              </div>
            </div>

            {primarySummary &&
              (primarySummary.hasBudget ? (
                <div className="flex items-center gap-3">
                  <IllustrationImg
                    src={ILLUSTRATIONS.estrella}
                    alt="Estrella presupuesto"
                    className="w-14 h-14 shrink-0"
                  />
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-display text-sm sm:text-base font-bold text-[#4A2E1B]">
                        Presupuesto General ({primarySummary.currency})
                      </span>
                      <span className="font-display text-lg font-bold font-numeric text-[#4A2E1B]">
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
                      heightClass="h-6"
                    />
                    <div className="flex flex-wrap justify-between gap-2 text-xs text-[#7B583E] font-numeric">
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
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-[#4A2E1B]/40 bg-[#FBF5E6]/70 p-3">
                  <div className="flex items-center gap-2.5">
                    <IllustrationImg src={ILLUSTRATIONS.presupuesto} alt="" className="w-11 h-11" />
                    <p className="text-xs font-bold text-[#4A2E1B]">
                      Sin presupuesto definido en {getMonthLabelEs(selectedPeriod)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('presupuesto')}
                    className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3.5 py-1 text-xs font-display font-bold cursor-pointer whitespace-nowrap"
                  >
                    Definir
                  </button>
                </div>
              ))}
          </div>

          {/* Right: Per-Currency Balances */}
          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
            {currencySummaries.map((s) => (
              <div
                key={s.currency}
                className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6]/75 px-3.5 py-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-xs text-[#7B583E]">
                    Balance ({s.currency})
                  </span>
                  <span
                    className={`font-numeric text-sm sm:text-base font-bold ${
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
              </div>
            ))}
          </div>
        </div>

        {convertedTotals && ratesData && (
          <div className="mt-3 pt-2 border-t border-[#4A2E1B]/15 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7B583E]">
            <span>
              Consolidado est. en {settings.defaultCurrency}:{' '}
              <strong className="font-numeric text-[#4A2E1B]">
                {formatMoney(convertedTotals.balance, settings.defaultCurrency)}
              </strong>
            </span>
            <span>
              {ratesData.source} · {new Date(ratesData.updatedAt).toLocaleString('es-AR')}
            </span>
          </div>
        )}
      </section>

      {/* Mobile/Tablet Native Segmented Switcher for Bottom Feed */}
      <div className="lg:hidden grid grid-cols-2 gap-1.5 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
        <button
          type="button"
          onClick={() => setMobileTab('movimientos')}
          className={`py-1.5 px-3 rounded-full text-xs font-display font-bold transition-colors cursor-pointer ${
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
          className={`py-1.5 px-3 rounded-full text-xs font-display font-bold transition-colors cursor-pointer ${
            mobileTab === 'metas'
              ? 'bg-[#FCE79C] text-[#4A2E1B] border-2 border-[#4A2E1B]'
              : 'text-[#7B583E] border-2 border-transparent'
          }`}
        >
          Metas ({goals.length})
        </button>
      </div>

      {/* Bottom 2-Column Executive Row: Movimientos Recientes + Metas de Ahorro */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        {/* Left Orange Card: Movimientos Recientes */}
        <section
          aria-labelledby="movimientos-recientes-heading"
          className={`${
            mobileTab === 'movimientos' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-5 doodle-card-orange p-4 text-[#4A2E1B] flex-col justify-between space-y-2.5`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="movimientos-recientes-heading"
              className="font-display text-lg sm:text-xl font-bold text-[#FFFDF7] drop-shadow-[0_1.5px_0_#4A2E1B]"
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
            <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] p-4 text-center space-y-2 my-auto">
              <IllustrationImg
                src={ILLUSTRATIONS.estadoVacio}
                alt="Sin movimientos"
                className="w-20 h-20 mx-auto"
              />
              <p className="font-display font-bold text-sm text-[#4A2E1B]">
                Sin movimientos en {getMonthLabelEs(selectedPeriod)}
              </p>
              <button
                type="button"
                onClick={() => onQuickAddTransaction('expense')}
                className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-1.5 text-xs font-display font-bold cursor-pointer"
              >
                Agregar gasto
              </button>
            </div>
          ) : (
            <ul className="space-y-2 flex-1">
              {recentMovements.map((tx) => (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    className="w-full text-left rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] hover:bg-[#FCE79C]/45 px-3 py-2 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center shrink-0 ${
                          tx.type === 'income' ? 'bg-[#E8F2DF]' : 'bg-[#FCE79C]'
                        }`}
                      >
                        <IllustrationImg
                          src={
                            tx.type === 'income'
                              ? ILLUSTRATIONS.agregarIngreso
                              : ILLUSTRATIONS.agregarGasto
                          }
                          alt={tx.type === 'income' ? 'Ingreso' : 'Gasto'}
                          className="w-8 h-8"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="font-display font-bold text-sm text-[#4A2E1B] truncate">
                          {tx.description}
                        </p>
                        <p className="text-[11px] text-[#7B583E] truncate">
                          {tx.category} · {formatDateShortEs(tx.date)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-numeric font-bold text-xs sm:text-sm shrink-0 ${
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
          } lg:col-span-7 doodle-card p-4 flex-col justify-between space-y-2.5`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <IllustrationImg src={ILLUSTRATIONS.metas} alt="" className="w-12 h-12" />
              <h2
                id="metas-ahorro-heading"
                className="font-display text-lg sm:text-xl font-bold text-[#4A2E1B]"
              >
                Metas de Ahorro
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('metas')}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-1.5 text-xs font-display font-bold cursor-pointer whitespace-nowrap"
            >
              Gestionar metas
            </button>
          </div>

          {visibleGoals.length === 0 ? (
            <EmptyStateCard
              title="Tus sueños comienzan aquí"
              description="Crea tu primera meta de ahorro personal (como vacaciones, mudarme sola o un fondo de reserva) y sigue tu progreso."
              actionLabel="Crear primera meta"
              onAction={() => onNavigate('metas')}
              illustration={ILLUSTRATIONS.estadoVacio}
            />
          ) : (
            <div className="space-y-2.5 flex-1">
              {visibleGoals.map((goal) => {
                const pct =
                  goal.targetAmount > 0
                    ? Math.min(100, roundMoney((goal.savedAmount / goal.targetAmount) * 100))
                    : 0;
                return (
                  <div
                    key={goal.id}
                    className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6]/65 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <IllustrationImg
                          src={
                            goal.status === 'completed'
                              ? ILLUSTRATIONS.exito
                              : getGoalImg(goal.illustration)
                          }
                          alt={goal.name}
                          className="w-12 h-12 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-display font-bold text-sm sm:text-base text-[#4A2E1B] truncate">
                            {goal.name}
                          </p>
                          <p className="text-[11px] sm:text-xs text-[#7B583E] font-numeric">
                            {formatMoney(goal.savedAmount, goal.currency)} /{' '}
                            {formatMoney(goal.targetAmount, goal.currency)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {goal.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => onQuickContributeGoal(goal)}
                            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 text-[11px] font-display font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <IllustrationImg src={ILLUSTRATIONS.agregarAhorro} alt="" className="w-5 h-5" />
                            <span>+ Aporte</span>
                          </button>
                        )}
                        <span className="font-display font-bold text-sm font-numeric text-[#4A2E1B]">
                          {Math.round(pct)}%
                        </span>
                      </div>
                    </div>
                    <IllustratedProgressBar percent={pct} variant="goal" heightClass="h-5" />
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
