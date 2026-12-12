export type CalendarEventKind = 'birthday' | 'celebration' | 'appointment' | 'other';

export interface CalendarEventItem {
  id: string;
  calendarId: string;
  calendarName: string;
  title: string;
  startDate: string; // YYYY-MM-DD (local date of the event)
  endDate: string; // YYYY-MM-DD
  startTimeLabel: string; // '' for all-day, or 'HH:mm'
  isAllDay: boolean;
  location?: string;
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

    const inAnticipationWindow = daysUntil <= ANTICIPATION_DAYS;
    const { headline, question, chatPrompt } = buildProactiveMessage(ev, daysUntil);

    upcomingEvents.push({
      ...ev,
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
): Promise<{ events: CalendarEventItem[]; syncedAt: string }> {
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

  // Filter out generic public holiday calendars while preserving primary, birthdays, and personal calendars
  const targetCalendars = rawCalendars
    .filter((c) => {
      if (!c.id) return false;
      if (c.id.includes('#holiday@group.v.calendar.google.com')) return false;
      return Boolean(c.primary || c.selected !== false || c.id.includes('contacts@group'));
    })
    .slice(0, 8);

  if (targetCalendars.length === 0) {
    targetCalendars.push({ id: 'primary', summary: 'Principal', primary: true });
  }

  const timeMin = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const timeMax = new Date(timeMin.getTime() + (FETCH_HORIZON_DAYS + 1) * 24 * 60 * 60 * 1000);

  const perCalResults = await Promise.allSettled(
    targetCalendars.map(async (cal) => {
      const calId = cal.id || 'primary';
      const url = new URL(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events`
      );
      url.searchParams.set('singleEvents', 'true');
      url.searchParams.set('orderBy', 'startTime');
      url.searchParams.set('maxResults', '100');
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
        let isAllDay = false;

        if (raw.start?.date) {
          isAllDay = true;
          startDate = raw.start.date.slice(0, 10);
          endDate = (raw.end?.date || startDate).slice(0, 10);
        } else if (raw.start?.dateTime) {
          const parsedStart = new Date(raw.start.dateTime);
          if (Number.isNaN(parsedStart.getTime())) continue;
          startDate = toLocalYmd(parsedStart);
          startTimeLabel = parsedStart.toLocaleTimeString('es-AR', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          });
          if (raw.end?.dateTime) {
            const parsedEnd = new Date(raw.end.dateTime);
            endDate = Number.isNaN(parsedEnd.getTime()) ? startDate : toLocalYmd(parsedEnd);
          } else {
            endDate = startDate;
          }
        } else {
          continue;
        }

        mapped.push({
          id: `${calId}:${raw.id}`,
          calendarId: calId,
          calendarName: calName,
          title,
          startDate,
          endDate,
          startTimeLabel,
          isAllDay,
          location: raw.location?.trim() || undefined,
          kind: classifyCalendarEvent(title, raw.description || '', calName, calId),
        });
      }
      return mapped;
    })
  );

  // Deduplicate identical events that might appear in multiple views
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
      if (!existing || (existing.kind === 'other' && ev.kind !== 'other')) {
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
