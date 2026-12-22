import type { AutomationOverview } from './automationEngine.ts';
import type { CalendarEventsOverview } from './googleCalendar.ts';
import type { PaymentRemindersOverview } from './paymentReminders.ts';
import type { AlertState, SectionId } from '../types.ts';

const ALERTS_DB_NAME = 'cely_native_alerts_v1';
const ALERTS_STORE_NAME = 'state';
const ALERTS_KEY = 'snapshot';
const NOTIFIED_LOG_KEY = 'notifiedLog';
const NOTIF_PREF_KEY = 'cely_native_notif_enabled_v1';
const DISCREET_NOTIFS_KEY = 'cely_discreet_notifs_v1';
const ALERT_STATES_CACHE_PREFIX = 'cely_alert_states_cache_v1_';

export type NativeNotificationPermissionState =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported';

export interface InAppAlertItem {
  id: string;
  severity: 'urgent' | 'warning' | 'info';
  title: string;
  body: string;
  targetSection: SectionId;
  actionLabel: string;
  tag: string;
  period: string;
}

export interface AlertsSnapshotForWorker {
  updatedAt: string;
  notificationsEnabled: boolean;
  discreetNotifications?: boolean;
  paidPeriod: string;
  paidReminderIds: string[];
  invoicesPeriod: string;
  monthInvoicesCount: number;
  suppressedAlertKeys?: Record<string, number>;
  reminders: {
    id: string;
    name: string;
    dueDay: number;
    advanceDays: number;
    requiresInvoiceCheck: boolean;
    enabled: boolean;
  }[];
  calendarEvents: {
    id: string;
    title: string;
    startDate: string;
    dateLabelEs: string;
    kind: string;
  }[];
}

function cleanAlertPart(raw: string): string {
  return (raw || '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function buildAlertKeyWithSuffix(prefix: string, rawId: string, rawSuffix: string): string {
  const cleanSuffix = cleanAlertPart(rawSuffix);
  const head = `${prefix}_`;
  const tail = cleanSuffix ? `_${cleanSuffix}` : '';
  const maxIdLen = Math.max(8, 120 - head.length - tail.length);
  const cleanId = cleanAlertPart(rawId).slice(0, maxIdLen);
  return `${head}${cleanId}${tail}`.slice(0, 120);
}

export function makeReminderAlertKey(reminderId: string, period: string): string {
  return buildAlertKeyWithSuffix('rem', reminderId, period);
}

export function makeCalendarAlertKey(eventId: string, startDate: string): string {
  return buildAlertKeyWithSuffix('cal', eventId, startDate);
}

export function makeAutomationSummaryAlertKey(period: string): string {
  return `auto_${cleanAlertPart(period)}`.slice(0, 120);
}

export function makeAutomationRuleAlertKey(ruleId: string, period: string): string {
  return buildAlertKeyWithSuffix('autorule', ruleId, period);
}

export function makeRetirementAlertKey(year: string | number): string {
  return `retiro_check_${cleanAlertPart(String(year))}`.slice(0, 120);
}

export function loadLocalAlertStates(uid: string): AlertState[] {
  if (!uid || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${ALERT_STATES_CACHE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is AlertState =>
        Boolean(x) &&
        typeof x.alertKey === 'string' &&
        (x.status === 'done' || x.status === 'dismissed' || x.status === 'snoozed')
    );
  } catch {
    return [];
  }
}

export function saveLocalAlertStates(uid: string, list: AlertState[]): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    const compact = list
      .filter((x) => x && typeof x.alertKey === 'string')
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
      .slice(0, 400);
    window.localStorage.setItem(`${ALERT_STATES_CACHE_PREFIX}${uid}`, JSON.stringify(compact));
  } catch {
    // Ignore storage quota issues
  }
}

export function mergeAlertStates(remote: AlertState[], local: AlertState[]): AlertState[] {
  const byKey = new Map<string, AlertState>();
  const upsert = (entry: AlertState) => {
    const key = entry.alertKey || entry.id;
    if (!key) return;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, entry);
      return;
    }
    const prevMs = Number(prev.updatedAtMs || 0);
    const nextMs = Number(entry.updatedAtMs || 0);
    if (nextMs >= prevMs) {
      byKey.set(key, entry);
    }
  };
  for (const r of remote) upsert(r);
  for (const l of local) upsert(l);
  return Array.from(byKey.values()).sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
}

export function isAlertSuppressed(
  alertKey: string,
  alertStates: AlertState[],
  nowMs = Date.now()
): boolean {
  const match = alertStates.find((s) => s.alertKey === alertKey || s.id === alertKey);
  if (!match) return false;
  if (match.status === 'done' || match.status === 'dismissed') return true;
  if (match.status === 'snoozed') {
    return (match.snoozeUntilMs || 0) > nowMs;
  }
  return false;
}

function getTodayIsoLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getNativeNotificationPermission(): NativeNotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function isNativeNotificationPreferred(): boolean {
  try {
    const raw = window.localStorage.getItem(NOTIF_PREF_KEY);
    return raw !== '0';
  } catch {
    return true;
  }
}

export function setNativeNotificationPreferred(enabled: boolean): void {
  try {
    window.localStorage.setItem(NOTIF_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage issues
  }
}

export function isDiscreetNotificationsEnabled(): boolean {
  try {
    return (
      typeof window !== 'undefined' && window.localStorage.getItem(DISCREET_NOTIFS_KEY) === '1'
    );
  } catch {
    return false;
  }
}

export function setDiscreetNotificationsEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      if (enabled) {
        window.localStorage.setItem(DISCREET_NOTIFS_KEY, '1');
      } else {
        window.localStorage.removeItem(DISCREET_NOTIFS_KEY);
      }
    }
  } catch {
    // Ignore storage issues
  }
}

function openAlertsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(ALERTS_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ALERTS_STORE_NAME)) {
        db.createObjectStore(ALERTS_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openAlertsDb();
    const val = await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(ALERTS_STORE_NAME, 'readonly');
      const req = tx.objectStore(ALERTS_STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return val;
  } catch {
    return null;
  }
}

async function idbSet(key: string, value: unknown): Promise<void> {
  try {
    const db = await openAlertsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(ALERTS_STORE_NAME, 'readwrite');
      tx.objectStore(ALERTS_STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB issues
  }
}

async function idbDelete(key: string): Promise<void> {
  try {
    const db = await openAlertsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(ALERTS_STORE_NAME, 'readwrite');
      tx.objectStore(ALERTS_STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB issues
  }
}

export interface RetirementAlertContext {
  currentAge: number;
  femaleAge: number;
  requiredYears: number;
  hasRetirementJar: boolean;
  retirementJarName?: string;
  retirementSavedArs: number;
}

export function buildInAppAlerts(params: {
  remindersOverview: PaymentRemindersOverview;
  calendarOverview: CalendarEventsOverview;
  automationOverview: AutomationOverview;
  retirementContext?: RetirementAlertContext;
  alertStates?: AlertState[];
  nowMs?: number;
}): InAppAlertItem[] {
  const alerts: InAppAlertItem[] = [];
  const { remindersOverview, calendarOverview, automationOverview, retirementContext } = params;
  const alertStates = params.alertStates || [];
  const nowMs = params.nowMs ?? Date.now();
  const period = remindersOverview.currentPeriod;

  for (const item of remindersOverview.urgentItems) {
    if (item.paidThisMonth && !item.requiresInvoiceCheck) continue;
    const alertKey = makeReminderAlertKey(item.id, period);
    if (isAlertSuppressed(alertKey, alertStates, nowMs)) continue;

    let severity: InAppAlertItem['severity'] = 'warning';
    let title = `Próximo vencimiento: ${item.name}`;

    if (item.status === 'overdue') {
      severity = 'urgent';
      title = `Vencimiento atrasado: ${item.name}`;
    } else if (item.status === 'due_today') {
      severity = 'urgent';
      title = `Vence hoy: ${item.name}`;
    } else if (item.paidThisMonth && item.requiresInvoiceCheck && !item.hasInvoicesThisMonth) {
      severity = 'warning';
      title = `Facturación de ${remindersOverview.currentPeriodLabel}`;
    }

    const needsInvoiceAction = item.requiresInvoiceCheck && !item.hasInvoicesThisMonth;
    alerts.push({
      id: alertKey,
      severity,
      title,
      body: item.shortAlertText,
      targetSection: needsInvoiceAction ? 'facturacion' : 'avisos',
      actionLabel: needsInvoiceAction ? 'Ir a Facturas' : 'Ver avisos',
      tag: `cely-rem-${item.id}-${period}`,
      period,
    });
  }

  for (const ev of (calendarOverview.anticipationEvents || []).slice(0, 3)) {
    const alertKey = makeCalendarAlertKey(ev.id, ev.startDate);
    if (isAlertSuppressed(alertKey, alertStates, nowMs)) continue;
    alerts.push({
      id: alertKey,
      severity: ev.daysUntil <= 1 ? 'urgent' : 'info',
      title: ev.anticipateHeadline,
      body: ev.proactiveQuestion,
      targetSection: 'avisos',
      actionLabel: 'Ver agenda',
      tag: `cely-cal-${ev.id}`,
      period,
    });
  }

  if (automationOverview.dueNowRules.length > 0) {
    const alertKey = makeAutomationSummaryAlertKey(period);
    if (!isAlertSuppressed(alertKey, alertStates, nowMs)) {
      const names = automationOverview.dueNowRules
        .slice(0, 3)
        .map((r) => r.rule.name)
        .join(', ');
      alerts.push({
        id: alertKey,
        severity: 'info',
        title: `Automatizaciones en fecha (${automationOverview.dueNowRules.length})`,
        body: `Ya podés registrar con un toque: ${names}.`,
        targetSection: 'avisos',
        actionLabel: 'Revisar',
        tag: `cely-auto-${period}`,
        period,
      });
    }
  }

  if (retirementContext) {
    const currentYear = period.slice(0, 4);
    const alertKey = makeRetirementAlertKey(currentYear);
    if (!isAlertSuppressed(alertKey, alertStates, nowMs)) {
      const yearsLeft = Math.max(0, retirementContext.femaleAge - retirementContext.currentAge);
      const jarNote = retirementContext.hasRetirementJar
        ? `Revisá tu frasquito ${retirementContext.retirementJarName ? `«${retirementContext.retirementJarName}» ` : ''}y tus aportes en Mi ANSES.`
        : `Creá un frasquito de retiro separado en Metas y revisá tus aportes en Mi ANSES.`;

      if (retirementContext.currentAge >= retirementContext.femaleAge) {
        alerts.push({
          id: alertKey,
          severity: 'urgent',
          title: `Jubilación: ya tenés ${retirementContext.currentAge} años`,
          body: `Ya alcanzaste la edad jubilatoria de referencia (${retirementContext.femaleAge} años). Pedile a Clara el paso a paso actualizado para iniciar el trámite en ANSES.`,
          targetSection: 'asistente',
          actionLabel: 'Ver pasos',
          tag: `cely-retiro-${currentYear}`,
          period,
        });
      } else if (yearsLeft <= 1) {
        alerts.push({
          id: alertKey,
          severity: 'warning',
          title: `Pre-jubilación: falta ${yearsLeft === 0 ? 'menos de 1 año' : '1 año'}`,
          body: `Es momento de controlar tu Historia Laboral en Mi ANSES y pedir el Reconocimiento de Servicios. ${jarNote}`,
          targetSection: 'asistente',
          actionLabel: 'Hablar con Clara',
          tag: `cely-retiro-${currentYear}`,
          period,
        });
      } else if (yearsLeft <= 5) {
        alerts.push({
          id: alertKey,
          severity: 'info',
          title: `Plan jubilatorio: faltan ${yearsLeft} años`,
          body: `Chequeá tus años hacia los ${retirementContext.requiredYears} de aportes y fortalecé tu ahorro de retiro. ${jarNote}`,
          targetSection: 'asistente',
          actionLabel: 'Ver con Clara',
          tag: `cely-retiro-${currentYear}`,
          period,
        });
      } else {
        alerts.push({
          id: alertKey,
          severity: 'info',
          title: `Chequeo anual jubilación (${retirementContext.currentAge} años · faltan ${yearsLeft})`,
          body: `${jarNote} Clara puede asesorarte según normas ANSES vigentes.`,
          targetSection: 'asistente',
          actionLabel: 'Preguntar a Clara',
          tag: `cely-retiro-${currentYear}`,
          period,
        });
      }
    }
  }

  const order = { urgent: 0, warning: 1, info: 2 };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}

export async function syncWorkerAlertsSnapshot(params: {
  remindersOverview: PaymentRemindersOverview;
  calendarOverview: CalendarEventsOverview;
  notificationsEnabled: boolean;
  alertStates?: AlertState[];
}): Promise<void> {
  const { remindersOverview, calendarOverview, notificationsEnabled } = params;
  const paidReminderIds = remindersOverview.items
    .filter((i) => i.paidThisMonth)
    .map((i) => i.id);

  const suppressedAlertKeys: Record<string, number> = {};
  for (const st of params.alertStates || []) {
    if (st.status === 'done' || st.status === 'dismissed') {
      suppressedAlertKeys[st.alertKey] = Number.MAX_SAFE_INTEGER;
    } else if (st.status === 'snoozed' && (st.snoozeUntilMs || 0) > Date.now()) {
      suppressedAlertKeys[st.alertKey] = st.snoozeUntilMs;
    }
  }

  const snapshot: AlertsSnapshotForWorker = {
    updatedAt: new Date().toISOString(),
    notificationsEnabled,
    discreetNotifications: isDiscreetNotificationsEnabled(),
    paidPeriod: remindersOverview.currentPeriod,
    paidReminderIds,
    invoicesPeriod: remindersOverview.currentPeriod,
    monthInvoicesCount: remindersOverview.monthInvoicesCount,
    suppressedAlertKeys,
    reminders: remindersOverview.items.map((item) => ({
      id: item.id,
      name: item.name,
      dueDay: item.dueDay,
      advanceDays: item.advanceDays,
      requiresInvoiceCheck: item.requiresInvoiceCheck,
      enabled: item.enabled,
    })),
    calendarEvents: (calendarOverview.anticipationEvents || []).map((ev) => ({
      id: ev.id,
      title: ev.title,
      startDate: ev.startDate,
      dateLabelEs: ev.dateLabelEs,
      kind: ev.kind,
    })),
  };

  await idbSet(ALERTS_KEY, snapshot);
}

export async function clearWorkerAlertsSnapshot(): Promise<void> {
  await Promise.all([idbDelete(ALERTS_KEY), idbDelete(NOTIFIED_LOG_KEY)]);
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      reg.active?.postMessage({ type: 'CLEAR_PRIVATE_ALERTS' });
    } catch {
      // Ignore if SW not ready
    }
  }
}

export async function registerBackgroundAlertSync(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const regWithSync = reg as ServiceWorkerRegistration & {
      periodicSync?: {
        register: (tag: string, options?: { minInterval?: number }) => Promise<void>;
      };
    };
    if (regWithSync.periodicSync) {
      await regWithSync.periodicSync.register('cely-due-dates-check', {
        minInterval: 12 * 60 * 60 * 1000,
      });
      return true;
    }
  } catch {
    // Periodic background sync is optional (Chromium PWA when installed)
  }
  return false;
}

