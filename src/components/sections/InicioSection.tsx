import React, { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { AutomationOverview } from '../../lib/automationEngine.ts';
import {
  convertAmount,
  formatMoney,
  getMonthLabelEs,
  roundMoney,
  sumMoney,
} from '../../lib/currency.ts';
import type { CalendarEventsOverview } from '../../lib/googleCalendar.ts';
import type { PaymentRemindersOverview } from '../../lib/paymentReminders.ts';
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
import { IllustrationImg, PhotoIllustrationImg, SlimProgressBar } from '../DoodleChrome.tsx';
import type { TransactionDraft } from '../TransactionModal.tsx';

interface InicioSectionProps {
  selectedPeriod: string;
  onChangePeriod: (period: string) => void;
  availablePeriods: string[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  invoices?: Invoice[];
  remindersOverview?: PaymentRemindersOverview;
  automationOverview?: AutomationOverview;
  calendarOverview?: CalendarEventsOverview;
  settings: UserSettings;
  ratesData: ExchangeRatesData | null;
  onNavigate: (section: SectionId) => void;
  onQuickAddTransaction: (type: TransactionType, draft?: TransactionDraft) => void;
}

interface SectionTile {
  id: SectionId;
  title: string;
  shortTitle: string;
  subtitle: string;
  iconSrc: string;
  isPhotoIcon?: boolean;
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
  remindersOverview,
  automationOverview,
  calendarOverview,
  settings,
  ratesData,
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

  const alertsCount =
    (remindersOverview?.urgentItems.length || 0) +
    (remindersOverview?.hasMonotributoInvoiceWarning ? 1 : 0) +
    (calendarOverview?.anticipationEvents.length || 0) +
    (automationOverview?.pendingExecutableRules.length || 0);

  const sectionTiles: SectionTile[] = useMemo(
    () => [
      {
        id: 'avisos',
        title: 'Avisos de Clara',
        shortTitle: 'Avisos',
        subtitle:
          alertsCount > 0
            ? `${alertsCount} aviso${alertsCount === 1 ? '' : 's'} de pagos, agenda y reglas`
            : 'Pagos, agenda y automatizaciones',
        iconSrc: ILLUSTRATIONS.contadoraAvatar,
        isPhotoIcon: true,
        bgClass: alertsCount > 0 ? 'bg-[#FAD3CB]/60 hover:bg-[#FAD3CB]' : 'bg-[#FFF3CF] hover:bg-[#FCE79C]',
      },
      {
        id: 'metas',
        title: 'Sueños y metas',
        shortTitle: 'Mis Sueños',
        subtitle:
          activeGoalsCount > 0
            ? `${activeGoalsCount} frasquitos activos`
            : 'Viajar, jubilarme y MP',
        iconSrc: ILLUSTRATIONS.metas,
        bgClass: 'bg-[#FFF3CF] hover:bg-[#FCE79C]',
      },
      {
        id: 'asistente',
        title: 'Clara · Asistente',
        shortTitle: 'Clara · Guía',
        subtitle: 'Valores al día y ayuda',
        iconSrc: ILLUSTRATIONS.contadoraAvatar,
        isPhotoIcon: true,
        bgClass: 'bg-[#FCE79C]/85 hover:bg-[#FCE79C]',
      },
      {
        id: 'movimientos',
        title: 'Movimientos',
        shortTitle: 'Movimientos',
        subtitle:
          monthTransactions.length > 0
            ? `${monthTransactions.length} cargados este mes`
            : 'Ingresos y gastos',
        iconSrc: ILLUSTRATIONS.movimientos,
        bgClass: 'bg-[#E8F2DF]/75 hover:bg-[#E8F2DF]',
      },
      {
        id: 'facturacion',
        title: 'Facturación',
        shortTitle: 'Facturación',
        subtitle:
          monthInvoices.length > 0
            ? `${monthInvoices.length} facturas en el mes`
            : 'Carpetas por año y mes',
        iconSrc: ILLUSTRATIONS.facturacion,
        isPhotoIcon: true,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
      },
      {
        id: 'presupuesto',
        title: 'Presupuesto',
        shortTitle: 'Presupuesto',
        subtitle: primarySummary?.hasBudget
          ? `${Math.round(primarySummary.budgetPct)}% usado este mes`
          : 'Tope mensual',
        iconSrc: ILLUSTRATIONS.presupuesto,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
      },
      {
        id: 'crecimiento',
        title: 'Crecimiento',
        shortTitle: 'Crecimiento',
        subtitle: 'Evolución mensual',
        iconSrc: ILLUSTRATIONS.crecimiento,
        isPhotoIcon: true,
        bgClass: 'bg-[#E8F2DF]/55 hover:bg-[#E8F2DF]',
      },
      {
        id: 'historial',
        title: 'Historial',
        shortTitle: 'Historial',
        subtitle: 'Mes a mes',
        iconSrc: ILLUSTRATIONS.historial,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
      },
      {
        id: 'configuracion',
        title: 'Configuración',
        shortTitle: 'Configurar',
        subtitle: `${settings.defaultCurrency} · PIN · Huella`,
        iconSrc: ILLUSTRATIONS.configuracion,
        bgClass: 'bg-[#FFF3CF]/70 hover:bg-[#FCE79C]',
      },
    ],
    [
      alertsCount,
      monthTransactions.length,
      monthInvoices.length,
      activeGoalsCount,
      primarySummary,
      settings.defaultCurrency,
    ]
  );

  return (
    <div className="h-full min-h-0 flex flex-col gap-2 sm:gap-3 overflow-y-auto overscroll-contain sm:overflow-hidden pb-1 sm:pb-0">
      {/* Compact Header + Quick Actions (md+) + Period */}
      <div className="shrink-0 flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <h1 className="hidden md:block font-display text-xl lg:text-2xl font-bold text-[#4A2E1B] truncate">
            Creando la vida que sueño
          </h1>
          <span className="md:hidden font-display text-sm font-bold text-[#7B583E] truncate">
            Hola, {settings.displayName || 'Cely'} · Tu mes
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onQuickAddTransaction('income')}
            className="hidden sm:inline-flex md:hidden lg:inline-flex doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1.5 items-center gap-1 text-xs font-display font-bold cursor-pointer whitespace-nowrap min-h-[38px]"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-5 h-5" />
            <span>+ Ingreso</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAddTransaction('expense')}
            className="hidden sm:inline-flex md:hidden lg:inline-flex doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 py-1.5 items-center gap-1 text-xs font-display font-bold cursor-pointer whitespace-nowrap min-h-[38px]"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-5 h-5" />
            <span>+ Gasto</span>
          </button>
          <select
            aria-label="Mes y año"
            value={selectedPeriod}
            onChange={(e) => onChangePeriod(e.target.value)}
            className="doodle-pill-btn bg-[#FFFDF7] px-2.5 sm:px-3 py-1 sm:py-1.5 font-display font-semibold text-[11.5px] sm:text-xs text-[#4A2E1B] cursor-pointer min-h-[36px] sm:min-h-[38px] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
          >
            {availablePeriods.map((p) => (
              <option key={p} value={p}>
                {getMonthLabelEs(p)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Hero Monthly Financial Snapshot */}
      {focusedSummary && (
        <section
          aria-labelledby="resumen-mensual-heading"
          className="shrink-0 doodle-card px-3 py-2.5 sm:px-4 sm:py-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="resumen-mensual-heading"
              className="font-display text-xs sm:text-sm font-bold text-[#7B583E] truncate"
            >
              Disponible en {getMonthLabelEs(selectedPeriod)}
            </h2>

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

          <div className="flex items-baseline justify-between gap-2">
            <p
              className={`font-numeric font-bold text-xl min-[380px]:text-2xl sm:text-3xl tracking-tight truncate ${
                focusedSummary.balance >= 0 ? 'text-[#4A2E1B]' : 'text-[#C5422D]'
              }`}
            >
              {formatMoney(focusedSummary.balance, focusedSummary.currency)}
            </p>
            <span className="text-[11px] sm:text-xs font-display font-bold text-[#7B583E] shrink-0">
              {focusedSummary.income > 0 ? `${focusedSummary.savingsPct}% ahorro` : 'Sin ingresos aún'}
            </span>
          </div>

          <SlimProgressBar
            percent={focusedSummary.income > 0 ? focusedSummary.savingsPct : 0}
            fillClass={focusedSummary.balance >= 0 ? 'bg-[#F6D55C]' : 'bg-[#FAD3CB]'}
          />

          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#4A2E1B]/10">
            <div className="min-w-0 flex items-center justify-between sm:justify-start sm:gap-2">
              <span className="text-[10.5px] sm:text-xs font-semibold text-[#7B583E]">
                Ingresos
              </span>
              <span className="font-numeric font-bold text-xs sm:text-sm text-[#3C6E29] truncate">
                +{formatMoney(focusedSummary.income, focusedSummary.currency)}
              </span>
            </div>
            <div className="min-w-0 flex items-center justify-between sm:justify-end sm:gap-2">
              <span className="text-[10.5px] sm:text-xs font-semibold text-[#7B583E]">
                Gastos
              </span>
              <span className="font-numeric font-bold text-xs sm:text-sm text-[#C5422D] truncate">
                -{formatMoney(focusedSummary.expense, focusedSummary.currency)}
              </span>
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
          {ratesData && (
            <div className="pt-1 border-t border-[#4A2E1B]/10 flex items-center justify-between gap-2 text-[10.5px] sm:text-[11px] text-[#7B583E]">
              <p className="truncate font-numeric">
                Oficial <strong className="text-[#4A2E1B]">$ {ratesData.rates.ARS.toLocaleString('es-AR')}</strong>
                {ratesData.mepVenta ? (
                  <>
                    {' '}
                    · MEP <strong className="text-[#4A2E1B]">$ {ratesData.mepVenta.toLocaleString('es-AR')}</strong>
                  </>
                ) : null}
                {ratesData.blueVenta ? (
                  <>
                    {' '}
                    · Blue <strong className="text-[#4A2E1B]">$ {ratesData.blueVenta.toLocaleString('es-AR')}</strong>
                  </>
                ) : null}
                {' '}
                · EUR{' '}
                <strong className="text-[#4A2E1B]">
                  ${' '}
                  {(ratesData.eurVenta || ratesData.rates.ARS / ratesData.rates.EUR).toLocaleString('es-AR', {
                    maximumFractionDigits: 2,
                  })}
                </strong>
              </p>
              <button
                type="button"
                onClick={() => onNavigate('configuracion')}
                className="shrink-0 font-display font-bold text-[#B85B14] hover:underline cursor-pointer"
              >
                Ver datos
              </button>
            </div>
          )}
        </section>
      )}

      {/* Kawaii App Tiles Grid (2-col square pastel tiles on phone, 3-col tablet, 4-col PC) */}
      <section
        aria-label="Secciones de la app"
        className="sm:flex-1 sm:min-h-0 flex flex-col sm:overflow-hidden"
      >
        <div className="sm:flex-1 sm:min-h-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3 content-start sm:content-stretch sm:overflow-y-auto overscroll-contain pr-0.5 pb-1">
          {sectionTiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              onClick={() => onNavigate(tile.id)}
              className={`doodle-card text-center sm:text-left transition-all duration-150 active:scale-[0.97] cursor-pointer px-2 py-2 sm:p-3.5 flex flex-col items-center sm:items-stretch justify-between gap-1.5 sm:gap-2 min-h-[96px] min-[380px]:min-h-[110px] sm:min-h-[124px] ${tile.bgClass}`}
            >
              <div className="w-full flex items-center justify-center sm:justify-between gap-1.5 shrink-0">
                <p className="font-display font-bold text-[12px] min-[380px]:text-[12.5px] sm:text-base text-[#4A2E1B] truncate leading-tight">
                  <span className="sm:hidden">{tile.shortTitle}</span>
                  <span className="hidden sm:inline">{tile.title}</span>
                </p>
                <ChevronRight
                  aria-hidden="true"
                  className="hidden sm:block w-4 h-4 text-[#7B583E] shrink-0"
                />
              </div>

              <div className="flex-1 min-h-[50px] sm:min-h-[54px] flex items-center justify-center sm:justify-start gap-2.5 w-full">
                {tile.isPhotoIcon ? (
                  <PhotoIllustrationImg
                    src={tile.iconSrc}
                    alt={tile.shortTitle}
                    framed
                    className="w-12 h-12 sm:w-14 sm:h-14"
                  />
                ) : (
                  <IllustrationImg
                    src={tile.iconSrc}
                    alt={tile.shortTitle}
                    className="w-12 h-12 sm:w-14 sm:h-14"
                  />
                )}
                <p className="hidden sm:block text-xs text-[#7B583E] leading-snug line-clamp-2">
                  {tile.subtitle}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
