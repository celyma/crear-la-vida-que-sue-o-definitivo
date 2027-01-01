import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronRight, Pencil, RotateCcw, X } from 'lucide-react';
import type { AutomationOverview } from '../../lib/automationEngine.ts';
import {
  convertAmount,
  formatMoney,
  getCurrentPeriod,
  getMonthLabelEs,
  getTodayDateStr,
  roundMoney,
  sumMoney,
} from '../../lib/currency.ts';
import type { CalendarEventsOverview } from '../../lib/googleCalendar.ts';
import type { PaymentRemindersOverview } from '../../lib/paymentReminders.ts';
import {
  CURRENCIES,
  ILLUSTRATIONS,
  type AgendaItem,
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
import { IconProyeccion } from '../icons/ProyeccionIcons.tsx';
import type { TransactionDraft } from '../TransactionModal.tsx';

export const BALANCE_ADJUSTMENT_NOTE_PREFIX = '[ajuste-disponible]';

export interface SetAvailableBalancePayload {
  currency: CurrencyCode;
  period: string;
  targetAmount: number;
  baseAvailable: number;
  existingAdjustmentTxs: Transaction[];
  resetToAuto?: boolean;
}

function parseLocaleMoneyInput(raw: string): number | null {
  let cleaned = raw
    .trim()
    .replace(/(?:US\$|U\$S|ARS|USD|EUR|\$|€)/gi, '')
    .replace(/\s+/g, '');
  if (!cleaned) return null;

  let sign = 1;
  if (cleaned.startsWith('-')) {
    sign = -1;
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }
  if (!cleaned || !/^\d[\d.,]*$/.test(cleaned)) return null;

  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');
  let normalized = cleaned;

  if (lastDot !== -1 && lastComma !== -1) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const commaCount = (cleaned.match(/,/g) || []).length;
    const afterLast = cleaned.slice(lastComma + 1);
    if (commaCount === 1 && afterLast.length >= 1 && afterLast.length <= 2) {
      normalized = cleaned.replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastDot !== -1) {
    const dotCount = (cleaned.match(/\./g) || []).length;
    const afterLast = cleaned.slice(lastDot + 1);
    if (dotCount === 1 && afterLast.length >= 1 && afterLast.length <= 2) {
      normalized = cleaned;
    } else {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 999999999999) {
    return null;
  }
  return roundMoney(sign * parsed);
}

function formatEditableNumber(amount: number): string {
  const rounded = roundMoney(amount);
  const hasDecimals = Math.abs(rounded - Math.trunc(rounded)) > 0.001;
  return new Intl.NumberFormat('es-AR', {
    useGrouping: false,
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(rounded);
}

interface InicioSectionProps {
  selectedPeriod: string;
  onChangePeriod: (period: string) => void;
  availablePeriods: string[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  projectionCount?: number;
  goalContributions?: GoalContribution[];
  invoices?: Invoice[];
  remindersOverview?: PaymentRemindersOverview;
  automationOverview?: AutomationOverview;
  calendarOverview?: CalendarEventsOverview;
  agendaItems?: AgendaItem[];
  settings: UserSettings;
  ratesData: ExchangeRatesData | null;
  onNavigate: (section: SectionId) => void;
  onQuickAddTransaction: (type: TransactionType, draft?: TransactionDraft) => void;
  onSetAvailableBalance?: (payload: SetAvailableBalancePayload) => Promise<void>;
}

interface SectionTile {
  id: SectionId;
  title: string;
  shortTitle: string;
  subtitle: string;
  iconSrc?: string;
  isPhotoIcon?: boolean;
  renderCustomIcon?: (className: string) => React.ReactNode;
  bgClass: string;
  group: 'daily' | 'planning' | 'system';
}

export function InicioSection({
  selectedPeriod,
  onChangePeriod,
  availablePeriods,
  transactions,
  budgets,
  goals,
  projectionCount = 0,
  goalContributions = [],
  invoices = [],
  remindersOverview,
  automationOverview,
  calendarOverview,
  agendaItems = [],
  settings,
  ratesData,
  onNavigate,
  onQuickAddTransaction,
  onSetAvailableBalance,
}: InicioSectionProps) {
  const [selectedCurrencyIdx, setSelectedCurrencyIdx] = useState(0);
  const [editingAvailable, setEditingAvailable] = useState(false);
  const [availableDraft, setAvailableDraft] = useState('');
  const [availableError, setAvailableError] = useState('');
  const [savingAvailable, setSavingAvailable] = useState(false);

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

      // Ajuste manual guardado como movimiento único del mes en esta moneda
      const adjustmentTxs = txs.filter(
        (t) => typeof t.notes === 'string' && t.notes.startsWith(BALANCE_ADJUSTMENT_NOTE_PREFIX)
      );
      const adjustmentSigned = roundMoney(
        sumMoney(adjustmentTxs.map((t) => (t.type === 'income' ? t.amount : -t.amount)))
      );

      // Dinero disponible hoy: lo que entró menos lo que gastaste y lo que ya apartaste en metas
      const availableNow = roundMoney(income - expense - savedInGoals);
      const baseAvailable = roundMoney(availableNow - adjustmentSigned);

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
        baseAvailable,
        adjustmentTxs,
        adjustmentSigned,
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

  const focusedCurrency = focusedSummary?.currency;
  useEffect(() => {
    setEditingAvailable(false);
    setAvailableError('');
  }, [selectedPeriod, focusedCurrency]);

  const parsedAvailableDraft = useMemo(
    () => (editingAvailable ? parseLocaleMoneyInput(availableDraft) : null),
    [editingAvailable, availableDraft]
  );

  const openAvailableEditor = () => {
    if (!focusedSummary || !onSetAvailableBalance) return;
    setAvailableDraft(formatEditableNumber(focusedSummary.availableNow));
    setAvailableError('');
    setEditingAvailable(true);
  };

  const handleSaveAvailable = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!focusedSummary || !onSetAvailableBalance || savingAvailable) return;
    const parsed = parseLocaleMoneyInput(availableDraft);
    if (parsed === null) {
      setAvailableError('Ingresá un monto válido (por ejemplo: 850000 o 850.000,50).');
      return;
    }
    setSavingAvailable(true);
    setAvailableError('');
    try {
      await onSetAvailableBalance({
        currency: focusedSummary.currency,
        period: selectedPeriod,
        targetAmount: parsed,
        baseAvailable: focusedSummary.baseAvailable,
        existingAdjustmentTxs: focusedSummary.adjustmentTxs,
      });
      setEditingAvailable(false);
    } catch {
      setAvailableError('No pudimos guardar el cambio. Probá de nuevo.');
    } finally {
      setSavingAvailable(false);
    }
  };

  const handleResetAvailable = async () => {
    if (!focusedSummary || !onSetAvailableBalance || savingAvailable) return;
    setSavingAvailable(true);
    setAvailableError('');
    try {
      await onSetAvailableBalance({
        currency: focusedSummary.currency,
        period: selectedPeriod,
        targetAmount: focusedSummary.baseAvailable,
        baseAvailable: focusedSummary.baseAvailable,
        existingAdjustmentTxs: focusedSummary.adjustmentTxs,
        resetToAuto: true,
      });
      setEditingAvailable(false);
    } catch {
      setAvailableError('No pudimos quitar el ajuste. Probá de nuevo.');
    } finally {
      setSavingAvailable(false);
    }
  };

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

  const todayYmd = getTodayDateStr();
  const agendaTodayStats = useMemo(() => {
    const active = agendaItems.filter((item) => item.syncState !== 'pending_delete');
    const pendingToday = active.filter((item) => item.date === todayYmd && !item.completed);
    const pendingTasks = active.filter((item) => item.kind === 'task' && !item.completed);
    return {
      totalActive: active.length,
      pendingTodayCount: pendingToday.length,
      pendingTasksCount: pendingTasks.length,
    };
  }, [agendaItems, todayYmd]);

  const sectionTiles: SectionTile[] = useMemo(
    () => [
      {
        id: 'asistente',
        title: 'Clara · Asistente',
        shortTitle: 'Clara',
        subtitle: 'Preguntale lo que necesites',
        iconSrc: ILLUSTRATIONS.contadoraAvatar,
        isPhotoIcon: true,
        bgClass: 'bg-[#FCE79C]/85 hover:bg-[#FCE79C]',
        group: 'daily',
      },
      {
        id: 'avisos',
        title: 'Avisos y tareas',
        shortTitle: 'Avisos',
        subtitle:
          alertsCount > 0
            ? `${alertsCount} aviso${alertsCount === 1 ? '' : 's'} pendiente${alertsCount === 1 ? '' : 's'}`
            : 'Pagos y vencimientos',
        iconSrc: ILLUSTRATIONS.avisos,
        isPhotoIcon: true,
        bgClass: alertsCount > 0 ? 'bg-[#FAD3CB]/60 hover:bg-[#FAD3CB]' : 'bg-[#FFF3CF] hover:bg-[#FCE79C]',
        group: 'daily',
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
        group: 'daily',
      },
      {
        id: 'facturacion',
        title: 'Facturación',
        shortTitle: 'Facturación',
        subtitle:
          monthInvoices.length > 0
            ? `${monthInvoices.length} factura${monthInvoices.length === 1 ? '' : 's'} en el mes`
            : 'Tus facturas',
        iconSrc: ILLUSTRATIONS.facturacion,
        isPhotoIcon: true,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
        group: 'daily',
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
        group: 'planning',
      },
      {
        id: 'proyeccion',
        title: 'Proyección',
        shortTitle: 'Proyección',
        subtitle:
          projectionCount > 0
            ? `${projectionCount} meta${projectionCount === 1 ? '' : 's'} en marcha`
            : 'Tus metas en pasos simples',
        renderCustomIcon: (className) => <IconProyeccion className={className} />,
        bgClass: 'bg-[#FFF3B0]/85 hover:bg-[#FFF3B0]',
        group: 'planning',
      },
      {
        id: 'presupuesto',
        title: 'Presupuesto',
        shortTitle: 'Presupuesto',
        subtitle: primarySummary?.hasBudget
          ? `${Math.round(primarySummary.budgetPct)}% usado este mes`
          : 'Tope mensual de gastos',
        iconSrc: ILLUSTRATIONS.presupuesto,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
        group: 'planning',
      },
      {
        id: 'crecimiento',
        title: 'Crecimiento',
        shortTitle: 'Crecimiento',
        subtitle: 'Cómo venís creciendo',
        iconSrc: ILLUSTRATIONS.crecimiento,
        isPhotoIcon: true,
        bgClass: 'bg-[#E8F2DF]/55 hover:bg-[#E8F2DF]',
        group: 'planning',
      },
      {
        id: 'fitness',
        title: 'Cuidado personal',
        shortTitle: 'Cuidado personal',
        subtitle: 'Gym, correr, yoga, meditación y peso',
        iconSrc: ILLUSTRATIONS.cuidadoPersonal,
        isPhotoIcon: true,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FAD3CB]/40',
        group: 'planning',
      },
      {
        id: 'historial',
        title: 'Historial',
        shortTitle: 'Historial',
        subtitle: 'Meses anteriores',
        iconSrc: ILLUSTRATIONS.historial,
        bgClass: 'bg-[#FFFDF7] hover:bg-[#FCE79C]/45',
        group: 'planning',
      },
      {
        id: 'configuracion',
        title: 'Configuración y tarifas',
        shortTitle: 'Ajustes y tarifas',
        subtitle: `${settings.defaultCurrency} · Privacidad · Tarifas y jubilación`,
        iconSrc: ILLUSTRATIONS.configuracion,
        bgClass: 'bg-[#FFF3CF]/70 hover:bg-[#FCE79C]',
        group: 'system',
      },
    ],
    [
      alertsCount,
      monthTransactions.length,
      monthInvoices.length,
      activeGoalsCount,
      projectionCount,
      primarySummary,
      settings.defaultCurrency,
    ]
  );

  const groupedSections = useMemo(
    () => [
      {
        key: 'daily' as const,
        label: 'Día a día',
        items: sectionTiles.filter((t) => t.group === 'daily'),
      },
      {
        key: 'planning' as const,
        label: 'Planificación y metas',
        items: sectionTiles.filter((t) => t.group === 'planning'),
      },
      {
        key: 'system' as const,
        label: 'Cuenta y tarifas',
        items: sectionTiles.filter((t) => t.group === 'system'),
      },
    ],
    [sectionTiles]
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
    <div className="h-full min-h-0 flex flex-col gap-3 sm:gap-3.5 overflow-y-auto overscroll-contain pr-0.5 pb-3">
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
            className="doodle-pill-btn bg-[#FFFDF7] px-2 min-[360px]:px-2.5 sm:px-3 py-1 sm:py-1.5 font-display font-semibold text-[11px] min-[360px]:text-xs text-[#4A2E1B] cursor-pointer min-h-[34px] min-[360px]:min-h-[36px] sm:min-h-[38px] focus:outline-none focus:ring-2 focus:ring-[#F58E3C] max-w-[144px] min-[360px]:max-w-none"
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
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="resumen-mensual-heading"
                  className="font-display text-[11px] min-[360px]:text-xs sm:text-sm font-bold text-[#7B583E]"
                >
                  Dinero disponible hoy · {getMonthLabelEs(selectedPeriod)}
                </h2>
                {onSetAvailableBalance && !editingAvailable && (
                  <button
                    type="button"
                    onClick={openAvailableEditor}
                    aria-label="Editar dinero disponible hoy"
                    className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B]/25 bg-[#FBF5E6] hover:bg-[#FCE79C]/70 px-2 py-0.5 text-[10px] sm:text-[11px] font-display font-bold text-[#4A2E1B] cursor-pointer transition-colors"
                  >
                    <Pencil className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                    <span>Editar</span>
                  </button>
                )}
              </div>

              {editingAvailable ? (
                <form onSubmit={handleSaveAvailable} className="space-y-1.5 pt-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="relative flex-1 min-w-[120px] max-w-[230px]">
                      <input
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        aria-label="Nuevo dinero disponible hoy"
                        value={availableDraft}
                        onChange={(e) => {
                          setAvailableDraft(e.target.value);
                          if (availableError) setAvailableError('');
                        }}
                        placeholder="Ej: 850000"
                        className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1.5 pr-11 font-numeric font-bold text-base sm:text-lg text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
                      />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-display font-bold text-[#7B583E]">
                        {focusedSummary.currency}
                      </span>
                    </div>
                    <button
                      type="submit"
                      disabled={savingAvailable}
                      className="inline-flex items-center gap-1 rounded-xl border-2 border-[#4A2E1B] bg-[#FCE79C] hover:bg-[#F6D55C] disabled:opacity-60 px-2 min-[360px]:px-2.5 py-1.5 text-[11px] min-[360px]:text-xs font-display font-bold text-[#4A2E1B] cursor-pointer min-h-[36px]"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{savingAvailable ? 'Guardando...' : 'Guardar'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingAvailable}
                      onClick={() => {
                        setEditingAvailable(false);
                        setAvailableError('');
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#4A2E1B]/25 bg-[#FBF5E6] hover:bg-[#F5E9CE] px-2 py-1.5 text-[11px] min-[360px]:text-xs font-display font-bold text-[#7B583E] cursor-pointer min-h-[36px]"
                      aria-label="Cancelar edición"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {parsedAvailableDraft !== null && !availableError && (
                    <p className="text-[10.5px] text-[#7B583E]">
                      {Math.abs(parsedAvailableDraft - focusedSummary.baseAvailable) < 0.01 ? (
                        'Coincide con tus movimientos del mes.'
                      ) : (
                        <>
                          Se guarda un ajuste de{' '}
                          <strong className="font-numeric text-[#4A2E1B]">
                            {parsedAvailableDraft - focusedSummary.baseAvailable > 0 ? '+' : ''}
                            {formatMoney(
                              roundMoney(parsedAvailableDraft - focusedSummary.baseAvailable),
                              focusedSummary.currency
                            )}
                          </strong>{' '}
                          respecto a tus movimientos.
                        </>
                      )}
                    </p>
                  )}

                  {availableError && (
                    <p className="text-[10.5px] font-semibold text-[#C5422D]">{availableError}</p>
                  )}

                  {focusedSummary.adjustmentTxs.length > 0 && (
                    <button
                      type="button"
                      disabled={savingAvailable}
                      onClick={handleResetAvailable}
                      className="inline-flex items-center gap-1 text-[10.5px] font-display font-bold text-[#7B583E] hover:text-[#4A2E1B] underline underline-offset-2 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Volver al cálculo automático</span>
                    </button>
                  )}
                </form>
              ) : (
                <button
                  type="button"
                  onClick={onSetAvailableBalance ? openAvailableEditor : undefined}
                  disabled={!onSetAvailableBalance}
                  className={`block text-left max-w-full ${
                    onSetAvailableBalance ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''
                  }`}
                >
                  <p
                    className={`font-numeric font-bold text-xl min-[360px]:text-2xl sm:text-3xl tracking-tight truncate ${
                      focusedSummary.availableNow >= 0 ? 'text-[#4A2E1B]' : 'text-[#C5422D]'
                    }`}
                  >
                    {formatMoney(focusedSummary.availableNow, focusedSummary.currency)}
                  </p>
                </button>
              )}

              <p className="text-[10.5px] min-[360px]:text-[11px] text-[#7B583E] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
                <span>
                  Entraron{' '}
                  <strong className="font-numeric text-[#3C6E29]">
                    +{formatMoney(focusedSummary.income, focusedSummary.currency)}
                  </strong>
                </span>
                {focusedSummary.savedInGoals > 0 ? (
                  <span>
                    · Apartado en metas{' '}
                    <strong className="font-numeric text-[#4A2E1B]">
                      {formatMoney(focusedSummary.savedInGoals, focusedSummary.currency)}
                    </strong>
                  </span>
                ) : null}
                {focusedSummary.adjustmentTxs.length > 0 ? (
                  <span>· Incluye ajuste manual</span>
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

      {/* Organized App Sections: Featured Agenda y tareas + 4 (Día a día) + 4 (Planificación y metas) + 1 wide card (Cuenta y tarifas) */}
      <section aria-label="Secciones de la app" className="shrink-0 space-y-3.5 sm:space-y-4">
        {groupedSections.map((group) => {
          const isSingleRow = group.items.length === 1;
          return (
            <div key={group.key} className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-display text-xs sm:text-sm font-bold text-[#7B583E]">
                  {group.label}
                </h2>
              </div>

              {group.key === 'daily' && (
                <button
                  type="button"
                  onClick={() => onNavigate('agenda')}
                  className="w-full doodle-card transition-all duration-150 active:scale-[0.99] cursor-pointer p-2.5 min-[360px]:p-3.5 sm:p-5 flex items-center justify-between gap-2.5 min-[360px]:gap-3.5 sm:gap-5 text-left bg-[#FFF3CF] hover:bg-[#FCE79C]"
                >
                  <div className="flex items-center gap-2.5 min-[360px]:gap-3.5 sm:gap-5 min-w-0">
                    <div className="relative shrink-0">
                      <PhotoIllustrationImg
                        src={ILLUSTRATIONS.agenda}
                        alt=""
                        framed
                        className="w-20 h-20 sm:w-24 sm:h-24"
                      />
                      {agendaTodayStats.pendingTodayCount > 0 && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1.5 -right-1.5 min-w-[26px] h-[26px] px-1.5 rounded-full bg-[#F58E3C] text-[#FFFDF7] border-2 border-[#4A2E1B] text-xs font-display font-bold flex items-center justify-center"
                        >
                          {agendaTodayStats.pendingTodayCount}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5 min-[360px]:space-y-1">
                      <p className="font-display font-bold text-sm min-[360px]:text-base sm:text-lg lg:text-xl text-[#4A2E1B] truncate">
                        Agenda y tareas
                      </p>
                      <p className="text-[11px] min-[360px]:text-xs sm:text-sm text-[#7B583E] line-clamp-2 leading-snug">
                        {agendaTodayStats.pendingTodayCount > 0
                          ? `${agendaTodayStats.pendingTodayCount} pendiente${agendaTodayStats.pendingTodayCount === 1 ? '' : 's'} hoy · ${agendaTodayStats.pendingTasksCount} tarea${agendaTodayStats.pendingTasksCount === 1 ? '' : 's'} abierta${agendaTodayStats.pendingTasksCount === 1 ? '' : 's'}`
                          : agendaTodayStats.pendingTasksCount > 0
                          ? `${agendaTodayStats.pendingTasksCount} tarea${agendaTodayStats.pendingTasksCount === 1 ? '' : 's'} pendiente${agendaTodayStats.pendingTasksCount === 1 ? '' : 's'} · Calendario y Google`
                          : 'Calendario, eventos, tareas y sincronización con Google'}
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    aria-hidden="true"
                    className="w-5 h-5 sm:w-6 sm:h-6 text-[#7B583E] shrink-0"
                  />
                </button>
              )}

              {isSingleRow ? (
                group.items.map((tile) => (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => onNavigate(tile.id)}
                    className={`w-full doodle-card transition-all duration-150 active:scale-[0.99] cursor-pointer p-2.5 min-[360px]:p-3.5 sm:p-5 flex items-center justify-between gap-2.5 min-[360px]:gap-3.5 sm:gap-5 text-left ${tile.bgClass}`}
                  >
                    <div className="flex items-center gap-2.5 min-[360px]:gap-3.5 sm:gap-5 min-w-0">
                      <IllustrationImg
                        src={tile.iconSrc || ''}
                        alt=""
                        className="w-20 h-20 sm:w-24 sm:h-24 shrink-0"
                      />
                      <div className="min-w-0 space-y-0.5 min-[360px]:space-y-1">
                        <p className="font-display font-bold text-sm min-[360px]:text-base sm:text-lg lg:text-xl text-[#4A2E1B] truncate">
                          {tile.title}
                        </p>
                        <p className="text-[11px] min-[360px]:text-xs sm:text-sm text-[#7B583E] line-clamp-2 leading-snug">
                          {tile.subtitle}
                        </p>
                      </div>
                    </div>
                    <ChevronRight
                      aria-hidden="true"
                      className="w-5 h-5 sm:w-6 sm:h-6 text-[#7B583E] shrink-0"
                    />
                  </button>
                ))
              ) : (
                <div
                  className={`grid grid-cols-2 gap-2 min-[360px]:gap-3 sm:gap-4 ${
                    group.items.length === 5 || group.items.length === 6
                      ? 'lg:grid-cols-3'
                      : 'lg:grid-cols-4'
                  }`}
                >
                  {group.items.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => onNavigate(tile.id)}
                      className={`doodle-card text-center transition-all duration-150 active:scale-[0.98] cursor-pointer p-2.5 min-[360px]:p-3 sm:p-4 lg:p-5 flex flex-col items-center justify-between gap-2 min-[360px]:gap-2.5 sm:gap-3 min-h-[168px] sm:min-h-[192px] lg:min-h-[212px] ${tile.bgClass}`}
                    >
                      <div className="relative shrink-0">
                        {tile.renderCustomIcon ? (
                          tile.renderCustomIcon(
                            'w-20 h-20 min-[380px]:w-24 min-[380px]:h-24 sm:w-[104px] sm:h-[104px] lg:w-28 lg:h-28'
                          )
                        ) : tile.isPhotoIcon ? (
                          <PhotoIllustrationImg
                            src={tile.iconSrc || ''}
                            alt=""
                            framed
                            className="w-20 h-20 min-[380px]:w-24 min-[380px]:h-24 sm:w-[104px] sm:h-[104px] lg:w-28 lg:h-28"
                          />
                        ) : (
                          <IllustrationImg
                            src={tile.iconSrc || ''}
                            alt=""
                            className="w-20 h-20 min-[380px]:w-24 min-[380px]:h-24 sm:w-[104px] sm:h-[104px] lg:w-28 lg:h-28"
                          />
                        )}
                        {tile.id === 'avisos' && alertsCount > 0 && (
                          <span
                            aria-hidden="true"
                            className="absolute -top-1.5 -right-1.5 min-w-[26px] h-[26px] px-1.5 rounded-full bg-[#C5422D] text-[#FFFDF7] border-2 border-[#4A2E1B] text-xs font-display font-bold flex items-center justify-center"
                          >
                            {alertsCount}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 flex flex-col justify-center items-center gap-0.5 w-full">
                        <p className="font-display font-bold text-sm min-[380px]:text-[15px] sm:text-base text-[#4A2E1B] leading-tight truncate max-w-full">
                          <span className="sm:hidden">{tile.shortTitle}</span>
                          <span className="hidden sm:inline">{tile.title}</span>
                        </p>
                        <p className="text-[11px] sm:text-xs text-[#7B583E] leading-snug line-clamp-2">
                          {tile.subtitle}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}