export async function showNativeSystemNotification(params: {
  title: string;
  body: string;
  tag: string;
  url?: string;
  renotify?: boolean;
}): Promise<boolean> {
  if (getNativeNotificationPermission() !== 'granted') return false;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready.catch(() => null);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(params.title, {
          body: params.body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: params.tag,
          data: { url: params.url || '/#avisos' },
        });
        return true;
      }
    }
  } catch {
    // Fallback to Notification constructor on desktop browsers if SW isn't active yet
  }

  try {
    const notif = new Notification(params.title, {
      body: params.body,
      icon: '/pwa-192x192.png',
      tag: params.tag,
    });
    notif.onclick = () => {
      window.focus();
      if (params.url) {
        window.location.hash = params.url.replace(/^\/?#?/, '#');
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function dispatchDueNativeNotifications(alerts: InAppAlertItem[]): Promise<void> {
  if (getNativeNotificationPermission() !== 'granted' || !isNativeNotificationPreferred()) {
    return;
  }
  const deliverable = alerts.filter((a) => a.severity === 'urgent' || a.severity === 'warning');
  if (deliverable.length === 0) return;

  const today = getTodayIsoLocal();
  const log = (await idbGet<Record<string, string>>(NOTIFIED_LOG_KEY)) || {};
  let changed = false;

  const discreet = isDiscreetNotificationsEnabled();
  for (const alert of deliverable.slice(0, 3)) {
    const dedupeKey = alert.tag || alert.id;
    if (log[dedupeKey] === today) continue;
    const sent = await showNativeSystemNotification({
      title: discreet ? 'Aviso privado de Clara' : alert.title,
      body: discreet
        ? 'Tenés un vencimiento o recordatorio para revisar dentro de tu espacio privado.'
        : alert.body,
      tag: alert.tag,
      url: `/#${alert.targetSection}`,
    });
    if (sent) {
      log[dedupeKey] = today;
      changed = true;
    }
  }

  if (changed) {
    const recent = Object.entries(log).slice(-40);
    await idbSet(NOTIFIED_LOG_KEY, Object.fromEntries(recent));
  }
}

export async function requestAndEnableNativeNotifications(): Promise<{
  permission: NativeNotificationPermissionState;
  periodicSyncRegistered: boolean;
}> {
  const current = getNativeNotificationPermission();
  if (current === 'unsupported') {
    return { permission: 'unsupported', periodicSyncRegistered: false };
  }

  const next = current === 'granted' ? 'granted' : await Notification.requestPermission();
  if (next === 'granted') {
    setNativeNotificationPreferred(true);
    const periodicSyncRegistered = await registerBackgroundAlertSync();
    await showNativeSystemNotification({
      title: 'Avisos de Clara activados',
      body: 'Te voy a avisar tus vencimientos, facturas y recordatorios como una app nativa.',
      tag: 'cely-notif-enabled',
      url: '/#avisos',
      renotify: true,
    });
    return { permission: 'granted', periodicSyncRegistered };
  }

  return { permission: next, periodicSyncRegistered: false };
}
