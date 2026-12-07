import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { ILLUSTRATIONS } from '../types.ts';
import { IllustrationImg, SparkleAccent } from './DoodleChrome.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface AuthGateProps {
  mode: 'signin' | 'pin';
  authError: string | null;
  busy: boolean;
  pinPreVerified: boolean;
  onGoogleSignIn: () => Promise<void>;
  onPinLogin: (pin: string) => Promise<void>;
  onVerifyPin: (pin: string) => Promise<void>;
  onCancelPinPreVerify?: () => void;
  onSignOut: () => Promise<void>;
}

export function AuthGate({
  mode,
  authError,
  busy,
  pinPreVerified,
  onGoogleSignIn,
  onPinLogin,
  onVerifyPin,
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
      setLocalError('Ingresa tu PIN de 4 a 8 dígitos numéricos.');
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
    <div className="h-[100dvh] w-full bg-[#FBF5E6] relative overflow-hidden flex items-center justify-center p-2.5 sm:p-5">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-36 bg-[#FCE79C]/55 rounded-t-[60%]"
      />

      <div className="doodle-card relative z-10 max-w-md w-full max-h-[94dvh] overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-2.5 sm:space-y-3.5 text-center">
        <div className="flex items-center justify-center gap-2.5 sm:gap-3">
          <SparkleAccent className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <IllustrationImg
            src={mode === 'pin' || tab === 'pin' ? ILLUSTRATIONS.configuracion : ILLUSTRATIONS.inicio}
            alt="Creando la vida que sueño"
            className="w-16 h-16 sm:w-24 sm:h-24"
          />
          <SparkleAccent className="w-3.5 h-3.5 sm:w-4 sm:h-4" color="#F58E3C" />
        </div>

        <div className="space-y-0.5 sm:space-y-1">
          <h1 className="font-display text-lg sm:text-2xl font-bold text-[#4A2E1B] text-balance">
            Creando la vida que sueño
          </h1>
          <p className="text-xs sm:text-sm font-bold text-[#4A2E1B]">
            Esta web es privada.
          </p>
          <p className="text-[11px] sm:text-xs text-[#7B583E] leading-snug">
            {mode === 'signin'
              ? 'Acceso exclusivo para la titular. Elige cómo deseas ingresar:'
              : 'Tu sesión está protegida. Ingresa tu PIN secreto para entrar.'}
          </p>
        </div>

        {mode === 'signin' && (
          <div className="grid grid-cols-2 gap-2 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6]">
            <button
              type="button"
              onClick={() => {
                setTab('gmail');
                setLocalError(null);
              }}
              className={`py-2 px-3 rounded-full text-xs sm:text-sm font-display font-bold transition-colors cursor-pointer ${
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
              className={`py-2 px-3 rounded-full text-xs sm:text-sm font-display font-bold transition-colors cursor-pointer ${
                tab === 'pin'
                  ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
                  : 'text-[#7B583E] border-2 border-transparent'
              }`}
            >
              Con PIN secreto
            </button>
          </div>
        )}

        {(authError || localError) && (
          <div
            role="alert"
            className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-4 py-2.5 text-sm font-semibold text-[#4A2E1B]"
          >
            {localError || authError}
          </div>
        )}

        {mode === 'signin' && tab === 'gmail' ? (
          <div className="space-y-3.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onGoogleSignIn()}
              className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3.5 font-display font-bold text-base text-[#4A2E1B] flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-5 h-5" />
              {busy ? 'Verificando acceso...' : 'Entrar con Gmail'}
            </button>

            <div className="pt-1 flex items-center justify-center gap-2 text-xs text-[#7B583E]">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Acceso privado exclusivo para la titular</span>
            </div>
          </div>
        ) : mode === 'signin' && pinPreVerified ? (
          <div className="space-y-3.5">
            <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#E8F2DF] px-4 py-3 text-sm font-semibold text-[#4A2E1B]">
              PIN secreto verificado. Conecta tu Gmail autorizado una sola vez en este navegador
              para cargar y guardar tus datos en la nube.
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onGoogleSignIn()}
              className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3.5 font-display font-bold text-base text-[#4A2E1B] flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-5 h-5" />
              {busy ? 'Conectando...' : 'Sincronizar con Gmail'}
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
          <div className="space-y-3.5">
            <div className="rounded-2xl border-2 border-[#4A2E1B]/40 bg-[#FCE79C]/55 px-4 py-3 text-xs sm:text-sm text-[#4A2E1B] leading-relaxed">
              Por seguridad privada, nadie sin tu cuenta puede activar o usar el PIN desde aquí.
              Entra primero con tu Gmail autorizado para activar el bloqueo con PIN en tu sesión.
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onGoogleSignIn()}
              className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3.5 font-display font-bold text-base text-[#4A2E1B] flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-5 h-5" />
              {busy ? 'Verificando acceso...' : 'Entrar con Gmail'}
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-4">
            <div className="text-left space-y-1.5">
              <label
                htmlFor="unlock-pin"
                className="flex items-center gap-1.5 text-xs font-bold text-[#7B583E] pl-1"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Ingresa tu PIN secreto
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
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-11 py-3 text-center font-numeric text-xl tracking-[0.4em] text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full hover:bg-[#FCE79C]/60 flex items-center justify-center text-[#7B583E] cursor-pointer"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy || pin.length < 4}
              className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3 font-display font-bold text-base text-[#4A2E1B] cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Verificando...' : mode === 'signin' ? 'Entrar con PIN' : 'Desbloquear'}
            </button>

            {mode === 'pin' && (
              <div className="flex items-center justify-between pt-1 text-xs text-[#7B583E]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onGoogleSignIn()}
                  className="underline hover:text-[#4A2E1B] cursor-pointer"
                >
                  Entrar con Gmail
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-1 hover:text-[#4A2E1B] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Cerrar sesión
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
