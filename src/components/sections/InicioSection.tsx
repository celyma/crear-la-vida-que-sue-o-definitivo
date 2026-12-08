import React, { useMemo, useState } from 'react';
import { ChevronRight, Lock } from 'lucide-react';
import {
  convertAmount,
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
  type Invoice,
  type SectionId,
  type Transaction,
  type TransactionType,
  type UserSettings,
} from '../../types.ts';
import { IllustrationImg } from '../DoodleChrome.tsx';

interface InicioSectionProps {
  selectedPeriod: string;
  onChangePeriod: (period: string) => void;
  availablePeriods: string[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  invoices?: Invoice[];
  settings: UserSettings;
  ratesData: ExchangeRatesData | null;
  pinEnabled?: boolean;
  onLock?: () => void;
  onNavigate: (section: SectionId) => void;
  onQuickAddTransaction: (type: TransactionType) => void;
}

interface SectionTile {
  id: SectionId;
  title: string;
  subtitle: string;
  iconSrc: string;
  isPhotoIcon?: boolean;
  featured?: boolean;
  bgClass: string;
}

export function InicioSection({
  selectedPeriod,
  onChangePeriod,
  availablePeriods,
  transactions,
  budgets,
  goals,
  invoices = [],
  settings,
  ratesData,
  pinEnabled = false,
  onLock,
  onNavigate,
  onQuickAddTransaction,
}: InicioSectionProps) {
  const [selectedCurrencyIdx, setSelectedCurrencyIdx] = useState(0);

  const monthTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(selectedPeriod)),
    [transactions, selectedPeriod]
  );

  const monthBudgets = useMemo(
    () => budgets.filter((b) => b.period === selectedPeriod),
    [budgets, selectedPeriod]
  );

  const monthInvoices = useMemo(
    () => invoices.filter((inv) => inv.period === selectedPeriod),
    [invoices, selectedPeriod]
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
  const focusedSummary = currencySummaries[safeIdx] || primarySummary;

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

  const activeGoalsCount = useMemo(
    () => goals.filter((g) => g.status !== 'completed').length,
    [goals]
  );

  const sectionTiles: SectionTile[] = useMemo(
    () => [
      {
        id: 'asistente',
        title: 'Clara · Asistente guía',
        subtitle: 'Tu contadora personal y cierre de mes',
        iconSrc: ILLUSTRATIONS.contadoraAvatar,
        isPhotoIcon: true,
        featured: true,
        bgClass: 'bg-[#FCE79C]/80 hover:bg-[#FCE79C]',
      },
      {
        id: 'movimientos',
        title: 'Movimientos',
        subtitle:
          monthTransactions.length > 0
            ? `${monthTransactions.length} cargados este mes`
            : 'Ingresos y egresos',
        iconSrc: ILLUSTRATIONS.movimientos,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
      },
      {
        id: 'facturacion',
        title: 'Facturación',
        subtitle:
          monthInvoices.length > 0
            ? `${monthInvoices.length} facturas en el mes`
            : 'Carpetas por año y mes',
        iconSrc: ILLUSTRATIONS.facturacion,
        isPhotoIcon: true,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
      },
      {
        id: 'metas',
        title: 'Sueños y metas',
        subtitle:
          activeGoalsCount > 0
            ? `${activeGoalsCount} metas y frasquitos MP`
            : 'Viajar, jubilarme y MP',
        iconSrc: ILLUSTRATIONS.metas,
        bgClass: 'bg-[#E8F2DF]/65 hover:bg-[#E8F2DF]',
      },
      {
        id: 'presupuesto',
        title: 'Presupuesto',
        subtitle: primarySummary?.hasBudget
          ? `${Math.round(primarySummary.budgetPct)}% usado este mes`
          : 'Tope de gastos mensual',
        iconSrc: ILLUSTRATIONS.presupuesto,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
      },
      {
        id: 'crecimiento',
        title: 'Crecimiento',
        subtitle: 'Evolución por meses y años',
        iconSrc: ILLUSTRATIONS.crecimiento,
        isPhotoIcon: true,
        bgClass: 'bg-[#E8F2DF]/55 hover:bg-[#E8F2DF]',
      },
      {
        id: 'historial',
        title: 'Historial',
        subtitle: 'Registro mes a mes',
        iconSrc: ILLUSTRATIONS.historial,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
      },
      {
        id: 'configuracion',
        title: 'Configuración',
        subtitle: `${settings.defaultCurrency} · PIN · Dólar hoy`,
        iconSrc: ILLUSTRATIONS.configuracion,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
      },
    ],
    [
      monthTransactions.length,
      monthInvoices.length,
      activeGoalsCount,
      primarySummary,
      settings.defaultCurrency,
    ]
  );

  return (
    <div className="h-full min-h-0 flex flex-col gap-1.5 sm:gap-3 overflow-hidden">
      {/* Compact Header + Quick Actions + Period */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
        <div className="min-w-0 max-w-full">
          <h1 className="font-display text-base sm:text-2xl font-bold text-[#4A2E1B] truncate">
            Creando la vida que sueño
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => onQuickAddTransaction('income')}
            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1 text-[11px] sm:text-xs font-display font-bold cursor-pointer whitespace-nowrap min-h-[34px] sm:min-h-[38px]"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-4 h-4 sm:w-5 sm:h-5" />
            <span>+ Ingreso</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAddTransaction('expense')}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1 text-[11px] sm:text-xs font-display font-bold cursor-pointer whitespace-nowrap min-h-[34px] sm:min-h-[38px]"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-4 h-4 sm:w-5 sm:h-5" />
            <span>+ Gasto</span>
          </button>
          <select
            aria-label="Mes y año"
            value={selectedPeriod}
            onChange={(e) => onChangePeriod(e.target.value)}
            className="doodle-pill-btn bg-[#FFFDF7] px-2 sm:px-3 py-1 sm:py-1.5 font-display font-semibold text-[11px] sm:text-xs text-[#4A2E1B] cursor-pointer min-h-[34px] sm:min-h-[38px] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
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
              className="md:hidden doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] p-1.5 text-[#4A2E1B] cursor-pointer min-h-[34px] min-w-[34px] flex items-center justify-center"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Compact Monthly Financial Snapshot */}
      {focusedSummary && (
        <section
          aria-labelledby="resumen-mensual-heading"
          className="shrink-0 doodle-card px-2.5 py-2 sm:px-4 sm:py-3 space-y-1.5 sm:space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <IllustrationImg src={ILLUSTRATIONS.resumen} alt="" className="w-7 h-7 sm:w-9 sm:h-9 shrink-0" />
              <div className="min-w-0">
                <h2
                  id="resumen-mensual-heading"
                  className="font-display text-xs sm:text-base font-bold text-[#4A2E1B] truncate"
                >
                  Resumen de {getMonthLabelEs(selectedPeriod)}
                </h2>
              </div>
            </div>

            {currencySummaries.length > 1 && (
              <div className="flex items-center gap-1 p-0.5 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] shrink-0">
                {currencySummaries.map((c, idx) => (
                  <button
                    key={c.currency}
                    type="button"
                    onClick={() => setSelectedCurrencyIdx(idx)}
                    className={`px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-display font-bold cursor-pointer ${
                      safeIdx === idx ? 'bg-[#FCE79C] text-[#4A2E1B]' : 'text-[#7B583E]'
                    }`}
                  >
                    {c.currency}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1 sm:gap-2 pt-1.5 border-t border-[#4A2E1B]/12">
            <div className="min-w-0">
              <p className="text-[9.5px] sm:text-[11px] font-semibold text-[#7B583E] truncate">
                Ganaste
              </p>
              <p className="font-numeric font-bold text-[11px] sm:text-base text-[#3C6E29] truncate">
                +{formatMoney(focusedSummary.income, focusedSummary.currency)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[9.5px] sm:text-[11px] font-semibold text-[#7B583E] truncate">
                Gastaste
              </p>
              <p className="font-numeric font-bold text-[11px] sm:text-base text-[#C5422D] truncate">
                -{formatMoney(focusedSummary.expense, focusedSummary.currency)}
              </p>
            </div>
            <div className="min-w-0 text-right sm:text-left">
              <p className="text-[9.5px] sm:text-[11px] font-semibold text-[#7B583E] truncate">
                Podés ahorrar
              </p>
              <p
                className={`font-numeric font-bold text-[11px] sm:text-base truncate ${
                  focusedSummary.balance >= 0 ? 'text-[#4A2E1B]' : 'text-[#C5422D]'
                }`}
              >
                {formatMoney(focusedSummary.balance, focusedSummary.currency)}
                {focusedSummary.income > 0 ? ` · ${focusedSummary.savingsPct}%` : ''}
              </p>
            </div>
          </div>

          {convertedTotals && ratesData && (
            <p className="hidden sm:block text-[11px] text-[#7B583E] pt-1 border-t border-[#4A2E1B]/10 truncate">
              Consolidado est. en {settings.defaultCurrency}:{' '}
              <strong className="font-numeric text-[#4A2E1B]">
                {formatMoney(convertedTotals.balance, settings.defaultCurrency)}
              </strong>{' '}
              · {ratesData.source}
            </p>
          )}
        </section>
      )}

      {/* Main Section Navigation Hub (Optimized for small phones, tablets, & PC) */}
      <section
        aria-label="Secciones de la app"
        className="flex-1 min-h-0 flex flex-col gap-1 sm:gap-2 overflow-hidden"
      >
        <p className="hidden sm:block shrink-0 text-xs font-bold text-[#7B583E] px-0.5">
          Elegí a dónde querés entrar
        </p>

        <div className="flex-1 min-h-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5 sm:gap-2.5 content-start sm:content-stretch overflow-y-auto overscroll-contain pr-0.5">
          {sectionTiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              onClick={() => onNavigate(tile.id)}
              className={`doodle-card text-left transition-all duration-150 active:scale-[0.98] cursor-pointer px-2 py-1.5 sm:p-3.5 flex items-center justify-between gap-1.5 sm:gap-2 min-h-[48px] sm:min-h-[60px] ${
                tile.bgClass
              } ${
                tile.featured
                  ? 'col-span-2 sm:col-span-3 lg:col-span-2 flex-row'
                  : tile.id === 'configuracion'
                  ? 'col-span-2 sm:col-span-1 flex-row sm:flex-col sm:items-start sm:justify-between'
                  : 'flex-row sm:flex-col sm:items-start sm:justify-between'
              }`}
            >
              <div
                className={`flex items-center gap-1.5 sm:gap-2 min-w-0 ${
                  tile.featured ? 'flex-row' : 'flex-row sm:flex-col sm:items-start sm:gap-2'
                }`}
              >
                {tile.isPhotoIcon ? (
                  <img
                    src={tile.iconSrc}
                    alt=""
                    className={`rounded-xl sm:rounded-2xl border-2 border-[#4A2E1B]/45 object-contain p-0.5 aspect-square shrink-0 bg-[#FAF4E4] ${
                      tile.featured
                        ? 'w-9 h-9 sm:w-14 sm:h-14'
                        : 'w-7 h-7 sm:w-12 sm:h-12'
                    }`}
                    draggable={false}
                  />
                ) : (
                  <IllustrationImg
                    src={tile.iconSrc}
                    alt=""
                    className={
                      tile.featured
                        ? 'w-9 h-9 sm:w-14 sm:h-14 shrink-0'
                        : 'w-7 h-7 sm:w-12 sm:h-12 shrink-0'
                    }
                  />
                )}
                <div className="min-w-0">
                  <p className="font-display font-bold text-[11.5px] sm:text-base text-[#4A2E1B] truncate leading-tight">
                    {tile.title}
                  </p>
                  <p className="text-[9px] sm:text-xs text-[#7B583E] truncate leading-tight">
                    {tile.subtitle}
                  </p>
                </div>
              </div>

              <ChevronRight
                aria-hidden="true"
                className={`w-3.5 h-3.5 sm:w-5 sm:h-5 text-[#7B583E] shrink-0 ${
                  tile.featured ? '' : 'hidden sm:block sm:self-end'
                }`}
              />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
