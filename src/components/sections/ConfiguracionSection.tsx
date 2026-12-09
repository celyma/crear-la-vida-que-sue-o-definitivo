import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  CURRENCIES,
  ILLUSTRATIONS,
  type ArgentinaBenchmarksData,
  type CurrencyCode,
  type ExchangeRatesData,
  type UserSecurity,
  type UserSettings,
} from '../../types.ts';
import { IllustrationImg } from '../DoodleChrome.tsx';
import { PWAInstallButton } from '../PWAInstallButton.tsx';

interface ConfiguracionSectionProps {
  settings: UserSettings;
  security: UserSecurity | null;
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
  onRefreshRates: () => Promise<void>;
  onConfigurePin: (pin: string) => Promise<void>;
  onDisablePin: () => Promise<void>;
  onEnableBiometric?: () => Promise<{ ok: boolean; error?: string }>;
  onDisableBiometric?: () => void;
  onLockNow: () => void;
  onSignOut: () => Promise<void>;
  onDownloadProjectZip?: () => Promise<void>;
}

export function ConfiguracionSection({
  settings,
  security,
  ratesData,
  ratesError,
  ratesLoading,
  benchmarksData,
  biometricSupported = false,
  biometricEnrolled = false,
  busy,
  isOnline,
  onSaveSettings,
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

  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [pinFeedback, setPinFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [vercelGuideOpen, setVercelGuideOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [mobileTab, setMobileTab] = useState<'prefs' | 'rates' | 'security'>('prefs');

  useEffect(() => {
    setDisplayName(settings.displayName);
    setDefaultCurrency(settings.defaultCurrency);
    setShowConvertedTotals(settings.showConvertedTotals);
    setAlertPct(settings.monthlyBudgetAlertPct);
  }, [settings]);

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
        <IllustrationImg src={ILLUSTRATIONS.configuracion} alt="" className="w-9 h-9 sm:w-12 sm:h-12" />
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-2xl font-bold text-[#4A2E1B] truncate">
            Configuración
          </h1>
          <p className="hidden sm:block text-xs text-[#7B583E] truncate">
            Preferencias de moneda, cotizaciones oficiales y seguridad privada
          </p>
        </div>
      </div>

      {/* Mobile/Tablet Native Segmented Switcher */}
      <div className="lg:hidden shrink-0 grid grid-cols-3 gap-1 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
        {([
          { id: 'prefs', label: 'Moneda' },
          { id: 'rates', label: 'Cotizaciones' },
          { id: 'security', label: 'Seguridad' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileTab(tab.id)}
            className={`py-1 px-2 rounded-full text-xs font-display font-bold cursor-pointer transition-colors ${
              mobileTab === tab.id
                ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
                : 'text-[#7B583E] border-2 border-transparent'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch overflow-hidden">
        {/* Left: Personal & Currency Preferences */}
        <form
          onSubmit={(e) => void handlePrefsSubmit(e)}
          className={`${
            mobileTab === 'prefs' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-5 doodle-card p-2.5 sm:p-4 space-y-2 flex-col justify-between min-h-0 overflow-y-auto overscroll-contain lg:overflow-hidden`}
        >
          <div className="space-y-2">
            <h2 className="font-display text-sm sm:text-lg font-bold text-[#4A2E1B]">
              Moneda y preferencias
            </h2>

            {prefFeedback && (
              <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#E8F2DF] px-2.5 py-1 text-[11px] sm:text-xs font-bold">
                {prefFeedback}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
              <div className="space-y-0.5 sm:space-y-1">
                <label className="block text-[11px] sm:text-xs font-bold text-[#7B583E]" htmlFor="cfg-name">
                  Nombre visible
                </label>
                <input
                  id="cfg-name"
                  type="text"
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 sm:py-1.5 text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-0.5 sm:space-y-1">
                <label className="block text-[11px] sm:text-xs font-bold text-[#7B583E]" htmlFor="cfg-currency">
                  Moneda principal
                </label>
                <select
                  id="cfg-currency"
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value as CurrencyCode)}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2 py-1 sm:py-1.5 text-xs sm:text-sm font-semibold"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-0.5 sm:space-y-1">
              <label className="block text-[11px] sm:text-xs font-bold text-[#7B583E]" htmlFor="cfg-alert">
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

            <label className="flex items-start gap-2 rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] p-1.5 sm:p-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showConvertedTotals}
                onChange={(e) => setShowConvertedTotals(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#F58E3C]"
              />
              <span className="text-[10.5px] sm:text-xs text-[#4A2E1B] leading-snug">
                <strong>Referencia consolidada en {defaultCurrency}:</strong> añade línea convertida
                en Inicio manteniendo siempre tus importes originales separados.
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 sm:px-5 py-1.5 text-xs sm:text-sm font-display font-bold cursor-pointer disabled:opacity-50 w-fit"
          >
            {busy ? 'Guardando...' : 'Guardar preferencias'}
          </button>
        </form>

        {/* Right Column: Exchange Rates + Private Account & Security */}
        <div
          className={`${
            mobileTab === 'rates' || mobileTab === 'security' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-7 flex-col gap-3 min-h-0 overflow-hidden`}
        >
          {/* Exchange Rates Card */}
          <div
            className={`${
              mobileTab === 'rates' ? 'block' : 'hidden lg:block'
            } shrink-0 doodle-card p-2.5 sm:p-3.5 space-y-2`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm sm:text-lg font-bold text-[#4A2E1B]">
                Cotizaciones oficiales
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
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2 py-1.5">
                    <p className="text-[9.5px] sm:text-[10px] text-[#7B583E]">1 USD → ARS</p>
                    <p className="font-numeric font-bold text-[11px] sm:text-sm text-[#4A2E1B] truncate">
                      $ {ratesData.rates.ARS.toLocaleString('es-AR')}
                    </p>
                  </div>
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2 py-1.5">
                    <p className="text-[9.5px] sm:text-[10px] text-[#7B583E]">1 USD → EUR</p>
                    <p className="font-numeric font-bold text-[11px] sm:text-sm text-[#4A2E1B] truncate">
                      € {ratesData.rates.EUR.toLocaleString('es-AR')}
                    </p>
                  </div>
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2 py-1.5">
                    <p className="text-[9.5px] sm:text-[10px] text-[#7B583E]">1 EUR → ARS</p>
                    <p className="font-numeric font-bold text-[11px] sm:text-sm text-[#4A2E1B] truncate">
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
                  <p className="text-[10.5px] sm:text-[11px] text-[#4A2E1B] truncate">
                    Cat. A:{' '}
                    <strong className="font-numeric">
                      $ {benchmarksData.monotributo.scales.A.totalServicesArs.toLocaleString('es-AR')}
                    </strong>{' '}
                    · IPC:{' '}
                    <strong className="font-numeric">
                      {benchmarksData.inflation.monthlyPct.toLocaleString('es-AR')}%
                    </strong>{' '}
                    ({benchmarksData.inflation.monthlyPeriod})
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
            } doodle-card p-2.5 sm:p-3.5 space-y-2 flex-1 min-h-0 flex-col justify-between overflow-y-auto overscroll-contain lg:overflow-hidden`}
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5 text-[#3C6E29] shrink-0" />
                <div className="min-w-0">
                  <h2 id="cfg-security-heading" className="font-display text-sm sm:text-lg font-bold text-[#4A2E1B] truncate">
                    Seguridad privada
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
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

            <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-1 flex items-center justify-between gap-2 text-[11px] sm:text-xs">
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

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 sm:gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={pin1}
                  onChange={(e) => setPin1(e.target.value.replace(/\D/g, ''))}
                  placeholder="Nuevo PIN"
                  aria-label="Nuevo PIN"
                  className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 sm:py-1.5 text-xs sm:text-sm font-numeric"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={pin2}
                  onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))}
                  placeholder="Confirmar PIN"
                  aria-label="Confirmar PIN"
                  className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 sm:py-1.5 text-xs sm:text-sm font-numeric"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="col-span-2 sm:col-span-1 doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-1 sm:py-1.5 text-xs font-display font-bold cursor-pointer disabled:opacity-50"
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
