import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Laptop,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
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
    isIOSInAppBrowser,
    canNativeShare,
    deviceKind,
    isInIframe,
    installing,
    install,
    openShareSheet,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [iosTipVisible, setIosTipVisible] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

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

  const handleCopyRootUrl = async () => {
    try {
      const rootUrl = `${window.location.origin}/`;
      await navigator.clipboard.writeText(rootUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Ignore clipboard permission issues
    }
  };

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setShowGuide(true);
      }
      return;
    }

    // En iPhone / iPad fuera de iframe y fuera de navegador interno (Instagram/WhatsApp):
    // abrir directamente la hoja nativa de Compartir para que solo toque "Agregar a inicio".
    if (isIOS && !isInIframe && !isIOSInAppBrowser && canNativeShare) {
      setIosTipVisible(true);
      const result = await openShareSheet();
      if (result === 'unavailable') {
        setIosTipVisible(false);
        setShowGuide(true);
      } else {
        window.setTimeout(() => setIosTipVisible(false), 4500);
      }
      return;
    }

    setShowGuide(true);
  };

  // En espacios compactos (barra lateral / login), solo mostrar si hay prompt nativo o iOS
  if (!showAlwaysInSettings && !isInstallable && !isIOS) {
    return null;
  }

  const Icon =
    isIOS || deviceKind === 'android'
      ? Smartphone
      : deviceKind === 'macos-safari'
      ? Laptop
      : Download;

  const buttonClasses = `doodle-pill-btn inline-flex items-center gap-1.5 font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap disabled:opacity-60 ${
    isInstallable || (isIOS && canNativeShare && !isIOSInAppBrowser)
      ? 'bg-[#FCE79C] hover:bg-[#F6D55C]'
      : 'bg-[#FFFDF7] hover:bg-[#FCE79C]'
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

      {iosTipVisible && (
        <div
          role="status"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] rounded-2xl border-2 border-[#4A2E1B] bg-[#FCE79C] px-3.5 py-2 shadow-[0_6px_18px_rgba(74,46,27,0.22)] flex items-center gap-2 text-xs font-display font-bold text-[#4A2E1B]"
        >
          <PlusSquare className="w-4 h-4 shrink-0" />
          <span>Tocá «Agregar a inicio» → «Agregar»</span>
          <button
            type="button"
            onClick={() => setIosTipVisible(false)}
            aria-label="Cerrar aviso"
            className="ml-1 w-5 h-5 rounded-full bg-[#FFFDF7]/80 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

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

            {isIOS && isIOSInAppBrowser ? (
              <div className="space-y-3 text-sm text-[#4A2E1B]">
                <p className="text-xs text-[#7B583E]">
                  Abriste el enlace dentro de otra app (por ejemplo WhatsApp o Instagram), donde
                  Apple no deja instalar. Hacé esto en 5 segundos:
                </p>
                <ol className="space-y-2 list-decimal pl-5">
                  <li>Copiá el enlace con el botón de abajo.</li>
                  <li>
                    Abrilo en <strong>Safari</strong> y tocá <strong>Instalar app</strong>.
                  </li>
                  <li>
                    Elegí <strong>Agregar a inicio</strong> → <strong>Agregar</strong>.
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={() => void handleCopyRootUrl()}
                  className="doodle-pill-btn w-full bg-[#E8F2DF] hover:bg-[#D8EAC8] py-2 text-xs sm:text-sm font-display font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedUrl ? <Check className="w-4 h-4 text-[#3C6E29]" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedUrl ? '¡Enlace copiado!' : 'Copiar enlace para Safari'}</span>
                </button>
              </div>
            ) : isIOS ? (
              <div className="space-y-3 text-sm text-[#4A2E1B]">
                <p className="text-xs text-[#7B583E]">
                  En iPhone Apple no permite que ninguna web se instale sola, pero podés hacerlo en
                  2 toques:
                </p>
                {canNativeShare && !isInIframe && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowGuide(false);
                      setIosTipVisible(true);
                      void openShareSheet().finally(() => {
                        window.setTimeout(() => setIosTipVisible(false), 4500);
                      });
                    }}
                    className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] py-2.5 text-sm font-display font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Share className="w-4 h-4 shrink-0" />
                    <span>Abrir Compartir ahora</span>
                  </button>
                )}
                <ol className="space-y-2 list-decimal pl-5">
                  <li>
                    Tocá{' '}
                    <strong className="inline-flex items-center gap-1">
                      <Share className="w-3.5 h-3.5 inline" /> Compartir
                    </strong>{' '}
                    en la barra de Safari.
                  </li>
                  <li>
                    Elegí{' '}
                    <strong className="inline-flex items-center gap-1">
                      <PlusSquare className="w-3.5 h-3.5 inline" /> Agregar a inicio
                    </strong>{' '}
                    y confirmá con <strong>Agregar</strong>.
                  </li>
                </ol>
                <p className="text-[11px] text-[#7B583E]">
                  Una vez agregada, se abre directo desde su ícono — <strong>sin Safari y sin internet</strong> — con tus datos guardados en el iPhone.
                </p>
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
                  Se abre como app independiente, adaptada a tu Mac y disponible{' '}
                  <strong>offline</strong>.
                </li>
              </ol>
            ) : isInIframe ? (
              <div className="space-y-2.5 text-sm text-[#4A2E1B]">
                <p>
                  Estás viendo la app dentro de una vista previa incrustada, donde el navegador
                  bloquea la instalación automática.
                </p>
                <p className="text-xs text-[#7B583E]">
                  Abrila directamente desde su dirección en una pestaña propia y tocá{' '}
                  <strong>Instalar app</strong> en Ajustes.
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
              className="doodle-pill-btn w-full bg-[#FBF5E6] hover:bg-[#FCE79C] py-2 text-sm font-display font-bold cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
}
