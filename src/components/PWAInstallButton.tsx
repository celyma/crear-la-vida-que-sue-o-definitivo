import React, { useState } from 'react';
import { CheckCircle2, Download, Laptop, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  compact?: boolean;
  /** Muestra estado "Ya instalada" y una guía adaptada al dispositivo cuando el navegador no permite instalación silenciosa */
  showAlwaysInSettings?: boolean;
}

export function PWAInstallButton({
  compact = false,
  showAlwaysInSettings = false,
}: PWAInstallButtonProps) {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isMacSafari,
    deviceKind,
    isInIframe,
    installing,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (!showAlwaysInSettings) return null;
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border-2 border-[#3C6E29]/40 bg-[#E8F2DF] font-display font-bold text-[#3C6E29] whitespace-nowrap ${
          compact ? 'px-2.5 py-1 text-[11px] sm:text-xs' : 'px-3.5 py-1.5 text-xs sm:text-sm'
        }`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>App instalada</span>
      </span>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  // En espacios compactos (barra lateral / login), solo mostrar si hay prompt nativo o iOS
  if (!showAlwaysInSettings && !isInstallable && !isIOS) {
    return null;
  }

  const Icon = isIOS || deviceKind === 'android' ? Smartphone : deviceKind === 'macos-safari' ? Laptop : Download;

  const buttonClasses = `doodle-pill-btn inline-flex items-center gap-1.5 font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap disabled:opacity-60 ${
    isInstallable ? 'bg-[#FCE79C] hover:bg-[#F6D55C]' : 'bg-[#FFFDF7] hover:bg-[#FCE79C]'
  } ${compact ? 'px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs' : 'px-4 py-2 text-xs sm:text-sm'}`;

  return (
    <>
      <button
        type="button"
        disabled={installing}
        onClick={() => void handleClick()}
        className={buttonClasses}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{installing ? 'Instalando...' : 'Instalar app'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed modal-overlay-vv z-50 flex items-center justify-center bg-[#4A2E1B]/45 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cómo instalar la app en tu dispositivo"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="doodle-card modal-card-vv w-full max-w-sm overflow-y-auto p-5 sm:p-6 space-y-4 text-left">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base sm:text-lg font-bold text-[#4A2E1B]">
                {isIOS
                  ? 'Instalar en iPhone / iPad'
                  : isMacSafari
                  ? 'Instalar en Mac (Safari)'
                  : deviceKind === 'android'
                  ? 'Instalar en Android'
                  : 'Instalar en este dispositivo'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Cerrar"
                className="w-8 h-8 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-3 text-sm text-[#4A2E1B]">
                <p className="text-xs text-[#7B583E]">
                  En iPhone y iPad, Apple pide confirmar la instalación en 2 toques desde Safari:
                </p>
                <ol className="space-y-2.5 list-decimal pl-5">
                  <li>
                    Tocá el botón{' '}
                    <strong className="inline-flex items-center gap-1">
                      <Share className="w-3.5 h-3.5 inline" /> Compartir
                    </strong>{' '}
                    en la barra de Safari.
                  </li>
                  <li>
                    Deslizá y elegí <strong>Agregar a inicio</strong>.
                  </li>
                  <li>
                    Confirmá con <strong>Agregar</strong>. ¡Se adapta sola a tu pantalla y anda{' '}
                    <strong>offline</strong>!
                  </li>
                </ol>
              </div>
            ) : isMacSafari ? (
              <ol className="space-y-2.5 text-sm text-[#4A2E1B] list-decimal pl-5">
                <li>
                  En la barra superior de Safari abrí <strong>Archivo</strong>.
                </li>
                <li>
                  Elegí <strong>Agregar al Dock…</strong> y confirmá.
                </li>
                <li>
                  Se abre como app independiente, adaptada a tu Mac y disponible <strong>offline</strong>.
                </li>
              </ol>
            ) : isInIframe ? (
              <div className="space-y-2.5 text-sm text-[#4A2E1B]">
                <p>
                  Estás viendo la app dentro de una vista previa incrustada, donde el navegador bloquea
                  la instalación automática.
                </p>
                <p className="text-xs text-[#7B583E]">
                  Abrila directamente desde su dirección en una pestaña propia de tu navegador y tocá{' '}
                  <strong>Instalar app</strong> en Ajustes para instalarla en un toque.
                </p>
              </div>
            ) : deviceKind === 'android' ? (
              <div className="space-y-3 text-sm text-[#4A2E1B]">
                <p className="text-xs text-[#7B583E]">
                  Tu navegador no habilitó el aviso automático en este momento, pero podés instalarla
                  en segundos:
                </p>
                <ol className="space-y-2.5 list-decimal pl-5">
                  <li>
                    Tocá el menú{' '}
                    <strong className="inline-flex items-center gap-0.5">
                      <MoreVertical className="w-3.5 h-3.5 inline" /> (tres puntos)
                    </strong>{' '}
                    arriba a la derecha.
                  </li>
                  <li>
                    Elegí <strong>Instalar aplicación</strong> o{' '}
                    <strong>Agregar a la pantalla principal</strong>.
                  </li>
                  <li>
                    Confirmá con <strong>Instalar</strong>. Se adapta automáticamente a tu celular y
                    funciona <strong>offline</strong>.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-[#4A2E1B]">
                <p className="text-xs text-[#7B583E]">
                  Para instalarla en tu computadora o tablet:
                </p>
                <ol className="space-y-2.5 list-decimal pl-5">
                  <li>
                    En Chrome o Edge, tocá el ícono de <strong>Instalar</strong> en la barra de
                    direcciones (o menú <strong>⋮ → Instalar app</strong>).
                  </li>
                  <li>
                    Confirmá con <strong>Instalar</strong> y quedará como aplicación adaptada a tu
                    pantalla.
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] py-2 text-sm font-display font-bold cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
}
