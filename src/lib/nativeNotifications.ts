import type { AutomationOverview } from './automationEngine.ts';
import type { CalendarEventsOverview } from './googleCalendar.ts';
import type { PaymentRemindersOverview } from './paymentReminders.ts';
import {
  addDaysYmd,
  createChristmasEventForYear,
  createMyBirthdayEventForYear,
  createNewYearEventForYear,
  formatAgendaDateEs,
  formatYmdLocal,
  getAgendaItemIcon,
  getBirthdayCalendarIcon,
  getHolidayCalendarIcon,
  isChristmasCalendarEvent,
  isMyBirthdayCalendarEvent,
  isNewYearCalendarEvent,
  timeToMinutes,
} from './agendaHelpers.ts';
import { ILLUSTRATIONS, type AgendaItem, type AlertState, type SectionId } from '../types.ts';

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
  targetItemId?: string;
  iconSrc?: string;
  actionLabel: string;
  tag: string;
  period: string;
  notifyExternally?: boolean;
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
    iconSrc?: string;
  }[];
  agendaItems?: {
    id: string;
    kind: string;
    title: string;
    date: string;
    startTime: string;
    completed: boolean;
    recurrence: string;
    iconSrc?: string;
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

export function makeAgendaAlertKey(itemId: string, dateOrPeriod: string): string {
  return buildAlertKeyWithSuffix('agenda', itemId, dateOrPeriod);
}

export function makeAutomationSummaryAlertKey(period: string): string {
  return `auto_${cleanAlertPart(period)}`.slice(0, 120);
}

export function makeAutomationRuleAlertKey(ruleId: string, period: string): string {
  return buildAlertKeyWithSuffix('autorule', ruleId, period);
}

export function getIsoWeekKey(ymd: string): string {
  const parts = String(ymd || '').slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || !parts[0]) return String(ymd || '').slice(0, 10);
  const utc = new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, parts[2] || 1));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getAutomationRulePeriodKey(
  cadence: string | undefined,
  currentPeriod: string,
  todayYmd = formatYmdLocal(new Date())
): string {
  if (cadence === 'weekly') {
    return getIsoWeekKey(todayYmd);
  }
  if (cadence === 'biweekly') {
    const day = Number(String(todayYmd).slice(8, 10)) || 1;
    return `${currentPeriod}-${day <= 15 ? 'Q1' : 'Q2'}`;
  }
  return currentPeriod;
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

function isAnnualAgendaHeuristic(item: {
  title?: string;
  description?: string;
  category?: string;
}): boolean {
  if (item.category === 'cumpleanos') return true;
  const text = `${item.title || ''} ${item.description || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\b(cumple|cumpleanos)\b/.test(text);
}

function clampDateForYearMonth(year: number, month1To12: number, desiredDay: number): string {
  const daysInMonth = new Date(year, month1To12, 0).getDate();
  const safeDay = Math.min(Math.max(1, desiredDay), daysInMonth);
  return `${year}-${String(month1To12).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

function resolveEffectiveAgendaOccurrence(
  item: {
    date: string;
    recurrence?: string;
    title?: string;
    description?: string;
    category?: string;
  },
  todayYmd: string,
  minDays = -3,
  maxDays = 1
): { occurrenceDate: string; periodKey: string; daysUntil: number; recurrenceKind: string } | null {
  const baseDate = String(item.date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(baseDate)) return null;

  const rec = item.recurrence || 'none';
  if (rec === 'yearly' || (rec === 'none' && isAnnualAgendaHeuristic(item))) {
    const mm = Number(baseDate.slice(5, 7));
    const dd = Number(baseDate.slice(8, 10));
    const curYear = Number(todayYmd.slice(0, 4));
    for (const y of [curYear - 1, curYear, curYear + 1]) {
      const cand = clampDateForYearMonth(y, mm, dd);
      if (cand < baseDate) continue;
      const diff = getLocalDaysDiff(todayYmd, cand);
      if (diff >= minDays && diff <= maxDays) {
        return {
          occurrenceDate: cand,
          periodKey: String(y),
          daysUntil: diff,
          recurrenceKind: 'yearly',
        };
      }
    }
    return null;
  }

  if (rec === 'none') {
    const diff = getLocalDaysDiff(todayYmd, baseDate);
    if (diff < minDays || diff > maxDays) return null;
    return { occurrenceDate: baseDate, periodKey: baseDate, daysUntil: diff, recurrenceKind: 'none' };
  }

  if (rec === 'daily') {
    if (todayYmd < baseDate) {
      const diff = getLocalDaysDiff(todayYmd, baseDate);
      if (diff < minDays || diff > maxDays) return null;
      return { occurrenceDate: baseDate, periodKey: baseDate, daysUntil: diff, recurrenceKind: 'daily' };
    }
    return { occurrenceDate: todayYmd, periodKey: todayYmd, daysUntil: 0, recurrenceKind: 'daily' };
  }

  if (rec === 'weekly') {
    const baseDiff = getLocalDaysDiff(baseDate, todayYmd);
    if (baseDiff < -maxDays) return null;
    const weeks = Math.max(0, Math.round(baseDiff / 7));
    for (const k of [Math.max(0, weeks - 1), weeks, weeks + 1]) {
      const cand = addDaysYmd(baseDate, k * 7);
      if (cand < baseDate) continue;
      const diff = getLocalDaysDiff(todayYmd, cand);
      if (diff >= minDays && diff <= maxDays) {
        return {
          occurrenceDate: cand,
          periodKey: getIsoWeekKey(cand),
          daysUntil: diff,
          recurrenceKind: 'weekly',
        };
      }
    }
    return null;
  }

  if (rec === 'monthly') {
    const desiredDay = Number(baseDate.slice(8, 10));
    const curY = Number(todayYmd.slice(0, 4));
    const curM = Number(todayYmd.slice(5, 7));
    const offsets = [-1, 0, 1];
    for (const off of offsets) {
      const d = new Date(curY, curM - 1 + off, 1);
      const y = d.getFullYear();
      const m = d.getMonth() + 1;
      const cand = clampDateForYearMonth(y, m, desiredDay);
      if (cand < baseDate) continue;
      const diff = getLocalDaysDiff(todayYmd, cand);
      if (diff >= minDays && diff <= maxDays) {
        return {
          occurrenceDate: cand,
          periodKey: cand.slice(0, 7),
          daysUntil: diff,
          recurrenceKind: 'monthly',
        };
      }
    }
    return null;
  }

  const diff = getLocalDaysDiff(todayYmd, baseDate);
  if (diff < minDays || diff > maxDays) return null;
  return { occurrenceDate: baseDate, periodKey: baseDate, daysUntil: diff, recurrenceKind: 'none' };
}

function getLocalDaysDiff(fromYmd: string, toYmd: string): number {
  const [fy, fm, fd] = fromYmd.split('-').map(Number);
  const [ty, tm, td] = toYmd.split('-').map(Number);
  const fromMid = new Date(fy, (fm || 1) - 1, fd || 1, 0, 0, 0, 0).getTime();
  const toMid = new Date(ty, (tm || 1) - 1, td || 1, 0, 0, 0, 0).getTime();
  return Math.round((toMid - fromMid) / (24 * 60 * 60 * 1000));
}

function collectBuiltInAnnualAlertEvents(todayYmd: string): {
  id: string;
  title: string;
  startDate: string;
  daysUntil: number;
  dateLabelEs: string;
  kind: 'birthday' | 'holiday';
  iconSrc: string;
}[] {
  const year = Number(todayYmd.slice(0, 4)) || new Date().getFullYear();
  const candidates = [
    createMyBirthdayEventForYear(year),
    createMyBirthdayEventForYear(year + 1),
    createChristmasEventForYear(year),
    createNewYearEventForYear(year),
    createNewYearEventForYear(year + 1),
  ];
  const out: {
    id: string;
    title: string;
    startDate: string;
    daysUntil: number;
    dateLabelEs: string;
    kind: 'birthday' | 'holiday';
    iconSrc: string;
  }[] = [];
  for (const ev of candidates) {
    const daysUntil = getLocalDaysDiff(todayYmd, ev.startDate);
    if (daysUntil >= 0 && daysUntil <= 3) {
      out.push({
        id: ev.id,
        title: ev.title,
        startDate: ev.startDate,
        daysUntil,
        dateLabelEs: formatAgendaDateEs(ev.startDate),
        kind: ev.kind === 'birthday' ? 'birthday' : 'holiday',
        iconSrc: isMyBirthdayCalendarEvent(ev)
          ? ILLUSTRATIONS.agendaMiCumpleanos
          : getHolidayCalendarIcon(ev),
      });
    }
  }
  return out;
}

export function buildInAppAlerts(params: {
  remindersOverview: PaymentRemindersOverview;
  calendarOverview: CalendarEventsOverview;
  automationOverview: AutomationOverview;
  agendaItems?: AgendaItem[];
  retirementContext?: RetirementAlertContext;
  alertStates?: AlertState[];
  nowMs?: number;
}): InAppAlertItem[] {
  const alerts: InAppAlertItem[] = [];
  const {
    remindersOverview,
    calendarOverview,
    automationOverview,
    agendaItems = [],
    retirementContext,
  } = params;
  const alertStates = params.alertStates || [];
  const nowMs = params.nowMs ?? Date.now();
  const nowDate = new Date(nowMs);
  const todayYmd = formatYmdLocal(nowDate);
  const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  const period = remindersOverview.currentPeriod;

  // 1) Payment & Invoice reminders (recurring monthly)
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
      iconSrc: item.requiresInvoiceCheck ? ILLUSTRATIONS.facturacion : ILLUSTRATIONS.avisos,
      actionLabel: needsInvoiceAction ? 'Ir a Facturas' : 'Ver avisos',
      tag: `cely-rem-${item.id}-${period}`,
      period,
      notifyExternally: true,
    });
  }

  // 2) Local Agenda items: Events, Tasks & Reminders (100% offline-first!)
  const activeAgenda = agendaItems
    .filter((i) => !i.completed && i.syncState !== 'pending_delete' && i.date)
    .sort((a, b) => {
      const cmpD = a.date.localeCompare(b.date);
      if (cmpD !== 0) return cmpD;
      return (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
    });

  let addedAgendaCount = 0;
  for (const item of activeAgenda) {
    if (addedAgendaCount >= 5) break;
    if (item.kind === 'note') continue;

    const occ = resolveEffectiveAgendaOccurrence(item, todayYmd, -3, 1);
    if (!occ) continue;
    const { occurrenceDate, periodKey, daysUntil } = occ;
    if (daysUntil === 1 && item.kind === 'task') continue;

    const alertKey = makeAgendaAlertKey(item.id, periodKey);
    if (isAlertSuppressed(alertKey, alertStates, nowMs)) continue;

    const startMin = item.startTime ? timeToMinutes(item.startTime) : null;
    let severity: InAppAlertItem['severity'] = 'info';
    let whenText = '';
    if (daysUntil < 0) {
      severity = 'warning';
      whenText = `Pendiente del ${formatAgendaDateEs(occurrenceDate)}`;
    } else if (daysUntil === 0) {
      if (startMin !== null && startMin <= nowMinutes + 60) {
        severity = 'urgent';
        whenText =
          startMin < nowMinutes - 15
            ? `Era hoy a las ${item.startTime}`
            : `Hoy a las ${item.startTime}`;
      } else {
        severity = item.kind === 'reminder' || item.priority === 'alta' ? 'warning' : 'info';
        whenText = item.startTime ? `Hoy a las ${item.startTime}` : 'Es hoy';
      }
    } else {
      severity = 'info';
      whenText = item.startTime ? `Mañana a las ${item.startTime}` : 'Es mañana';
    }

    const kindLabel =
      item.kind === 'event' ? 'Evento' : item.kind === 'reminder' ? 'Recordatorio' : 'Tarea';

    alerts.push({
      id: alertKey,
      severity,
      title: `${kindLabel}: ${item.title}`,
      body: item.description ? `${whenText} · ${item.description}` : whenText,
      targetSection: 'agenda',
      targetItemId: item.id,
      iconSrc: getAgendaItemIcon({ ...item, date: occurrenceDate }),
      actionLabel: 'Ver agenda',
      tag: `cely-agenda-${item.id}-${periodKey}`,
      period: periodKey,
      notifyExternally: daysUntil <= 0 || item.kind === 'reminder' || item.kind === 'event',
    });
    addedAgendaCount += 1;
  }

  // 3) Google Calendar events (next 7 days) + built-in annual dates offline (Aug 20, Navidad, Año Nuevo)
  const calUpcoming = calendarOverview.anticipationEvents || [];
  const seenSpecialDates = new Set<string>();
  for (const ev of calUpcoming.slice(0, 4)) {
    const alertKey = makeCalendarAlertKey(ev.id, ev.startDate);
    seenSpecialDates.add(`${ev.startDate}:${ev.kind}`);
    if (isAlertSuppressed(alertKey, alertStates, nowMs)) continue;
    const iconSrc = isMyBirthdayCalendarEvent(ev)
      ? ILLUSTRATIONS.agendaMiCumpleanos
      : isNewYearCalendarEvent(ev)
      ? ILLUSTRATIONS.agendaAnoNuevo
      : isChristmasCalendarEvent(ev)
      ? ILLUSTRATIONS.agendaNavidad
      : ev.kind === 'birthday'
      ? getBirthdayCalendarIcon(ev)
      : ev.kind === 'holiday'
      ? getHolidayCalendarIcon(ev)
      : ILLUSTRATIONS.agendaEvento;
    alerts.push({
      id: alertKey,
      severity: ev.daysUntil <= 1 ? 'urgent' : 'info',
      title: ev.anticipateHeadline,
      body: ev.proactiveQuestion,
      targetSection: 'avisos',
      iconSrc,
      actionLabel: 'Ver agenda',
      tag: `cely-cal-${ev.id}-${ev.startDate}`,
      period: ev.startDate,
      notifyExternally: ev.daysUntil <= 3,
    });
  }

  for (const special of collectBuiltInAnnualAlertEvents(todayYmd)) {
    if (seenSpecialDates.has(`${special.startDate}:${special.kind}`)) continue;
    const alertKey = makeCalendarAlertKey(special.id, special.startDate);
    if (isAlertSuppressed(alertKey, alertStates, nowMs)) continue;
    const whenTxt =
      special.daysUntil === 0
        ? '¡Es hoy!'
        : special.daysUntil === 1
        ? '¡Es mañana!'
        : `Faltan ${special.daysUntil} días (${special.dateLabelEs}).`;
    alerts.push({
      id: alertKey,
      severity: special.daysUntil <= 1 ? 'warning' : 'info',
      title:
        special.kind === 'birthday'
          ? `🎂 ${special.title}`
          : `${special.title}`,
      body: `${whenTxt} Tocá OK o X para ocultarlo hasta el año próximo.`,
      targetSection: 'agenda',
      iconSrc: special.iconSrc,
      actionLabel: 'Ver agenda',
      tag: `cely-cal-${special.id}`,
      period: special.startDate.slice(0, 4),
      notifyExternally: true,
    });
  }

  // 4) Automation rules due now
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
        iconSrc: ILLUSTRATIONS.avisos,
        actionLabel: 'Revisar',
        tag: `cely-auto-${period}`,
        period,
        notifyExternally: false,
      });
    }
  }

  // 5) Annual retirement check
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
          iconSrc: ILLUSTRATIONS.jubilacion,
          actionLabel: 'Ver pasos',
          tag: `cely-retiro-${currentYear}`,
          period: currentYear,
          notifyExternally: true,
        });
      } else if (yearsLeft <= 1) {
        alerts.push({
          id: alertKey,
          severity: 'warning',
          title: `Pre-jubilación: falta ${yearsLeft === 0 ? 'menos de 1 año' : '1 año'}`,
          body: `Es momento de controlar tu Historia Laboral en Mi ANSES y pedir el Reconocimiento de Servicios. ${jarNote}`,
          targetSection: 'asistente',
          iconSrc: ILLUSTRATIONS.jubilacion,
          actionLabel: 'Hablar con Clara',
          tag: `cely-retiro-${currentYear}`,
          period: currentYear,
          notifyExternally: true,
        });
      } else if (yearsLeft <= 5) {
        alerts.push({
          id: alertKey,
          severity: 'info',
          title: `Plan jubilatorio: faltan ${yearsLeft} años`,
          body: `Chequeá tus años hacia los ${retirementContext.requiredYears} de aportes y fortalecé tu ahorro de retiro. ${jarNote}`,
          targetSection: 'asistente',
          iconSrc: ILLUSTRATIONS.jubilacion,
          actionLabel: 'Ver con Clara',
          tag: `cely-retiro-${currentYear}`,
          period: currentYear,
          notifyExternally: false,
        });
      } else {
        alerts.push({
          id: alertKey,
          severity: 'info',
          title: `Chequeo anual jubilación (${retirementContext.currentAge} años · faltan ${yearsLeft})`,
          body: `${jarNote} Clara puede asesorarte según normas ANSES vigentes.`,
          targetSection: 'asistente',
          iconSrc: ILLUSTRATIONS.jubilacion,
          actionLabel: 'Preguntar a Clara',
          tag: `cely-retiro-${currentYear}`,
          period: currentYear,
          notifyExternally: false,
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
  agendaItems?: AgendaItem[];
  notificationsEnabled: boolean;
  alertStates?: AlertState[];
}): Promise<void> {
  const { remindersOverview, calendarOverview, agendaItems = [], notificationsEnabled } = params;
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

  const todayYmd = getTodayIsoLocal();
  const horizonMax = addDaysYmd(todayYmd, 14);
  const horizonMin = addDaysYmd(todayYmd, -3);

  const calEventsForWorker = (calendarOverview.anticipationEvents || []).map((ev) => ({
    id: ev.id,
    title: ev.title,
    startDate: ev.startDate,
    dateLabelEs: ev.dateLabelEs,
    kind: ev.kind,
    iconSrc: isMyBirthdayCalendarEvent(ev)
      ? ILLUSTRATIONS.agendaMiCumpleanos
      : isNewYearCalendarEvent(ev)
      ? ILLUSTRATIONS.agendaAnoNuevo
      : isChristmasCalendarEvent(ev)
      ? ILLUSTRATIONS.agendaNavidad
      : ev.kind === 'birthday'
      ? getBirthdayCalendarIcon(ev)
      : ev.kind === 'holiday'
      ? getHolidayCalendarIcon(ev)
      : '/pwa-192x192.png',
  }));

  for (const special of collectBuiltInAnnualAlertEvents(todayYmd)) {
    if (!calEventsForWorker.some((c) => c.startDate === special.startDate && c.kind === special.kind)) {
      calEventsForWorker.push({
        id: special.id,
        title: special.title,
        startDate: special.startDate,
        dateLabelEs: special.dateLabelEs,
        kind: special.kind,
        iconSrc: special.iconSrc,
      });
    }
  }

  const agendaForWorker = agendaItems
    .filter((i) => {
      if (i.completed || i.syncState === 'pending_delete' || i.kind === 'note' || !i.date) {
        return false;
      }
      if (i.recurrence && i.recurrence !== 'none') return true;
      if (isAnnualAgendaHeuristic(i)) return true;
      return i.date >= horizonMin && i.date <= horizonMax;
    })
    .slice(0, 80)
    .map((i) => {
      const annual = i.recurrence === 'none' && isAnnualAgendaHeuristic(i);
      const effectiveOcc = resolveEffectiveAgendaOccurrence(i, todayYmd, -3, 14);
      return {
        id: i.id,
        kind: i.kind,
        title: i.title,
        date: effectiveOcc ? effectiveOcc.occurrenceDate : i.date,
        startTime: i.startTime || '',
        completed: Boolean(i.completed),
        recurrence: annual ? 'yearly' : i.recurrence || 'none',
        iconSrc: getAgendaItemIcon({
          ...i,
          date: effectiveOcc ? effectiveOcc.occurrenceDate : i.date,
        }),
      };
    });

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
    calendarEvents: calEventsForWorker,
    agendaItems: agendaForWorker,
  };

  await idbSet(ALERTS_KEY, snapshot);
}

