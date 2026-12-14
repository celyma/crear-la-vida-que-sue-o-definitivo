import React from 'react';
import { BellRing, CalendarDays, FileText, Sparkles } from 'lucide-react';
import type { AutomationOverview } from '../../lib/automationEngine.ts';
import type { CalendarEventsOverview } from '../../lib/googleCalendar.ts';
import type { PaymentRemindersOverview } from '../../lib/paymentReminders.ts';
import {
  ILLUSTRATIONS,
  type SectionId,
  type TransactionType,
  type UserSettings,
} from '../../types.ts';
import { EmptyStateCard, PhotoIllustrationImg } from '../DoodleChrome.tsx';
import { GoogleCalendarConnectButton } from '../GoogleCalendarConnectButton.tsx';
import type { TransactionDraft } from '../TransactionModal.tsx';

interface AvisosSectionProps {
  remindersOverview: PaymentRemindersOverview;
  calendarOverview: CalendarEventsOverview;
  calendarLoading: boolean;
  automationOverview: AutomationOverview;
  settings: UserSettings;
  onConnectCalendar: () => void;
  onOpenAutomations: () => void;
  onNavigate: (section: SectionId) => void;
  onAskClara: (presetQuestion: string) => void;
  onQuickAddTransaction: (type: TransactionType, draft?: TransactionDraft) => void;
}

