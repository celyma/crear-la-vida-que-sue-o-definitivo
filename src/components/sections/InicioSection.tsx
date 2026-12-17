import React, { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { AutomationOverview } from '../../lib/automationEngine.ts';
import {
  convertAmount,
  formatMoney,
  getCurrentPeriod,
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
  type GoalContribution,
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
  goalContributions?: GoalContribution[];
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
  goalContributions = [],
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

  const currentPeriod = getCurrentPeriod();
  const isCurrentPeriod = selectedPeriod === currentPeriod;

  const monthTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(selectedPeriod)),
    [transactions, selectedPeriod]
  );

  const monthBudgets = useMemo(
    () => budgets.filter((b) => b.period === selectedPeriod),
    [budgets, selectedPeriod]
  );

  const monthContributions = useMemo(
    () => goalContributions.filter((c) => c.date.startsWith(selectedPeriod)),
    [goalContributions, selectedPeriod]
  );

  const monthInvoices = useMemo(
    () => invoices.filter((inv) => inv.period === selectedPeriod),
    [invoices, selectedPeriod]
  );

  const currencySummaries = useMemo(() => {
    const activeCodes = new Set<CurrencyCode>();
    monthTransactions.forEach((t) => activeCodes.add(t.currency));
    monthBudgets.forEach((b) => activeCodes.add(b.currency));
    monthContributions.forEach((c) => activeCodes.add(c.currency));
    if (activeCodes.size === 0) {
      activeCodes.add(settings.defaultCurrency);
    }

    return CURRENCIES.filter((c) => activeCodes.has(c.code)).map((c) => {
      const txs = monthTransactions.filter((t) => t.currency === c.code);
      const income = sumMoney(txs.filter((t) => t.type === 'income').map((t) => t.amount));
      const expense = sumMoney(txs.filter((t) => t.type === 'expense').map((t) => t.amount));
      const savedInGoals = sumMoney(
        monthContributions.filter((g) => g.currency === c.code).map((g) => g.amount)
      );

      // Dinero disponible hoy: lo que entró menos lo que gastaste y lo que ya apartaste en metas
      const availableNow = roundMoney(income - expense - savedInGoals);

      // Vencimientos o gastos fijos pendientes del mes actual en esta moneda
      const pendingReminderItems = isCurrentPeriod
        ? (remindersOverview?.pendingItems || []).filter((item) => item.currency === c.code)
        : [];
      const reminderNames = new Set(
        pendingReminderItems.map((i) => i.name.trim().toLowerCase())
      );
      const pendingAutoExpenses = isCurrentPeriod
        ? (automationOverview?.pendingExecutableRules || []).filter(
            (ev) =>
              ev.rule.kind === 'recurring_expense' &&
              ev.rule.currency === c.code &&
              !reminderNames.has(ev.rule.name.trim().toLowerCase())
          )
        : [];

      const pendingBillsEstimated = sumMoney([
        ...pendingReminderItems
          .filter((i) => i.estimatedAmount > 0)
          .map((i) => i.estimatedAmount),
        ...pendingAutoExpenses
          .filter((ev) => ev.rule.amount > 0)
          .map((ev) => ev.rule.amount),
      ]);
      const pendingUnestimatedCount =
        pendingReminderItems.filter((i) => i.estimatedAmount <= 0).length +
        pendingAutoExpenses.filter((ev) => ev.rule.amount <= 0).length;

      // Disponible para ahorrar a fin de mes: lo disponible hoy menos los pagos pendientes estimados
      const endOfMonthSaveable = Math.max(0, roundMoney(availableNow - pendingBillsEstimated));
      const spentPct = income > 0 ? Math.min(100, Math.round((expense / income) * 100)) : 0;
      const savingsPct =
        income > 0 ? Math.max(0, Math.round((endOfMonthSaveable / income) * 100)) : 0;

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
        savedInGoals,
        availableNow,
        pendingBillsEstimated,
        pendingUnestimatedCount,
        endOfMonthSaveable,
        spentPct,
        savingsPct,
        budgetLimit,
        budgetPct,
        hasBudget: budgetLimit > 0,
      };
    });
  }, [
    monthTransactions,
    monthBudgets,
    monthContributions,
    settings.defaultCurrency,
    isCurrentPeriod,
    remindersOverview,
    automationOverview,
  ]);

  const safeIdx = selectedCurrencyIdx < currencySummaries.length ? selectedCurrencyIdx : 0;
  const primarySummary =
    currencySummaries.find((s) => s.currency === settings.defaultCurrency) || currencySummaries[0];
  const focusedSummary = currencySummaries[safeIdx] || primarySummary;

  const convertedTotals = useMemo(() => {
    if (!settings.showConvertedTotals || !ratesData || currencySummaries.length <= 1) return null;
    let totalAvailable = 0;
    for (const s of currencySummaries) {
      const av = convertAmount(s.availableNow, s.currency, settings.defaultCurrency, ratesData);
      if (av === null) return null;
      totalAvailable += av;
    }
    return {
      availableNow: roundMoney(totalAvailable),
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
            ? `${alertsCount} aviso${alertsCount === 1 ? '' : 's'} pendiente${alertsCount === 1 ? '' : 's'}`
            : 'Pagos y vencimientos',
        iconSrc: ILLUSTRATIONS.contadoraAvatar,
        isPhotoIcon: true,
        bgClass: alertsCount > 0 ? 'bg-[#FAD3CB]/60 hover:bg-[#FAD3CB]' : 'bg-[#FFF3CF] hover:bg-[#FCE79C]',
      },
      {
        id: 'metas',
        title: 'Sueños y metas',
        shortTitle: 'Metas',
        subtitle:
          activeGoalsCount > 0
            ? `${activeGoalsCount} frasquito${activeGoalsCount === 1 ? '' : 's'} de ahorro`
            : 'Tus metas de ahorro',
        iconSrc: ILLUSTRATIONS.metas,
        bgClass: 'bg-[#FFF3CF] hover:bg-[#FCE79C]',
      },
      {
        id: 'asistente',
        title: 'Clara · Asistente',
        shortTitle: 'Clara',
        subtitle: 'Preguntale lo que necesites',
        iconSrc: ILLUSTRATIONS.contadoraAvatar,
        isPhotoIcon: true,
        bgClass: 'bg-[#FCE79C]/85 hover:bg-[#FCE79C]',
      },
      {
        id: 'movimientos',
        title: 'Movimientos',
        shortTitle: 'Movim.',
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
        shortTitle: 'Facturas',
        subtitle:
          monthInvoices.length > 0
            ? `${monthInvoices.length} factura${monthInvoices.length === 1 ? '' : 's'} en el mes`
            : 'Tus facturas',
        iconSrc: ILLUSTRATIONS.facturacion,
        isPhotoIcon: true,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
      },
      {
        id: 'presupuesto',
        title: 'Presupuesto',
        shortTitle: 'Presup.',
        subtitle: primarySummary?.hasBudget
          ? `${Math.round(primarySummary.budgetPct)}% usado este mes`
          : 'Tope mensual de gastos',
        iconSrc: ILLUSTRATIONS.presupuesto,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
      },
      {
        id: 'crecimiento',
        title: 'Crecimiento',
        shortTitle: 'Crecim.',
        subtitle: 'Cómo venís creciendo',
        iconSrc: ILLUSTRATIONS.crecimiento,
        isPhotoIcon: true,
        bgClass: 'bg-[#E8F2DF]/55 hover:bg-[#E8F2DF]',
      },
      {
        id: 'historial',
        title: 'Historial',
        shortTitle: 'Historial',
        subtitle: 'Meses anteriores',
        iconSrc: ILLUSTRATIONS.historial,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
      },
      {
        id: 'configuracion',
        title: 'Ajustes y tarifas',
        shortTitle: 'Ajustes',
        subtitle: `${settings.defaultCurrency} · Privacidad · Tarifas`,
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

  const savingsHelperText = focusedSummary
    ? focusedSummary.pendingBillsEstimated > 0
      ? `Luego de -${formatMoney(focusedSummary.pendingBillsEstimated, focusedSummary.currency)} por pagar`
      : focusedSummary.savedInGoals > 0
      ? `+${formatMoney(focusedSummary.savedInGoals, focusedSummary.currency)} ya apartado a metas`
      : focusedSummary.pendingUnestimatedCount > 0
      ? `Faltan ${focusedSummary.pendingUnestimatedCount} pago${focusedSummary.pendingUnestimatedCount === 1 ? '' : 's'} por anotar`
      : focusedSummary.availableNow > 0
      ? `${focusedSummary.savingsPct}% de lo que entró este mes`
      : 'Sin saldo positivo aún'
    : '';

  const spentHelperText = focusedSummary
    ? focusedSummary.hasBudget
      ? `${Math.round(focusedSummary.budgetPct)}% de tu presupuesto`
      : focusedSummary.income > 0
      ? `${focusedSummary.spentPct}% de lo que entró`
      : focusedSummary.expense > 0
      ? 'Registrado este mes'
      : 'Sin gastos cargados'
    : '';

  return (
    <div className="h-full min-h-0 flex flex-col gap-2 sm:gap-3 overflow-y-auto overscroll-contain sm:overflow-hidden pb-1 sm:pb-0">
      {/* Compact Header + Quick Actions (md+) + Period */}
      <div className="shrink-0 flex items-center justify-between gap-1.5 min-[360px]:gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <h1 className="hidden md:block font-display text-xl lg:text-2xl font-bold text-[#4A2E1B] truncate">
            Creando la vida que sueño
          </h1>
          <span className="md:hidden font-display text-xs min-[360px]:text-sm font-bold text-[#7B583E] truncate">
            Hola, {settings.displayName || 'Cely'}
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
            className="doodle-pill-btn bg-[#FFFDF7] px-2.5 sm:px-3 py-1 sm:py-1.5 font-display font-semibold text-[11px] min-[360px]:text-xs text-[#4A2E1B] cursor-pointer min-h-[36px] sm:min-h-[38px] focus:outline-none focus:ring-2 focus:ring-[#F58E3C] max-w-[148px] min-[360px]:max-w-none"
          >
            {availablePeriods.map((p) => (
              <option key={p} value={p}>
                {getMonthLabelEs(p)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Hero Snapshot: 3 Crystal-Clear Numbers (Disponible hoy · Cuánto gasté · Para ahorrar a fin de mes) */}
      {focusedSummary && (
        <section
          aria-labelledby="resumen-mensual-heading"
          className="shrink-0 doodle-card px-2.5 py-2.5 min-[360px]:px-3.5 sm:px-4 sm:py-3 space-y-2"
        >
          {/* 1) Dinero disponible ahora */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <h2
                id="resumen-mensual-heading"
                className="font-display text-[11px] min-[360px]:text-xs sm:text-sm font-bold text-[#7B583E]"
              >
                Dinero disponible hoy · {getMonthLabelEs(selectedPeriod)}
              </h2>
              <p
                className={`font-numeric font-bold text-xl min-[360px]:text-2xl sm:text-3xl tracking-tight truncate ${
                  focusedSummary.availableNow >= 0 ? 'text-[#4A2E1B]' : 'text-[#C5422D]'
                }`}
              >
                {formatMoney(focusedSummary.availableNow, focusedSummary.currency)}
              </p>
              <p className="text-[10.5px] min-[360px]:text-[11px] text-[#7B583E] truncate">
                Entraron{' '}
                <strong className="font-numeric text-[#3C6E29]">
                  +{formatMoney(focusedSummary.income, focusedSummary.currency)}
                </strong>
                {focusedSummary.savedInGoals > 0 ? (
                  <>
                    {' '}
                    · Apartado en metas{' '}
                    <strong className="font-numeric text-[#4A2E1B]">
                      {formatMoney(focusedSummary.savedInGoals, focusedSummary.currency)}
                    </strong>
                  </>
                ) : null}
              </p>
            </div>

            {currencySummaries.length > 1 && (
              <div className="flex items-center gap-0.5 p-0.5 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] shrink-0">
                {currencySummaries.map((c, idx) => (
                  <button
                    key={c.currency}
                    type="button"
                    onClick={() => setSelectedCurrencyIdx(idx)}
                    className={`px-1.5 min-[360px]:px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-display font-bold cursor-pointer ${
                      safeIdx === idx ? 'bg-[#FCE79C] text-[#4A2E1B]' : 'text-[#7B583E]'
                    }`}
                  >
                    {c.currency}
                  </button>
                ))}
              </div>
            )}
          </div>

          <SlimProgressBar
            percent={focusedSummary.income > 0 ? focusedSummary.spentPct : 0}
            fillClass={focusedSummary.availableNow >= 0 ? 'bg-[#F58E3C]' : 'bg-[#C5422D]'}
          />

          {/* 2) Cuánto gasté  &  3) Disponible para ahorrar a fin de mes */}
          <div className="grid grid-cols-2 gap-1.5 min-[360px]:gap-2 pt-0.5">
            <div className="rounded-xl border border-[#4A2E1B]/15 bg-[#FBF5E6] px-2 min-[360px]:px-2.5 py-1.5 min-w-0">
              <p className="text-[10.5px] min-[360px]:text-[11px] font-display font-bold text-[#7B583E] truncate">
                Cuánto gasté
              </p>
              <p className="font-numeric font-bold text-xs min-[360px]:text-sm sm:text-base text-[#C5422D] truncate mt-0.5">
                {formatMoney(focusedSummary.expense, focusedSummary.currency)}
              </p>
              <p className="text-[9.5px] min-[360px]:text-[10px] text-[#7B583E] truncate">
                {spentHelperText}
              </p>
            </div>

            <div className="rounded-xl border border-[#4A2E1B]/15 bg-[#E8F2DF]/65 px-2 min-[360px]:px-2.5 py-1.5 min-w-0">
              <p className="text-[10.5px] min-[360px]:text-[11px] font-display font-bold text-[#3C6E29] truncate">
                <span className="hidden min-[380px]:inline">Para ahorrar a fin de mes</span>
                <span className="min-[380px]:hidden">Para ahorrar</span>
              </p>
              <p className="font-numeric font-bold text-xs min-[360px]:text-sm sm:text-base text-[#3C6E29] truncate mt-0.5">
                {formatMoney(focusedSummary.endOfMonthSaveable, focusedSummary.currency)}
              </p>
              <p className="text-[9.5px] min-[360px]:text-[10px] text-[#4A2E1B]/80 truncate">
                {savingsHelperText}
              </p>
            </div>
          </div>

          {convertedTotals && (
            <p className="text-[10.5px] text-[#7B583E] pt-0.5 border-t border-[#4A2E1B]/10 truncate">
              Disponible total estimado en {settings.defaultCurrency}:{' '}
              <strong className="font-numeric text-[#4A2E1B]">
                {formatMoney(convertedTotals.availableNow, settings.defaultCurrency)}
              </strong>
            </p>
          )}
        </section>
      )}

      {/* Kawaii App Tiles Grid (2-col square pastel tiles on phone, 3-col tablet, 4-col PC) */}
      <section
        aria-label="Secciones de la app"
        className="sm:flex-1 sm:min-h-0 flex flex-col sm:overflow-hidden"
      >
        <div className="sm:flex-1 sm:min-h-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5 min-[360px]:gap-2 sm:gap-3 content-start sm:content-stretch sm:overflow-y-auto overscroll-contain pr-0.5 pb-1">
          {sectionTiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              onClick={() => onNavigate(tile.id)}
              className={`doodle-card text-center sm:text-left transition-all duration-150 active:scale-[0.97] cursor-pointer px-1.5 min-[360px]:px-2 py-2 sm:p-3.5 flex flex-col items-center sm:items-stretch justify-between gap-1 min-[360px]:gap-1.5 sm:gap-2 min-h-[88px] min-[360px]:min-h-[100px] sm:min-h-[120px] ${tile.bgClass}`}
            >
              <div className="w-full flex items-center justify-center sm:justify-between gap-1 shrink-0">
                <p className="font-display font-bold text-[11.5px] min-[360px]:text-[12.5px] sm:text-base text-[#4A2E1B] truncate leading-tight">
                  <span className="sm:hidden">{tile.shortTitle}</span>
                  <span className="hidden sm:inline">{tile.title}</span>
                </p>
                <ChevronRight
                  aria-hidden="true"
                  className="hidden sm:block w-4 h-4 text-[#7B583E] shrink-0"
                />
              </div>

              <div className="flex-1 min-h-[44px] min-[360px]:min-h-[50px] sm:min-h-[54px] flex items-center justify-center sm:justify-start gap-2.5 w-full">
                {tile.isPhotoIcon ? (
                  <PhotoIllustrationImg
                    src={tile.iconSrc}
                    alt={tile.shortTitle}
                    framed
                    className="w-10 h-10 min-[360px]:w-12 min-[360px]:h-12 sm:w-14 sm:h-14"
                  />
                ) : (
                  <IllustrationImg
                    src={tile.iconSrc}
                    alt={tile.shortTitle}
                    className="w-10 h-10 min-[360px]:w-12 min-[360px]:h-12 sm:w-14 sm:h-14"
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

