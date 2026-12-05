import React, { useEffect, useState } from 'react';
import { Cloud, CloudOff, Download, KeyRound, Lock, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  CURRENCIES,
  ILLUSTRATIONS,
  type CurrencyCode,
  type ExchangeRatesData,
  type UserSecurity,
  type UserSettings,
} from '../../types.ts';
import { AUTHORIZED_EMAIL } from '../../lib/firebase.ts';
import { IllustrationImg } from '../DoodleChrome.tsx';
import { PWAInstallButton } from '../PWAInstallButton.tsx';

interface ConfiguracionSectionProps {
  settings: UserSettings;
  security: UserSecurity | null;
  ratesData: ExchangeRatesData | null;
  ratesError: string | null;
  ratesLoading: boolean;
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
  busy,
  isOnline,
  onSaveSettings,
  onRefreshRates,
  onConfigurePin,
  onDisablePin,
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
  const [exportBusy, setExportBusy] = useState(false);
  const [mobileTab, setMobileTab] = useState<'prefs' | 'rates' | 'security'>('prefs');
  const isAiStudioPreview =
    typeof window !== 'undefined' &&
    (window.location.hostname.endsWith('.run.app') || window.location.hostname === 'localhost');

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
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <IllustrationImg src={ILLUSTRATIONS.configuracion} alt="" className="w-16 h-16" />
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#4A2E1B]">
            Configuración
          </h1>
          <p className="text-xs sm:text-sm text-[#7B583E]">
            Preferencias de moneda, cotizaciones oficiales y seguridad privada
          </p>
        </div>
      </div>

