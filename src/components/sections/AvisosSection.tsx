import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CalendarDays,
  Check,
  Clock,
  FileText,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';
import {
  getHolidayCalendarIcon,
  isDayOffCalendarEvent,
  isMyBirthdayCalendarEvent,
  matchSpecialCalendarEvent,
} from '../../lib/agendaHelpers.ts';
import type { AutomationOverview } from '../../lib/automationEngine.ts';
import { maskMoneyText } from '../../lib/currency.ts';
import type { CalendarEventsOverview } from '../../lib/googleCalendar.ts';
import {
  getAutomationRulePeriodKey,
  isAlertSuppressed,
  makeAutomationRuleAlertKey,
  makeCalendarAlertKey,
  makeReminderAlertKey,
  type NativeNotificationPermissionState,
} from '../../lib/nativeNotifications.ts';
import type { PaymentRemindersOverview } from '../../lib/paymentReminders.ts';
import {
  ILLUSTRATIONS,
  type AlertState,
  type AlertStateStatus,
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
  alertStates: AlertState[];
  settings: UserSettings;
  notificationPermission: NativeNotificationPermissionState;
  notificationsPreferred: boolean;
  onEnableNativeNotifications: () => Promise<void>;
  onToggleNotificationsPreferred: (enabled: boolean) => void;
  onTestNativeNotification: () => Promise<void>;
  onResolveAlert: (
    alertKey: string,
    status: AlertStateStatus,
    period: string,
    snoozeHours?: number
  ) => Promise<void> | void;
  onRestoreAlert: (alertKey: string) => Promise<void> | void;
  onConnectCalendar: () => void;
  onOpenAutomations: () => void;
  onNavigate: (section: SectionId) => void;
  onAskClara: (presetQuestion: string) => void;
  onQuickAddTransaction: (type: TransactionType, draft?: TransactionDraft) => void;
}

interface AlertActionControlsProps {
  alertKey: string;
  period: string;
  openSnoozeKey: string | null;
  onToggleSnoozeKey: (key: string | null) => void;
  onResolveAlert: (
    alertKey: string,
    status: AlertStateStatus,
    period: string,
    snoozeHours?: number
  ) => Promise<void> | void;
}

function AlertActionControls({
  alertKey,
  period,
  openSnoozeKey,
  onToggleSnoozeKey,
  onResolveAlert,
}: AlertActionControlsProps) {
  const isSnoozeOpen = openSnoozeKey === alertKey;

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1 flex-wrap justify-end">
        <button
          type="button"
          onClick={() => void onResolveAlert(alertKey, 'done', period)}
          title="OK: ya está. No vuelve a aparecer (salvo si se repite semanal, mensual o anualmente)."
          className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2 py-1 text-[11px] font-display font-bold text-[#3C6E29] inline-flex items-center gap-1 cursor-pointer min-h-[30px]"
        >
          <Check className="w-3 h-3" />
          <span>OK</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleSnoozeKey(isSnoozeOpen ? null : alertKey)}
          title="Recordar más tarde"
          className={`doodle-pill-btn px-2 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[30px] whitespace-nowrap ${
            isSnoozeOpen
              ? 'bg-[#FCE79C] text-[#4A2E1B]'
              : 'bg-[#FFFDF7] hover:bg-[#FCE79C] text-[#4A2E1B]'
          }`}
        >
          <Clock className="w-3 h-3 text-[#B85B14]" />
          <span>Más tarde</span>
        </button>

        <button
          type="button"
          onClick={() => void onResolveAlert(alertKey, 'dismissed', period)}
          title="Descartar: no vuelve a aparecer (salvo si se repite semanal, mensual o anualmente)."
          aria-label="Descartar aviso"
          className="w-7 h-7 rounded-full border-2 border-[#4A2E1B]/40 bg-[#FFFDF7] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5 text-[#4A2E1B]" />
        </button>
      </div>

      {isSnoozeOpen && (
        <div className="flex items-center gap-1 flex-wrap justify-end">
          <button
            type="button"
            onClick={() => {
              onToggleSnoozeKey(null);
              void onResolveAlert(alertKey, 'snoozed', period, 3);
            }}
            className="rounded-full border border-[#4A2E1B]/40 bg-[#FFFDF7] hover:bg-[#FCE79C] px-2 py-0.5 text-[10.5px] font-display font-bold text-[#4A2E1B] cursor-pointer"
          >
            En 3 hs
          </button>
          <button
            type="button"
            onClick={() => {
              onToggleSnoozeKey(null);
              void onResolveAlert(alertKey, 'snoozed', period, 24);
            }}
            className="rounded-full border border-[#4A2E1B]/40 bg-[#FFFDF7] hover:bg-[#FCE79C] px-2 py-0.5 text-[10.5px] font-display font-bold text-[#4A2E1B] cursor-pointer"
          >
            Mañana
          </button>
          <button
            type="button"
            onClick={() => {
              onToggleSnoozeKey(null);
              void onResolveAlert(alertKey, 'snoozed', period, 72);
            }}
            className="rounded-full border border-[#4A2E1B]/40 bg-[#FFFDF7] hover:bg-[#FCE79C] px-2 py-0.5 text-[10.5px] font-display font-bold text-[#4A2E1B] cursor-pointer"
          >
            En 3 días
          </button>
        </div>
      )}
    </div>
  );
}

