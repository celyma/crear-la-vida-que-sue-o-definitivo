import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatMoney, roundMoney } from '../../lib/currency.ts';
import type { ServicePlanInput, ServiceRatesInput } from '../../lib/firestoreService.ts';
import {
  CURRENCIES,
  ILLUSTRATIONS,
  type ArgentinaBenchmarksData,
  type CurrencyCode,
  type ExchangeRatesData,
  type ServicePlanRate,
  type UserSecurity,
  type UserServiceRates,
  type UserSettings,
} from '../../types.ts';
import { IllustrationImg } from '../DoodleChrome.tsx';
import { PWAInstallButton } from '../PWAInstallButton.tsx';

interface ConfiguracionSectionProps {
  settings: UserSettings;
  security: UserSecurity | null;
  serviceRates: UserServiceRates | null;
  servicePlans: ServicePlanRate[];
  ratesData: ExchangeRatesData | null;
  ratesError: string | null;
  ratesLoading: boolean;
  benchmarksData?: ArgentinaBenchmarksData | null;
  biometricSupported?: boolean;
  biometricEnrolled?: boolean;
  busy: boolean;
  isOnline: boolean;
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
  onRefreshRates: () => Promise<void>;
  onConfigurePin: (pin: string) => Promise<void>;
  onDisablePin: () => Promise<void>;
  onEnableBiometric?: () => Promise<{ ok: boolean; error?: string }>;
  onDisableBiometric?: () => void;
  onLockNow: () => void;
  onSignOut: () => Promise<void>;
  onDownloadProjectZip?: () => Promise<void>;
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
  ratesData,
  ratesError,
  ratesLoading,
  benchmarksData,
  biometricSupported = false,
  biometricEnrolled = false,
  busy,
  isOnline,
  onSaveSettings,
  onSaveServiceRates,
  onCreateServicePlan,
  onUpdateServicePlan,
  onRemoveServicePlan,
  onRefreshRates,
  onConfigurePin,
  onDisablePin,
  onEnableBiometric,
  onDisableBiometric,
  onLockNow,
  onSignOut,
  onDownloadProjectZip,
}: ConfiguracionSectionProps) {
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

  // Security & Navigation state
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [pinFeedback, setPinFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [vercelGuideOpen, setVercelGuideOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [mobileTab, setMobileTab] = useState<'prefs' | 'tarifas' | 'rates' | 'security'>('prefs');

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
        msg: 'PIN privado guardado de forma segura con hash en el servidor.',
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
      {/* Header */}
      <div className="shrink-0 flex items-center gap-2">
        <IllustrationImg src={ILLUSTRATIONS.configuracion} alt="" className="w-8 h-8 sm:w-11 sm:h-11" />
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-2xl font-bold text-[#4A2E1B] truncate">
            Ajustes y tarifas
          </h1>
          <p className="hidden sm:block text-xs text-[#7B583E] truncate">
            Tus valores actuales por clase, sesión o plan, moneda y seguridad privada
          </p>
        </div>
      </div>

      {/* Mobile/Tablet Native Segmented Switcher */}
      <div className="lg:hidden shrink-0 grid grid-cols-4 gap-1 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
        {([
          { id: 'prefs', label: 'Moneda' },
          { id: 'tarifas', label: 'Tarifas' },
          { id: 'rates', label: 'Cotiz.' },
          { id: 'security', label: 'Seguridad' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileTab(tab.id)}
            className={`min-h-[36px] py-1 px-1.5 rounded-full text-[11px] sm:text-xs font-display font-bold cursor-pointer transition-colors truncate ${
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
        {/* Left Column: Preferences + Custom Service Rates & Async Plans */}
        <div
          className={`${
            mobileTab === 'prefs' || mobileTab === 'tarifas' ? 'flex' : 'hidden lg:flex'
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

                {/* Last increase date */}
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
        </div>

        {/* Right Column: Exchange Rates + Private Account & Security */}
        <div
          className={`${
            mobileTab === 'rates' || mobileTab === 'security' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-6 flex-col gap-3 min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1`}
        >
          {/* Exchange Rates Card */}
          <div
            className={`${
              mobileTab === 'rates' ? 'block' : 'hidden lg:block'
            } shrink-0 doodle-card p-3 sm:p-4 space-y-2`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm sm:text-base font-bold text-[#4A2E1B]">
                Cotizaciones e inflación Argentina
              </h2>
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
              <div className="space-y-1.5">
                <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-1.5 sm:gap-2">
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-1.5">
                    <p className="text-[10px] text-[#7B583E]">1 USD → ARS</p>
                    <p className="font-numeric font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                      $ {ratesData.rates.ARS.toLocaleString('es-AR')}
                    </p>
                  </div>
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-1.5">
                    <p className="text-[10px] text-[#7B583E]">1 USD → EUR</p>
                    <p className="font-numeric font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                      € {ratesData.rates.EUR.toLocaleString('es-AR')}
                    </p>
                  </div>
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-1.5">
                    <p className="text-[10px] text-[#7B583E]">1 EUR → ARS</p>
                    <p className="font-numeric font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                      ${' '}
                      {(ratesData.rates.ARS / ratesData.rates.EUR).toLocaleString('es-AR', {
                        maximumFractionDigits: 2,
                      })}
                    </p>
                  </div>
                </div>
                <p className="text-[10.5px] sm:text-[11px] text-[#7B583E] truncate">
                  {ratesData.source} · {new Date(ratesData.updatedAt).toLocaleString('es-AR')}
                </p>
                {benchmarksData && (
                  <p className="text-[10.5px] sm:text-[11px] text-[#4A2E1B]">
                    Monotributo Cat. A:{' '}
                    <strong className="font-numeric">
                      $ {benchmarksData.monotributo.scales.A.totalServicesArs.toLocaleString('es-AR')}
                    </strong>{' '}
                    · IPC INDEC:{' '}
                    <strong className="font-numeric">
                      {benchmarksData.inflation.monthlyPct.toLocaleString('es-AR')}%
                    </strong>{' '}
                    ({benchmarksData.inflation.monthlyPeriod}) ·{' '}
                    <strong className="font-numeric">
                      {benchmarksData.inflation.interannualPct.toLocaleString('es-AR')}%
                    </strong>{' '}
                    anual
                  </p>
                )}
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
                <PWAInstallButton compact />
                {security?.pinEnabled && (
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    Bloquear
                  </button>
                )}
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

            <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] sm:text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#4A2E1B] truncate">
                {isOnline ? (
                  <Cloud className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#3C6E29] shrink-0" />
                ) : (
                  <CloudOff className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#B85B14] shrink-0" />
                )}
                <span className="truncate">
                  {isOnline
                    ? 'Sincronizada en tu nube privada'
                    : 'Modo sin conexión — sincronizará al volver internet'}
                </span>
              </span>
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
