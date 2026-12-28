import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Briefcase,
  Cake,
  CalendarDays,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Timer,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';
import {
  getOfflineCacheState,
  prepareOfflineCacheNow,
  refreshOfflineCacheStatus,
  subscribeOfflineCacheState,
  type OfflineCacheState,
} from '../../lib/appSync.ts';
import {
  computeAccumulatedInflationSince,
  getRaiseCadenceRecommendation,
} from '../../lib/claraAdvisor.ts';
import {
  getHolidayCalendarIcon,
  isDayOffCalendarEvent,
  isMyBirthdayCalendarEvent,
  matchSpecialCalendarEvent,
} from '../../lib/agendaHelpers.ts';
import type { AutomationOverview } from '../../lib/automationEngine.ts';
import { formatMoney, roundMoney } from '../../lib/currency.ts';
import type {
  AutomationRuleInput,
  PaymentReminderInput,
  ServicePlanInput,
  ServiceRatesInput,
} from '../../lib/firestoreService.ts';
import type { CalendarEventsOverview } from '../../lib/googleCalendar.ts';
import type { NativeNotificationPermissionState } from '../../lib/nativeNotifications.ts';
import type { AutoLockPolicy } from '../../lib/offlineSecurity.ts';
import { DEFAULT_PAYMENT_REMINDERS } from '../../lib/paymentReminders.ts';
import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  ILLUSTRATIONS,
  type ArgentinaBenchmarksData,
  type AutomationRule,
  type CurrencyCode,
  type ExchangeRatesData,
  type Goal,
  type PaymentReminder,
  type ServicePlanRate,
  type UserSecurity,
  type UserServiceRates,
  type UserSettings,
} from '../../types.ts';
import { AutomationCenter } from '../AutomationCenter.tsx';
import { IllustrationImg, PhotoIllustrationImg } from '../DoodleChrome.tsx';
import { GoogleCalendarConnectButton } from '../GoogleCalendarConnectButton.tsx';
import { PWAInstallButton } from '../PWAInstallButton.tsx';