function formatStateBadge(state: AlertState): string {
  if (state.status === 'done') return 'Listo (OK)';
  if (state.status === 'dismissed') return 'Descartado';
  if (state.status === 'snoozed' && state.snoozeUntilMs > Date.now()) {
    const d = new Date(state.snoozeUntilMs);
    const sameDay = d.toDateString() === new Date().toDateString();
    const time = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    if (sameDay) return `Pospuesto hoy ${time}`;
    const day = d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
    return `Pospuesto al ${day} ${time}`;
  }
  return 'Activo';
}

export function AvisosSection({
  remindersOverview,
  calendarOverview,
  calendarLoading,
  automationOverview,
  alertStates,
  settings,
  notificationPermission,
  notificationsPreferred,
  onEnableNativeNotifications,
  onToggleNotificationsPreferred,
  onTestNativeNotification,
  onResolveAlert,
  onRestoreAlert,
  onConnectCalendar,
  onOpenAutomations,
  onNavigate,
  onAskClara,
  onQuickAddTransaction,
}: AvisosSectionProps) {
  const { isIOS, isInstalled } = usePWAInstall();
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const [notifBusy, setNotifBusy] = useState(false);
  const [openSnoozeKey, setOpenSnoozeKey] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);

  const currentPeriod = remindersOverview.currentPeriod;
  const nowMs = Date.now();

  const stateByKey = useMemo(() => {
    const map = new Map<string, AlertState>();
    for (const s of alertStates) {
      map.set(s.alertKey || s.id, s);
    }
    return map;
  }, [alertStates]);

  const rawDisplayItems =
    remindersOverview.urgentItems.length > 0
      ? remindersOverview.urgentItems
      : remindersOverview.pendingItems;

  const activeReminders = useMemo(
    () =>
      rawDisplayItems.filter(
        (item) => !isAlertSuppressed(makeReminderAlertKey(item.id, currentPeriod), alertStates, nowMs)
      ),
    [rawDisplayItems, currentPeriod, alertStates, nowMs]
  );

  const resolvedReminders = useMemo(
    () =>
      rawDisplayItems.filter((item) =>
        isAlertSuppressed(makeReminderAlertKey(item.id, currentPeriod), alertStates, nowMs)
      ),
    [rawDisplayItems, currentPeriod, alertStates, nowMs]
  );

  const hasOverdueOrToday = Boolean(
    activeReminders.some((i) => i.status === 'overdue' || i.status === 'due_today')
  );
  const hasUrgent = activeReminders.some((i) => i.needsAttention);
  const showInvoiceShortcut =
    remindersOverview.hasMonotributoInvoiceWarning ||
    remindersOverview.unbilledIncomeStreams.length > 0;

  const allCalEventsSoon = calendarOverview.anticipationEvents || [];
  const activeCalEvents = useMemo(
    () =>
      allCalEventsSoon.filter(
        (ev) => !isAlertSuppressed(makeCalendarAlertKey(ev.id, ev.startDate), alertStates, nowMs)
      ),
    [allCalEventsSoon, alertStates, nowMs]
  );
  const resolvedCalEvents = useMemo(
    () =>
      allCalEventsSoon.filter((ev) =>
        isAlertSuppressed(makeCalendarAlertKey(ev.id, ev.startDate), alertStates, nowMs)
      ),
    [allCalEventsSoon, alertStates, nowMs]
  );

  const calLaterEvents = (calendarOverview.upcomingEvents || []).filter(
    (ev) => !ev.inAnticipationWindow
  );

  const activePendingAuto = useMemo(
    () =>
      automationOverview.pendingExecutableRules.filter((ev) => {
        const rulePeriod = getAutomationRulePeriodKey(ev.rule.cadence, currentPeriod);
        return !isAlertSuppressed(
          makeAutomationRuleAlertKey(ev.rule.id, rulePeriod),
          alertStates,
          nowMs
        );
      }),
    [automationOverview.pendingExecutableRules, currentPeriod, alertStates, nowMs]
  );
  const resolvedPendingAuto = useMemo(
    () =>
      automationOverview.pendingExecutableRules.filter((ev) => {
        const rulePeriod = getAutomationRulePeriodKey(ev.rule.cadence, currentPeriod);
        return isAlertSuppressed(
          makeAutomationRuleAlertKey(ev.rule.id, rulePeriod),
          alertStates,
          nowMs
        );
      }),
    [automationOverview.pendingExecutableRules, currentPeriod, alertStates, nowMs]
  );

  const autoPendingCount = activePendingAuto.length;
  const autoDueCount = activePendingAuto.filter((r) => r.isDueOrPast).length;
  const autoUnlinkedPlans = automationOverview.unlinkedSecretariaPlans.length;

  const resolvedTotalCount =
    resolvedReminders.length + resolvedCalEvents.length + resolvedPendingAuto.length;

  const isNativeActive = notificationPermission === 'granted' && notificationsPreferred;

  return (
    <div className="h-full min-h-0 flex flex-col gap-2.5 overflow-y-auto overscroll-contain pr-0.5 pb-1">
      {/* Header */}
      <div className="shrink-0 hidden md:flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <PhotoIllustrationImg
            src={ILLUSTRATIONS.avisos}
            alt="Avisos y tareas"
            framed
            className="w-16 h-16 lg:w-20 lg:h-20"
          />
          <div className="min-w-0">
            <h1 className="font-display text-xl lg:text-2xl font-bold text-[#4A2E1B] truncate">
              Avisos y Tareas
            </h1>
            <p className="text-xs text-[#7B583E] truncate">
              Marcá con OK, posponé para más tarde o descartá con X cada recordatorio
            </p>
          </div>
        </div>
      </div>

      {/* Acceso directo a Agenda y tareas */}
      <button
        type="button"
        onClick={() => onNavigate('agenda')}
        className="shrink-0 w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFF3CF] hover:bg-[#FCE79C] active:scale-[0.99] transition-all px-2.5 min-[360px]:px-3 py-2 min-[360px]:py-2.5 flex items-center justify-between gap-2 min-[360px]:gap-2.5 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2 min-[360px]:gap-2.5 min-w-0">
          <PhotoIllustrationImg
            src={ILLUSTRATIONS.agenda}
            alt=""
            framed
            className="w-16 h-16 sm:w-20 sm:h-20 shrink-0"
          />
          <div className="min-w-0">
            <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
              Agenda y tareas (Calendario + Google)
            </p>
            <p className="text-[11px] text-[#7B583E] truncate">
              Tocá para ver tu mes, semana, día y lista de tareas sincronizadas
            </p>
          </div>
        </div>
        <span className="text-xs font-display font-bold text-[#4A2E1B] shrink-0">Abrir ›</span>
      </button>

      {/* 0) Notificaciones nativas (dentro y fuera de la app) */}
      <section
        aria-labelledby="avisos-native-notif-heading"
        className={`shrink-0 rounded-2xl border-2 border-[#4A2E1B] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
          isNativeActive ? 'bg-[#E8F2DF]/75' : 'bg-[#FFFDF7]'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl border-2 border-[#4A2E1B] bg-[#FCE79C] flex items-center justify-center shrink-0">
            {isNativeActive ? (
              <Bell className="w-4 h-4 text-[#3C6E29]" />
            ) : (
              <BellOff className="w-4 h-4 text-[#7B583E]" />
            )}
          </span>
          <div className="min-w-0 space-y-0.5">
            <h2
              id="avisos-native-notif-heading"
              className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B]"
            >
              Notificaciones fuera de la app
            </h2>
            <p className="text-[11px] text-[#7B583E] leading-snug">
              {notificationPermission === 'unsupported'
                ? isIOS && !isInstalled
                  ? 'En iPhone/iPad: instalá la app en tu pantalla de inicio (Compartir → Agregar a inicio) para recibir avisos nativos.'
                  : 'Este navegador no soporta notificaciones nativas fuera de la app.'
                : notificationPermission === 'denied'
                ? 'Las notificaciones están bloqueadas en este navegador. Habilitalas desde los ajustes del sitio.'
                : isNativeActive
                ? 'Activas en este dispositivo: te avisa vencimientos y recordatorios como una app nativa.'
                : notificationPermission === 'granted'
                ? 'Permiso concedido, pero pausadas en este dispositivo.'
                : 'Activá las alertas nativas para enterarte de vencimientos aunque la app esté cerrada.'}
            </p>
            {notifFeedback && (
              <p className="text-[11px] font-bold text-[#3C6E29]">{notifFeedback}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end sm:self-center">
          {notificationPermission === 'default' && (
            <button
              type="button"
              disabled={notifBusy}
              onClick={async () => {
                setNotifBusy(true);
                setNotifFeedback(null);
                try {
                  await onEnableNativeNotifications();
                } finally {
                  setNotifBusy(false);
                }
              }}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 py-1.5 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[34px] whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{notifBusy ? 'Activando...' : 'Activar notificaciones'}</span>
            </button>
          )}

          {notificationPermission === 'granted' && (
            <>
              <button
                type="button"
                onClick={async () => {
                  setNotifFeedback(null);
                  await onTestNativeNotification();
                  setNotifFeedback('Notificación de prueba enviada al dispositivo.');
                }}
                className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[34px] whitespace-nowrap"
              >
                Probar aviso
              </button>
              <button
                type="button"
                onClick={() => onToggleNotificationsPreferred(!notificationsPreferred)}
                className={`doodle-pill-btn px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[34px] whitespace-nowrap ${
                  notificationsPreferred
                    ? 'bg-[#FAD3CB]/75 hover:bg-[#FAD3CB]'
                    : 'bg-[#E8F2DF] hover:bg-[#D8EAC8]'
                }`}
              >
                {notificationsPreferred ? 'Pausar' : 'Reactivar'}
              </button>
            </>
          )}
        </div>
      </section>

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

        {activeReminders.length > 0 ? (
          <div className="space-y-2">
            {activeReminders.map((item) => {
              const alertKey = makeReminderAlertKey(item.id, currentPeriod);
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#4A2E1B]/20 bg-[#FFFDF7]/95 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <p className="text-xs text-[#4A2E1B] leading-snug min-w-0">
                    {maskMoneyText(item.shortAlertText)}
                  </p>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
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
                      className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[30px] whitespace-nowrap"
                    >
                      + {item.name}
                    </button>
                    <AlertActionControls
                      alertKey={alertKey}
                      period={currentPeriod}
                      openSnoozeKey={openSnoozeKey}
                      onToggleSnoozeKey={setOpenSnoozeKey}
                      onResolveAlert={onResolveAlert}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-[#4A2E1B]/90">
            {resolvedReminders.length > 0
              ? `No tenés recordatorios activos pendientes en ${remindersOverview.currentPeriodLabel}.`
              : maskMoneyText(remindersOverview.briefingText)}
          </p>
        )}
      </section>

      {/* 2) Google Calendar (Cumpleaños y eventos próximos) */}
      <section
        aria-labelledby="avisos-calendar-heading"
        className={`shrink-0 rounded-2xl border-2 border-[#4A2E1B] p-3 sm:p-4 space-y-2.5 ${
          activeCalEvents.length > 0 ? 'bg-[#FFF3CF]' : 'bg-[#FFFDF7]'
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

        {activeCalEvents.length > 0 ? (
          <div className="space-y-2">
            {activeCalEvents.map((ev) => {
              const isGiftEvent = ev.kind === 'birthday' || ev.kind === 'celebration';
              const isHoliday = ev.kind === 'holiday';
              const alertKey = makeCalendarAlertKey(ev.id, ev.startDate);
              return (
                <div
                  key={ev.id}
                  className="rounded-xl border border-[#4A2E1B]/20 bg-[#FFFDF7] px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {(() => {
                      const specialMatch = matchSpecialCalendarEvent(ev);
                      if (
                        !(
                          isHoliday ||
                          specialMatch ||
                          isMyBirthdayCalendarEvent(ev) ||
                          isDayOffCalendarEvent(ev)
                        )
                      ) {
                        return null;
                      }
                      return (
                        <PhotoIllustrationImg
                          src={
                            isMyBirthdayCalendarEvent(ev)
                              ? ILLUSTRATIONS.agendaMiCumpleanos
                              : specialMatch
                              ? specialMatch.icon
                              : isDayOffCalendarEvent(ev)
                              ? ILLUSTRATIONS.agendaNoTrabajo
                              : getHolidayCalendarIcon(ev)
                          }
                          alt={
                            isMyBirthdayCalendarEvent(ev)
                              ? 'Mi cumpleaños'
                              : specialMatch
                              ? specialMatch.label
                              : isDayOffCalendarEvent(ev)
                              ? 'No trabajo'
                              : 'Feriado'
                          }
                          framed
                          className="w-16 h-16 sm:w-20 sm:h-20 shrink-0"
                        />
                      );
                    })()}
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-display font-bold text-xs sm:text-[13px] text-[#4A2E1B]">
                        {ev.anticipateHeadline}
                      </p>
                      <p className="text-[11px] sm:text-xs text-[#7B583E]">{ev.proactiveQuestion}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center flex-wrap justify-end">
                    {isHoliday ? (
                      <button
                        type="button"
                        onClick={() => onNavigate('metas')}
                        className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[30px] whitespace-nowrap"
                      >
                        Ver frascos
                      </button>
                    ) : (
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
                        className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[30px] whitespace-nowrap"
                      >
                        {isGiftEvent ? '+ Regalo' : '+ Gasto'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onAskClara(ev.claraChatPrompt)}
                      className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer min-h-[30px]"
                    >
                      Responder
                    </button>
                    <AlertActionControls
                      alertKey={alertKey}
                      period={currentPeriod}
                      openSnoozeKey={openSnoozeKey}
                      onToggleSnoozeKey={setOpenSnoozeKey}
                      onResolveAlert={onResolveAlert}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : calendarOverview.connectedInSession ? (
          calLaterEvents.length > 0 ? (
            <div className="flex items-center gap-2 text-xs text-[#7B583E]">
              {(() => {
                const nextEv = calLaterEvents[0];
                const specialMatch = matchSpecialCalendarEvent(nextEv);
                if (
                  !(
                    nextEv.kind === 'holiday' ||
                    specialMatch ||
                    isMyBirthdayCalendarEvent(nextEv) ||
                    isDayOffCalendarEvent(nextEv)
                  )
                ) {
                  return null;
                }
                return (
                  <PhotoIllustrationImg
                    src={
                      isMyBirthdayCalendarEvent(nextEv)
                        ? ILLUSTRATIONS.agendaMiCumpleanos
                        : specialMatch
                        ? specialMatch.icon
                        : isDayOffCalendarEvent(nextEv)
                        ? ILLUSTRATIONS.agendaNoTrabajo
                        : getHolidayCalendarIcon(nextEv)
                    }
                    alt={
                      isMyBirthdayCalendarEvent(nextEv)
                        ? 'Mi cumpleaños'
                        : specialMatch
                        ? specialMatch.label
                        : isDayOffCalendarEvent(nextEv)
                        ? 'No trabajo'
                        : 'Feriado'
                    }
                    framed
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl shrink-0"
                  />
                );
              })()}
              <p className="min-w-0">
                No tenés eventos pendientes dentro de los próximos 7 días. Próximo:{' '}
                {calLaterEvents[0].title} ({calLaterEvents[0].dateLabelEs}).
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#7B583E]">
              Sin eventos, feriados ni cumpleaños pendientes en tu calendario.
            </p>
          )
        ) : (
          <p className="text-xs text-[#7B583E]">
            Conectá Google Calendar para que Clara te anticipe cumpleaños, feriados y eventos 7 días antes.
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
                  Tareas y automatizaciones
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
                  : maskMoneyText(automationOverview.briefingText)}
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

        {activePendingAuto.length > 0 && (
          <div className="space-y-1.5">
            {activePendingAuto.map((ev) => {
              const rulePeriod = getAutomationRulePeriodKey(ev.rule.cadence, currentPeriod);
              const alertKey = makeAutomationRuleAlertKey(ev.rule.id, rulePeriod);
              return (
                <div
                  key={ev.rule.id}
                  className="rounded-xl border border-[#4A2E1B]/20 bg-[#FFFDF7]/95 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-display font-bold text-xs text-[#4A2E1B] truncate">
                      {ev.rule.name}
                    </p>
                    <p className="text-[11px] text-[#7B583E]">
                      {ev.streamLabel} ·{' '}
                      {ev.isDueOrPast
                        ? `En fecha (día ${ev.rule.dueDay})`
                        : `Faltan ${ev.daysUntilDue} ${ev.daysUntilDue === 1 ? 'día' : 'días'} (día ${ev.rule.dueDay})`}
                    </p>
                  </div>
                  <AlertActionControls
                    alertKey={alertKey}
                    period={rulePeriod}
                    openSnoozeKey={openSnoozeKey}
                    onToggleSnoozeKey={setOpenSnoozeKey}
                    onResolveAlert={onResolveAlert}
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4) Resueltos (OK), pospuestos o descartados (X) */}
      {resolvedTotalCount > 0 && (
        <section className="shrink-0 rounded-2xl border border-[#4A2E1B]/25 bg-[#FFFDF7]/85 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-display font-bold text-[#7B583E]">
              {resolvedTotalCount} tarea{resolvedTotalCount === 1 ? '' : 's'} resuelta
              {resolvedTotalCount === 1 ? '' : 's'} o pospuesta{resolvedTotalCount === 1 ? '' : 's'}
            </p>
            <button
              type="button"
              onClick={() => setShowResolved((v) => !v)}
              className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer"
            >
              {showResolved ? 'Ocultar' : 'Ver detalle'}
            </button>
          </div>

          {showResolved && (
            <div className="space-y-1.5">
              {resolvedReminders.map((item) => {
                const key = makeReminderAlertKey(item.id, currentPeriod);
                const st = stateByKey.get(key);
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-[#4A2E1B]/15 bg-[#FBF5E6]/70 px-3 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#4A2E1B] truncate">{item.name}</p>
                      {st && (
                        <p className="text-[10.5px] text-[#7B583E]">{formatStateBadge(st)}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void onRestoreAlert(key)}
                      className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[10.5px] font-display font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reactivar</span>
                    </button>
                  </div>
                );
              })}

              {resolvedCalEvents.map((ev) => {
                const key = makeCalendarAlertKey(ev.id, ev.startDate);
                const st = stateByKey.get(key);
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-[#4A2E1B]/15 bg-[#FBF5E6]/70 px-3 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {(() => {
                        const specialMatch = matchSpecialCalendarEvent(ev);
                        if (
                          !(
                            ev.kind === 'holiday' ||
                            specialMatch ||
                            isMyBirthdayCalendarEvent(ev) ||
                            isDayOffCalendarEvent(ev)
                          )
                        ) {
                          return null;
                        }
                        return (
                          <PhotoIllustrationImg
                            src={
                              isMyBirthdayCalendarEvent(ev)
                                ? ILLUSTRATIONS.agendaMiCumpleanos
                                : specialMatch
                                ? specialMatch.icon
                                : isDayOffCalendarEvent(ev)
                                ? ILLUSTRATIONS.agendaNoTrabajo
                                : getHolidayCalendarIcon(ev)
                            }
                            alt={
                              isMyBirthdayCalendarEvent(ev)
                                ? 'Mi cumpleaños'
                                : specialMatch
                                ? specialMatch.label
                                : isDayOffCalendarEvent(ev)
                                ? 'No trabajo'
                                : 'Feriado'
                            }
                            framed
                            className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl shrink-0"
                          />
                        );
                      })()}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#4A2E1B] truncate">
                          {ev.anticipateHeadline}
                        </p>
                        {st && (
                          <p className="text-[10.5px] text-[#7B583E]">{formatStateBadge(st)}</p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onRestoreAlert(key)}
                      className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[10.5px] font-display font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reactivar</span>
                    </button>
                  </div>
                );
              })}

              {resolvedPendingAuto.map((ev) => {
                const rulePeriod = getAutomationRulePeriodKey(ev.rule.cadence, currentPeriod);
                const key = makeAutomationRuleAlertKey(ev.rule.id, rulePeriod);
                const st = stateByKey.get(key);
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-[#4A2E1B]/15 bg-[#FBF5E6]/70 px-3 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#4A2E1B] truncate">{ev.rule.name}</p>
                      {st && (
                        <p className="text-[10.5px] text-[#7B583E]">{formatStateBadge(st)}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void onRestoreAlert(key)}
                      className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[10.5px] font-display font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reactivar</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeReminders.length === 0 &&
        !showInvoiceShortcut &&
        activeCalEvents.length === 0 &&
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