      {/* Mobile/Tablet Native Segmented Switcher */}
      <div className="lg:hidden grid grid-cols-3 gap-1 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
        {([
          { id: 'prefs', label: 'Moneda' },
          { id: 'rates', label: 'Cotizaciones' },
          { id: 'security', label: 'Seguridad' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileTab(tab.id)}
            className={`py-1.5 px-2 rounded-full text-xs font-display font-bold cursor-pointer transition-colors ${
              mobileTab === tab.id
                ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
                : 'text-[#7B583E] border-2 border-transparent'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Personal & Currency Preferences */}
        <form
          onSubmit={(e) => void handlePrefsSubmit(e)}
          className={`${
            mobileTab === 'prefs' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-5 doodle-card p-4 sm:p-5 space-y-3 flex-col justify-between`}
        >
          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold text-[#4A2E1B]">
              Moneda y preferencias
            </h2>

            {prefFeedback && (
              <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#E8F2DF] px-3 py-1.5 text-xs font-bold">
                {prefFeedback}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#7B583E]" htmlFor="cfg-name">
                  Nombre visible
                </label>
                <input
                  id="cfg-name"
                  type="text"
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3 py-1.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#7B583E]" htmlFor="cfg-currency">
                  Moneda principal
                </label>
                <select
                  id="cfg-currency"
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value as CurrencyCode)}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3 py-1.5 text-sm font-semibold"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-bold text-[#7B583E]" htmlFor="cfg-alert">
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

            <label className="flex items-start gap-2.5 rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] p-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showConvertedTotals}
                onChange={(e) => setShowConvertedTotals(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#F58E3C]"
              />
              <span className="text-xs text-[#4A2E1B] leading-snug">
                <strong>Referencia consolidada en {defaultCurrency}:</strong> añade línea convertida
                en Inicio manteniendo siempre tus importes originales separados.
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-2 text-sm font-display font-bold cursor-pointer disabled:opacity-50 w-fit"
          >
            {busy ? 'Guardando...' : 'Guardar preferencias'}
          </button>
        </form>

        {/* Right Column: Exchange Rates + Private Account & Security */}
        <div
          className={`${
            mobileTab === 'rates' || mobileTab === 'security' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-7 flex-col gap-4`}
        >
          {/* Exchange Rates Card */}
          <div
            className={`${
              mobileTab === 'rates' ? 'block' : 'hidden lg:block'
            } doodle-card p-4 space-y-2.5`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#4A2E1B]">
                Cotizaciones oficiales
              </h2>
              <button
                type="button"
                disabled={ratesLoading}
                onClick={() => void onRefreshRates()}
                className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-3 py-1 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ratesLoading ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
            </div>

            {ratesError && (
              <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-3 py-2 text-xs font-semibold">
                {ratesError}
              </div>
            )}

            {ratesData ? (
              <div className="space-y-1.5">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-3 py-2">
                    <p className="text-[11px] text-[#7B583E]">1 USD → ARS</p>
                    <p className="font-numeric font-bold text-sm text-[#4A2E1B]">
                      $ {ratesData.rates.ARS.toLocaleString('es-AR')}
                    </p>
                  </div>
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-3 py-2">
                    <p className="text-[11px] text-[#7B583E]">1 USD → EUR</p>
                    <p className="font-numeric font-bold text-sm text-[#4A2E1B]">
                      € {ratesData.rates.EUR.toLocaleString('es-AR')}
                    </p>
                  </div>
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-3 py-2">
                    <p className="text-[11px] text-[#7B583E]">1 EUR → ARS</p>
                    <p className="font-numeric font-bold text-sm text-[#4A2E1B]">
                      ${' '}
                      {(ratesData.rates.ARS / ratesData.rates.EUR).toLocaleString('es-AR', {
                        maximumFractionDigits: 2,
                      })}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-[#7B583E]">
                  Fuente: <strong>{ratesData.source}</strong> ·{' '}
                  {new Date(ratesData.updatedAt).toLocaleString('es-AR')}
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
              mobileTab === 'security' ? 'block' : 'hidden lg:block'
            } doodle-card p-4 space-y-3 flex-1`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#3C6E29]" />
                <div>
                  <h2 id="cfg-security-heading" className="font-display text-base sm:text-lg font-bold text-[#4A2E1B]">
                    Seguridad privada ({AUTHORIZED_EMAIL})
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <PWAInstallButton compact />
                {security?.pinEnabled && (
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 py-1 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Bloquear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FAD3CB] px-3 py-1 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Salir
                </button>
              </div>
            </div>

            <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#4A2E1B]">
                {isOnline ? (
                  <Cloud className="w-4 h-4 text-[#3C6E29] shrink-0" />
                ) : (
                  <CloudOff className="w-4 h-4 text-[#B85B14] shrink-0" />
                )}
                {isOnline
                  ? `Sincronizada en la nube (${AUTHORIZED_EMAIL})`
                  : 'Modo sin conexión — tus cambios se sincronizarán al volver internet'}
              </span>
            </div>

            <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-2.5 pt-2 border-t border-[#4A2E1B]/15">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-display font-bold text-sm text-[#4A2E1B]">
                  <KeyRound className="w-4 h-4" />
                  {security?.pinEnabled ? 'Cambiar PIN privado' : 'Configurar PIN privado'}
                </span>
                <span className="text-[11px] font-semibold text-[#7B583E]">
                  {security?.pinEnabled ? 'Activo (hash scrypt)' : 'Sin PIN local'}
                </span>
              </div>

              {pinFeedback && (
                <div
                  className={`rounded-2xl border-2 border-[#4A2E1B] px-3 py-1.5 text-xs font-bold ${
                    pinFeedback.ok ? 'bg-[#E8F2DF]' : 'bg-[#FAD3CB]'
                  }`}
                >
                  {pinFeedback.msg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={pin1}
                  onChange={(e) => setPin1(e.target.value.replace(/\D/g, ''))}
                  placeholder="Nuevo PIN"
                  aria-label="Nuevo PIN"
                  className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3 py-1.5 text-sm font-numeric"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={pin2}
                  onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))}
                  placeholder="Confirmar PIN"
                  aria-label="Confirmar PIN"
                  className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3 py-1.5 text-sm font-numeric"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-1.5 text-xs font-display font-bold cursor-pointer disabled:opacity-50"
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
                    className="text-xs font-bold underline text-[#7B583E] hover:text-[#4A2E1B] cursor-pointer disabled:opacity-50"
                  >
                    Desactivar PIN
                  </button>
                </div>
              )}
            </form>

            {isAiStudioPreview && onDownloadProjectZip && (
              <div className="pt-2 border-t border-[#4A2E1B]/15 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[#7B583E]">
                  ¿Sin botón de exportar? Baja aquí todos los archivos e íconos para GitHub y Vercel.
                </span>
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
                  className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#A5C48D]/45 px-3.5 py-1.5 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportBusy ? 'Preparando ZIP...' : 'Descargar código e íconos (.zip)'}
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