interface ConfiguracionSectionProps {
  settings: UserSettings;
  security: UserSecurity | null;
  serviceRates: UserServiceRates | null;
  servicePlans: ServicePlanRate[];
  paymentReminders?: PaymentReminder[];
  goals?: Goal[];
  automationRules?: AutomationRule[];
  automationOverview?: AutomationOverview;
  calendarOverview?: CalendarEventsOverview;
  calendarLoading?: boolean;
  calendarError?: string | null;
  onConnectCalendar?: () => void;
  onDisconnectCalendar?: () => void;
  onCreateAutomationRule?: (next: AutomationRuleInput) => Promise<void>;
  onUpdateAutomationRule?: (id: string, next: AutomationRuleInput) => Promise<void>;
  onToggleAutomationRule?: (rule: AutomationRule) => Promise<void>;
  onDeleteAutomationRule?: (id: string) => Promise<void>;
  onExecuteAutomationRule?: (rule: AutomationRule, overrideAmount?: number) => Promise<void>;
  onRunPendingAutomations?: () => Promise<void>;
  ratesData: ExchangeRatesData | null;
  ratesError: string | null;
  ratesLoading: boolean;
  benchmarksData?: ArgentinaBenchmarksData | null;
  biometricSupported?: boolean;
  biometricEnrolled?: boolean;
  busy: boolean;
  isOnline: boolean;
  hasPendingCloudWrites?: boolean;
  cloudSyncing?: boolean;
  lastCloudSyncAt?: string | null;
  onSyncNow?: () => Promise<void>;
  notificationPermission?: NativeNotificationPermissionState;
  notificationsPreferred?: boolean;
  onEnableNativeNotifications?: () => Promise<void>;
  onToggleNotificationsPreferred?: (enabled: boolean) => void;
  onTestNativeNotification?: () => Promise<void>;
  onSaveSettings: (next: {
    defaultCurrency: CurrencyCode;
    displayName: string;
    showConvertedTotals: boolean;
    monthlyBudgetAlertPct: number;
  }) => Promise<void>;
  onSaveServiceRates: (next: ServiceRatesInput) => Promise<void>;
  onCreateServicePlan: (next: ServicePlanInput) => Promise<void>;
  onUpdateServicePlan: (id: string, next: ServicePlanInput) => Promise<void>;
  onRemoveServicePlan: (id: string) => Promise<void>;
  onCreatePaymentReminder?: (next: PaymentReminderInput) => Promise<void>;
  onUpdatePaymentReminder?: (id: string, next: PaymentReminderInput) => Promise<void>;
  onRemovePaymentReminder?: (id: string) => Promise<void>;
  onRefreshRates: () => Promise<void>;
  onConfigurePin: (pin: string) => Promise<void>;
  onDisablePin: () => Promise<void>;
  onEnableBiometric?: () => Promise<{ ok: boolean; error?: string }>;
  onDisableBiometric?: () => void;
  discreetMode?: boolean;
  onToggleDiscreetMode?: () => void;
  autoLockPolicy?: AutoLockPolicy;
  onChangeAutoLockPolicy?: (policy: AutoLockPolicy) => void;
  privacyVeilEnabled?: boolean;
  onTogglePrivacyVeil?: (enabled: boolean) => void;
  discreetNotifications?: boolean;
  onToggleDiscreetNotifications?: (enabled: boolean) => void;
  onLockNow: () => void;
  onSignOut: () => Promise<void>;
  onDownloadProjectZip?: () => Promise<void>;
  onAskClara?: (presetQuestion: string) => void;
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function ConfiguracionSection({
  settings,
  security,
  serviceRates,
  servicePlans,
  paymentReminders = [],
  goals = [],
  automationRules = [],
  automationOverview,
  calendarOverview,
  calendarLoading = false,
  calendarError = null,
  onConnectCalendar,
  onDisconnectCalendar,
  onCreateAutomationRule,
  onUpdateAutomationRule,
  onToggleAutomationRule,
  onDeleteAutomationRule,
  onExecuteAutomationRule,
  onRunPendingAutomations,
  ratesData,
  ratesError,
  ratesLoading,
  benchmarksData,
  biometricSupported = false,
  biometricEnrolled = false,
  busy,
  isOnline,
  hasPendingCloudWrites = false,
  cloudSyncing = false,
  lastCloudSyncAt = null,
  onSyncNow,
  notificationPermission = 'default',
  notificationsPreferred = true,
  onEnableNativeNotifications,
  onToggleNotificationsPreferred,
  onTestNativeNotification,
  onSaveSettings,
  onSaveServiceRates,
  onCreateServicePlan,
  onUpdateServicePlan,
  onRemoveServicePlan,
  onCreatePaymentReminder,
  onUpdatePaymentReminder,
  onRemovePaymentReminder,
  onRefreshRates,
  onConfigurePin,
  onDisablePin,
  onEnableBiometric,
  onDisableBiometric,
  discreetMode = false,
  onToggleDiscreetMode,
  autoLockPolicy = '5m',
  onChangeAutoLockPolicy,
  privacyVeilEnabled = true,
  onTogglePrivacyVeil,
  discreetNotifications = false,
  onToggleDiscreetNotifications,
  onLockNow,
  onSignOut,
  onDownloadProjectZip,
  onAskClara,
}: ConfiguracionSectionProps) {
  const { isIOS, isInstalled } = usePWAInstall();
  const [offlineCacheState, setOfflineCacheState] = useState<OfflineCacheState>(() =>
    getOfflineCacheState()
  );
  const [offlinePrepBusy, setOfflinePrepBusy] = useState(false);

  useEffect(() => {
    const unsub = subscribeOfflineCacheState(setOfflineCacheState);
    void refreshOfflineCacheStatus();
    return unsub;
  }, []);

  const [notifBusy, setNotifBusy] = useState(false);
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState(settings.displayName);
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>(settings.defaultCurrency);
  const [showConvertedTotals, setShowConvertedTotals] = useState(settings.showConvertedTotals);
  const [alertPct, setAlertPct] = useState(settings.monthlyBudgetAlertPct);
  const [prefFeedback, setPrefFeedback] = useState<string | null>(null);

  // Service Hourly Rates state
  const [pilPresAmt, setPilPresAmt] = useState('');
  const [pilPresCur, setPilPresCur] = useState<CurrencyCode>('ARS');
  const [pilOnlAmt, setPilOnlAmt] = useState('');
  const [pilOnlCur, setPilOnlCur] = useState<CurrencyCode>('ARS');
  const [coachAmt, setCoachAmt] = useState('');
  const [coachCur, setCoachCur] = useState<CurrencyCode>('ARS');
  const [ratesUpdatedAt, setRatesUpdatedAt] = useState('');
  const [ratesFeedback, setRatesFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Async Secretaria Virtual Plans form state
  const [planFormOpen, setPlanFormOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planName, setPlanName] = useState('');
  const [planHours, setPlanHours] = useState('');
  const [planAmount, setPlanAmount] = useState('');
  const [planCurrency, setPlanCurrency] = useState<CurrencyCode>('ARS');
  const [planUpdatedAt, setPlanUpdatedAt] = useState('');
  const [planNotes, setPlanNotes] = useState('');
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);

  // Payment Reminders form state
  const [remFormOpen, setRemFormOpen] = useState(false);
  const [editingRemId, setEditingRemId] = useState<string | null>(null);
  const [editingRemIsDefault, setEditingRemIsDefault] = useState(false);
  const [remName, setRemName] = useState('');
  const [remCategory, setRemCategory] = useState<string>('Hogar y servicios');
  const [remDueDay, setRemDueDay] = useState('28');
  const [remAdvanceDays, setRemAdvanceDays] = useState('5');
  const [remExpectedAmount, setRemExpectedAmount] = useState('');
  const [remCurrency, setRemCurrency] = useState<CurrencyCode>('ARS');
  const [remRequiresInvoiceCheck, setRemRequiresInvoiceCheck] = useState(false);
  const [remEnabled, setRemEnabled] = useState(true);
  const [remNotes, setRemNotes] = useState('');
  const [remFeedback, setRemFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmDeleteRemId, setConfirmDeleteRemId] = useState<string | null>(null);

  // Security & Navigation state
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [pinFeedback, setPinFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [vercelGuideOpen, setVercelGuideOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [mobileTab, setMobileTab] = useState<
    'prefs' | 'auto' | 'pagos' | 'tarifas' | 'rates' | 'security'
  >('prefs');

  useEffect(() => {
    setDisplayName(settings.displayName);
    setDefaultCurrency(settings.defaultCurrency);
    setShowConvertedTotals(settings.showConvertedTotals);
    setAlertPct(settings.monthlyBudgetAlertPct);
  }, [settings]);

  useEffect(() => {
    if (!serviceRates) return;
    setPilPresAmt(
      serviceRates.pilatesPresencialAmount > 0 ? String(serviceRates.pilatesPresencialAmount) : ''
    );
    setPilPresCur(serviceRates.pilatesPresencialCurrency || 'ARS');
    setPilOnlAmt(serviceRates.pilatesOnlineAmount > 0 ? String(serviceRates.pilatesOnlineAmount) : '');
    setPilOnlCur(serviceRates.pilatesOnlineCurrency || 'ARS');
    setCoachAmt(
      serviceRates.coachingOnlineAmount > 0 ? String(serviceRates.coachingOnlineAmount) : ''
    );
    setCoachCur(serviceRates.coachingOnlineCurrency || 'ARS');
    setRatesUpdatedAt(serviceRates.ratesUpdatedAt || '');
  }, [serviceRates]);

  const handlePrefsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrefFeedback(null);
    try {
      await onSaveSettings({
        defaultCurrency,
        displayName: displayName.trim() || 'Cely',
        showConvertedTotals,
        monthlyBudgetAlertPct: alertPct,
      });
      setPrefFeedback('Preferencias guardadas correctamente en tu cuenta.');
    } catch (err) {
      setPrefFeedback(err instanceof Error ? err.message : 'No se pudieron guardar las preferencias.');
    }
  };

  const handleServiceRatesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRatesFeedback(null);
    const parseVal = (raw: string) => {
      const cleaned = raw.replace(/\s+/g, '').replace(',', '.');
      const n = Number(cleaned);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };

    try {
      const hasAnyAmount = parseVal(pilPresAmt) > 0 || parseVal(pilOnlAmt) > 0 || parseVal(coachAmt) > 0;
      const finalDate = ratesUpdatedAt || (hasAnyAmount ? getTodayIso() : '');
      await onSaveServiceRates({
        pilatesPresencialAmount: parseVal(pilPresAmt),
        pilatesPresencialCurrency: pilPresCur,
        pilatesOnlineAmount: parseVal(pilOnlAmt),
        pilatesOnlineCurrency: pilOnlCur,
        coachingOnlineAmount: parseVal(coachAmt),
        coachingOnlineCurrency: coachCur,
        ratesUpdatedAt: finalDate,
      });
      if (!ratesUpdatedAt && finalDate) {
        setRatesUpdatedAt(finalDate);
      }
      setRatesFeedback({
        ok: true,
        msg: 'Valores guardados. Clara ya puede evaluarlos con la inflación.',
      });
    } catch (err) {
      setRatesFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'No se pudieron guardar tus tarifas.',
      });
    }
  };

  const openNewPlanForm = () => {
    setEditingPlanId(null);
    setPlanName('');
    setPlanHours('');
    setPlanAmount('');
    setPlanCurrency(defaultCurrency);
    setPlanUpdatedAt(getTodayIso());
    setPlanNotes('');
    setPlanFormOpen(true);
    setRatesFeedback(null);
  };

  const openEditPlanForm = (plan: ServicePlanRate) => {
    setEditingPlanId(plan.id);
    setPlanName(plan.name);
    setPlanHours(plan.hoursPerMonth > 0 ? String(plan.hoursPerMonth) : '');
    setPlanAmount(String(plan.amount));
    setPlanCurrency(plan.currency);
    setPlanUpdatedAt(plan.rateUpdatedAt || '');
    setPlanNotes(plan.notes || '');
    setPlanFormOpen(true);
    setRatesFeedback(null);
  };

  const handlePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRatesFeedback(null);
    const cleanAmount = Number(planAmount.replace(',', '.'));
    const cleanHours = Number((planHours || '0').replace(',', '.'));
    if (!planName.trim() || !Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      setRatesFeedback({
        ok: false,
        msg: 'Completá el nombre del plan y un valor mayor a 0.',
      });
      return;
    }

    const payload: ServicePlanInput = {
      serviceType: 'secretaria_async',
      name: planName.trim(),
      hoursPerMonth: Number.isFinite(cleanHours) && cleanHours >= 0 ? cleanHours : 0,
      amount: cleanAmount,
      currency: planCurrency,
      rateUpdatedAt: planUpdatedAt || getTodayIso(),
      notes: planNotes.trim(),
    };

    try {
      if (editingPlanId) {
        await onUpdateServicePlan(editingPlanId, payload);
        setRatesFeedback({ ok: true, msg: `Plan "${payload.name}" actualizado.` });
      } else {
        await onCreateServicePlan(payload);
        setRatesFeedback({ ok: true, msg: `Plan "${payload.name}" guardado.` });
      }
      setPlanFormOpen(false);
      setEditingPlanId(null);
    } catch (err) {
      setRatesFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'No se pudo guardar el plan.',
      });
    }
  };

  const displayedReminders =
    paymentReminders.length > 0
      ? paymentReminders.map((r) => ({ ...r, isDefault: false }))
      : DEFAULT_PAYMENT_REMINDERS.map((r) => ({ ...r, isDefault: true }));

  const openNewReminderForm = () => {
    setEditingRemId(null);
    setEditingRemIsDefault(false);
    setRemName('');
    setRemCategory('Hogar y servicios');
    setRemDueDay('28');
    setRemAdvanceDays('5');
    setRemExpectedAmount('');
    setRemCurrency(defaultCurrency);
    setRemRequiresInvoiceCheck(false);
    setRemEnabled(true);
    setRemNotes('');
    setRemFormOpen(true);
    setRemFeedback(null);
  };

  const openEditReminderForm = (
    rem: Omit<PaymentReminder, 'ownerId'> & { isDefault: boolean }
  ) => {
    setEditingRemId(rem.id);
    setEditingRemIsDefault(rem.isDefault);
    setRemName(rem.name);
    setRemCategory(rem.category || 'Otros gastos');
    setRemDueDay(String(rem.dueDay));
    setRemAdvanceDays(String(rem.advanceDays));
    setRemExpectedAmount(rem.expectedAmount > 0 ? String(rem.expectedAmount) : '');
    setRemCurrency(rem.currency);
    setRemRequiresInvoiceCheck(rem.requiresInvoiceCheck);
    setRemEnabled(rem.enabled);
    setRemNotes(rem.notes || '');
    setRemFormOpen(true);
    setRemFeedback(null);
  };

  const handleReminderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreatePaymentReminder || !onUpdatePaymentReminder) return;
    setRemFeedback(null);

    const parsedDueDay = Math.min(31, Math.max(1, Math.round(Number(remDueDay) || 28)));
    const parsedAdvance = Math.min(20, Math.max(1, Math.round(Number(remAdvanceDays) || 5)));
    const parsedExpected = Number((remExpectedAmount || '0').replace(',', '.'));
    if (!remName.trim()) {
      setRemFeedback({ ok: false, msg: 'Escribí el nombre del pago (ej: Wi-Fi, Luz, Papá).' });
      return;
    }

    const payload: PaymentReminderInput = {
      name: remName.trim(),
      category: remCategory || 'Otros gastos',
      dueDay: parsedDueDay,
      advanceDays: parsedAdvance,
      requiresInvoiceCheck: remRequiresInvoiceCheck,
      expectedAmount: Number.isFinite(parsedExpected) && parsedExpected > 0 ? parsedExpected : 0,
      currency: remCurrency,
      enabled: remEnabled,
      notes: remNotes.trim(),
    };

    try {
      if (editingRemId && !editingRemIsDefault) {
        await onUpdatePaymentReminder(editingRemId, payload);
        setRemFeedback({ ok: true, msg: `Recordatorio "${payload.name}" actualizado.` });
      } else if (paymentReminders.length === 0) {
        // First customization from default reminders: preserve all defaults + apply edit/addition
        for (const def of DEFAULT_PAYMENT_REMINDERS) {
          if (editingRemIsDefault && def.id === editingRemId) {
            await onCreatePaymentReminder(payload);
          } else {
            await onCreatePaymentReminder({
              name: def.name,
              category: def.category,
              dueDay: def.dueDay,
              advanceDays: def.advanceDays,
              requiresInvoiceCheck: def.requiresInvoiceCheck,
              expectedAmount: def.expectedAmount,
              currency: def.currency,
              enabled: def.enabled,
              notes: def.notes,
            });
          }
        }
        if (!editingRemIsDefault) {
          await onCreatePaymentReminder(payload);
        }
        setRemFeedback({
          ok: true,
          msg: editingRemIsDefault
            ? `Recordatorio "${payload.name}" personalizado y guardado.`
            : `Recordatorio "${payload.name}" agregado.`,
        });
      } else {
        await onCreatePaymentReminder(payload);
        setRemFeedback({ ok: true, msg: `Recordatorio "${payload.name}" agregado.` });
      }
      setRemFormOpen(false);
      setEditingRemId(null);
      setEditingRemIsDefault(false);
    } catch (err) {
      setRemFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'No se pudo guardar el recordatorio.',
      });
    }
  };

  const handleToggleReminderEnabled = async (
    rem: Omit<PaymentReminder, 'ownerId'> & { isDefault: boolean }
  ) => {
    if (!onCreatePaymentReminder || !onUpdatePaymentReminder) return;
    setRemFeedback(null);
    const nextEnabled = !rem.enabled;
    try {
      if (rem.isDefault && paymentReminders.length === 0) {
        for (const def of DEFAULT_PAYMENT_REMINDERS) {
          await onCreatePaymentReminder({
            name: def.name,
            category: def.category,
            dueDay: def.dueDay,
            advanceDays: def.advanceDays,
            requiresInvoiceCheck: def.requiresInvoiceCheck,
            expectedAmount: def.expectedAmount,
            currency: def.currency,
            enabled: def.id === rem.id ? nextEnabled : def.enabled,
            notes: def.notes,
          });
        }
      } else {
        await onUpdatePaymentReminder(rem.id, {
          name: rem.name,
          category: rem.category,
          dueDay: rem.dueDay,
          advanceDays: rem.advanceDays,
          requiresInvoiceCheck: rem.requiresInvoiceCheck,
          expectedAmount: rem.expectedAmount,
          currency: rem.currency,
          enabled: nextEnabled,
          notes: rem.notes,
        });
      }
    } catch (err) {
      setRemFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'No se pudo actualizar el recordatorio.',
      });
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinFeedback(null);
    if (!/^\d{4,8}$/.test(pin1)) {
      setPinFeedback({ ok: false, msg: 'El PIN debe tener entre 4 y 8 dígitos numéricos.' });
      return;
    }
    if (pin1 !== pin2) {
      setPinFeedback({ ok: false, msg: 'Los dos campos del PIN no coinciden.' });
      return;
    }
    try {
      await onConfigurePin(pin1);
      setPin1('');
      setPin2('');
      setPinFeedback({
        ok: true,
        msg:
          biometricSupported && !biometricEnrolled
            ? 'PIN guardado. Ahora podés activar tu Huella / Face ID abajo para entrar aún más rápido.'
            : 'PIN privado guardado de forma segura con hash en el servidor.',
      });
    } catch (err) {
      setPinFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'No se pudo configurar el PIN.',
      });
    }
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-2 overflow-hidden">
      {/* Header (title on md+; mobile uses unified top app bar) */}
      <div className="hidden md:flex shrink-0 items-center gap-2">
        <IllustrationImg src={ILLUSTRATIONS.configuracion} alt="" className="w-16 h-16 lg:w-20 lg:h-20" />
        <div className="min-w-0">
          <h1 className="font-display text-xl lg:text-2xl font-bold text-[#4A2E1B] truncate">
            Ajustes y tarifas
          </h1>
          <p className="text-xs text-[#7B583E] truncate">
            Tus valores actuales por clase, sesión o plan, moneda y seguridad privada
          </p>
        </div>
      </div>

      {/* Mobile/Tablet Native Segmented Switcher (3x2 on very small phones, 6-col pill on >=640px) */}
      <div className="lg:hidden shrink-0 grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 rounded-2xl sm:rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
        {([
          { id: 'prefs', label: 'Moneda' },
          { id: 'auto', label: 'Automat.' },
          { id: 'pagos', label: 'Agenda' },
          { id: 'tarifas', label: 'Tarifas' },
          { id: 'rates', label: 'Cotiz.' },
          { id: 'security', label: 'Seguridad' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileTab(tab.id)}
            className={`min-h-[36px] min-[360px]:min-h-[38px] py-1 px-1 min-[360px]:px-1.5 rounded-xl sm:rounded-full text-[10px] min-[360px]:text-[11px] sm:text-xs font-display font-bold cursor-pointer transition-colors truncate whitespace-nowrap ${
              mobileTab === tab.id
                ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
                : 'text-[#7B583E] border-2 border-transparent'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch overflow-y-auto overscroll-contain lg:overflow-hidden pr-0.5">
        {/* Left Column: Preferences + Custom Service Rates & Async Plans + AutomationCenter */}
        <div
          className={`${
            mobileTab === 'prefs' || mobileTab === 'tarifas' || mobileTab === 'auto'
              ? 'flex'
              : 'hidden lg:flex'
          } lg:col-span-6 flex-col gap-3 min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1`}
        >
          {/* Preferences Form */}
          <form
            onSubmit={(e) => void handlePrefsSubmit(e)}
            className={`${
              mobileTab === 'prefs' ? 'flex' : 'hidden lg:flex'
            } doodle-card p-3 sm:p-4 space-y-2.5 flex-col shrink-0`}
          >
            <h2 className="font-display text-sm sm:text-base font-bold text-[#4A2E1B]">
              Moneda y preferencias
            </h2>

            {prefFeedback && (
              <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#E8F2DF] px-2.5 py-1 text-[11px] sm:text-xs font-bold">
                {prefFeedback}
              </div>
            )}

            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2">
              <div className="space-y-0.5">
                <label className="block text-[11px] font-bold text-[#7B583E]" htmlFor="cfg-name">
                  Nombre visible
                </label>
                <input
                  id="cfg-name"
                  type="text"
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1.5 text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-0.5">
                <label className="block text-[11px] font-bold text-[#7B583E]" htmlFor="cfg-currency">
                  Moneda principal
                </label>
                <select
                  id="cfg-currency"
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value as CurrencyCode)}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2 py-1.5 text-xs sm:text-sm font-semibold"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-0.5">
              <label className="block text-[11px] font-bold text-[#7B583E]" htmlFor="cfg-alert">
                Alerta temprana de presupuesto ({alertPct}%)
              </label>
              <input
                id="cfg-alert"
                type="range"
                min={50}
                max={100}
                step={5}
                value={alertPct}
                onChange={(e) => setAlertPct(Number(e.target.value))}
                className="w-full accent-[#F58E3C]"
              />
            </div>

            <label className="flex items-start gap-2 rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] p-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showConvertedTotals}
                onChange={(e) => setShowConvertedTotals(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#F58E3C] shrink-0"
              />
              <span className="text-[11px] text-[#4A2E1B] leading-snug">
                <strong>Referencia consolidada en {defaultCurrency}:</strong> añade línea convertida
                en Inicio manteniendo tus monedas originales separadas.
              </span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-1.5 text-xs sm:text-sm font-display font-bold cursor-pointer disabled:opacity-50 w-fit"
            >
              {busy ? 'Guardando...' : 'Guardar preferencias'}
            </button>
          </form>

          {/* Service Hourly Rates + Async Secretaria Plans Card */}
          <section
            aria-labelledby="cfg-tarifas-heading"
            className={`${
              mobileTab === 'tarifas' ? 'flex' : 'hidden lg:flex'
            } doodle-card p-3 sm:p-4 space-y-3 flex-col shrink-0`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Briefcase className="w-4 h-4 text-[#B85B14] shrink-0" />
                <h2
                  id="cfg-tarifas-heading"
                  className="font-display text-sm sm:text-base font-bold text-[#4A2E1B] truncate"
                >
                  Mis tarifas y planes actuales
                </h2>
              </div>
              <span className="text-[10px] font-bold text-[#7B583E] shrink-0">
                Lo lee Clara
              </span>
            </div>

            {ratesFeedback && (
              <div
                className={`rounded-2xl border-2 border-[#4A2E1B] px-2.5 py-1.5 text-[11px] sm:text-xs font-bold ${
                  ratesFeedback.ok ? 'bg-[#E8F2DF]' : 'bg-[#FAD3CB]'
                }`}
              >
                {ratesFeedback.msg}
              </div>
            )}

            {/* Hourly / Session Rates Form */}
            <form onSubmit={(e) => void handleServiceRatesSubmit(e)} className="space-y-2">
              <div className="space-y-1.5">
                {/* 1. Pilates presencial en estudio */}
                <div className="rounded-2xl border border-[#4A2E1B]/20 bg-[#FBF5E6] p-2 space-y-1">
                  <label
                    htmlFor="rate-pilates-presencial"
                    className="block text-[11px] font-bold text-[#4A2E1B]"
                  >
                    Valor hora Pilates presencial en estudio
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="rate-pilates-presencial"
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      placeholder="Ej: 15000"
                      value={pilPresAmt}
                      onChange={(e) => setPilPresAmt(e.target.value)}
                      className="flex-1 min-w-0 rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1 text-xs sm:text-sm font-numeric"
                    />
                    <select
                      aria-label="Moneda Pilates presencial"
                      value={pilPresCur}
                      onChange={(e) => setPilPresCur(e.target.value as CurrencyCode)}
                      className="w-[74px] shrink-0 rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-1.5 py-1 text-xs font-bold"
                    >
                      <option value="ARS">ARS</option>
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                    </select>
                  </div>
                </div>

                {/* 2. Pilates online */}
                <div className="rounded-2xl border border-[#4A2E1B]/20 bg-[#FBF5E6] p-2 space-y-1">
                  <label
                    htmlFor="rate-pilates-online"
                    className="block text-[11px] font-bold text-[#4A2E1B]"
                  >
                    Valor hora clases online de Pilates
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="rate-pilates-online"
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      placeholder="Ej: 18000"
                      value={pilOnlAmt}
                      onChange={(e) => setPilOnlAmt(e.target.value)}
                      className="flex-1 min-w-0 rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1 text-xs sm:text-sm font-numeric"
                    />
                    <select
                      aria-label="Moneda Pilates online"
                      value={pilOnlCur}
                      onChange={(e) => setPilOnlCur(e.target.value as CurrencyCode)}
                      className="w-[74px] shrink-0 rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-1.5 py-1 text-xs font-bold"
                    >
                      <option value="ARS">ARS</option>
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                    </select>
                  </div>
                </div>

                {/* 3. Coaching online */}
                <div className="rounded-2xl border border-[#4A2E1B]/20 bg-[#FBF5E6] p-2 space-y-1">
                  <label
                    htmlFor="rate-coaching-online"
                    className="block text-[11px] font-bold text-[#4A2E1B]"
                  >
                    Valor sesión online de Coaching
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="rate-coaching-online"
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      placeholder="Ej: 28000"
                      value={coachAmt}
                      onChange={(e) => setCoachAmt(e.target.value)}
                      className="flex-1 min-w-0 rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1 text-xs sm:text-sm font-numeric"
                    />
                    <select
                      aria-label="Moneda Coaching online"
                      value={coachCur}
                      onChange={(e) => setCoachCur(e.target.value as CurrencyCode)}
                      className="w-[74px] shrink-0 rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-1.5 py-1 text-xs font-bold"
                    >
                      <option value="ARS">ARS</option>
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                    </select>
                  </div>
                </div>

                {/* Last increase date + IPC suggestion */}
                {(() => {
                  const ipcInfo = computeAccumulatedInflationSince(ratesUpdatedAt, benchmarksData);
                  const hasAnyArsRate =
                    (pilPresCur === 'ARS' && Number(pilPresAmt) > 0) ||
                    (pilOnlCur === 'ARS' && Number(pilOnlAmt) > 0) ||
                    (coachCur === 'ARS' && Number(coachAmt) > 0);
                  const suggestRounded = (raw: string, factor: number) => {
                    const n = Number(raw.replace(',', '.'));
                    if (!Number.isFinite(n) || n <= 0) return raw;
                    return String(Math.ceil((n * factor) / 100) * 100);
                  };

                  return (
                    <>
                      {(() => {
                        const cadence = getRaiseCadenceRecommendation(
                          benchmarksData?.inflation?.monthlyPct ?? 2.2,
                          benchmarksData?.inflation?.interannualPct
                        );
                        return (
                          <div className="rounded-2xl border border-[#4A2E1B]/20 bg-[#E8F2DF]/70 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5">
                            <p className="text-[10.5px] text-[#4A2E1B] leading-snug">
                              <strong>Frecuencia sugerida en pesos:</strong> ajustar{' '}
                              <strong>{cadence.everyMonthsLabel}</strong> ({cadence.cadenceLabel})
                              según IPC INDEC actual (
                              {(benchmarksData?.inflation?.monthlyPct ?? 2.2).toLocaleString('es-AR')}
                              % mensual). {cadence.fxNote}
                            </p>
                            {onAskClara && !(ipcInfo && ipcInfo.monthsElapsed > 0 && ipcInfo.pctAccumulated > 0) && (
                              <button
                                type="button"
                                onClick={() =>
                                  onAskClara(
                                    'Revisá mi valor hora de Pilates presencial, Pilates online y cada uno de mis planes asincrónicos de secretaria virtual: decime si están bien o si tengo que aumentar y cada cuánto me conviene aumentar según la inflación de Argentina.'
                                  )
                                }
                                className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-0.5 text-[10.5px] font-display font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>Consultar a Clara</span>
                              </button>
                            )}
                          </div>
                        );
                      })()}

                      {ipcInfo && ipcInfo.monthsElapsed > 0 && ipcInfo.pctAccumulated > 0 && (
                        <div className="rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FFF3CF] px-2.5 py-2 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4A2E1B]">
                              <TrendingUp className="w-3.5 h-3.5 text-[#B85B14]" />
                              IPC INDEC acumulado ({ipcInfo.monthsElapsed}{' '}
                              {ipcInfo.monthsElapsed === 1 ? 'mes' : 'meses'}): +
                              {ipcInfo.pctAccumulated}%
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {hasAnyArsRate && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (pilPresCur === 'ARS' && Number(pilPresAmt) > 0) {
                                      setPilPresAmt((v) => suggestRounded(v, ipcInfo.factor));
                                    }
                                    if (pilOnlCur === 'ARS' && Number(pilOnlAmt) > 0) {
                                      setPilOnlAmt((v) => suggestRounded(v, ipcInfo.factor));
                                    }
                                    if (coachCur === 'ARS' && Number(coachAmt) > 0) {
                                      setCoachAmt((v) => suggestRounded(v, ipcInfo.factor));
                                    }
                                    setRatesUpdatedAt(getTodayIso());
                                    setRatesFeedback({
                                      ok: true,
                                      msg: `Valores en ARS ajustados +${ipcInfo.pctAccumulated}% por IPC. Revisalos y tocá "Guardar tarifas".`,
                                    });
                                  }}
                                  className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[10.5px] font-display font-bold cursor-pointer"
                                >
                                  Aplicar ajuste IPC
                                </button>
                              )}
                              {onAskClara && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onAskClara(
                                      'Revisá mi valor hora de Pilates presencial, Pilates online y cada uno de mis planes asincrónicos de secretaria virtual: decime si están bien o si tengo que aumentar y cada cuánto me conviene aumentar según la inflación de Argentina.'
                                    )
                                  }
                                  className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-0.5 text-[10.5px] font-display font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>Consultar a Clara</span>
                                </button>
                              )}
                            </div>
                          </div>
                          {hasAnyArsRate && (
                            <p className="text-[10.5px] font-numeric text-[#7B583E]">
                              Sugerido hoy:{' '}
                              {[
                                pilPresCur === 'ARS' && Number(pilPresAmt) > 0
                                  ? `Presencial ${formatMoney(Number(suggestRounded(pilPresAmt, ipcInfo.factor)), 'ARS')}`
                                  : null,
                                pilOnlCur === 'ARS' && Number(pilOnlAmt) > 0
                                  ? `Online ${formatMoney(Number(suggestRounded(pilOnlAmt, ipcInfo.factor)), 'ARS')}`
                                  : null,
                                coachCur === 'ARS' && Number(coachAmt) > 0
                                  ? `Coaching ${formatMoney(Number(suggestRounded(coachAmt, ipcInfo.factor)), 'ARS')}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 items-end pt-0.5">
                        <div className="space-y-0.5">
                          <label
                            htmlFor="rate-updated-at"
                            className="block text-[10.5px] font-bold text-[#7B583E]"
                          >
                            Fecha de último aumento (para IPC)
                          </label>
                          <input
                            id="rate-updated-at"
                            type="date"
                            value={ratesUpdatedAt}
                            onChange={(e) => setRatesUpdatedAt(e.target.value)}
                            className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 text-xs font-numeric"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={busy}
                          className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-1.5 text-xs sm:text-sm font-display font-bold cursor-pointer disabled:opacity-50 w-full min-[420px]:w-fit"
                        >
                          {busy ? 'Guardando...' : 'Guardar tarifas'}
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>
            </form>

            {/* 4. Async Plans for Secretaria Virtual */}
            <div className="pt-2.5 border-t-2 border-dashed border-[#4A2E1B]/20 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-display text-xs sm:text-sm font-bold text-[#4A2E1B]">
                    Planes asincrónicos de Secretaria virtual
                  </h3>
                  <p className="text-[10.5px] text-[#7B583E]">
                    Agregá tus abonos o paquetes de horas para que Clara evalúe si quedaron bajos.
                  </p>
                </div>
                {!planFormOpen && (
                  <button
                    type="button"
                    onClick={openNewPlanForm}
                    className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar plan
                  </button>
                )}
              </div>

              {planFormOpen && (
                <form
                  onSubmit={(e) => void handlePlanSubmit(e)}
                  className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] p-2.5 space-y-2"
                >
                  <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-1.5">
                    <div className="space-y-0.5">
                      <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="plan-name">
                        Nombre del plan
                      </label>
                      <input
                        id="plan-name"
                        type="text"
                        maxLength={80}
                        required
                        placeholder="Ej: Plan 10 hs asincrónico"
                        value={planName}
                        onChange={(e) => setPlanName(e.target.value)}
                        className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1 text-xs"
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="plan-hours">
                        Horas incluidas/mes (opcional)
                      </label>
                      <input
                        id="plan-hours"
                        type="number"
                        min={0}
                        max={744}
                        step="any"
                        inputMode="decimal"
                        placeholder="Ej: 10 (0 = valor hora)"
                        value={planHours}
                        onChange={(e) => setPlanHours(e.target.value)}
                        className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1 text-xs font-numeric"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-1.5">
                    <div className="space-y-0.5">
                      <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="plan-amount">
                        Valor actual
                      </label>
                      <input
                        id="plan-amount"
                        type="number"
                        min={1}
                        step="any"
                        inputMode="decimal"
                        required
                        placeholder="Ej: 140000"
                        value={planAmount}
                        onChange={(e) => setPlanAmount(e.target.value)}
                        className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1 text-xs font-numeric"
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="plan-cur">
                        Moneda
                      </label>
                      <select
                        id="plan-cur"
                        value={planCurrency}
                        onChange={(e) => setPlanCurrency(e.target.value as CurrencyCode)}
                        className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1 text-xs font-bold"
                      >
                        <option value="ARS">ARS</option>
                        <option value="USD">USD</option>
                        <option value="EUR">EUR</option>
                      </select>
                    </div>
                    <div className="space-y-0.5">
                      <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="plan-date">
                        Último aumento
                      </label>
                      <input
                        id="plan-date"
                        type="date"
                        value={planUpdatedAt}
                        onChange={(e) => setPlanUpdatedAt(e.target.value)}
                        className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1 text-xs font-numeric"
                      />
                    </div>
                  </div>

                  <div className="space-y-0.5">
                    <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="plan-notes">
                      Qué incluye (opcional)
                    </label>
                    <input
                      id="plan-notes"
                      type="text"
                      maxLength={200}
                      placeholder="Ej: Agenda, mails y facturación asincrónica"
                      value={planNotes}
                      onChange={(e) => setPlanNotes(e.target.value)}
                      className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1 text-xs"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPlanFormOpen(false);
                        setEditingPlanId(null);
                      }}
                      className="doodle-pill-btn bg-[#FFFDF7] px-3 py-1 text-[11px] font-display font-bold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3.5 py-1 text-[11px] font-display font-bold cursor-pointer disabled:opacity-50"
                    >
                      {editingPlanId ? 'Guardar cambios' : 'Guardar plan'}
                    </button>
                  </div>
                </form>
              )}

              {servicePlans.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#4A2E1B]/25 bg-[#FBF5E6]/70 px-3 py-2 text-[11px] text-[#7B583E]">
                  Todavía no cargaste planes asincrónicos de secretaria virtual.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {servicePlans.map((plan) => {
                    const hourlyEq =
                      plan.hoursPerMonth > 0
                        ? roundMoney(plan.amount / plan.hoursPerMonth)
                        : null;
                    const planIpc =
                      plan.currency === 'ARS' && plan.rateUpdatedAt
                        ? computeAccumulatedInflationSince(plan.rateUpdatedAt, benchmarksData)
                        : null;
                    const suggestedPlanAmount =
                      planIpc && planIpc.monthsElapsed > 0 && planIpc.pctAccumulated > 0
                        ? Math.ceil((plan.amount * planIpc.factor) / 500) * 500
                        : null;
                    return (
                      <li
                        key={plan.id}
                        className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-display font-bold text-xs text-[#4A2E1B] truncate">
                            {plan.name}
                          </p>
                          <p className="text-[11px] font-numeric font-bold text-[#4A2E1B]">
                            {formatMoney(plan.amount, plan.currency)}
                            {plan.hoursPerMonth > 0 && (
                              <span className="font-normal text-[#7B583E]">
                                {' '}
                                · {plan.hoursPerMonth}h/mes ({formatMoney(hourlyEq || 0, plan.currency)}/h)
                              </span>
                            )}
                          </p>
                          {(plan.rateUpdatedAt || plan.notes) && (
                            <p className="text-[10px] text-[#7B583E] truncate">
                              {plan.rateUpdatedAt ? `Act.: ${plan.rateUpdatedAt}` : ''}
                              {plan.rateUpdatedAt && plan.notes ? ' · ' : ''}
                              {plan.notes}
                            </p>
                          )}
                          {suggestedPlanAmount && suggestedPlanAmount > plan.amount && planIpc && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span className="text-[10px] font-numeric font-bold text-[#B85B14]">
                                IPC +{planIpc.pctAccumulated}% → {formatMoney(suggestedPlanAmount, 'ARS')}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  openEditPlanForm({
                                    ...plan,
                                    amount: suggestedPlanAmount,
                                    rateUpdatedAt: getTodayIso(),
                                  });
                                }}
                                className="px-2 py-0.5 rounded-full border border-[#4A2E1B]/35 bg-[#FFF3CF] hover:bg-[#FCE79C] text-[10px] font-display font-bold text-[#4A2E1B] cursor-pointer"
                              >
                                Ajustar
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {confirmDeletePlanId === plan.id ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  await onRemoveServicePlan(plan.id);
                                  setConfirmDeletePlanId(null);
                                }}
                                className="doodle-pill-btn bg-[#FAD3CB] px-2 py-0.5 text-[10.5px] font-bold cursor-pointer"
                              >
                                Borrar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePlanId(null)}
                                className="doodle-pill-btn bg-[#FFFDF7] px-2 py-0.5 text-[10.5px] font-bold cursor-pointer"
                              >
                                No
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                aria-label={`Editar ${plan.name}`}
                                onClick={() => openEditPlanForm(plan)}
                                className="w-8 h-8 rounded-full border border-[#4A2E1B]/25 bg-[#FFFDF7] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[#4A2E1B]" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Eliminar ${plan.name}`}
                                onClick={() => setConfirmDeletePlanId(plan.id)}
                                className="w-8 h-8 rounded-full border border-[#4A2E1B]/25 bg-[#FFFDF7] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5 text-[#B43C2E]" />
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          {/* 6-Pillar Financial & Business Automation Center */}
          {automationOverview &&
            onCreateAutomationRule &&
            onUpdateAutomationRule &&
            onToggleAutomationRule &&
            onDeleteAutomationRule &&
            onExecuteAutomationRule &&
            onRunPendingAutomations && (
              <section
                aria-label="Centro de automatizaciones de Clara"
                className={`${
                  mobileTab === 'auto' ? 'flex' : 'hidden lg:flex'
                } doodle-card p-3 sm:p-4 flex-col shrink-0`}
              >
                <AutomationCenter
                  compactHeader
                  overview={automationOverview}
                  rules={automationRules}
                  goals={goals}
                  defaultCurrency={defaultCurrency}
                  busy={busy}
                  onCreateRule={onCreateAutomationRule}
                  onUpdateRule={onUpdateAutomationRule}
                  onToggleRule={onToggleAutomationRule}
                  onDeleteRule={onDeleteAutomationRule}
                  onExecuteRule={onExecuteAutomationRule}
                  onRunPendingRules={onRunPendingAutomations}
                  onAskClara={onAskClara}
                />
              </section>
            )}
        </div>

        {/* Right Column: Google Calendar + Payment Reminders + Exchange Rates + Private Account & Security */}
        <div
          className={`${
            mobileTab === 'pagos' || mobileTab === 'rates' || mobileTab === 'security'
              ? 'flex'
              : 'hidden lg:flex'
          } lg:col-span-6 flex-col gap-3 min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1`}
        >
          {/* Google Calendar Sync & 7-day Anticipation Card */}
          <section
            aria-labelledby="cfg-calendar-heading"
            className={`${
              mobileTab === 'pagos' ? 'flex' : 'hidden lg:flex'
            } doodle-card p-3 sm:p-4 space-y-2.5 flex-col shrink-0`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <CalendarDays className="w-4 h-4 text-[#3C6E29] shrink-0" />
                <div className="min-w-0">
                  <h2
                    id="cfg-calendar-heading"
                    className="font-display text-sm sm:text-base font-bold text-[#4A2E1B] truncate"
                  >
                    Google Calendar · Anticipación 7 días
                  </h2>
                  <p className="text-[10.5px] text-[#7B583E]">
                    Clara revisa cumpleaños y eventos una semana antes y te pregunta si querés comprar algo.
                  </p>
                </div>
              </div>

              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-display font-bold shrink-0 ${
                  calendarOverview?.connectedInSession
                    ? 'border-[#4A2E1B]/30 bg-[#E8F2DF] text-[#3C6E29]'
                    : 'border-[#4A2E1B]/25 bg-[#FBF5E6] text-[#7B583E]'
                }`}
              >
                {calendarOverview?.connectedInSession ? 'Conectado' : 'Sin conectar'}
              </span>
            </div>

            {calendarError && (
              <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-2.5 py-1.5 text-[11px] sm:text-xs font-bold">
                {calendarError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              {onConnectCalendar && (
                <GoogleCalendarConnectButton
                  loading={calendarLoading}
                  label={
                    calendarOverview?.connectedInSession
                      ? 'Actualizar Google Calendar'
                      : 'Conectar Google Calendar'
                  }
                  onClick={onConnectCalendar}
                />
              )}

              {calendarOverview?.connectedInSession && onDisconnectCalendar && (
                <button
                  type="button"
                  onClick={onDisconnectCalendar}
                  className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FAD3CB] px-3 py-1.5 text-[11px] font-display font-bold cursor-pointer"
                >
                  Desconectar
                </button>
              )}
            </div>

            {calendarOverview?.syncedAt && (
              <p className="text-[10.5px] text-[#7B583E]">
                Última lectura: {new Date(calendarOverview.syncedAt).toLocaleString('es-AR')}
              </p>
            )}

            {calendarOverview && calendarOverview.upcomingEvents.length > 0 ? (
              <ul className="space-y-1.5">
                {calendarOverview.upcomingEvents.slice(0, 6).map((ev) => (
                  <li
                    key={ev.id}
                    className={`rounded-2xl border-2 px-2.5 py-2 flex items-start justify-between gap-2 ${
                      ev.inAnticipationWindow
                        ? 'border-[#4A2E1B]/35 bg-[#FFF3CF]'
                        : 'border-[#4A2E1B]/15 bg-[#FBF5E6]'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      {(() => {
                        const specialMatch = matchSpecialCalendarEvent(ev);
                        if (isMyBirthdayCalendarEvent(ev)) {
                          return (
                            <PhotoIllustrationImg
                              src={ILLUSTRATIONS.agendaMiCumpleanos}
                              alt="Mi cumpleaños"
                              framed
                              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl shrink-0"
                            />
                          );
                        }
                        if (specialMatch) {
                          return (
                            <PhotoIllustrationImg
                              src={specialMatch.icon}
                              alt={specialMatch.label}
                              framed
                              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl shrink-0"
                            />
                          );
                        }
                        if (isDayOffCalendarEvent(ev)) {
                          return (
                            <PhotoIllustrationImg
                              src={ILLUSTRATIONS.agendaNoTrabajo}
                              alt="No trabajo"
                              framed
                              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl shrink-0"
                            />
                          );
                        }
                        if (ev.kind === 'holiday') {
                          return (
                            <PhotoIllustrationImg
                              src={getHolidayCalendarIcon(ev)}
                              alt="Feriado"
                              framed
                              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl shrink-0"
                            />
                          );
                        }
                        if (ev.kind === 'birthday') {
                          return <Cake className="w-4 h-4 text-[#B85B14] shrink-0" />;
                        }
                        return <CalendarDays className="w-4 h-4 text-[#3C6E29] shrink-0" />;
                      })()}
                      <div className="min-w-0">
                        <p className="font-display font-bold text-xs text-[#4A2E1B] truncate">
                          {ev.title}
                        </p>
                        <p className="text-[10.5px] text-[#7B583E]">
                          {ev.dateLabelEs}
                          {ev.startTimeLabel ? ` · ${ev.startTimeLabel}` : ''} ·{' '}
                          {ev.daysUntil === 0
                            ? 'Hoy'
                            : ev.daysUntil === 1
                            ? 'Mañana'
                            : `En ${ev.daysUntil} días`}
                        </p>
                      </div>
                    </div>
                    {ev.inAnticipationWindow && (
                      <span className="rounded-full border border-[#4A2E1B]/30 bg-[#FFFDF7] px-2 py-0.5 text-[10px] font-bold text-[#B85B14] shrink-0">
                        Aviso activo
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-[#4A2E1B]/25 bg-[#FBF5E6]/70 px-3 py-2 text-[11px] text-[#7B583E]">
                {calendarOverview?.connectedInSession
                  ? 'No tenés cumpleaños ni eventos próximos en los siguientes 35 días.'
                  : 'Tocá Conectar Google Calendar para leer tus cumpleaños y próximos eventos.'}
              </p>
            )}
          </section>

          {/* Payment & Monotributo Reminders Card */}
          <section
            aria-labelledby="cfg-reminders-heading"
            className={`${
              mobileTab === 'pagos' ? 'flex' : 'hidden lg:flex'
            } doodle-card p-3 sm:p-4 space-y-2.5 flex-col shrink-0`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <BellRing className="w-4 h-4 text-[#B85B14] shrink-0" />
                <div className="min-w-0">
                  <h2
                    id="cfg-reminders-heading"
                    className="font-display text-sm sm:text-base font-bold text-[#4A2E1B] truncate"
                  >
                    Recordatorios de pagos de Clara
                  </h2>
                  <p className="text-[10.5px] text-[#7B583E]">
                    Clara te avisa con anticipación y controla si ya cargaste factura del Monotributo.
                  </p>
                </div>
              </div>
              {onCreatePaymentReminder && !remFormOpen && (
                <button
                  type="button"
                  onClick={openNewReminderForm}
                  className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar pago
                </button>
              )}
            </div>

            {remFeedback && (
              <div
                className={`rounded-2xl border-2 border-[#4A2E1B] px-2.5 py-1.5 text-[11px] sm:text-xs font-bold ${
                  remFeedback.ok ? 'bg-[#E8F2DF]' : 'bg-[#FAD3CB]'
                }`}
              >
                {remFeedback.msg}
              </div>
            )}

            {remFormOpen && (
              <form
                onSubmit={(e) => void handleReminderSubmit(e)}
                className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] p-2.5 space-y-2"
              >
                <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-1.5">
                  <div className="space-y-0.5">
                    <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="rem-name">
                      Nombre del pago
                    </label>
                    <input
                      id="rem-name"
                      type="text"
                      maxLength={80}
                      required
                      placeholder="Ej: Wi-Fi, Monotributo, Plata a papá"
                      value={remName}
                      onChange={(e) => setRemName(e.target.value)}
                      className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1 text-xs"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="rem-cat">
                      Categoría de gasto
                    </label>
                    <select
                      id="rem-cat"
                      value={remCategory}
                      onChange={(e) => setRemCategory(e.target.value)}
                      className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1 text-xs font-semibold"
                    >
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <div className="space-y-0.5">
                    <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="rem-day">
                      Día de venc.
                    </label>
                    <input
                      id="rem-day"
                      type="number"
                      min={1}
                      max={31}
                      required
                      value={remDueDay}
                      onChange={(e) => setRemDueDay(e.target.value)}
                      className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1 text-xs font-numeric"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="rem-adv">
                      Avisar antes
                    </label>
                    <input
                      id="rem-adv"
                      type="number"
                      min={1}
                      max={20}
                      required
                      value={remAdvanceDays}
                      onChange={(e) => setRemAdvanceDays(e.target.value)}
                      className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1 text-xs font-numeric"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="rem-amt">
                      Monto est.
                    </label>
                    <input
                      id="rem-amt"
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      placeholder="Opcional"
                      value={remExpectedAmount}
                      onChange={(e) => setRemExpectedAmount(e.target.value)}
                      className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1 text-xs font-numeric"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="rem-cur">
                      Moneda
                    </label>
                    <select
                      id="rem-cur"
                      value={remCurrency}
                      onChange={(e) => setRemCurrency(e.target.value as CurrencyCode)}
                      className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1 text-xs font-bold"
                    >
                      <option value="ARS">ARS</option>
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-[11px] font-semibold text-[#4A2E1B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={remRequiresInvoiceCheck}
                    onChange={(e) => setRemRequiresInvoiceCheck(e.target.checked)}
                    className="w-4 h-4 accent-[#F58E3C] shrink-0"
                  />
                  <span>Chequear si ya cargué factura este mes (ideal para Monotributo)</span>
                </label>

                <div className="space-y-0.5">
                  <label className="block text-[10.5px] font-bold text-[#7B583E]" htmlFor="rem-notes">
                    Nota (opcional)
                  </label>
                  <input
                    id="rem-notes"
                    type="text"
                    maxLength={200}
                    placeholder="Ej: Pago a fin de mes o por débito"
                    value={remNotes}
                    onChange={(e) => setRemNotes(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1 text-xs"
                  />
                </div>

                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRemFormOpen(false);
                      setEditingRemId(null);
                      setEditingRemIsDefault(false);
                    }}
                    className="doodle-pill-btn bg-[#FFFDF7] px-3 py-1 text-[11px] font-display font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3.5 py-1 text-[11px] font-display font-bold cursor-pointer disabled:opacity-50"
                  >
                    {editingRemId ? 'Guardar cambios' : 'Guardar aviso'}
                  </button>
                </div>
              </form>
            )}

            <ul className="space-y-1.5">
              {displayedReminders.map((rem) => (
                <li
                  key={rem.id}
                  className={`rounded-2xl border-2 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 ${
                    rem.enabled
                      ? 'border-[#4A2E1B]/20 bg-[#FBF5E6]'
                      : 'border-[#4A2E1B]/12 bg-[#FFFDF7] opacity-65'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-display font-bold text-xs text-[#4A2E1B] truncate">
                        {rem.name}
                      </p>
                      <span className="text-[10px] font-bold text-[#7B583E]">
                        Día {rem.dueDay} · avisa {rem.advanceDays}d antes
                      </span>
                    </div>
                    <p className="text-[10.5px] text-[#7B583E] truncate">
                      {rem.expectedAmount > 0
                        ? `Ref. ${formatMoney(rem.expectedAmount, rem.currency)} · `
                        : ''}
                      {rem.requiresInvoiceCheck
                        ? 'Chequea facturas emitidas del mes'
                        : rem.notes || rem.category}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {confirmDeleteRemId === rem.id && !rem.isDefault && onRemovePaymentReminder ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            await onRemovePaymentReminder(rem.id);
                            setConfirmDeleteRemId(null);
                          }}
                          className="doodle-pill-btn bg-[#FAD3CB] px-2 py-0.5 text-[10.5px] font-bold cursor-pointer"
                        >
                          Borrar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRemId(null)}
                          className="doodle-pill-btn bg-[#FFFDF7] px-2 py-0.5 text-[10.5px] font-bold cursor-pointer"
                        >
                          No
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleReminderEnabled(rem)}
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-display font-bold cursor-pointer ${
                            rem.enabled
                              ? 'border-[#4A2E1B]/30 bg-[#E8F2DF] text-[#3C6E29]'
                              : 'border-[#4A2E1B]/25 bg-[#FFFDF7] text-[#7B583E]'
                          }`}
                        >
                          {rem.enabled ? 'Activo' : 'Pausado'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Editar ${rem.name}`}
                          onClick={() => openEditReminderForm(rem)}
                          className="w-8 h-8 rounded-full border border-[#4A2E1B]/25 bg-[#FFFDF7] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#4A2E1B]" />
                        </button>
                        {!rem.isDefault && onRemovePaymentReminder && (
                          <button
                            type="button"
                            aria-label={`Eliminar ${rem.name}`}
                            onClick={() => setConfirmDeleteRemId(rem.id)}
                            className="w-8 h-8 rounded-full border border-[#4A2E1B]/25 bg-[#FFFDF7] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-[#B43C2E]" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Exchange Rates Card */}
          <div
            className={`${
              mobileTab === 'rates' ? 'block' : 'hidden lg:block'
            } shrink-0 doodle-card p-3 sm:p-4 space-y-2.5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-sm sm:text-base font-bold text-[#4A2E1B]">
                  Cotizaciones e inflación Argentina
                </h2>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-display font-bold ${
                    isOnline
                      ? 'border-[#4A2E1B]/25 bg-[#E8F2DF] text-[#3C6E29]'
                      : 'border-[#4A2E1B]/25 bg-[#FCE79C] text-[#7B583E]'
                  }`}
                >
                  {isOnline ? 'Wi-Fi al día' : 'Caché sin conexión'}
                </span>
              </div>
              <button
                type="button"
                disabled={ratesLoading}
                onClick={() => void onRefreshRates()}
                className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[11px] sm:text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ratesLoading ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
            </div>

            {ratesError && (
              <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-3 py-1.5 text-xs font-semibold">
                {ratesError}
              </div>
            )}

            {ratesData ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-1.5">
                    <p className="text-[10px] text-[#7B583E]">Dólar Oficial</p>
                    <p className="font-numeric font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                      $ {ratesData.rates.ARS.toLocaleString('es-AR')}
                    </p>
                    {ratesData.oficialCompra ? (
                      <p className="text-[9.5px] text-[#7B583E] truncate">
                        Compra $ {ratesData.oficialCompra.toLocaleString('es-AR')}
                      </p>
                    ) : null}
                  </div>
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-1.5">
                    <p className="text-[10px] text-[#7B583E]">Euro</p>
                    <p className="font-numeric font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                      ${' '}
                      {(ratesData.eurVenta || ratesData.rates.ARS / ratesData.rates.EUR).toLocaleString(
                        'es-AR',
                        {
                          maximumFractionDigits: 2,
                        }
                      )}
                    </p>
                    <p className="text-[9.5px] text-[#7B583E] truncate">
                      1 USD → € {ratesData.rates.EUR.toLocaleString('es-AR')}
                    </p>
                  </div>
                  {ratesData.mepVenta ? (
                    <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-1.5">
                      <p className="text-[10px] text-[#7B583E]">Dólar MEP</p>
                      <p className="font-numeric font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                        $ {ratesData.mepVenta.toLocaleString('es-AR')}
                      </p>
                    </div>
                  ) : null}
                  {ratesData.blueVenta ? (
                    <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-1.5">
                      <p className="text-[10px] text-[#7B583E]">Dólar Blue</p>
                      <p className="font-numeric font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                        $ {ratesData.blueVenta.toLocaleString('es-AR')}
                      </p>
                    </div>
                  ) : null}
                </div>

                {benchmarksData && (
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/15 bg-[#FFFDF7] px-2.5 py-2 space-y-1 text-[10.5px] sm:text-[11px] text-[#4A2E1B]">
                    <p>
                      Monotributo Cat. A ({benchmarksData.monotributo.vigencia}):{' '}
                      <strong className="font-numeric">
                        $ {benchmarksData.monotributo.scales.A.totalServicesArs.toLocaleString('es-AR')}/mes
                      </strong>{' '}
                      · tope anual{' '}
                      <strong className="font-numeric">
                        $ {benchmarksData.monotributo.scales.A.annualCapArs.toLocaleString('es-AR')}
                      </strong>
                    </p>
                    <p>
                      IPC INDEC:{' '}
                      <strong className="font-numeric">
                        {benchmarksData.inflation.monthlyPct.toLocaleString('es-AR')}%
                      </strong>{' '}
                      ({benchmarksData.inflation.monthlyPeriod}) ·{' '}
                      <strong className="font-numeric">
                        {benchmarksData.inflation.interannualPct.toLocaleString('es-AR')}%
                      </strong>{' '}
                      anual · Canasta adulto:{' '}
                      <strong className="font-numeric">
                        $ {benchmarksData.costOfLiving.cbtAdultArs.toLocaleString('es-AR')}
                      </strong>
                    </p>
                    {benchmarksData.retirement && (
                      <p>
                        Jubilación mínima ANSES ({benchmarksData.retirement.periodLabel}):{' '}
                        <strong className="font-numeric">
                          $ {benchmarksData.retirement.totalMinPensionArs.toLocaleString('es-AR')}
                        </strong>{' '}
                        (con bono) · Mujeres {benchmarksData.retirement.femaleAge} años /{' '}
                        {benchmarksData.retirement.requiredYears} de aportes · PUAM{' '}
                        <strong className="font-numeric">
                          $ {(
                            benchmarksData.retirement.puamArs ??
                            Math.round(
                              benchmarksData.retirement.minPensionArs * 0.8 +
                                benchmarksData.retirement.bonusArs
                            )
                          ).toLocaleString('es-AR')}
                        </strong>
                      </p>
                    )}
                    {benchmarksData.liveSourcesUsed?.length > 0 && (
                      <p className="text-[10px] text-[#7B583E] truncate">
                        Fuentes vivas: {benchmarksData.liveSourcesUsed.join(' · ')}
                      </p>
                    )}
                  </div>
                )}

                <p className="text-[10.5px] sm:text-[11px] text-[#7B583E] truncate">
                  {ratesData.source} · {new Date(ratesData.updatedAt).toLocaleString('es-AR')}
                </p>
              </div>
            ) : (
              !ratesError && (
                <p className="text-xs text-[#7B583E]">Consultando cotizaciones vigentes...</p>
              )
            )}
          </div>

          {/* Private Account & Security Section */}
          <section
            aria-labelledby="cfg-security-heading"
            className={`${
              mobileTab === 'security' ? 'flex' : 'hidden lg:flex'
            } doodle-card p-3 sm:p-4 space-y-2.5 flex-col shrink-0`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5 text-[#3C6E29] shrink-0" />
                <h2
                  id="cfg-security-heading"
                  className="font-display text-sm sm:text-base font-bold text-[#4A2E1B] truncate"
                >
                  Seguridad privada
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <PWAInstallButton compact showAlwaysInSettings />
                <button
                  type="button"
                  onClick={onLockNow}
                  className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  Bloquear
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FAD3CB] px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  Salir
                </button>
              </div>
            </div>

            {/* Estado real de la copia offline en este dispositivo */}
            <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FFFDF7] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                {offlineCacheState === 'ready' ? (
                  <Cloud className="w-4 h-4 text-[#3C6E29] shrink-0" />
                ) : (
                  <CloudOff className="w-4 h-4 text-[#B85B14] shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="font-display font-bold text-[#4A2E1B]">
                    {offlineCacheState === 'ready'
                      ? 'Lista offline (con todas sus imágenes)'
                      : offlineCacheState === 'preparing' || offlinePrepBusy
                      ? 'Guardando app e imágenes...'
                      : offlineCacheState === 'dev-preview'
                      ? 'Vista previa de prueba'
                      : 'Copia offline pendiente'}
                  </p>
                  <p className="text-[10px] text-[#7B583E] leading-snug">
                    {offlineCacheState === 'ready'
                      ? 'Abrila desde su ícono en el inicio — usá «Bloquear» (no «Salir») para entrar offline.'
                      : offlineCacheState === 'dev-preview'
                      ? 'En esta vista previa no se guarda caché offline; instalala desde la app publicada.'
                      : offlineCacheState === 'unsupported'
                      ? 'Este navegador bloquea el guardado offline. Abrila desde Safari o Chrome normal.'
                      : 'Tocá el botón con internet para guardar la app y sus imágenes en este celular.'}
                  </p>
                </div>
              </div>
              {offlineCacheState !== 'dev-preview' && offlineCacheState !== 'unsupported' && (
                <button
                  type="button"
                  disabled={!isOnline || offlinePrepBusy || offlineCacheState === 'preparing'}
                  onClick={() => {
                    setOfflinePrepBusy(true);
                    void prepareOfflineCacheNow().finally(() => setOfflinePrepBusy(false));
                  }}
                  className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-55 shrink-0"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {offlinePrepBusy || offlineCacheState === 'preparing'
                      ? 'Guardando...'
                      : offlineCacheState === 'ready'
                      ? 'Actualizar copia'
                      : 'Preparar offline'}
                  </span>
                </button>
              )}
            </div>

            {/* Privacidad en pantalla y bloqueo automático */}
            <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-2 space-y-2 text-[11px] sm:text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  {discreetMode ? (
                    <EyeOff className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#B85B14] shrink-0" />
                  ) : (
                    <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#3C6E29] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="font-display font-bold text-[#4A2E1B]">Modo discreto en pantalla</p>
                    <p className="text-[10px] text-[#7B583E]">
                      Oculta todos los montos con ••••• mientras usás la app en público
                    </p>
                  </div>
                </div>
                {onToggleDiscreetMode && (
                  <button
                    type="button"
                    onClick={onToggleDiscreetMode}
                    aria-pressed={discreetMode}
                    className={`doodle-pill-btn px-3 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                      discreetMode
                        ? 'bg-[#FCE79C] text-[#4A2E1B]'
                        : 'bg-[#FFFDF7] hover:bg-[#FCE79C] text-[#4A2E1B]'
                    }`}
                  >
                    {discreetMode ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    <span>{discreetMode ? 'Mostrar montos' : 'Ocultar montos'}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-[#4A2E1B]/10">
                <div className="space-y-0.5">
                  <label
                    htmlFor="cfg-autolock"
                    className="flex items-center gap-1 text-[10.5px] font-bold text-[#7B583E]"
                  >
                    <Timer className="w-3 h-3" />
                    <span>Auto-bloqueo por inactividad</span>
                  </label>
                  <select
                    id="cfg-autolock"
                    value={autoLockPolicy}
                    onChange={(e) => onChangeAutoLockPolicy?.(e.target.value as AutoLockPolicy)}
                    className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1 text-[11px] sm:text-xs font-semibold text-[#4A2E1B]"
                  >
                    <option value="immediate">Inmediato (15 seg o al salir)</option>
                    <option value="2m">A los 2 minutos</option>
                    <option value="5m">A los 5 minutos</option>
                    <option value="15m">A los 15 minutos</option>
                    <option value="manual">Solo bloqueo manual</option>
                  </select>
                </div>

                <div className="flex flex-col justify-center gap-1.5">
                  {onTogglePrivacyVeil && (
                    <label className="flex items-center gap-2 cursor-pointer text-[11px] text-[#4A2E1B]">
                      <input
                        type="checkbox"
                        checked={privacyVeilEnabled}
                        onChange={(e) => onTogglePrivacyVeil(e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#F58E3C] shrink-0"
                      />
                      <span>Cortina privada al cambiar de app o pestaña</span>
                    </label>
                  )}
                  {onToggleDiscreetNotifications && (
                    <label className="flex items-center gap-2 cursor-pointer text-[11px] text-[#4A2E1B]">
                      <input
                        type="checkbox"
                        checked={discreetNotifications}
                        onChange={(e) => onToggleDiscreetNotifications(e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#F58E3C] shrink-0"
                      />
                      <span>Notificaciones discretas en pantalla bloqueada</span>
                    </label>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-2 space-y-1.5 text-[11px] sm:text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#4A2E1B] min-w-0">
                  {isOnline ? (
                    <Cloud className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#3C6E29] shrink-0" />
                  ) : (
                    <CloudOff className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#B85B14] shrink-0" />
                  )}
                  <span className="truncate">
                    {!isOnline
                      ? hasPendingCloudWrites
                        ? 'Sin conexión · Cambios guardados localmente (se subirán al reconectar)'
                        : 'Sin conexión · Copia local lista para consultar y registrar'
                      : cloudSyncing
                      ? 'Sincronizando datos y versión entre tus dispositivos...'
                      : hasPendingCloudWrites
                      ? 'Subiendo cambios locales a tu nube privada...'
                      : 'Sincronizada en tiempo real entre todos tus dispositivos'}
                  </span>
                </span>

                {isOnline && onSyncNow && (
                  <button
                    type="button"
                    disabled={cloudSyncing}
                    onClick={() => void onSyncNow()}
                    className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[10.5px] sm:text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${cloudSyncing ? 'animate-spin' : ''}`} />
                    <span>{cloudSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}</span>
                  </button>
                )}
              </div>

              <p className="text-[10.5px] text-[#7B583E]">
                Todo lo que registrás sin internet se guarda de inmediato en este dispositivo y se sube automáticamente cuando vuelva tu conexión.
                {lastCloudSyncAt
                  ? ` Última sincronización: ${new Date(lastCloudSyncAt).toLocaleTimeString('es-AR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })} hs.`
                  : ''}
              </p>
            </div>

            <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-2 space-y-1.5 text-[11px] sm:text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#4A2E1B]">
                  {notificationPermission === 'granted' && notificationsPreferred ? (
                    <Bell className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#3C6E29] shrink-0" />
                  ) : (
                    <BellOff className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#7B583E] shrink-0" />
                  )}
                  <span>
                    {notificationPermission === 'unsupported'
                      ? 'Avisos fuera de la app no disponibles en este navegador'
                      : notificationPermission === 'denied'
                      ? 'Avisos del dispositivo bloqueados en los ajustes del navegador'
                      : notificationPermission === 'granted' && notificationsPreferred
                      ? 'Notificaciones nativas activas en este dispositivo'
                      : notificationPermission === 'granted'
                      ? 'Notificaciones nativas pausadas en este dispositivo'
                      : 'Activá notificaciones nativas para avisos de vencimientos fuera de la app'}
                  </span>
                </span>

                <div className="flex flex-wrap items-center gap-1.5">
                  {notificationPermission === 'default' && onEnableNativeNotifications && (
                    <button
                      type="button"
                      disabled={notifBusy}
                      onClick={async () => {
                        setNotifBusy(true);
                        setNotifFeedback(null);
                        try {
                          await onEnableNativeNotifications();
                          setNotifFeedback('Listo: notificaciones activadas en este dispositivo.');
                        } finally {
                          setNotifBusy(false);
                        }
                      }}
                      className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 text-[10.5px] sm:text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <BellRing className="w-3 h-3" />
                      <span>{notifBusy ? 'Activando...' : 'Activar notificaciones'}</span>
                    </button>
                  )}

                  {notificationPermission === 'granted' && onTestNativeNotification && (
                    <button
                      type="button"
                      disabled={notifBusy}
                      onClick={async () => {
                        setNotifBusy(true);
                        setNotifFeedback(null);
                        try {
                          await onTestNativeNotification();
                          setNotifFeedback('Enviamos un aviso de prueba al dispositivo.');
                        } finally {
                          setNotifBusy(false);
                        }
                      }}
                      className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[10.5px] sm:text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Bell className="w-3 h-3" />
                      <span>Probar aviso</span>
                    </button>
                  )}

                  {notificationPermission === 'granted' && onToggleNotificationsPreferred && (
                    <button
                      type="button"
                      onClick={() => onToggleNotificationsPreferred(!notificationsPreferred)}
                      className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FAD3CB] px-2.5 py-1 text-[10.5px] sm:text-[11px] font-display font-bold cursor-pointer"
                    >
                      {notificationsPreferred ? 'Pausar' : 'Reanudar'}
                    </button>
                  )}
                </div>
              </div>

              {isIOS && !isInstalled && (
                <p className="text-[10.5px] text-[#7B583E]">
                  En iPhone/iPad: instalá la app desde Safari → Compartir → Agregar a inicio para
                  recibir notificaciones fuera de la app.
                </p>
              )}

              {notifFeedback && (
                <p className="text-[10.5px] font-bold text-[#3C6E29]">{notifFeedback}</p>
              )}
            </div>

            <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-1.5 pt-1 border-t border-[#4A2E1B]/15">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-display font-bold text-xs sm:text-sm text-[#4A2E1B]">
                  <KeyRound className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  {security?.pinEnabled ? 'Cambiar PIN privado' : 'Configurar PIN privado'}
                </span>
                <span className="text-[10.5px] sm:text-[11px] font-semibold text-[#7B583E]">
                  {security?.pinEnabled ? 'Activo' : 'Sin PIN'}
                </span>
              </div>

              {pinFeedback && (
                <div
                  className={`rounded-2xl border-2 border-[#4A2E1B] px-2.5 py-1 text-[11px] sm:text-xs font-bold ${
                    pinFeedback.ok ? 'bg-[#E8F2DF]' : 'bg-[#FAD3CB]'
                  }`}
                >
                  {pinFeedback.msg}
                </div>
              )}

              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 gap-1.5 sm:gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  data-lpignore="true"
                  maxLength={8}
                  value={pin1}
                  onChange={(e) => setPin1(e.target.value.replace(/\D/g, ''))}
                  placeholder="Nuevo PIN"
                  aria-label="Nuevo PIN"
                  className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1.5 text-xs sm:text-sm font-numeric"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  data-lpignore="true"
                  maxLength={8}
                  value={pin2}
                  onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))}
                  placeholder="Confirmar PIN"
                  aria-label="Confirmar PIN"
                  className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1.5 text-xs sm:text-sm font-numeric"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="min-[380px]:col-span-2 sm:col-span-1 doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-1.5 text-xs font-display font-bold cursor-pointer disabled:opacity-50"
                >
                  {security?.pinEnabled ? 'Actualizar PIN' : 'Activar PIN'}
                </button>
              </div>

              {security?.pinEnabled && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onDisablePin()}
                    className="text-[11px] sm:text-xs font-bold underline text-[#7B583E] hover:text-[#4A2E1B] cursor-pointer disabled:opacity-50"
                  >
                    Desactivar PIN
                  </button>
                </div>
              )}
            </form>

            {/* Biometric Unlock (Huella / Face ID) */}
            <div className="pt-1.5 border-t border-[#4A2E1B]/15 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Fingerprint className="w-4 h-4 text-[#3C6E29] shrink-0" />
                <div className="min-w-0">
                  <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                    Huella / Face ID en este dispositivo
                  </p>
                  <p className="text-[10px] text-[#7B583E] truncate">
                    {biometricEnrolled
                      ? 'Activa · Acceso personal exclusivo'
                      : biometricSupported
                      ? 'Disponible para desbloqueo rápido'
                      : 'Usá tu navegador nativo o dominio Vercel'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {biometricEnrolled && onDisableBiometric ? (
                  <button
                    type="button"
                    disabled={bioBusy}
                    onClick={() => {
                      onDisableBiometric();
                      setPinFeedback({ ok: true, msg: 'Huella eliminada de este dispositivo.' });
                    }}
                    className="doodle-pill-btn bg-[#FAD3CB]/70 px-3 py-1 text-[11px] font-display font-bold cursor-pointer"
                  >
                    Desactivar huella
                  </button>
                ) : (
                  onEnableBiometric && (
                    <button
                      type="button"
                      disabled={bioBusy}
                      onClick={async () => {
                        setBioBusy(true);
                        setPinFeedback(null);
                        try {
                          const res = await onEnableBiometric();
                          setPinFeedback({
                            ok: res.ok,
                            msg: res.ok
                              ? 'Huella / Face ID activada en este dispositivo.'
                              : res.error || 'No se pudo activar la huella.',
                          });
                        } finally {
                          setBioBusy(false);
                        }
                      }}
                      className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1 text-[11px] font-display font-bold cursor-pointer disabled:opacity-50"
                    >
                      {bioBusy ? 'Activando...' : 'Activar huella'}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Vercel Association & Download ZIP */}
            <div className="pt-1.5 border-t border-[#4A2E1B]/15 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[11px] sm:text-xs font-bold text-[#4A2E1B]">
                  Asociar y publicar en Vercel
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setVercelGuideOpen((v) => !v)}
                    className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    {vercelGuideOpen ? 'Ocultar pasos' : 'Pasos Vercel'}
                  </button>
                  {onDownloadProjectZip && (
                    <button
                      type="button"
                      disabled={exportBusy}
                      onClick={async () => {
                        setExportBusy(true);
                        setPinFeedback(null);
                        try {
                          await onDownloadProjectZip();
                        } catch (err) {
                          setPinFeedback({
                            ok: false,
                            msg: err instanceof Error ? err.message : 'No se pudo descargar el ZIP.',
                          });
                        } finally {
                          setExportBusy(false);
                        }
                      }}
                      className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#A5C48D]/45 px-3 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {exportBusy ? 'Preparando...' : 'Bajar ZIP'}
                    </button>
                  )}
                </div>
              </div>

              {vercelGuideOpen && (
                <div className="rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FBF5E6] p-2.5 text-[11px] text-[#4A2E1B] space-y-1 leading-snug">
                  <p>
                    1. Bajá el ZIP o subí este proyecto a GitHub e importalo en{' '}
                    <strong>vercel.com</strong> (Vite + carpeta <code className="font-numeric">/api</code> ya listos).
                  </p>
                  <p>
                    2. En Vercel → <strong>Settings → Environment Variables</strong>, agregá{' '}
                    <code className="font-numeric">OWNER_PIN</code> y{' '}
                    <code className="font-numeric">SESSION_SECRET</code>.
                  </p>
                  <p>
                    3. En <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>,
                    sumá tu dominio <code className="font-numeric">tu-app.vercel.app</code> para entrar con Gmail y Huella.
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
