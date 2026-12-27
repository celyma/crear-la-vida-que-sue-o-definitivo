import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] inline-flex items-center gap-1.5 font-display font-bold text-[#4A2E1B] cursor-pointer ${
          compact ? 'px-3 py-1 text-xs' : 'px-4 py-2 text-xs sm:text-sm'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Instalar app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] inline-flex items-center gap-1.5 font-display font-bold text-[#4A2E1B] cursor-pointer ${
            compact ? 'px-3 py-1 text-xs' : 'px-4 py-2 text-xs sm:text-sm'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>Instalar app</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed modal-overlay-vv z-50 flex items-center justify-center bg-[#4A2E1B]/45 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div className="doodle-card w-full max-w-sm p-6 space-y-4 text-left">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-bold text-[#4A2E1B]">
                  Instalar en iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Cerrar"
                  className="w-8 h-8 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-sm text-[#4A2E1B] list-decimal pl-5">
                <li>
                  Abrí esta página en <strong>Safari</strong> (ya podés usarla{' '}
                  <strong>offline</strong> en Safari después de abrirla una vez con internet).
                </li>
                <li>
                  Si querés tener el ícono en tu pantalla, tocá <strong>Compartir</strong> y elegí{' '}
                  <strong>Agregar a inicio</strong>.
                </li>
                <li>
                  Confirmá con <strong>Agregar</strong> y abrila desde tu inicio para seguir
                  usándola <strong>offline</strong> y activar <strong>notificaciones</strong>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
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

  return null;
}
