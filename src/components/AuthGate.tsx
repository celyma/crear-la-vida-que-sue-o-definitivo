import React, { useEffect, useState } from 'react';
import { CloudOff, Eye, EyeOff, Fingerprint, KeyRound, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { ILLUSTRATIONS } from '../types.ts';
import { IllustrationImg, SparkleAccent } from './DoodleChrome.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface AuthGateProps {
  mode: 'signin' | 'pin' | 'privacy_lock';
  authError: string | null;
  busy: boolean;
  isOnline: boolean;
  pinPreVerified: boolean;
  biometricReady?: boolean;
  onGoogleSignIn: () => Promise<void>;
  onPinLogin: (pin: string) => Promise<void>;
  onVerifyPin: (pin: string) => Promise<void>;
  onBiometricUnlock?: () => Promise<void>;
  onLocalUnlock?: () => void;
  onCancelPinPreVerify?: () => void;
  onSignOut: () => Promise<void>;
}

export function AuthGate({
  mode,
  authError,
  busy,
  isOnline,
  pinPreVerified,
  biometricReady = false,
  onGoogleSignIn,
  onPinLogin,
  onVerifyPin,
  onBiometricUnlock,
  onLocalUnlock,
  onCancelPinPreVerify,
  onSignOut,
}: AuthGateProps) {
  const [tab, setTab] = useState<'gmail' | 'pin' | 'huella'>('gmail');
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

    fetch('/api/security/pin/status', { signal: AbortSignal.timeout(4000) })
      .then(async (r) => {
        if (!r.ok) return { configured: false };
        const txt = await r.text();
        try {
          return JSON.parse(txt) as { configured?: boolean };
        } catch {
          return { configured: false };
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

      <div className="doodle-card relative z-10 max-w-[400px] sm:max-w-md w-full max-h-[94dvh] overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-3 sm:space-y-4 text-center">
        <div className="flex items-center justify-center gap-2.5">
          <SparkleAccent className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <IllustrationImg
            src={mode === 'pin' || tab !== 'gmail' ? ILLUSTRATIONS.configuracion : ILLUSTRATIONS.inicio}
            alt="Creando la vida que sueño"
            className="w-20 h-20 sm:w-24 sm:h-24"
          />
          <SparkleAccent className="w-3.5 h-3.5 sm:w-4 sm:h-4" color="#F58E3C" />
        </div>

        <div className="space-y-1">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#4A2E1B] text-balance leading-tight">
            Creando la vida que sueño
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <div className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#4A2E1B]/30 bg-[#FFFDF7] px-3 py-0.5 text-[11px] font-bold text-[#4A2E1B]">
              <Lock className="w-3 h-3 text-[#3C6E29] shrink-0" />
              <span className="truncate">Espacio privado protegido</span>
            </div>
            {!isOnline && (
              <div className="inline-flex items-center justify-center gap-1 rounded-full border border-[#4A2E1B]/30 bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-bold text-[#4A2E1B]">
                <CloudOff className="w-3 h-3 text-[#B85B14] shrink-0" />
                <span>Sin conexión · Local</span>
              </div>
            )}
          </div>
          <p className="text-[11px] sm:text-xs text-[#7B583E] leading-snug pt-0.5">
            {mode === 'signin'
              ? 'Elegí cómo ingresar a tu espacio privado:'
              : mode === 'privacy_lock'
              ? 'Pantalla bloqueada para proteger tu privacidad.'
              : !isOnline
              ? 'Sesión guardada en este dispositivo. Desbloqueá offline con tu huella o PIN:'
              : 'Sesión verificada. Desbloqueá con tu huella, PIN o Gmail:'}
          </p>
        </div>

        {mode === 'signin' && (
          <div className="grid grid-cols-3 gap-1 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6]">
            {([
              { id: 'gmail', label: 'Gmail' },
              { id: 'pin', label: 'PIN' },
              { id: 'huella', label: 'Huella' },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setLocalError(null);
                }}
                className={`py-2 px-1.5 rounded-full text-xs sm:text-sm font-display font-bold transition-colors cursor-pointer whitespace-nowrap truncate min-h-[40px] ${
                  tab === item.id
                    ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
                    : 'text-[#7B583E] border-2 border-transparent'
                }`}
              >
                {item.label}
              </button>
            ))}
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
            {!isOnline && (
              <div className="rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FCE79C]/65 px-3 py-2 text-xs text-[#4A2E1B] leading-snug">
                Sin conexión: si cerraste sesión con «Salir», conectate un momento para volver a entrar con Gmail. Consejo: usá siempre «Bloquear» para entrar offline con PIN o Huella.
              </div>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void onGoogleSignIn()}
              className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3 font-display font-bold text-sm sm:text-base text-[#4A2E1B] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[48px]"
            >
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span>{busy ? 'Verificando acceso...' : 'Entrar con Gmail'}</span>
            </button>

            <p className="text-[11px] text-[#7B583E] leading-snug">
              Acceso exclusivo para la cuenta autorizada. Cualquier otro correo es rechazado automáticamente.
            </p>
          </div>
        ) : mode === 'signin' && pinPreVerified ? (
          <div className="space-y-3">
            <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#E8F2DF] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#4A2E1B] leading-snug">
              Identidad verificada. Confirmá una vez con tu Gmail autorizado para sincronizar tus
              registros privados.
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onGoogleSignIn()}
              className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3 font-display font-bold text-sm sm:text-base text-[#4A2E1B] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[48px]"
            >
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span>{busy ? 'Conectando...' : 'Confirmar con Gmail'}</span>
            </button>
            {onCancelPinPreVerify && (
              <button
                type="button"
                disabled={busy}
                onClick={onCancelPinPreVerify}
                className="text-xs font-bold underline text-[#7B583E] hover:text-[#4A2E1B] cursor-pointer min-h-[36px]"
              >
                Volver a opciones de ingreso
              </button>
            )}
          </div>
        ) : mode === 'signin' && tab === 'huella' ? (
          <div className="space-y-3">
            {biometricReady && onBiometricUnlock ? (
              <>
                <div className="rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#E8F2DF]/75 px-3.5 py-2 text-xs text-[#4A2E1B] leading-snug">
                  Huella / Face ID registrada y lista en este dispositivo.
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onBiometricUnlock()}
                  className="doodle-pill-btn w-full bg-[#E8F2DF] hover:bg-[#D8EAC8] px-5 py-3 font-display font-bold text-sm sm:text-base text-[#4A2E1B] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[48px]"
                >
                  <Fingerprint className="w-5 h-5 text-[#3C6E29] shrink-0" />
                  <span>{busy ? 'Verificando huella...' : 'Entrar con Huella / Face ID'}</span>
                </button>
              </>
            ) : (
              <>
                <div className="rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FCE79C]/55 px-3.5 py-2.5 text-xs text-[#4A2E1B] leading-relaxed">
                  Para usar Huella o Face ID, primero entrá con tu Gmail autorizado y activala en este
                  dispositivo. Si cerrás sesión, el desbloqueo rápido queda guardado en tu próximo ingreso.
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
              </>
            )}
          </div>
        ) : mode === 'signin' && tab === 'pin' && pinConfigured === false ? (
          <div className="space-y-3">
            <div className="rounded-2xl border-2 border-[#4A2E1B]/35 bg-[#FCE79C]/55 px-3.5 py-2.5 text-xs text-[#4A2E1B] leading-relaxed">
              Todavía no hay un PIN guardado en este servidor. Entrá una vez con tu Gmail autorizado
              para configurar y sincronizar tu PIN secreto.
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
        ) : mode === 'privacy_lock' ? (
          <div className="space-y-3">
            {biometricReady && onBiometricUnlock && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onBiometricUnlock()}
                className="doodle-pill-btn w-full bg-[#E8F2DF] hover:bg-[#D8EAC8] px-4 py-3 font-display font-bold text-sm sm:text-base text-[#4A2E1B] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[48px]"
              >
                <Fingerprint className="w-5 h-5 text-[#3C6E29] shrink-0" />
                <span>{busy ? 'Verificando huella...' : 'Desbloquear con Huella / Face ID'}</span>
              </button>
            )}
            {!isOnline && onLocalUnlock ? (
              <button
                type="button"
                disabled={busy}
                onClick={onLocalUnlock}
                className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3 font-display font-bold text-sm sm:text-base text-[#4A2E1B] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[48px]"
              >
                <Lock className="w-5 h-5 shrink-0" />
                <span>Volver a entrar (modo local)</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onGoogleSignIn()}
                className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-3 font-display font-bold text-sm sm:text-base text-[#4A2E1B] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[48px]"
              >
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <span>{busy ? 'Verificando acceso...' : 'Desbloquear con Gmail'}</span>
              </button>
            )}
            <p className="text-[11px] text-[#7B583E] leading-snug">
              Tip: configurá un PIN secreto o Huella en Ajustes → Seguridad privada para proteger y desbloquear siempre sin internet.
            </p>
            <div className="flex justify-center pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#7B583E] hover:text-[#4A2E1B] cursor-pointer min-h-[36px]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Cerrar sesión</span>
              </button>
            </div>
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
                <span>{busy ? 'Verificando huella...' : 'Entrar con Huella / Face ID'}</span>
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
                  name="private-pin-entry"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="off"
                  data-lpignore="true"
                  maxLength={8}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-11 py-2.5 text-center font-numeric text-xl tracking-[0.4em] text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
                  autoFocus={mode === 'signin' || !biometricReady}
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
              {busy ? 'Verificando...' : mode === 'signin' ? 'Entrar con PIN' : 'Desbloquear con PIN'}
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

