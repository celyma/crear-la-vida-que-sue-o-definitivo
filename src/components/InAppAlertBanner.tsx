import React, { useEffect, useState } from 'react';
import { Bell, BellRing, Check, ChevronRight, Clock, X } from 'lucide-react';
import { maskMoneyText } from '../lib/currency.ts';
import type { InAppAlertItem, NativeNotificationPermissionState } from '../lib/nativeNotifications.ts';
import type { SectionId } from '../types.ts';
import { PhotoIllustrationImg } from './DoodleChrome.tsx';

interface InAppAlertBannerProps {
  alerts: InAppAlertItem[];
  notificationPermission: NativeNotificationPermissionState;
  onEnableNativeNotifications: () => Promise<void>;
  onNavigate: (section: SectionId) => void;
  onOpenAgendaItem?: (itemId: string) => void;
  onMarkDone: (alert: InAppAlertItem) => void;
  onSnooze: (alert: InAppAlertItem, hours: number) => void;
  onDismiss: (alert: InAppAlertItem) => void;
}

export function InAppAlertBanner({
  alerts,
  notificationPermission,
  onEnableNativeNotifications,
  onNavigate,
  onOpenAgendaItem,
  onMarkDone,
  onSnooze,
  onDismiss,
}: InAppAlertBannerProps) {
  const [snoozePickerOpen, setSnoozePickerOpen] = useState(false);
  const top = alerts[0];

  useEffect(() => {
    setSnoozePickerOpen(false);
  }, [top?.id]);

  if (!top) return null;

  const extraCount = alerts.length - 1;
  const bgClass =
    top.severity === 'urgent'
      ? 'bg-[#FAD3CB] border-[#4A2E1B]'
      : top.severity === 'warning'
      ? 'bg-[#FFF3CF] border-[#4A2E1B]'
      : 'bg-[#FFFDF7] border-[#4A2E1B]';

  return (
    <aside
      role="status"
      aria-live="polite"
      className={`fixed top-[calc(3.25rem+env(safe-area-inset-top))] md:top-3.5 right-2 left-2 min-[360px]:right-2.5 min-[360px]:left-2.5 md:left-auto md:w-[405px] z-40 rounded-2xl border-2 p-2.5 min-[360px]:p-3 shadow-[0_6px_22px_rgba(74,46,27,0.22)] max-h-[calc(100dvh-8.5rem)] overflow-y-auto overscroll-contain ${bgClass}`}
    >
      <div className="flex items-start gap-2.5">
        {top.iconSrc ? (
          <PhotoIllustrationImg
            src={top.iconSrc}
            alt=""
            framed
            className="w-10 h-10 shrink-0 mt-0.5"
          />
        ) : (
          <span className="w-8 h-8 rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] flex items-center justify-center shrink-0 mt-0.5">
            <BellRing
              className={`w-4 h-4 ${
                top.severity === 'urgent' ? 'text-[#C5422D]' : 'text-[#B85B14]'
              }`}
            />
          </span>
        )}

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <p className="font-display font-bold text-xs sm:text-[13px] text-[#4A2E1B] leading-tight">
                {maskMoneyText(top.title)}
                {extraCount > 0 && (
                  <span className="ml-1.5 text-[10px] font-bold text-[#7B583E]">
                    (+{extraCount} más)
                  </span>
                )}
              </p>
              <p className="text-[11px] text-[#4A2E1B]/90 leading-snug mt-0.5">
                {maskMoneyText(top.body)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onDismiss(top)}
              title="Descartar aviso: no vuelve a aparecer (salvo si se repite semanal, mensual o anualmente)."
              aria-label="Descartar aviso"
              className="w-7 h-7 rounded-full border border-[#4A2E1B]/35 bg-[#FFFDF7] hover:bg-[#FAD3CB] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5 text-[#4A2E1B]" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onMarkDone(top)}
              title="OK: ya está. No vuelve a aparecer (salvo si se repite semanal, mensual o anualmente)."
              className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 text-[11px] font-display font-bold text-[#3C6E29] inline-flex items-center gap-1 cursor-pointer min-h-[30px]"
            >
              <Check className="w-3.5 h-3.5" />
              <span>OK</span>
            </button>

            <button
              type="button"
              onClick={() => setSnoozePickerOpen((v) => !v)}
              aria-expanded={snoozePickerOpen}
              className={`doodle-pill-btn px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[30px] ${
                snoozePickerOpen
                  ? 'bg-[#FCE79C] text-[#4A2E1B]'
                  : 'bg-[#FFFDF7] hover:bg-[#FCE79C] text-[#4A2E1B]'
              }`}
            >
              <Clock className="w-3 h-3 text-[#B85B14]" />
              <span>Recordar más tarde</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (top.targetSection === 'agenda' && top.targetItemId && onOpenAgendaItem) {
                  onOpenAgendaItem(top.targetItemId);
                } else {
                  onNavigate(top.targetSection);
                }
              }}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[30px]"
            >
              <span>{top.actionLabel}</span>
              <ChevronRight className="w-3 h-3" />
            </button>

            {notificationPermission === 'default' && (
              <button
                type="button"
                onClick={() => void onEnableNativeNotifications()}
                className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#E8F2DF] px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[30px]"
              >
                <Bell className="w-3 h-3 text-[#3C6E29]" />
                <span>Avisarme fuera de la app</span>
              </button>
            )}
          </div>

          {snoozePickerOpen && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#4A2E1B]/15">
              <span className="text-[10.5px] font-bold text-[#7B583E]">Posponer:</span>
              <button
                type="button"
                onClick={() => {
                  setSnoozePickerOpen(false);
                  onSnooze(top, 3);
                }}
                className="rounded-full border border-[#4A2E1B]/40 bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold text-[#4A2E1B] cursor-pointer"
              >
                En 3 hs
              </button>
              <button
                type="button"
                onClick={() => {
                  setSnoozePickerOpen(false);
                  onSnooze(top, 24);
                }}
                className="rounded-full border border-[#4A2E1B]/40 bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold text-[#4A2E1B] cursor-pointer"
              >
                Mañana
              </button>
              <button
                type="button"
                onClick={() => {
                  setSnoozePickerOpen(false);
                  onSnooze(top, 72);
                }}
                className="rounded-full border border-[#4A2E1B]/40 bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold text-[#4A2E1B] cursor-pointer"
              >
                En 3 días
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
