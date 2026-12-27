import React, { useEffect, useState } from 'react';
import { ILLUSTRATIONS } from '../types.ts';

export function SparkleAccent({
  className = 'w-5 h-5',
  color = '#F5B841',
}: {
  className?: string;
  color?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 2C12.8 7.5 16.5 11.2 22 12C16.5 12.8 12.8 16.5 12 22C11.2 16.5 7.5 12.8 2 12C7.5 11.2 11.2 7.5 12 2Z"
        fill={color}
        stroke="#4A2E1B"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IllustrationImg({
  src,
  alt,
  className = 'w-12 h-12',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [resolvedSrc, setResolvedSrc] = useState(src);

  useEffect(() => {
    setResolvedSrc(src);
  }, [src]);

  const customCrop =
    resolvedSrc === ILLUSTRATIONS.mudarmeSola
      ? { bg: 'bg-[#FAF7EE]', sizeClass: 'w-[155%] h-[207%]' }
      : resolvedSrc === ILLUSTRATIONS.crearMeta
      ? { bg: 'bg-[#FAF5EF]', sizeClass: 'w-[168%] h-[224%]' }
      : resolvedSrc === ILLUSTRATIONS.findes
      ? { bg: 'bg-[#FCF8ED]', sizeClass: 'w-[188%] h-[250%]' }
      : resolvedSrc === ILLUSTRATIONS.fondoEmergencia
      ? { bg: 'bg-[#FCF8ED]', sizeClass: 'w-[172%] h-[230%]' }
      : resolvedSrc === ILLUSTRATIONS.aguinaldo
      ? { bg: 'bg-[#FCF8ED]', sizeClass: 'w-[178%] h-[238%]' }
      : resolvedSrc === ILLUSTRATIONS.wifi
      ? { bg: 'bg-[#FEFBF2]', sizeClass: 'w-[129%] h-[129%]' }
      : null;

  if (customCrop) {
    return (
      <span
        className={`relative inline-flex items-center justify-center aspect-square overflow-hidden rounded-[22%] ${customCrop.bg} shrink-0 select-none ${className}`}
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
      >
        <img
          src={resolvedSrc}
          alt={alt}
          onError={() => setResolvedSrc(ILLUSTRATIONS.estrella)}
          draggable={false}
          loading="eager"
          decoding="async"
          className={`block absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${customCrop.sizeClass} max-w-none pointer-events-none select-none`}
        />
      </span>
    );
  }

  const isPhoto = /\.(jpe?g|webp)$/i.test(resolvedSrc);

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      onError={() => {
        if (resolvedSrc !== ILLUSTRATIONS.estrella) {
          setResolvedSrc(ILLUSTRATIONS.estrella);
        }
      }}
      className={`${className} max-w-full max-h-full ${
        isPhoto
          ? 'object-contain rounded-xl border border-[#4A2E1B]/20 bg-[#FAF4E4]'
          : 'object-contain'
      } object-center select-none pointer-events-none shrink-0`}
      draggable={false}
      loading="eager"
      decoding="async"
    />
  );
}

export function PhotoIllustrationImg({
  src,
  alt,
  className = 'w-12 h-12',
  framed = false,
}: {
  src: string;
  alt: string;
  className?: string;
  framed?: boolean;
}) {
  const [resolvedSrc, setResolvedSrc] = useState(src);

  useEffect(() => {
    setResolvedSrc(src);
  }, [src]);

  return (
    <span
      className={`${className} inline-flex items-center justify-center rounded-2xl bg-[#FAF4E4] overflow-hidden shrink-0 ${
        framed ? 'border-2 border-[#4A2E1B]/45 shadow-[0_1px_0_rgba(74,46,27,0.12)]' : 'border border-[#4A2E1B]/25'
      }`}
    >
      <img
        src={resolvedSrc}
        alt={alt}
        onError={() => {
          if (resolvedSrc !== ILLUSTRATIONS.estrella) {
            setResolvedSrc(ILLUSTRATIONS.estrella);
          }
        }}
        className="w-full h-full object-contain object-center select-none pointer-events-none"
        draggable={false}
        loading="eager"
        decoding="async"
      />
    </span>
  );
}

export function IllustratedProgressBar({
  percent,
  variant = 'goal',
  heightClass = 'h-6',
}: {
  percent: number;
  variant?: 'goal' | 'budget-ok' | 'budget-warn' | 'budget-over';
  heightClass?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const fillColors: Record<typeof variant, string> = {
    goal: 'bg-[#F6D55C]',
    'budget-ok': 'bg-[#F6D55C]',
    'budget-warn': 'bg-[#F58E3C]',
    'budget-over': 'bg-[#E25D47]',
  };
  const trackColors: Record<typeof variant, string> = {
    goal: 'bg-[#A5C48D]/75',
    'budget-ok': 'bg-[#A5C48D]/75',
    'budget-warn': 'bg-[#FCE79C]',
    'budget-over': 'bg-[#FAD3CB]',
  };

  return (
    <div
      className={`relative w-full ${heightClass} rounded-full border-2 border-[#4A2E1B] overflow-hidden ${trackColors[variant]}`}
      role="progressbar"
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full ${fillColors[variant]} transition-all duration-300 ease-out flex items-center justify-end pr-2 relative`}
        style={{ width: `${clamped}%` }}
      >
        {clamped >= 18 && (
          <svg
            viewBox="0 0 28 14"
            className="w-6 h-3 shrink-0"
            aria-hidden="true"
          >
            <path
              d="M4 7C5 5 7 5 8 7"
              stroke="#4A2E1B"
              strokeWidth="1.9"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M20 7C21 5 23 5 24 7"
              stroke="#4A2E1B"
              strokeWidth="1.9"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M11 8.5C12.5 10.5 15.5 10.5 17 8.5"
              stroke="#4A2E1B"
              strokeWidth="1.9"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        )}
      </div>
    </div>
  );
}

export function SlimProgressBar({
  percent,
  fillClass = 'bg-[#F6D55C]',
  trackClass = 'bg-[#EADFC8]',
}: {
  percent: number;
  fillClass?: string;
  trackClass?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div
      className={`w-full h-3 rounded-full border border-[#4A2E1B]/25 overflow-hidden ${trackClass}`}
      role="progressbar"
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full rounded-full ${fillClass} transition-all duration-300 ease-out`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function EmptyStateCard({
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  illustration = ILLUSTRATIONS.estadoVacio,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  illustration?: string;
}) {
  const isPhotoAsset = /\.(jpe?g|webp)$/i.test(illustration);
  return (
    <div className="doodle-card p-3.5 sm:p-6 text-center flex flex-col items-center justify-center gap-2 sm:gap-3 w-full max-w-md mx-auto">
      {isPhotoAsset ? (
        <PhotoIllustrationImg
          src={illustration}
          alt={title}
          framed
          className="w-28 h-28 sm:w-32 sm:h-32"
        />
      ) : (
        <IllustrationImg
          src={illustration}
          alt={title}
          className="w-28 h-28 sm:w-32 sm:h-32"
        />
      )}
      <div className="space-y-1 max-w-md">
        <h3 className="font-display text-base sm:text-lg font-bold text-[#4A2E1B]">{title}</h3>
        <p className="text-xs sm:text-sm text-[#7B583E] leading-relaxed">{description}</p>
      </div>
      {(actionLabel || secondaryActionLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-2.5 text-sm font-display font-semibold cursor-pointer whitespace-nowrap"
            >
              {actionLabel}
            </button>
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FBF5E6] px-5 py-2.5 text-sm font-display font-semibold cursor-pointer whitespace-nowrap"
            >
              {secondaryActionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger = false,
  busy = false,
  illustration,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  illustration?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#4A2E1B]/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="doodle-card max-w-md w-full p-6 space-y-4">
        <div className="flex items-start gap-3">
          {illustration &&
            (/\.(jpe?g|webp)$/i.test(illustration) ? (
              <PhotoIllustrationImg src={illustration} alt="" framed className="w-20 h-20 shrink-0" />
            ) : (
              <IllustrationImg src={illustration} alt="" className="w-20 h-20 shrink-0" />
            ))}
          <div className="space-y-1">
            <h3 className="font-display text-lg font-bold text-[#4A2E1B]">{title}</h3>
            <p className="text-sm text-[#7B583E] leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FBF5E6] px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`doodle-pill-btn px-5 py-2 text-sm font-display font-semibold cursor-pointer disabled:opacity-50 ${
              danger
                ? 'bg-[#FAD3CB] hover:bg-[#F5B5A8] text-[#4A2E1B]'
                : 'bg-[#FCE79C] hover:bg-[#F6D55C] text-[#4A2E1B]'
            }`}
          >
            {busy ? 'Procesando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