async function getReadyServiceWorkerWithTimeout(
  timeoutMs = 2500
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => {
        window.setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  }
}

export async function triggerWorkerDueCheck(): Promise<void> {
  const reg = await getReadyServiceWorkerWithTimeout(2000);
  try {
    reg?.active?.postMessage({ type: 'CHECK_DUE_NOTIFICATIONS_NOW' });
  } catch {
    // Ignore if SW not ready yet
  }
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
  icon?: string;
  url?: string;
  renotify?: boolean;
}): Promise<boolean> {
  if (getNativeNotificationPermission() !== 'granted') return false;
  const icon = params.icon || '/pwa-192x192.png';

  try {
    if ('serviceWorker' in navigator) {
      const reg = await getReadyServiceWorkerWithTimeout(2500);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(params.title, {
          body: params.body,
          icon,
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
      icon,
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
  const deliverable = alerts.filter(
    (a) =>
      a.notifyExternally !== false &&
      (a.severity === 'urgent' || a.severity === 'warning' || a.notifyExternally === true)
  );
  if (deliverable.length === 0) return;

  const today = getTodayIsoLocal();
  const log = (await idbGet<Record<string, string>>(NOTIFIED_LOG_KEY)) || {};
  let changed = false;

  const discreet = isDiscreetNotificationsEnabled();
  for (const alert of deliverable.slice(0, 4)) {
    const dedupeKey = alert.tag || alert.id;
    if (log[dedupeKey] === today) continue;
    const sent = await showNativeSystemNotification({
      title: discreet ? 'Aviso privado de Clara' : alert.title,
      body: discreet
        ? 'Tenés un vencimiento o recordatorio para revisar dentro de tu espacio privado.'
        : alert.body,
      icon: discreet ? '/pwa-192x192.png' : alert.iconSrc || '/pwa-192x192.png',
      tag: alert.tag,
      url: `/#${alert.targetSection}`,
    });
    if (sent) {
      log[dedupeKey] = today;
      changed = true;
    }
  }

  if (changed) {
    const recent = Object.entries(log).slice(-60);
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
