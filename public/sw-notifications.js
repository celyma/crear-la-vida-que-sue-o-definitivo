/* Service Worker extension for native OS notifications & periodic due-date checks */
const ALERTS_DB_NAME = 'cely_native_alerts_v1';
const ALERTS_STORE_NAME = 'state';
const ALERTS_KEY = 'snapshot';
const NOTIFIED_LOG_KEY = 'notifiedLog';

function openAlertsDb() {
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

async function idbGet(key) {
  try {
    const db = await openAlertsDb();
    const val = await new Promise((resolve, reject) => {
      const tx = db.transaction(ALERTS_STORE_NAME, 'readonly');
      const req = tx.objectStore(ALERTS_STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return val;
  } catch {
    return null;
  }
}

async function idbSet(key, value) {
  try {
    const db = await openAlertsDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(ALERTS_STORE_NAME, 'readwrite');
      tx.objectStore(ALERTS_STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB errors in restricted contexts
  }
}

async function idbDelete(key) {
  try {
    const db = await openAlertsDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(ALERTS_STORE_NAME, 'readwrite');
      tx.objectStore(ALERTS_STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB errors in restricted contexts
  }
}

function getTodayIsoLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function cleanAlertPart(raw) {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function buildAlertKeyWithSuffix(prefix, rawId, rawSuffix) {
  const cleanSuffix = cleanAlertPart(rawSuffix);
  const head = `${prefix}_`;
  const tail = cleanSuffix ? `_${cleanSuffix}` : '';
  const maxIdLen = Math.max(8, 120 - head.length - tail.length);
  const cleanId = cleanAlertPart(rawId).slice(0, maxIdLen);
  return `${head}${cleanId}${tail}`.slice(0, 120);
}

function getIsoWeekKeySw(ymd) {
  const parts = String(ymd || '').slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || !parts[0]) return String(ymd || '').slice(0, 10);
  const utc = new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, parts[2] || 1));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getSwDaysDiff(fromYmd, toYmd) {
  const fp = String(fromYmd || '').split('-').map(Number);
  const tp = String(toYmd || '').split('-').map(Number);
  const fromMid = new Date(fp[0] || 2000, (fp[1] || 1) - 1, fp[2] || 1, 0, 0, 0, 0).getTime();
  const toMid = new Date(tp[0] || 2000, (tp[1] || 1) - 1, tp[2] || 1, 0, 0, 0, 0).getTime();
  return Math.round((toMid - fromMid) / (24 * 60 * 60 * 1000));
}

function addDaysYmdSw(ymd, delta) {
  const p = String(ymd || '').split('-').map(Number);
  const d = new Date(p[0] || 2000, (p[1] || 1) - 1, (p[2] || 1) + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function clampDateYMSw(year, month1To12, day) {
  const dim = new Date(year, month1To12, 0).getDate();
  const safeD = Math.min(Math.max(1, day), dim);
  return `${year}-${String(month1To12).padStart(2, '0')}-${String(safeD).padStart(2, '0')}`;
}

function resolveSwAgendaOccurrence(item, todayYmd) {
  const baseDate = String((item && item.date) || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(baseDate)) return null;
  const rec = (item && item.recurrence) || 'none';
  if (rec === 'yearly') {
    const mm = Number(baseDate.slice(5, 7));
    const dd = Number(baseDate.slice(8, 10));
    const curY = Number(todayYmd.slice(0, 4));
    for (const y of [curY - 1, curY, curY + 1]) {
      const cand = clampDateYMSw(y, mm, dd);
      const diff = getSwDaysDiff(todayYmd, cand);
      if (diff >= -3 && diff <= 1) {
        return { occurrenceDate: cand, periodKey: String(y), diffDays: diff };
      }
    }
    return null;
  }
  if (rec === 'daily') {
    if (todayYmd < baseDate) {
      const diff = getSwDaysDiff(todayYmd, baseDate);
      return diff >= -3 && diff <= 1 ? { occurrenceDate: baseDate, periodKey: baseDate, diffDays: diff } : null;
    }
    return { occurrenceDate: todayYmd, periodKey: todayYmd, diffDays: 0 };
  }
  if (rec === 'weekly') {
    const baseDiff = getSwDaysDiff(baseDate, todayYmd);
    if (baseDiff < -1) return null;
    const weeks = Math.max(0, Math.round(baseDiff / 7));
    for (const k of [Math.max(0, weeks - 1), weeks, weeks + 1]) {
      const cand = addDaysYmdSw(baseDate, k * 7);
      const diff = getSwDaysDiff(todayYmd, cand);
      if (diff >= -3 && diff <= 1) {
        return { occurrenceDate: cand, periodKey: getIsoWeekKeySw(cand), diffDays: diff };
      }
    }
    return null;
  }
  if (rec === 'monthly') {
    const desiredDay = Number(baseDate.slice(8, 10));
    const curY = Number(todayYmd.slice(0, 4));
    const curM = Number(todayYmd.slice(5, 7));
    for (const off of [-1, 0, 1]) {
      const d = new Date(curY, curM - 1 + off, 1);
      const cand = clampDateYMSw(d.getFullYear(), d.getMonth() + 1, desiredDay);
      const diff = getSwDaysDiff(todayYmd, cand);
      if (diff >= -3 && diff <= 1) {
        return { occurrenceDate: cand, periodKey: cand.slice(0, 7), diffDays: diff };
      }
    }
    return null;
  }
  const diff = getSwDaysDiff(todayYmd, baseDate);
  if (diff < -3 || diff > 1) return null;
  return { occurrenceDate: baseDate, periodKey: baseDate, diffDays: diff };
}

function evaluateDueAlertsFromSnapshot(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.reminders)) return [];
  const now = new Date();
  const nowMs = now.getTime();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const todayDay = now.getDate();
  const daysInMonth = new Date(year, month, 0).getDate();
  const period = `${year}-${String(month).padStart(2, '0')}`;
  const paidKeys =
    snapshot.paidPeriod === period && Array.isArray(snapshot.paidReminderIds)
      ? new Set(snapshot.paidReminderIds)
      : new Set();
  const suppressed =
    snapshot.suppressedAlertKeys && typeof snapshot.suppressedAlertKeys === 'object'
      ? snapshot.suppressedAlertKeys
      : {};
  const monthInvoicesCount =
    snapshot.invoicesPeriod === period ? Number(snapshot.monthInvoicesCount || 0) : 0;

  const dueAlerts = [];
  for (const rem of snapshot.reminders) {
    if (!rem || rem.enabled === false) continue;
    if (paidKeys.has(rem.id)) continue;

    const remAlertKey = buildAlertKeyWithSuffix('rem', rem.id, period);
    if (Number(suppressed[remAlertKey] || 0) > nowMs) continue;

    const effectiveDueDay = Math.min(Math.max(1, Number(rem.dueDay) || 20), daysInMonth);
    const advanceDays = Math.min(20, Math.max(1, Number(rem.advanceDays) || 5));
    const daysUntilDue = effectiveDueDay - todayDay;

    if (daysUntilDue > advanceDays) continue;

    let title = `Recordatorio: ${rem.name}`;
    let body = '';
    if (daysUntilDue < 0) {
      const late = Math.abs(daysUntilDue);
      title = `Vencimiento atrasado: ${rem.name}`;
      body = `Vencía el día ${effectiveDueDay} (hace ${late} ${late === 1 ? 'día' : 'días'}).`;
    } else if (daysUntilDue === 0) {
      title = `Vence hoy: ${rem.name}`;
      body = `Hoy (día ${effectiveDueDay}) vence ${rem.name}.`;
    } else {
      title = `Próximo vencimiento: ${rem.name}`;
      body = `Vence en ${daysUntilDue} ${daysUntilDue === 1 ? 'día' : 'días'} (día ${effectiveDueDay}).`;
    }

    if (rem.requiresInvoiceCheck && monthInvoicesCount === 0) {
      body += ' Todavía no cargaste factura este mes.';
    }

    dueAlerts.push({
      id: remAlertKey,
      tag: `cely-rem-${rem.id}-${period}`,
      title,
      body,
      url: rem.requiresInvoiceCheck && monthInvoicesCount === 0 ? '/#facturacion' : '/#avisos',
    });
  }

  if (snapshot.calendarEvents && Array.isArray(snapshot.calendarEvents)) {
    const todayMid = new Date(year, month - 1, todayDay, 0, 0, 0, 0).getTime();
    for (const ev of snapshot.calendarEvents) {
      const rawDate = ev && (ev.startDate || ev.startIso);
      if (!rawDate) continue;
      const datePart = String(rawDate).slice(0, 10);
      const calAlertKey = buildAlertKeyWithSuffix('cal', ev.id, datePart);
      if (Number(suppressed[calAlertKey] || 0) > nowMs) continue;

      const parts = datePart.split('-').map(Number);
      if (parts.length !== 3 || !parts[0]) continue;
      const evMid = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 0, 0, 0, 0).getTime();
      const diffDays = Math.round((evMid - todayMid) / (1000 * 60 * 60 * 24));
      if (diffDays >= 0 && diffDays <= 3) {
        dueAlerts.push({
          id: calAlertKey,
          tag: `cely-cal-${ev.id}-${datePart}`,
          title: ev.kind === 'birthday' ? `Cumpleaños próximo: ${ev.title}` : `Agenda: ${ev.title}`,
          body:
            diffDays === 0
              ? `Es hoy (${ev.dateLabelEs || 'revisá tu agenda'}).`
              : `Faltan ${diffDays} ${diffDays === 1 ? 'día' : 'días'} (${ev.dateLabelEs || ''}).`,
          icon: ev.iconSrc || '/pwa-192x192.png',
          url: '/#avisos',
        });
      }
    }
  }

  if (snapshot.agendaItems && Array.isArray(snapshot.agendaItems)) {
    const todayYmd = getTodayIsoLocal();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    for (const item of snapshot.agendaItems) {
      if (!item || item.completed || !item.date) continue;
      const occ = resolveSwAgendaOccurrence(item, todayYmd);
      if (!occ) continue;
      const { occurrenceDate, periodKey, diffDays } = occ;
      const agendaAlertKey = buildAlertKeyWithSuffix('agenda', item.id, periodKey);
      if (Number(suppressed[agendaAlertKey] || 0) > nowMs) continue;
      if (diffDays === 1 && item.kind === 'task') continue;

      let shouldNotify = diffDays <= 0;
      if (diffDays === 0 && item.startTime) {
        const tm = String(item.startTime).match(/^(\d{1,2}):(\d{2})$/);
        if (tm) {
          const itemMin = Number(tm[1]) * 60 + Number(tm[2]);
          shouldNotify = itemMin <= nowMin + 60;
        }
      } else if (diffDays === 1 && (item.kind === 'reminder' || item.kind === 'event')) {
        shouldNotify = true;
      }
      if (!shouldNotify) continue;

      const label =
        item.kind === 'event' ? 'Evento' : item.kind === 'reminder' ? 'Recordatorio' : 'Tarea';
      dueAlerts.push({
        id: agendaAlertKey,
        tag: `cely-agenda-${item.id}-${periodKey}`,
        title: `${label}: ${item.title}`,
        body:
          diffDays < 0
            ? `Pendiente del ${occurrenceDate}.`
            : diffDays === 0
            ? item.startTime
              ? `Hoy a las ${item.startTime}.`
              : 'Es hoy.'
            : item.startTime
            ? `Mañana a las ${item.startTime}.`
            : 'Es mañana.',
        icon: item.iconSrc || '/pwa-192x192.png',
        url: '/#agenda',
      });
    }
  }

  return dueAlerts;
}

async function runPeriodicDueNotifications() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const snapshot = await idbGet(ALERTS_KEY);
  if (!snapshot || snapshot.notificationsEnabled === false) return;

  const alerts = evaluateDueAlertsFromSnapshot(snapshot);
  if (alerts.length === 0) return;

  const today = getTodayIsoLocal();
  const log = (await idbGet(NOTIFIED_LOG_KEY)) || {};
  let changed = false;

  const discreet = Boolean(snapshot.discreetNotifications);
  for (const alert of alerts.slice(0, 4)) {
    const dedupeKey = alert.tag || alert.id;
    if (log[dedupeKey] === today) continue;
    try {
      await self.registration.showNotification(
        discreet ? 'Aviso privado de Clara' : alert.title,
        {
          body: discreet
            ? 'Tenés un vencimiento o recordatorio para revisar dentro de tu espacio privado.'
            : alert.body,
          icon: discreet ? '/pwa-192x192.png' : alert.icon || '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: alert.tag,
          renotify: false,
          actions: [{ action: 'ok', title: 'OK' }],
          data: { url: alert.url, alertKey: alert.id },
        }
      );
      log[dedupeKey] = today;
      changed = true;
    } catch {
      // Ignore individual notification errors on restricted mobile browsers
    }
  }

  if (changed) {
    // Keep only recent entries
    const entries = Object.entries(log).slice(-60);
    await idbSet(NOTIFIED_LOG_KEY, Object.fromEntries(entries));
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  if (event.action === 'ok' && data.alertKey) {
    event.waitUntil(
      (async () => {
        const snapshot = await idbGet(ALERTS_KEY);
        if (snapshot) {
          snapshot.suppressedAlertKeys = snapshot.suppressedAlertKeys || {};
          snapshot.suppressedAlertKeys[String(data.alertKey)] = Number.MAX_SAFE_INTEGER;
          await idbSet(ALERTS_KEY, snapshot);
        }
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
          client.postMessage({ type: 'NOTIFICATION_OK_PRESSED', alertKey: String(data.alertKey) });
        }
      })()
    );
    return;
  }
  const targetPath = data.url || '/#avisos';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client && (!client.url || client.url.startsWith(self.location.origin))) {
          return client.focus().then((focused) => {
            if (focused && 'navigate' in focused) {
              return focused.navigate(targetUrl).catch(() => focused);
            }
            return focused;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'cely-due-dates-check') {
    event.waitUntil(runPeriodicDueNotifications());
  }
});

self.addEventListener('message', (event) => {
  const payload = event.data;
  if (!payload || typeof payload !== 'object') return;
  if (payload.type === 'CLEAR_PRIVATE_ALERTS') {
    event.waitUntil(Promise.all([idbDelete(ALERTS_KEY), idbDelete(NOTIFIED_LOG_KEY)]));
  } else if (payload.type === 'CHECK_DUE_NOTIFICATIONS_NOW') {
    event.waitUntil(runPeriodicDueNotifications());
  } else if (payload.type === 'SHOW_NATIVE_NOTIFICATION' && payload.title) {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      event.waitUntil(
        self.registration.showNotification(String(payload.title), {
          body: String(payload.body || ''),
          icon: String(payload.icon || '/pwa-192x192.png'),
          badge: '/pwa-192x192.png',
          tag: String(payload.tag || 'cely-native-alert'),
          renotify: Boolean(payload.renotify),
          data: { url: String(payload.url || '/#avisos') },
        }).catch(() => {})
      );
    }
  }
});

self.addEventListener('push', (event) => {
  let title = 'Aviso de Clara';
  let body = 'Tenés un vencimiento o recordatorio para revisar.';
  let url = '/#avisos';
  let tag = 'cely-push-alert';
  let icon = '/pwa-192x192.png';
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed.title) title = String(parsed.title);
      if (parsed.body) body = String(parsed.body);
      if (parsed.url) url = String(parsed.url);
      if (parsed.tag) tag = String(parsed.tag);
      if (parsed.icon) icon = String(parsed.icon);
    }
  } catch {
    if (event.data) {
      body = event.data.text();
    }
  }
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge: '/pwa-192x192.png',
      tag,
      data: { url },
    }).catch(() => {})
  );
});
