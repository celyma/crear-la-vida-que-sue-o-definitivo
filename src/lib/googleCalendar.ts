export type CalendarEventKind = 'birthday' | 'holiday' | 'celebration' | 'appointment' | 'other';

export interface CalendarEventItem {
  id: string;
  calendarId: string;
  calendarName: string;
  title: string;
  startDate: string; // YYYY-MM-DD (local date of the event)
  endDate: string; // YYYY-MM-DD
  startTimeLabel: string; // '' for all-day, or 'HH:mm'
  endTimeLabel?: string; // '' for all-day, or 'HH:mm'
  isAllDay: boolean;
  location?: string;
  description?: string;
  isEditable?: boolean;
  kind: CalendarEventKind;
}

export interface EvaluatedCalendarEvent extends CalendarEventItem {
  daysUntil: number;
  inAnticipationWindow: boolean;
  dateLabelEs: string;
  anticipateHeadline: string;
  proactiveQuestion: string;
  claraChatPrompt: string;
}

export interface CalendarEventsOverview {
  syncedAt: string | null;
  connectedInSession: boolean;
  upcomingEvents: EvaluatedCalendarEvent[];
  anticipationEvents: EvaluatedCalendarEvent[]; // 0..7 days (1 week advance notice)
  briefingText: string;
}