export function AvisosSection({
  remindersOverview,
  calendarOverview,
  calendarLoading,
  automationOverview,
  settings,
  onConnectCalendar,
  onOpenAutomations,
  onNavigate,
  onAskClara,
  onQuickAddTransaction,
}: AvisosSectionProps) {
  const hasOverdueOrToday = Boolean(
    remindersOverview.urgentItems.some((i) => i.status === 'overdue' || i.status === 'due_today')
  );
  const hasUrgent = remindersOverview.urgentItems.length > 0;
  const displayItems =
    remindersOverview.urgentItems.length > 0
      ? remindersOverview.urgentItems
      : remindersOverview.pendingItems;
  const showInvoiceShortcut =
    remindersOverview.hasMonotributoInvoiceWarning ||
    remindersOverview.unbilledIncomeStreams.length > 0;

  const calEventsSoon = calendarOverview.anticipationEvents || [];
  const calLaterEvents = (calendarOverview.upcomingEvents || []).filter(
    (ev) => !ev.inAnticipationWindow
  );
  const autoPendingCount = automationOverview.pendingExecutableRules.length;
  const autoDueCount = automationOverview.dueNowRules.length;
  const autoUnlinkedPlans = automationOverview.unlinkedSecretariaPlans.length;

  return (
    <div className="h-full min-h-0 flex flex-col gap-2.5 overflow-y-auto overscroll-contain pr-0.5 pb-1">
      {/* Header */}
      <div className="shrink-0 hidden md:flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <PhotoIllustrationImg
            src={ILLUSTRATIONS.contadoraAvatar}
            alt="Avisos de Clara"
            framed
            className="w-11 h-11 lg:w-12 lg:h-12"
          />
          <div className="min-w-0">
            <h1 className="font-display text-xl lg:text-2xl font-bold text-[#4A2E1B] truncate">
              Avisos de Clara
            </h1>
            <p className="text-xs text-[#7B583E] truncate">
              Vencimientos, facturas de Monotributo, agenda de Google Calendar y automatizaciones
            </p>
          </div>
        </div>
      </div>

      {/* 1) Pagos y Facturación / Monotributo */}
      <section
        aria-labelledby="avisos-pagos-heading"
        className={`shrink-0 rounded-2xl border-2 border-[#4A2E1B] p-3 sm:p-4 space-y-2.5 ${
          hasOverdueOrToday
            ? 'bg-[#FAD3CB]/75'
            : hasUrgent || showInvoiceShortcut
            ? 'bg-[#FFF3CF]'
            : 'bg-[#FFFDF7]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4 text-[#B85B14]" />
            </span>
            <div className="min-w-0">
              <h2
                id="avisos-pagos-heading"
                className="font-display font-bold text-sm sm:text-base text-[#4A2E1B] leading-tight"
              >
                Pagos y Monotributo
              </h2>
              {remindersOverview.hasMonotributoInvoiceWarning && (
                <p className="text-[11px] font-bold text-[#B85B14]">
                  Sin facturas en {remindersOverview.currentPeriodLabel}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => onNavigate('facturacion')}
              className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[34px]"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Facturas</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onAskClara(
                  '¿Qué pagos se me vienen este mes, ya cargué factura para el monotributo y qué me recomendás organizar?'
                )
              }
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 text-xs font-display font-bold cursor-pointer min-h-[34px]"
            >
              Hablar con Clara
            </button>
          </div>
        </div>

        {displayItems.length > 0 ? (
          <div className="space-y-1.5">
            {displayItems.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-[#4A2E1B]/20 bg-[#FFFDF7]/90 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <p className="text-xs text-[#4A2E1B] leading-snug">{item.shortAlertText}</p>
                <button
                  type="button"
                  onClick={() =>
                    onQuickAddTransaction('expense', {
                      type: 'expense',
                      category: item.category,
                      description: item.name,
                      amount: item.estimatedAmount > 0 ? item.estimatedAmount : undefined,
                      currency: item.currency,
                      notes: item.notes || 'Pago mensual desde Avisos de Clara',
                    })
                  }
                  className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[32px] whitespace-nowrap self-end sm:self-center shrink-0"
                >
                  + {item.name}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#4A2E1B]/90">{remindersOverview.briefingText}</p>
        )}
      </section>

      {/* 2) Google Calendar (Cumpleaños y eventos próximos) */}
      <section
        aria-labelledby="avisos-calendar-heading"
        className={`shrink-0 rounded-2xl border-2 border-[#4A2E1B] p-3 sm:p-4 space-y-2.5 ${
          calEventsSoon.length > 0 ? 'bg-[#FFF3CF]' : 'bg-[#FFFDF7]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl border-2 border-[#4A2E1B] bg-[#E8F2DF] flex items-center justify-center shrink-0">
              <CalendarDays className="w-4 h-4 text-[#3C6E29]" />
            </span>
            <div className="min-w-0">
              <h2
                id="avisos-calendar-heading"
                className="font-display font-bold text-sm sm:text-base text-[#4A2E1B] leading-tight"
              >
                Agenda y cumpleaños (Google Calendar)
              </h2>
              <p className="text-[11px] text-[#7B583E]">
                Anticipación de eventos y cumpleaños de los próximos 7 días
              </p>
            </div>
          </div>

          <GoogleCalendarConnectButton
            compact
            loading={calendarLoading}
            label={calendarOverview.connectedInSession ? 'Actualizar' : 'Conectar Calendar'}
            onClick={onConnectCalendar}
          />
        </div>

        {calEventsSoon.length > 0 ? (
          <div className="space-y-2">
            {calEventsSoon.map((ev) => {
              const isGiftEvent = ev.kind === 'birthday' || ev.kind === 'celebration';
              return (
                <div
                  key={ev.id}
                  className="rounded-xl border border-[#4A2E1B]/20 bg-[#FFFDF7] px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-display font-bold text-xs sm:text-[13px] text-[#4A2E1B]">
                      {ev.anticipateHeadline}
                    </p>
                    <p className="text-[11px] sm:text-xs text-[#7B583E]">{ev.proactiveQuestion}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        onQuickAddTransaction('expense', {
                          type: 'expense',
                          category: isGiftEvent ? 'Ropa y compras' : 'Café y salidas',
                          description: isGiftEvent ? `Regalo ${ev.title}` : ev.title,
                          currency: settings.defaultCurrency,
                          notes: `Evento Calendar (${ev.dateLabelEs})`,
                        })
                      }
                      className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[32px] whitespace-nowrap"
                    >
                      {isGiftEvent ? '+ Regalo' : '+ Gasto'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAskClara(ev.claraChatPrompt)}
                      className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[32px]"
                    >
                      Responder a Clara
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : calendarOverview.connectedInSession ? (
          <p className="text-xs text-[#7B583E]">
            {calLaterEvents.length > 0
              ? `No tenés eventos dentro de los próximos 7 días. Próximo: ${calLaterEvents[0].title} (${calLaterEvents[0].dateLabelEs}).`
              : 'Sin eventos ni cumpleaños próximos en tu calendario.'}
          </p>
        ) : (
          <p className="text-xs text-[#7B583E]">
            Conectá Google Calendar para que Clara te anticipe cumpleaños y eventos 7 días antes.
          </p>
        )}
      </section>

      {/* 3) Automatizaciones de Clara */}
      <section
        aria-labelledby="avisos-auto-heading"
        className={`shrink-0 rounded-2xl border-2 border-[#4A2E1B] p-3 sm:p-4 space-y-2.5 ${
          automationOverview.monotributoProjectionWarning
            ? 'bg-[#FAD3CB]/75'
            : autoDueCount > 0
            ? 'bg-[#FFF3CF]'
            : 'bg-[#FFFDF7]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0 flex items-start gap-2.5">
            <span className="w-8 h-8 rounded-xl border-2 border-[#4A2E1B] bg-[#FCE79C] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#B85B14]" />
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2
                  id="avisos-auto-heading"
                  className="font-display font-bold text-sm sm:text-base text-[#4A2E1B] leading-tight"
                >
                  Automatizaciones de Clara
                </h2>
                {autoPendingCount > 0 && (
                  <span className="rounded-full border border-[#4A2E1B]/30 bg-[#E8F2DF] px-2 py-0 text-[10px] font-bold text-[#3C6E29] whitespace-nowrap">
                    {autoPendingCount} pendiente{autoPendingCount === 1 ? '' : 's'}
                  </span>
                )}
                {automationOverview.monotributoProjectionWarning && (
                  <span className="rounded-full border border-[#C5422D]/35 bg-[#FAD3CB] px-2 py-0 text-[10px] font-bold text-[#C5422D] whitespace-nowrap">
                    Alerta Monotributo
                  </span>
                )}
              </div>
              <p className="text-xs text-[#4A2E1B]/90 leading-snug">
                {automationOverview.enabledCount === 0
                  ? 'Activá reglas para tus gastos fijos, Pilates (estudio/online), Secretaria virtual, membresías y ventas web.'
                  : automationOverview.briefingText}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAutomations}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 py-1.5 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[36px] whitespace-nowrap self-end sm:self-center shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#B85B14]" />
            <span>
              {autoPendingCount > 0
                ? `Automatizar (${autoPendingCount})`
                : autoUnlinkedPlans > 0
                ? `Vincular planes (${autoUnlinkedPlans})`
                : 'Automatizar'}
            </span>
          </button>
        </div>
      </section>

      {displayItems.length === 0 &&
        !showInvoiceShortcut &&
        calEventsSoon.length === 0 &&
        automationOverview.enabledCount === 0 && (
          <div className="shrink-0">
            <EmptyStateCard
              title="Todo tranquilo por ahora"
              description="Cuando tengas vencimientos próximos, cumpleaños o reglas automáticas pendientes, Clara los reúne en esta sección."
              actionLabel="Configurar avisos y reglas"
              onAction={onOpenAutomations}
              illustration={ILLUSTRATIONS.inicio}
            />
          </div>
        )}
    </div>
  );
}
