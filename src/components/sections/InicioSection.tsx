import React, { useMemo, useState } from 'react';
import { BellRing, CalendarDays, ChevronRight, FileText, Lock } from 'lucide-react';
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
import { GoogleCalendarConnectButton } from '../GoogleCalendarConnectButton.tsx';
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
  calendarOverview?: CalendarEventsOverview;
  calendarLoading?: boolean;
  onConnectCalendar?: () => void;
  settings: UserSettings;
  ratesData: ExchangeRatesData | null;
  pinEnabled?: boolean;
  onLock?: () => void;
  onNavigate: (section: SectionId) => void;
  onAskClara?: (presetQuestion: string) => void;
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
  calendarOverview,
  calendarLoading = false,
  onConnectCalendar,
  settings,
  ratesData,
  pinEnabled = false,
  onLock,
  onNavigate,
  onAskClara,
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
      monthTransactions.length,
      monthInvoices.length,
      activeGoalsCount,
      primarySummary,
      settings.defaultCurrency,
    ]
  );

  return (
    <div className="h-full min-h-0 flex flex-col gap-2 sm:gap-3 overflow-hidden">
      {/* Compact Header + Quick Actions (sm+) + Period */}
      <div className="shrink-0 flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <IllustrationImg
            src={ILLUSTRATIONS.inicio}
            alt=""
            className="w-8 h-8 sm:hidden shrink-0"
          />
          <h1 className="font-display text-[15px] min-[380px]:text-base sm:text-2xl font-bold text-[#4A2E1B] truncate">
            Creando la vida que sueño
          </h1>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onQuickAddTransaction('income')}
            className="hidden sm:inline-flex doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1.5 items-center gap-1 text-xs font-display font-bold cursor-pointer whitespace-nowrap min-h-[38px]"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-5 h-5" />
            <span>+ Ingreso</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAddTransaction('expense')}
            className="hidden sm:inline-flex doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 py-1.5 items-center gap-1 text-xs font-display font-bold cursor-pointer whitespace-nowrap min-h-[38px]"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-5 h-5" />
            <span>+ Gasto</span>
          </button>
          <select
            aria-label="Mes y año"
            value={selectedPeriod}
            onChange={(e) => onChangePeriod(e.target.value)}
            className="doodle-pill-btn bg-[#FFFDF7] px-2.5 sm:px-3 py-1 sm:py-1.5 font-display font-semibold text-[11px] sm:text-xs text-[#4A2E1B] cursor-pointer min-h-[34px] sm:min-h-[38px] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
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
              aria-label="Bloquear app"
              title="Bloquear app"
              className="md:hidden doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] p-1.5 text-[#4A2E1B] cursor-pointer min-h-[34px] min-w-[34px] flex items-center justify-center"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          )}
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
        </section>
      )}

      {/* Proactive Clara Payment, Monotributo & Google Calendar Strip */}
      {(remindersOverview || calendarOverview) && (() => {
        const hasOverdueOrToday = Boolean(
          remindersOverview?.urgentItems.some(
            (i) => i.status === 'overdue' || i.status === 'due_today'
          )
        );
        const hasUrgent = Boolean(remindersOverview && remindersOverview.urgentItems.length > 0);
        const displayItems =
          remindersOverview && remindersOverview.urgentItems.length > 0
            ? remindersOverview.urgentItems.slice(0, 2)
            : remindersOverview?.pendingItems.slice(0, 2) || [];
        const showInvoiceShortcut = Boolean(
          remindersOverview &&
            (remindersOverview.hasMonotributoInvoiceWarning ||
              remindersOverview.unbilledIncomeStreams.length > 0)
        );
        const calEventsSoon = calendarOverview?.anticipationEvents || [];
        const topCalEvent = calEventsSoon[0] || null;
        const needsCalendarConnect = Boolean(
          calendarOverview && !calendarOverview.connectedInSession && onConnectCalendar
        );

        const hasAnyContent =
          displayItems.length > 0 ||
          showInvoiceShortcut ||
          Boolean(topCalEvent) ||
          needsCalendarConnect;

        if (!hasAnyContent) return null;

        return (
          <section
            aria-label="Avisos de Clara sobre pagos, facturas y calendario"
            className={`shrink-0 rounded-2xl border-2 border-[#4A2E1B] px-2.5 py-2 sm:px-3.5 sm:py-2.5 space-y-2 ${
              hasOverdueOrToday
                ? 'bg-[#FAD3CB]/75'
                : hasUrgent || showInvoiceShortcut || Boolean(topCalEvent)
                ? 'bg-[#FFF3CF]'
                : 'bg-[#FFFDF7]'
            }`}
          >
            {/* Row 1: Payment & Monotributo Reminders */}
            {(displayItems.length > 0 || showInvoiceShortcut) && remindersOverview && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0 flex items-start gap-2">
                  <span className="mt-0.5 w-7 h-7 rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] flex items-center justify-center shrink-0">
                    <BellRing className="w-3.5 h-3.5 text-[#B85B14]" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-display font-bold text-xs sm:text-[13px] text-[#4A2E1B] leading-tight">
                        {hasUrgent ? 'Avisos de Clara' : 'Próximos vencimientos'}
                      </p>
                      {remindersOverview.hasMonotributoInvoiceWarning && (
                        <span className="text-[10px] font-bold text-[#B85B14]">
                          · Sin facturas en {remindersOverview.currentPeriodLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] sm:text-xs text-[#4A2E1B]/90 leading-snug line-clamp-2">
                      {displayItems.length > 0
                        ? displayItems.map((item) => item.shortAlertText).join(' · ')
                        : remindersOverview.briefingText}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center flex-wrap">
                  {showInvoiceShortcut && (
                    <button
                      type="button"
                      onClick={() => onNavigate('facturacion')}
                      className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[32px]"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Facturas</span>
                    </button>
                  )}
                  {onAskClara && (
                    <button
                      type="button"
                      onClick={() =>
                        onAskClara(
                          '¿Qué pagos se me vienen este mes, ya cargué factura para el monotributo y qué me recomendás organizar?'
                        )
                      }
                      className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[32px]"
                    >
                      Hablar con Clara
                    </button>
                  )}
                  {displayItems.length > 0 ? (
                    displayItems.slice(0, 2).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          onQuickAddTransaction('expense', {
                            type: 'expense',
                            category: item.category,
                            description: item.name,
                            amount: item.estimatedAmount > 0 ? item.estimatedAmount : undefined,
                            currency: item.currency,
                            notes: item.notes || 'Pago mensual desde Avisos de Clara',
                          })
                        }
                        className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[32px] whitespace-nowrap"
                      >
                        + {item.name}
                      </button>
                    ))
                  ) : (
                    <button
                      type="button"
                      onClick={() => onQuickAddTransaction('expense')}
                      className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[32px]"
                    >
                      + Pago
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Row 2: Google Calendar 7-Day Anticipation OR Quick Connect */}
            {(topCalEvent || needsCalendarConnect) && (
              <div
                className={`${
                  displayItems.length > 0 || showInvoiceShortcut
                    ? 'pt-1.5 border-t border-[#4A2E1B]/15'
                    : ''
                } flex flex-col sm:flex-row sm:items-center justify-between gap-2`}
              >
                {topCalEvent ? (
                  <>
                    <div className="min-w-0 flex items-start gap-2">
                      <span className="mt-0.5 w-7 h-7 rounded-xl border-2 border-[#4A2E1B] bg-[#E8F2DF] flex items-center justify-center shrink-0">
                        <CalendarDays className="w-3.5 h-3.5 text-[#3C6E29]" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="font-display font-bold text-xs sm:text-[13px] text-[#4A2E1B] leading-tight truncate">
                          {topCalEvent.anticipateHeadline}
                          {calEventsSoon.length > 1 ? ` (+${calEventsSoon.length - 1} más)` : ''}
                        </p>
                        <p className="text-[11px] sm:text-xs text-[#4A2E1B]/90 leading-snug line-clamp-2">
                          {topCalEvent.proactiveQuestion}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center flex-wrap">
                      {(() => {
                        const isGiftEvent =
                          topCalEvent.kind === 'birthday' || topCalEvent.kind === 'celebration';
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              onQuickAddTransaction('expense', {
                                type: 'expense',
                                category: isGiftEvent ? 'Ropa y compras' : 'Café y salidas',
                                description: isGiftEvent
                                  ? `Regalo ${topCalEvent.title}`
                                  : topCalEvent.title,
                                currency: settings.defaultCurrency,
                                notes: `Evento Calendar (${topCalEvent.dateLabelEs})`,
                              })
                            }
                            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[32px] whitespace-nowrap"
                          >
                            {isGiftEvent ? '+ Regalo' : '+ Gasto'}
                          </button>
                        );
                      })()}
                      {onAskClara && (
                        <button
                          type="button"
                          onClick={() => onAskClara(topCalEvent.claraChatPrompt)}
                          className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[32px]"
                        >
                          Responder a Clara
                        </button>
                      )}
                      {needsCalendarConnect && onConnectCalendar && (
                        <GoogleCalendarConnectButton
                          compact
                          loading={calendarLoading}
                          label="Actualizar"
                          onClick={onConnectCalendar}
                        />
                      )}
                    </div>
                  </>
                ) : (
                  needsCalendarConnect &&
                  onConnectCalendar && (
                    <div className="w-full flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <CalendarDays className="w-4 h-4 text-[#7B583E] shrink-0" />
                        <p className="text-[11px] sm:text-xs text-[#7B583E] truncate">
                          Conectá Google Calendar para que Clara te avise 7 días antes de cada cumpleaños o evento.
                        </p>
                      </div>
                      <GoogleCalendarConnectButton
                        compact
                        loading={calendarLoading}
                        label="Conectar Calendar"
                        onClick={onConnectCalendar}
                      />
                    </div>
                  )
                )}
              </div>
            )}
          </section>
        );
      })()}

      {/* Kawaii App Tiles Grid (2-col square pastel tiles on phone, 3-col tablet, 4-col PC) */}
      <section
        aria-label="Secciones de la app"
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        <div className="flex-1 min-h-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3 content-start sm:content-stretch overflow-y-auto overscroll-contain pr-0.5 pb-1">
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