const CALENDAR_CACHE_KEY_PREFIX = 'cely_calendar_events_cache_v1_';
const ANTICIPATION_DAYS = 7;
const FETCH_HORIZON_DAYS = 35;
const BIDIRECTIONAL_PAST_DAYS = 35;
const BIDIRECTIONAL_FUTURE_DAYS = 95;

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseYmdToLocalMidnight(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function diffLocalDays(fromDate: Date, targetYmd: string): number {
  const fromMid = new Date(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate(),
    0,
    0,
    0,
    0
  );
  const targetMid = parseYmdToLocalMidnight(targetYmd);
  return Math.round((targetMid.getTime() - fromMid.getTime()) / (24 * 60 * 60 * 1000));
}

function normalizeForMatch(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function classifyCalendarEvent(
  title: string,
  description: string,
  calendarName: string,
  calendarId: string
): CalendarEventKind {
  const text = normalizeForMatch(`${title} ${description}`);
  const calNorm = normalizeForMatch(`${calendarName} ${calendarId}`);

  if (
    /\b(cumple|cumpleanos|birthday|bday|nacio|nacimiento)\b/.test(text) ||
    calNorm.includes('contacts@group') ||
    calNorm.includes('cumple') ||
    calNorm.includes('birthday')
  ) {
    return 'birthday';
  }

  if (
    /\b(feriad\w*|dia\s+no\s+laborable|puente\s+turistico|fin\s+de\s+semana\s+largo|finde\s+largo|asueto|no\s+se\s+trabaja|no\s+hay\s+clases)\b/.test(
      text
    ) ||
    calNorm.includes('#holiday@group') ||
    calNorm.includes('feriad') ||
    calNorm.includes('holiday')
  ) {
    return 'holiday';
  }

  if (
    /\b(aniversario|casamiento|boda|bautismo|comunion|egresad\w*|graduacion|recibida|baby\s*shower|despedida|fiesta|cena|asado|juntada|brindis|regalo|amigo\s+invisible|navidad|ano\s+nuevo|dia\s+de\s+la\s+madre|dia\s+del\s+padre|dia\s+del\s+nino|san\s+valentin)\b/.test(
      text
    )
  ) {
    return 'celebration';
  }

  if (
    /\b(turno|medic\w*|dentista|odontolog\w*|analisis|consulta|pilates|clase|reunion|call|entrevista|taller|seminario|curso|viaje|vuelo|vacaciones|escapada|peluqueria|estetica)\b/.test(
      text
    )
  ) {
    return 'appointment';
  }

  return 'other';
}

function formatShortDateEs(ymd: string): string {
  const d = parseYmdToLocalMidnight(ymd);
  return d.toLocaleDateString('es-AR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function buildProactiveMessage(ev: CalendarEventItem, daysUntil: number): {
  headline: string;
  question: string;
  chatPrompt: string;
} {
  const dateLabel = formatShortDateEs(ev.startDate);
  const whenPhrase =
    daysUntil <= 0
      ? 'Hoy'
      : daysUntil === 1
      ? 'Mañana'
      : daysUntil === 7
      ? 'En una semana'
      : `En ${daysUntil} días`;

  const cleanTitle = ev.title.trim() || 'Evento';

  if (ev.kind === 'birthday') {
    return {
      headline: `${whenPhrase} (${dateLabel}) es ${cleanTitle}`,
      question:
        '¿Querés comprar algún regalo, preparar algo especial o separar presupuesto desde ahora?',
      chatPrompt: `Se acerca ${cleanTitle} (${dateLabel}, ${whenPhrase.toLowerCase()}). Quiero pensar si comprarle algún regalo, cuánto presupuesto me conviene destinar o qué preparar.`,
    };
  }

  if (ev.kind === 'holiday') {
    return {
      headline: `${whenPhrase} (${dateLabel}) es feriado: ${cleanTitle}`,
      question:
        '¿Querés prever tus clases de Pilates, apoyarte en tu frasquito de feriados o ajustar tu agenda?',
      chatPrompt: `Se acerca el feriado "${cleanTitle}" (${dateLabel}, ${whenPhrase.toLowerCase()}). Ayudame a organizar mis clases y revisar si conviene apoyarme en mi frasquito de feriados.`,
    };
  }

  if (ev.kind === 'celebration') {
    return {
      headline: `${whenPhrase} (${dateLabel}) tenés ${cleanTitle}`,
      question:
        '¿Querés comprar algo para llevar, reservar con tiempo o contemplar el gasto en tu presupuesto?',
      chatPrompt: `Se acerca ${cleanTitle} (${dateLabel}, ${whenPhrase.toLowerCase()}). Ayudame a organizar si hace falta comprar algo o preparar el presupuesto.`,
    };
  }

  if (ev.kind === 'appointment') {
    const timeSuffix = ev.startTimeLabel ? ` a las ${ev.startTimeLabel}` : '';
    return {
      headline: `${whenPhrase} (${dateLabel}${timeSuffix}) tenés ${cleanTitle}`,
      question:
        '¿Necesitás confirmar horario, comprar o llevar algo, o reorganizar tus bloques del día?',
      chatPrompt: `Tengo ${cleanTitle} el ${dateLabel}${timeSuffix}. ¿Qué conviene preparar con anticipación o prever en mi agenda y gastos?`,
    };
  }

  const timeSuffix = ev.startTimeLabel ? ` a las ${ev.startTimeLabel}` : '';
  return {
    headline: `${whenPhrase} (${dateLabel}${timeSuffix}): ${cleanTitle}`,
    question: '¿Querés preparar algo antes, comprar lo necesario o agendar algún recordatorio?',
    chatPrompt: `Tengo "${cleanTitle}" en mi calendario el ${dateLabel}${timeSuffix}. Ayudame a ver qué conviene preparar o si hace falta comprar algo con tiempo.`,
  };
}

export function evaluateUpcomingCalendarEvents(params: {
  events: CalendarEventItem[];
  syncedAt: string | null;
  connectedInSession: boolean;
  now?: Date;
}): CalendarEventsOverview {
  const now = params.now || new Date();
  const todayYmd = toLocalYmd(now);

  const upcomingEvents: EvaluatedCalendarEvent[] = [];
  for (const ev of params.events) {
    if (!ev.startDate || ev.startDate < todayYmd) continue;
    const daysUntil = diffLocalDays(now, ev.startDate);
    if (daysUntil < 0 || daysUntil > FETCH_HORIZON_DAYS) continue;

    const resolvedKind: CalendarEventKind =
      ev.kind === 'holiday' ||
      classifyCalendarEvent(ev.title, '', ev.calendarName, ev.calendarId) === 'holiday'
        ? 'holiday'
        : ev.kind;
    const normalizedEv: CalendarEventItem =
      resolvedKind === ev.kind ? ev : { ...ev, kind: resolvedKind };

    const inAnticipationWindow = daysUntil <= ANTICIPATION_DAYS;
    const { headline, question, chatPrompt } = buildProactiveMessage(normalizedEv, daysUntil);

    upcomingEvents.push({
      ...normalizedEv,
      daysUntil,
      inAnticipationWindow,
      dateLabelEs: formatShortDateEs(ev.startDate),
      anticipateHeadline: headline,
      proactiveQuestion: question,
      claraChatPrompt: chatPrompt,
    });
  }

  upcomingEvents.sort(
    (a, b) =>
      a.daysUntil - b.daysUntil ||
      (a.kind === 'birthday' ? 0 : 1) - (b.kind === 'birthday' ? 0 : 1) ||
      a.title.localeCompare(b.title)
  );

  const anticipationEvents = upcomingEvents.filter((e) => e.inAnticipationWindow);

  let briefingText = '';
  if (anticipationEvents.length > 0) {
    const first = anticipationEvents[0];
    const extraCount = anticipationEvents.length - 1;
    const extraNote =
      extraCount > 0
        ? ` Además tenés ${extraCount} evento${extraCount === 1 ? '' : 's'} más en los próximos 7 días.`
        : '';
    briefingText = `Por tu Google Calendar: ${first.anticipateHeadline}. ${first.proactiveQuestion}${extraNote}`;
  } else if (upcomingEvents.length > 0) {
    const next = upcomingEvents[0];
    briefingText = `En tu Google Calendar no hay eventos en los próximos 7 días; el más cercano es "${next.title}" el ${next.dateLabelEs}.`;
  }

  return {
    syncedAt: params.syncedAt,
    connectedInSession: params.connectedInSession,
    upcomingEvents,
    anticipationEvents,
    briefingText,
  };
}

interface GoogleCalendarListItem {
  id?: string;
  summary?: string;
  primary?: boolean;
  selected?: boolean;
  accessRole?: string;
}

interface GoogleCalendarEventRaw {
  id?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
}

export class CalendarAuthExpiredError extends Error {
  constructor(message = 'Tu sesión de Google Calendar venció. Volvé a conectarla.') {
    super(message);
    this.name = 'CalendarAuthExpiredError';
  }
}

export async function fetchGoogleCalendarUpcomingEvents(
  accessToken: string,
  now = new Date()
): Promise<{
  events: CalendarEventItem[];
  syncedAt: string;
  windowStart: string;
  windowEnd: string;
}> {
  const headers = { Authorization: `Bearer ${accessToken}` };

  const calListRes = await fetch(
    'https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader',
    { headers }
  );

  if (calListRes.status === 401 || calListRes.status === 403) {
    throw new CalendarAuthExpiredError();
  }
  if (!calListRes.ok) {
    throw new Error('No se pudo leer tu lista de calendarios de Google.');
  }

  const calListData = (await calListRes.json()) as { items?: GoogleCalendarListItem[] };
  const rawCalendars = Array.isArray(calListData.items) ? calListData.items : [];

  // Keep primary, birthdays, personal calendars, and selected holiday calendars
  const targetCalendars = rawCalendars
    .filter((c) => {
      if (!c.id) return false;
      if (c.id.includes('#holiday@group.v.calendar.google.com')) {
        return c.selected !== false;
      }
      return Boolean(c.primary || c.selected !== false || c.id.includes('contacts@group'));
    })
    .slice(0, 10);

  if (targetCalendars.length === 0) {
    targetCalendars.push({ id: 'primary', summary: 'Principal', primary: true });
  }

  const timeMin = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - BIDIRECTIONAL_PAST_DAYS,
    0,
    0,
    0,
    0
  );
  const timeMax = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + BIDIRECTIONAL_FUTURE_DAYS + 1,
    0,
    0,
    0,
    0
  );
  const windowStart = toLocalYmd(timeMin);
  const windowEnd = toLocalYmd(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + BIDIRECTIONAL_FUTURE_DAYS)
  );

  const perCalResults = await Promise.allSettled(
    targetCalendars.map(async (cal) => {
      const calId = cal.id || 'primary';
      const isReadOnlyCal =
        calId.includes('#holiday@group.v.calendar.google.com') ||
        calId.includes('contacts@group');
      const isEditable =
        !isReadOnlyCal &&
        (cal.primary === true || cal.accessRole === 'owner' || cal.accessRole === 'writer');

      const url = new URL(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events`
      );
      url.searchParams.set('singleEvents', 'true');
      url.searchParams.set('orderBy', 'startTime');
      url.searchParams.set('maxResults', '250');
      url.searchParams.set('timeMin', timeMin.toISOString());
      url.searchParams.set('timeMax', timeMax.toISOString());

      const res = await fetch(url.toString(), { headers });
      if (res.status === 401) {
        throw new CalendarAuthExpiredError();
      }
      if (!res.ok) return [] as CalendarEventItem[];

      const data = (await res.json()) as { items?: GoogleCalendarEventRaw[] };
      const items = Array.isArray(data.items) ? data.items : [];
      const calName = cal.summary || (cal.primary ? 'Principal' : 'Calendario');

      const mapped: CalendarEventItem[] = [];
      for (const raw of items) {
        if (!raw.id || raw.status === 'cancelled') continue;
        const title = (raw.summary || '').trim();
        if (!title) continue;

        let startDate = '';
        let endDate = '';
        let startTimeLabel = '';
        let endTimeLabel = '';
        let isAllDay = false;

        if (raw.start?.date) {
          isAllDay = true;
          startDate = raw.start.date.slice(0, 10);
          endDate = (raw.end?.date || startDate).slice(0, 10);
        } else if (raw.start?.dateTime) {
          const parsedStart = new Date(raw.start.dateTime);
          if (Number.isNaN(parsedStart.getTime())) continue;
          startDate = toLocalYmd(parsedStart);
          startTimeLabel = `${String(parsedStart.getHours()).padStart(2, '0')}:${String(
            parsedStart.getMinutes()
          ).padStart(2, '0')}`;
          if (raw.end?.dateTime) {
            const parsedEnd = new Date(raw.end.dateTime);
            if (Number.isNaN(parsedEnd.getTime())) {
              endDate = startDate;
            } else {
              endDate = toLocalYmd(parsedEnd);
              endTimeLabel = `${String(parsedEnd.getHours()).padStart(2, '0')}:${String(
                parsedEnd.getMinutes()
              ).padStart(2, '0')}`;
            }
          } else {
            endDate = startDate;
          }
        } else {
          continue;
        }

        const kind = classifyCalendarEvent(title, raw.description || '', calName, calId);
        const eventEditable = isEditable && kind !== 'holiday';

        mapped.push({
          id: `${calId}:${raw.id}`,
          calendarId: calId,
          calendarName: calName,
          title,
          startDate,
          endDate,
          startTimeLabel,
          endTimeLabel: endTimeLabel || undefined,
          isAllDay,
          location: raw.location?.trim() || undefined,
          description: raw.description?.trim().slice(0, 600) || undefined,
          isEditable: eventEditable,
          kind,
        });
      }
      return mapped;
    })
  );

  // Deduplicate identical events that might appear in multiple views (preferring editable copies)
  const dedup = new Map<string, CalendarEventItem>();
  for (const res of perCalResults) {
    if (res.status === 'rejected') {
      if (res.reason instanceof CalendarAuthExpiredError) {
        throw res.reason;
      }
      continue;
    }
    for (const ev of res.value) {
      const key = `${ev.startDate}__${normalizeForMatch(ev.title)}`;
      const existing = dedup.get(key);
      if (
        !existing ||
        (!existing.isEditable && ev.isEditable) ||
        (existing.kind === 'other' && ev.kind !== 'other')
      ) {
        dedup.set(key, ev);
      }
    }
  }

  const events = Array.from(dedup.values()).sort(
    (a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title)
  );

  return {
    events,
    syncedAt: new Date().toISOString(),
    windowStart,
    windowEnd,
  };
}

export function readCachedCalendarEvents(
  uid: string
): { events: CalendarEventItem[]; syncedAt: string | null } {
  try {
    const raw = localStorage.getItem(`${CALENDAR_CACHE_KEY_PREFIX}${uid}`);
    if (!raw) return { events: [], syncedAt: null };
    const parsed = JSON.parse(raw) as { events?: CalendarEventItem[]; syncedAt?: string };
    return {
      events: Array.isArray(parsed?.events) ? parsed.events : [],
      syncedAt: typeof parsed?.syncedAt === 'string' ? parsed.syncedAt : null,
    };
  } catch {
    return { events: [], syncedAt: null };
  }
}

export function writeCachedCalendarEvents(
  uid: string,
  events: CalendarEventItem[],
  syncedAt: string | null
): void {
  try {
    localStorage.setItem(
      `${CALENDAR_CACHE_KEY_PREFIX}${uid}`,
      JSON.stringify({ events, syncedAt })
    );
  } catch {
    // Ignore storage quota issues
  }
}

export function clearCachedCalendarEvents(uid: string): void {
  try {
    localStorage.removeItem(`${CALENDAR_CACHE_KEY_PREFIX}${uid}`);
  } catch {
    // Ignore storage issues
  }
}

export interface GoogleWriteResult {
  ok: boolean;
  externalId?: string;
  externalCalendarId?: string;
  needsReconnect?: boolean;
  notFound?: boolean;
  error?: string;
}

export interface GoogleTaskRemoteItem {
  id: string;
  taskListId: string;
  title: string;
  notes: string;
  dueDate: string; // '' or YYYY-MM-DD
  completed: boolean;
}

function getLocalTimezoneOffsetStr(date = new Date()): string {
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}`;
}

function addDaysIsoStr(ymd: string, days: number): string {
  const d = parseYmdToLocalMidnight(ymd);
  d.setDate(d.getDate() + days);
  return toLocalYmd(d);
}

function nextHourLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.min(23 * 60 + 55, (h || 9) * 60 + (m || 0) + 60);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

export async function upsertGoogleCalendarEvent(
  accessToken: string,
  item: {
    title: string;
    description?: string;
    location?: string;
    date: string;
    startTime?: string;
    endTime?: string;
    externalId?: string;
    externalCalendarId?: string;
  }
): Promise<GoogleWriteResult> {
  if (!accessToken || !item.date) {
    return { ok: false, error: 'Falta fecha o sesión de Google Calendar.' };
  }
  const calId = (item.externalCalendarId || 'primary').trim() || 'primary';
  // Don't attempt to mutate read-only holiday/birthday calendars
  if (calId.includes('#holiday@group') || calId.includes('contacts@group')) {
    return { ok: true, externalId: item.externalId, externalCalendarId: calId };
  }

  const rawEventId = item.externalId?.includes(':')
    ? item.externalId.split(':').slice(1).join(':')
    : item.externalId || '';

  const startTime = item.startTime && /^\d{2}:\d{2}$/.test(item.startTime) ? item.startTime : '';
  const endTime = item.endTime && /^\d{2}:\d{2}$/.test(item.endTime) ? item.endTime : '';
  const tzOffset = getLocalTimezoneOffsetStr(parseYmdToLocalMidnight(item.date));

  const body: Record<string, unknown> = {
    summary: item.title,
    description: item.description || '',
    location: item.location || '',
  };

  if (startTime) {
    const resolvedEnd = endTime && endTime > startTime ? endTime : nextHourLabel(startTime);
    body.start = { dateTime: `${item.date}T${startTime}:00${tzOffset}` };
    body.end = { dateTime: `${item.date}T${resolvedEnd}:00${tzOffset}` };
  } else {
    body.start = { date: item.date };
    body.end = { date: addDaysIsoStr(item.date, 1) };
  }

  const url = rawEventId
    ? `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(rawEventId)}`
    : `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events`;

  try {
    const res = await fetch(url, {
      method: rawEventId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        needsReconnect: true,
        error: 'Volvé a conectar Google Calendar para permitir crear y editar eventos.',
      };
    }
    if (res.status === 404 && rawEventId) {
      // Recreate in primary if remote event was removed
      return upsertGoogleCalendarEvent(accessToken, { ...item, externalId: '', externalCalendarId: 'primary' });
    }
    if (!res.ok) {
      return { ok: false, error: 'Google Calendar no aceptó el cambio en este momento.' };
    }
    const created = (await res.json()) as { id?: string };
    return {
      ok: true,
      externalId: created.id ? `${calId}:${created.id}` : item.externalId || '',
      externalCalendarId: calId,
    };
  } catch {
    return { ok: false, error: 'Sin conexión con Google Calendar por ahora.' };
  }
}

export async function deleteGoogleCalendarEvent(
  accessToken: string,
  externalCalendarId: string,
  externalId: string
): Promise<GoogleWriteResult> {
  if (!accessToken || !externalId) return { ok: true };
  const calId = (externalCalendarId || 'primary').trim() || 'primary';
  if (calId.includes('#holiday@group') || calId.includes('contacts@group')) {
    return { ok: true };
  }
  const rawEventId = externalId.includes(':') ? externalId.split(':').slice(1).join(':') : externalId;
  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(rawEventId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (res.status === 404 || res.status === 410 || res.ok) {
      return { ok: true };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        needsReconnect: true,
        error: 'Volvé a conectar Google Calendar para sincronizar cambios y borrados.',
      };
    }
    return { ok: false, error: 'No se pudo borrar el evento en Google Calendar.' };
  } catch {
    return { ok: false, error: 'Sin conexión con Google Calendar.' };
  }
}

export async function fetchGoogleTasks(
  accessToken: string
): Promise<{ ok: boolean; tasks: GoogleTaskRemoteItem[]; needsReconnect?: boolean }> {
  if (!accessToken) return { ok: false, tasks: [] };
  const headers = { Authorization: `Bearer ${accessToken}` };
  try {
    const res = await fetch(
      'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=true&showHidden=false&maxResults=100',
      { headers }
    );
    if (res.status === 401 || res.status === 403) {
      return { ok: false, tasks: [], needsReconnect: true };
    }
    if (!res.ok) {
      return { ok: false, tasks: [] };
    }
    const data = (await res.json()) as {
      items?: {
        id?: string;
        title?: string;
        notes?: string;
        due?: string;
        status?: string;
        deleted?: boolean;
      }[];
    };
    const items = Array.isArray(data.items) ? data.items : [];
    const tasks: GoogleTaskRemoteItem[] = items
      .filter((t) => Boolean(t.id && t.title && !t.deleted))
      .map((t) => ({
        id: String(t.id),
        taskListId: '@default',
        title: String(t.title || '').trim(),
        notes: String(t.notes || '').trim(),
        dueDate: t.due && /^\d{4}-\d{2}-\d{2}/.test(t.due) ? t.due.slice(0, 10) : '',
        completed: t.status === 'completed',
      }));
    return { ok: true, tasks };
  } catch {
    return { ok: false, tasks: [] };
  }
}

export async function upsertGoogleTask(
  accessToken: string,
  item: {
    title: string;
    description?: string;
    date?: string;
    completed?: boolean;
    externalId?: string;
    externalCalendarId?: string;
  }
): Promise<GoogleWriteResult> {
  if (!accessToken) return { ok: false, error: 'Falta sesión de Google Tasks.' };
  const listId = (item.externalCalendarId || '@default').trim() || '@default';
  const taskId = (item.externalId || '').trim();
  const body: Record<string, unknown> = {
    title: item.title,
    notes: item.description || '',
    status: item.completed ? 'completed' : 'needsAction',
  };
  if (item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
    body.due = `${item.date}T00:00:00.000Z`;
  }
  const url = taskId
    ? `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`
    : `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks`;

  try {
    const res = await fetch(url, {
      method: taskId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        needsReconnect: true,
        error: 'Volvé a conectar Google Calendar para habilitar la sincronización de tareas.',
      };
    }
    if (res.status === 404 && taskId) {
      return upsertGoogleTask(accessToken, { ...item, externalId: '' });
    }
    if (!res.ok) {
      return { ok: false, error: 'No se pudo sincronizar la tarea con Google Tasks.' };
    }
    const created = (await res.json()) as { id?: string };
    return {
      ok: true,
      externalId: created.id || taskId,
      externalCalendarId: listId,
    };
  } catch {
    return { ok: false, error: 'Sin conexión con Google Tasks.' };
  }
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<GoogleWriteResult> {
  if (!accessToken || !taskId) return { ok: true };
  const listId = (taskListId || '@default').trim() || '@default';
  try {
    const res = await fetch(
      `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (res.status === 404 || res.status === 410 || res.ok) {
      return { ok: true };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, needsReconnect: true };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

