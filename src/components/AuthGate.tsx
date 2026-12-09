import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Fingerprint, KeyRound, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { ILLUSTRATIONS } from '../types.ts';
import { IllustrationImg, SparkleAccent } from './DoodleChrome.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface AuthGateProps {
  mode: 'signin' | 'pin';
  authError: string | null;
  busy: boolean;
  pinPreVerified: boolean;
  biometricReady?: boolean;
  onGoogleSignIn: () => Promise<void>;
  onPinLogin: (pin: string) => Promise<void>;
  onVerifyPin: (pin: string) => Promise<void>;
  onBiometricUnlock?: () => Promise<void>;
  onCancelPinPreVerify?: () => void;
  onSignOut: () => Promise<void>;
}

export function AuthGate({
  mode,
  authError,
  busy,
  pinPreVerified,
  biometricReady = false,
  onGoogleSignIn,
  onPinLogin,
  onVerifyPin,
  onBiometricUnlock,
  onCancelPinPreVerify,
  onSignOut,
}: AuthGateProps) {
  const [tab, setTab] = useState<'gmail' | 'pin'>('gmail');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [pinConfigured, setPinConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    if (mode !== 'signin') return;
    let cancelled = false;

    const hasOfflinePinCached = () => {
      try {
        return Boolean(
          typeof window !== 'undefined' && window.localStorage.getItem('cely_offline_pin_v1')
        );
      } catch {
        return false;
      }
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setPinConfigured(hasOfflinePinCached());
      return () => {
        cancelled = true;
      };
    }

    fetch('/api/security/pin/status')
      .then(async (r) => {
        if (!r.ok) return { configured: hasOfflinePinCached() };
        const txt = await r.text();
        try {
          return JSON.parse(txt) as { configured?: boolean };
        } catch {
          return { configured: hasOfflinePinCached() };
        }
      })
      .then((data: { configured?: boolean }) => {
        if (!cancelled) {
          setPinConfigured(Boolean(data.configured));
        }
      })
      .catch(() => {
        if (!cancelled) setPinConfigured(hasOfflinePinCached());
      });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!/^\d{4,8}$/.test(pin)) {
      setLocalError('Ingresá tu PIN de 4 a 8 dígitos numéricos.');
      return;
    }

    if (mode === 'pin') {
      await onVerifyPin(pin);
      setPin('');
      return;
    }

    await onPinLogin(pin);
    setPin('');
  };

  return (
    <div className="h-[100dvh] w-full bg-[#FBF5E6] relative overflow-hidden flex items-center justify-center p-3 sm:p-5">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-36 sm:h-44 bg-[#FCE79C]/65 rounded-t-[55%]"
      />

      <div className="doodle-card relative z-10 max-w-[390px] sm:max-w-md w-full max-h-[94dvh] overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-3 sm:space-y-4 text-center">
        <div className="flex items-center justify-center gap-2.5">
          <SparkleAccent className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <IllustrationImg
            src={mode === 'pin' || tab === 'pin' ? ILLUSTRATIONS.configuracion : ILLUSTRATIONS.inicio}
            alt="Creando la vida que sueño"
            className="w-20 h-20 sm:w-24 sm:h-24"
          />
          <SparkleAccent className="w-3.5 h-3.5 sm:w-4 sm:h-4" color="#F58E3C" />
        </div>

        <div className="space-y-0.5">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#4A2E1B] text-balance leading-tight">
            Creando la vida que sueño
          </h1>
          <p className="text-xs sm:text-sm font-bold text-[#4A2E1B]">Esta app es privada.</p>
          <p className="text-[11px] sm:text-xs text-[#7B583E] leading-snug">
            {mode === 'signin'
              ? 'Acceso personal exclusivo. Elegí cómo ingresar:'
              : 'Sesión protegida. Usá tu huella o PIN secreto:'}
          </p>
        </div>

        {mode === 'signin' && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6]">
            <button
              type="button"
              onClick={() => {
                setTab('gmail');
                setLocalError(null);
              }}
              className={`py-2 px-2 rounded-full text-xs sm:text-sm font-display font-bold transition-colors cursor-pointer whitespace-nowrap truncate min-h-[40px] ${
                tab === 'gmail'
                  ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
                  : 'text-[#7B583E] border-2 border-transparent'
              }`}
            >
              Con Gmail
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('pin');
                setLocalError(null);
              }}
              className={`py-2 px-2 rounded-full text-xs sm:text-sm font-display font-bold transition-colors cursor-pointer whitespace-nowrap truncate min-h-[40px] ${
                tab === 'pin'
                  ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
                  : 'text-[#7B583E] border-2 border-transparent'
              }`}
            >
              Con PIN
            </button>
          </div>
        )}

        {(authError || localError) && (
          <div
            role="alert"
            className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-3 py-2 text-xs sm:text-sm font-semibold text-[#4A2E1B]"
          >
            {localError || authError}
          </div>
        )}

        {mode === 'signin' && tab === 'gmail' ? (
          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onGoogleSignIn()}
              className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3 font-display font-bold text-sm sm:text-base text-[#4A2E1B] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[48px]"
            >
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span>{busy ? 'Verificando acceso...' : 'Entrar con Gmail'}</span>
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] sm:text-xs text-[#7B583E]">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Exclusiva para la cuenta titular</span>
            </div>
          </div>
        ) : mode === 'signin' && pinPreVerified ? (
          <div className="space-y-3">
            <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#E8F2DF] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#4A2E1B]">
              PIN verificado. Vinculá tu Gmail autorizado una sola vez en este navegador para
              sincronizar tus registros.
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onGoogleSignIn()}
              className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3 font-display font-bold text-sm sm:text-base text-[#4A2E1B] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[48px]"
            >
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span>{busy ? 'Conectando...' : 'Sincronizar con Gmail'}</span>
            </button>
            {onCancelPinPreVerify && (
              <button
                type="button"
                disabled={busy}
                onClick={onCancelPinPreVerify}
                className="text-xs font-bold underline text-[#7B583E] hover:text-[#4A2E1B] cursor-pointer"
              >
                Volver a opciones de ingreso
              </button>
            )}
          </div>
        ) : mode === 'signin' && pinConfigured === false ? (
          <div className="space-y-3">
            <div className="rounded-2xl border-2 border-[#4A2E1B]/35 bg-[#FCE79C]/55 px-3.5 py-2.5 text-xs text-[#4A2E1B] leading-relaxed">
              Para activar el desbloqueo por PIN o Huella en este dispositivo, entrá primero con tu
              Gmail autorizado y configuralo en Ajustes.
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onGoogleSignIn()}
              className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3 font-display font-bold text-sm sm:text-base text-[#4A2E1B] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[48px]"
            >
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span>{busy ? 'Verificando acceso...' : 'Entrar con Gmail'}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-3.5">
            {mode === 'pin' && biometricReady && onBiometricUnlock && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onBiometricUnlock()}
                className="doodle-pill-btn w-full bg-[#E8F2DF] hover:bg-[#D8EAC8] px-4 py-3 font-display font-bold text-sm sm:text-base text-[#4A2E1B] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[48px]"
              >
                <Fingerprint className="w-5 h-5 text-[#3C6E29] shrink-0" />
                <span>Entrar con Huella / Face ID</span>
              </button>
            )}

            <div className="text-left space-y-1">
              <label
                htmlFor="unlock-pin"
                className="flex items-center gap-1.5 text-xs font-bold text-[#7B583E] pl-1"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Ingresá tu PIN secreto
              </label>
              <div className="relative">
                <input
                  id="unlock-pin"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="current-password"
                  maxLength={8}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-11 py-2.5 text-center font-numeric text-xl tracking-[0.4em] text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
                  autoFocus={!biometricReady}
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full hover:bg-[#FCE79C]/60 flex items-center justify-center text-[#7B583E] cursor-pointer"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy || pin.length < 4}
              className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3 font-display font-bold text-sm sm:text-base text-[#4A2E1B] cursor-pointer disabled:opacity-50 min-h-[48px]"
            >
              {busy ? 'Verificando...' : mode === 'signin' ? 'Entrar con PIN' : 'Desbloquear'}
            </button>

            {mode === 'pin' && (
              <div className="flex items-center justify-between pt-1 text-xs text-[#7B583E]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onGoogleSignIn()}
                  className="underline hover:text-[#4A2E1B] cursor-pointer min-h-[36px]"
                >
                  Entrar con Gmail
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-1 hover:text-[#4A2E1B] cursor-pointer min-h-[36px]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            )}
          </form>
        )}

        <div className="pt-1 flex justify-center">
          <PWAInstallButton compact />
        </div>
      </div>
    </div>
  );
}
