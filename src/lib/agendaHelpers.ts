import { getTodayDateStr } from './currency.ts';
import type { CalendarEventItem } from './googleCalendar.ts';
import type { PaymentReminder } from '../types.ts';
import {
  AGENDA_CATEGORIES,
  ILLUSTRATIONS,
  type AgendaCategory,
  type AgendaItem,
  type AgendaItemKind,
  type AgendaPriority,
  type AgendaRecurrence,
  type ClaraDataAction,
} from '../types.ts';

export function getAgendaKindIcon(kind: AgendaItemKind): string {
  switch (kind) {
    case 'event':
      return ILLUSTRATIONS.agendaEvento;
    case 'task':
      return ILLUSTRATIONS.agendaTarea;
    case 'reminder':
      return ILLUSTRATIONS.avisos;
    case 'note':
    default:
      return ILLUSTRATIONS.agenda;
  }
}

const CHRISTMAS_RE =
  /(navidad|nochebuena|noche buena|christmas|xmas|papa noel|arbolito|vispera de navidad)/;
const NEW_YEAR_RE =
  /(ano nuevo|fin de ano|nochevieja|noche vieja|vispera de ano nuevo|new year|newyear|san silvestre|feliz ano)/;
const MY_BIRTHDAY_RE = /(mi\s+cumple|mi\s+cumpleanos|cumpleanos\s+mio|feliz\s+cumple\s+para\s+mi)/;

export const MY_BIRTHDAY_MMDD = '08-20';

export function isMyBirthdayCalendarEvent(ev: {
  title?: string;
  description?: string;
  startDate?: string;
  kind?: string;
}): boolean {
  const norm = normalizeAgendaText(`${ev.title || ''} ${ev.description || ''}`);
  if (norm && MY_BIRTHDAY_RE.test(norm)) return true;
  if (
    (ev.startDate || '').endsWith(`-${MY_BIRTHDAY_MMDD}`) &&
    (ev.kind === 'birthday' || /(cumple|birthday|bday)/.test(norm))
  ) {
    return true;
  }
  return false;
}

export function getBirthdayCalendarIcon(ev: {
  title?: string;
  description?: string;
  startDate?: string;
  kind?: string;
}): string {
  return isMyBirthdayCalendarEvent(ev) ? ILLUSTRATIONS.agendaMiCumpleanos : ILLUSTRATIONS.cumpleanos;
}

export function createMyBirthdayEventForYear(year: number): CalendarEventItem {
  return {
    id: `builtin-my-birthday-${year}`,
    calendarId: 'builtin',
    calendarName: 'Fechas especiales',
    title: 'Mi cumpleaños',
    startDate: `${year}-${MY_BIRTHDAY_MMDD}`,
    endDate: `${year}-${MY_BIRTHDAY_MMDD}`,
    startTimeLabel: '',
    endTimeLabel: '',
    isAllDay: true,
    description: '¡Feliz cumpleaños! Tu día especial todos los años.',
    isEditable: false,
    kind: 'birthday',
  };
}

export function createChristmasEventForYear(year: number): CalendarEventItem {
  return {
    id: `builtin-christmas-${year}`,
    calendarId: 'builtin',
    calendarName: 'Fechas especiales',
    title: 'Navidad',
    startDate: `${year}-12-25`,
    endDate: `${year}-12-25`,
    startTimeLabel: '',
    endTimeLabel: '',
    isAllDay: true,
    description: 'Navidad — se repite todos los años.',
    isEditable: false,
    kind: 'holiday',
  };
}

export function createNewYearEventForYear(year: number): CalendarEventItem {
  return {
    id: `builtin-new-year-${year}`,
    calendarId: 'builtin',
    calendarName: 'Fechas especiales',
    title: 'Año Nuevo',
    startDate: `${year}-01-01`,
    endDate: `${year}-01-01`,
    startTimeLabel: '',
    endTimeLabel: '',
    isAllDay: true,
    description: 'Año Nuevo — se repite todos los años.',
    isEditable: false,
    kind: 'holiday',
  };
}

const EASTER_RE =
  /(pascua|pascuas|viernes santo|jueves santo|domingo de pascua|huevo de pascua|conejo de pascua|easter)/;
const LABOR_DAY_RE =
  /(dia del trabajador|dia de la trabajadora|dia internacional del trabajo|dia del trabajo|labor day|1 de mayo)/;
const FATHERS_DAY_RE =
  /(dia del padre|feliz dia papa|father.?s day|papa dia)/;
const MOTHERS_DAY_RE =
  /(dia de la madre|feliz dia mama|mother.?s day|mama dia)/;
const FRIENDS_DAY_RE =
  /(dia del amigo|dia de la amiga|dia de la amistad|feliz dia amig[oa]|friend.?s day)/;
const CHILDRENS_DAY_RE =
  /(dia de la ninez|dia del nino|dia de las infancias|children.?s day)/;
const SPRING_DAY_RE =
  /(dia de la primavera|dia del estudiante|inicio de la primavera|llega la primavera|primavera)/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Anonymous Gregorian algorithm (Meeus/Jones/Butcher) for Easter Sunday.
 */
export function getEasterSundayYmd(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Returns YYYY-MM-DD for the nth occurrence (1-indexed) of weekday (0=Sun..6=Sat) in month (1..12).
 */
export function getNthWeekdayOfMonthYmd(
  year: number,
  month1: number,
  weekday: number,
  nth: number
): string {
  const firstDow = new Date(year, month1 - 1, 1).getDay();
  const delta = (weekday - firstDow + 7) % 7;
  const day = 1 + delta + (nth - 1) * 7;
  return `${year}-${pad2(month1)}-${pad2(day)}`;
}

export function createEasterEventForYear(year: number): CalendarEventItem {
  const ymd = getEasterSundayYmd(year);
  return {
    id: `builtin-easter-${year}`,
    calendarId: 'builtin',
    calendarName: 'Fechas especiales',
    title: 'Pascuas',
    startDate: ymd,
    endDate: ymd,
    startTimeLabel: '',
    endTimeLabel: '',
    isAllDay: true,
    description: 'Domingo de Pascua — se calcula y repite todos los años.',
    isEditable: false,
    kind: 'holiday',
  };
}

export function createLaborDayEventForYear(year: number): CalendarEventItem {
  const ymd = `${year}-05-01`;
  return {
    id: `builtin-labor-day-${year}`,
    calendarId: 'builtin',
    calendarName: 'Fechas especiales',
    title: 'Día del Trabajador',
    startDate: ymd,
    endDate: ymd,
    startTimeLabel: '',
    endTimeLabel: '',
    isAllDay: true,
    description: 'Día Internacional del Trabajador — se repite todos los años.',
    isEditable: false,
    kind: 'holiday',
  };
}

export function createFathersDayEventForYear(year: number): CalendarEventItem {
  // Argentina: 3rd Sunday of June
  const ymd = getNthWeekdayOfMonthYmd(year, 6, 0, 3);
  return {
    id: `builtin-fathers-day-${year}`,
    calendarId: 'builtin',
    calendarName: 'Fechas especiales',
    title: 'Día del Padre',
    startDate: ymd,
    endDate: ymd,
    startTimeLabel: '',
    endTimeLabel: '',
    isAllDay: true,
    description: 'Día del Padre (3er domingo de junio) — se repite todos los años.',
    isEditable: false,
    kind: 'holiday',
  };
}

export function createFriendsDayEventForYear(year: number): CalendarEventItem {
  const ymd = `${year}-07-20`;
  return {
    id: `builtin-friends-day-${year}`,
    calendarId: 'builtin',
    calendarName: 'Fechas especiales',
    title: 'Día del Amigo',
    startDate: ymd,
    endDate: ymd,
    startTimeLabel: '',
    endTimeLabel: '',
    isAllDay: true,
    description: 'Día del Amigo — se repite todos los años.',
    isEditable: false,
    kind: 'holiday',
  };
}

export function createChildrensDayEventForYear(year: number): CalendarEventItem {
  // Argentina: 3rd Sunday of August
  const ymd = getNthWeekdayOfMonthYmd(year, 8, 0, 3);
  return {
    id: `builtin-childrens-day-${year}`,
    calendarId: 'builtin',
    calendarName: 'Fechas especiales',
    title: 'Día de la Niñez',
    startDate: ymd,
    endDate: ymd,
    startTimeLabel: '',
    endTimeLabel: '',
    isAllDay: true,
    description: 'Día de la Niñez (3er domingo de agosto) — se repite todos los años.',
    isEditable: false,
    kind: 'holiday',
  };
}

export function createSpringDayEventForYear(year: number): CalendarEventItem {
  const ymd = `${year}-09-21`;
  return {
    id: `builtin-spring-day-${year}`,
    calendarId: 'builtin',
    calendarName: 'Fechas especiales',
    title: 'Día de la Primavera',
    startDate: ymd,
    endDate: ymd,
    startTimeLabel: '',
    endTimeLabel: '',
    isAllDay: true,
    description: 'Día de la Primavera y del Estudiante — se repite todos los años.',
    isEditable: false,
    kind: 'holiday',
  };
}

export function createMothersDayEventForYear(year: number): CalendarEventItem {
  // Argentina: 3rd Sunday of October
  const ymd = getNthWeekdayOfMonthYmd(year, 10, 0, 3);
  return {
    id: `builtin-mothers-day-${year}`,
    calendarId: 'builtin',
    calendarName: 'Fechas especiales',
    title: 'Día de la Madre',
    startDate: ymd,
    endDate: ymd,
    startTimeLabel: '',
    endTimeLabel: '',
    isAllDay: true,
    description: 'Día de la Madre (3er domingo de octubre) — se repite todos los años.',
    isEditable: false,
    kind: 'holiday',
  };
}

export type SpecialDateMatch = {
  category: AgendaCategory;
  label: string;
  icon: string;
};

export function matchSpecialCalendarEvent(ev: {
  title?: string;
  description?: string;
  startDate?: string;
  kind?: string;
  category?: string;
}): SpecialDateMatch | null {
  switch (ev.category) {
    case 'ano_nuevo':
      return { category: 'ano_nuevo', label: 'Año Nuevo', icon: ILLUSTRATIONS.agendaAnoNuevo };
    case 'navidad':
      return { category: 'navidad', label: 'Navidad', icon: ILLUSTRATIONS.agendaNavidad };
    case 'pascuas':
      return { category: 'pascuas', label: 'Pascuas', icon: ILLUSTRATIONS.agendaPascuas };
    case 'dia_trabajador':
      return {
        category: 'dia_trabajador',
        label: 'Día del Trabajador',
        icon: ILLUSTRATIONS.agendaDiaTrabajador,
      };
    case 'dia_padre':
      return { category: 'dia_padre', label: 'Día del Padre', icon: ILLUSTRATIONS.agendaDiaPadre };
    case 'dia_madre':
      return { category: 'dia_madre', label: 'Día de la Madre', icon: ILLUSTRATIONS.agendaDiaMadre };
    case 'dia_amigo':
      return { category: 'dia_amigo', label: 'Día del Amigo', icon: ILLUSTRATIONS.agendaDiaAmigo };
    case 'dia_ninez':
      return {
        category: 'dia_ninez',
        label: 'Día de la Niñez',
        icon: ILLUSTRATIONS.agendaDiaNinez,
      };
    case 'primavera':
      return {
        category: 'primavera',
        label: 'Día de la Primavera',
        icon: ILLUSTRATIONS.agendaPrimavera,
      };
    default:
      break;
  }

  const norm = normalizeAgendaText(`${ev.title || ''} ${ev.description || ''}`);
  const startDate = ev.startDate || '';
  const isHoliday = ev.kind === 'holiday';

  if ((norm && NEW_YEAR_RE.test(norm)) || (isHoliday && /(?:12-31|01-01)$/.test(startDate))) {
    return { category: 'ano_nuevo', label: 'Año Nuevo', icon: ILLUSTRATIONS.agendaAnoNuevo };
  }
  if ((norm && CHRISTMAS_RE.test(norm)) || (isHoliday && /(?:12-24|12-25)$/.test(startDate))) {
    return { category: 'navidad', label: 'Navidad', icon: ILLUSTRATIONS.agendaNavidad };
  }
  if (norm && EASTER_RE.test(norm)) {
    return { category: 'pascuas', label: 'Pascuas', icon: ILLUSTRATIONS.agendaPascuas };
  }
  if ((norm && LABOR_DAY_RE.test(norm)) || (isHoliday && startDate.endsWith('-05-01'))) {
    return {
      category: 'dia_trabajador',
      label: 'Día del Trabajador',
      icon: ILLUSTRATIONS.agendaDiaTrabajador,
    };
  }
  if (norm && FATHERS_DAY_RE.test(norm)) {
    return { category: 'dia_padre', label: 'Día del Padre', icon: ILLUSTRATIONS.agendaDiaPadre };
  }
  if (norm && MOTHERS_DAY_RE.test(norm)) {
    return { category: 'dia_madre', label: 'Día de la Madre', icon: ILLUSTRATIONS.agendaDiaMadre };
  }
  if (norm && FRIENDS_DAY_RE.test(norm)) {
    return { category: 'dia_amigo', label: 'Día del Amigo', icon: ILLUSTRATIONS.agendaDiaAmigo };
  }
  if (norm && CHILDRENS_DAY_RE.test(norm)) {
    return { category: 'dia_ninez', label: 'Día de la Niñez', icon: ILLUSTRATIONS.agendaDiaNinez };
  }
  if (norm && SPRING_DAY_RE.test(norm)) {
    return {
      category: 'primavera',
      label: 'Día de la Primavera',
      icon: ILLUSTRATIONS.agendaPrimavera,
    };
  }
  return null;
}

export function getBuiltinSpecialEventsForYear(year: number): CalendarEventItem[] {
  return [
    createNewYearEventForYear(year),
    createEasterEventForYear(year),
    createLaborDayEventForYear(year),
    createFathersDayEventForYear(year),
    createFriendsDayEventForYear(year),
    createChildrensDayEventForYear(year),
    createMyBirthdayEventForYear(year),
    createSpringDayEventForYear(year),
    createMothersDayEventForYear(year),
    createChristmasEventForYear(year),
  ];
}

export function isChristmasCalendarEvent(ev: {
  title?: string;
  description?: string;
  startDate?: string;
  kind?: string;
}): boolean {
  const norm = normalizeAgendaText(`${ev.title || ''} ${ev.description || ''}`);
  if (norm && CHRISTMAS_RE.test(norm)) return true;
  if (ev.kind === 'holiday' && /(?:12-24|12-25)$/.test(ev.startDate || '')) return true;
  return false;
}

export function isNewYearCalendarEvent(ev: {
  title?: string;
  description?: string;
  startDate?: string;
  kind?: string;
}): boolean {
  const norm = normalizeAgendaText(`${ev.title || ''} ${ev.description || ''}`);
  if (norm && NEW_YEAR_RE.test(norm)) return true;
  if (ev.kind === 'holiday' && /(?:12-31|01-01)$/.test(ev.startDate || '')) return true;
  return false;
}

export function getHolidayCalendarIcon(ev: {
  title?: string;
  description?: string;
  startDate?: string;
  kind?: string;
  category?: string;
}): string {
  const matched = matchSpecialCalendarEvent(ev);
  if (matched) return matched.icon;
  return ILLUSTRATIONS.feriados;
}

const DAY_OFF_RE =
  /\b(no trabajo|no laboro|no atiendo|no doy clases?|sin clases?|dia libre|dias libres|mi dia libre|franco|descanso laboral|sin trabajar|off hoy)\b/;

export function isDayOffCalendarEvent(ev: {
  title?: string;
  description?: string;
  category?: string;
}): boolean {
  if (ev.category === 'franco') return true;
  const norm = normalizeAgendaText(`${ev.title || ''} ${ev.description || ''}`);
  return DAY_OFF_RE.test(norm);
}

export function getAgendaItemIcon(item: {
  kind: AgendaItemKind;
  title?: string;
  description?: string;
  category?: AgendaCategory;
  date?: string;
}): string {
  // Explicit specific calendar categories always show their dedicated doodle icon first
  switch (item.category) {
    case 'pilates_presencial':
      return ILLUSTRATIONS.agendaPilatesPresencial;
    case 'pilates_online':
      return ILLUSTRATIONS.agendaPilatesOnline;
    case 'cancelacion':
      return ILLUSTRATIONS.agendaCancelacion;
    case 'franco':
      return ILLUSTRATIONS.agendaNoTrabajo;
    case 'ano_nuevo':
      return ILLUSTRATIONS.agendaAnoNuevo;
    case 'navidad':
      return ILLUSTRATIONS.agendaNavidad;
    case 'feriado':
      return getHolidayCalendarIcon({
        title: item.title,
        description: item.description,
        startDate: item.date,
        kind: 'holiday',
      });
    case 'reemplazo':
      return ILLUSTRATIONS.agendaReemplazo;
    case 'pascuas':
      return ILLUSTRATIONS.agendaPascuas;
    case 'dia_trabajador':
      return ILLUSTRATIONS.agendaDiaTrabajador;
    case 'dia_padre':
      return ILLUSTRATIONS.agendaDiaPadre;
    case 'dia_madre':
      return ILLUSTRATIONS.agendaDiaMadre;
    case 'dia_amigo':
      return ILLUSTRATIONS.agendaDiaAmigo;
    case 'dia_ninez':
      return ILLUSTRATIONS.agendaDiaNinez;
    case 'primavera':
      return ILLUSTRATIONS.agendaPrimavera;
    case 'cumpleanos':
      return getBirthdayCalendarIcon({
        title: item.title,
        description: item.description,
        startDate: item.date,
        kind: 'birthday',
      });
    case 'medico':
      return ILLUSTRATIONS.agendaSalud;
    case 'entrevista':
      return ILLUSTRATIONS.agendaEntrevista;
    case 'meet':
      return ILLUSTRATIONS.agendaMeet;
    case 'pago':
      return ILLUSTRATIONS.facturacion;
    default:
      break;
  }

  const norm = normalizeAgendaText(`${item.title || ''} ${item.description || ''}`);

  if (norm) {
    if (/(cancelad[oa]|cancelacion|suspendid[oa]|anulado|anulada|se cancela)/.test(norm)) {
      return ILLUSTRATIONS.agendaCancelacion;
    }
    const special = matchSpecialCalendarEvent({
      title: item.title,
      description: item.description,
      startDate: item.date,
      category: item.category,
    });
    if (special) {
      return special.icon;
    }
    if (/(reemplazo|reemplazar|suplencia|cubrir clase|cubrir turno|cambio de turno|cambio de clase)/.test(norm)) {
      return ILLUSTRATIONS.agendaReemplazo;
    }
    if (/(entrevista|seleccion|rrhh|reclutamiento|postulacion|audicion)/.test(norm)) {
      return ILLUSTRATIONS.agendaEntrevista;
    }
    if (/\bpilates\b/.test(norm) && /\b(online|virtual|zoom|meet|vivo|live|remoto|casa|videollamada|streaming)\b/.test(norm)) {
      return ILLUSTRATIONS.agendaPilatesOnline;
    }
    if (/(google meet|\bmeet\b|videollamada|video llamada|zoom|teams|call online|sesion online|clase online)/.test(norm)) {
      return ILLUSTRATIONS.agendaMeet;
    }
    if (/(feriado|reyes|vacacion|playa|viaje|escapada|descanso largo|vuelo|hotel|turismo|puente)/.test(norm)) {
      return ILLUSTRATIONS.feriados;
    }
    if (DAY_OFF_RE.test(norm)) {
      return ILLUSTRATIONS.agendaNoTrabajo;
    }
    if (
      isMyBirthdayCalendarEvent({
        title: item.title,
        description: item.description,
        startDate: item.date,
      })
    ) {
      return ILLUSTRATIONS.agendaMiCumpleanos;
    }
    if (/(cumple|aniversario|festejo|fiesta|torta|regalo|celebracion)/.test(norm)) {
      return ILLUSTRATIONS.cumpleanos;
    }
    if (/(gym|gimnasio|entrenar|entrenamiento|pesas|musculacion|cardio|correr|running|fitness|funcional)/.test(norm)) {
      return ILLUSTRATIONS.gym;
    }
    if (/(pilates|reformer|colchoneta|cadillac)/.test(norm)) {
      return ILLUSTRATIONS.agendaPilatesPresencial;
    }
    if (/(elongacion|stretching)/.test(norm)) {
      return ILLUSTRATIONS.profePilates;
    }
    if (/(trabajo remoto|home office|trabajo online|trabajar desde casa|trabajo digital|remoto)/.test(norm)) {
      return ILLUSTRATIONS.agendaReunion;
    }
    if (/(medico|medica|doctor|doctora|turno|dentista|odontolog|clinica|hospital|analisis|laboratorio|terapia|psicolog|kinesiolog|nutricion|salud|chequeo|oculista|ginecolog|dermatolog|vacuna|farmacia|remedio|pastilla|estudio medico)/.test(norm)) {
      return ILLUSTRATIONS.agendaSalud;
    }
    if (/(super|supermercado|compra|comprar|insumo|mercado|verduleria|almacen|carniceria|panaderia|dietetica|pedido|envio|retirar|paquete|shopping|ropa)/.test(norm)) {
      return ILLUSTRATIONS.agendaCompras;
    }
    if (/(casa|hogar|limpi|orden|lavar|planchar|cocin|planta|regar|arreglo|plomero|electricista|mudanza|depto|departamento|habitacion|placard)/.test(norm)) {
      return ILLUSTRATIONS.agendaCasa;
    }
    if (/(factura|monotributo|arca|afip|impuesto|pagar|pago|alquiler|expensa|luz|gas|agua|internet|wifi|telefono|celular|vence|vencimiento|banco|transfer|cobro|cobrar|sueldo|honorario|tarjeta|resumen)/.test(norm)) {
      return ILLUSTRATIONS.facturacion;
    }
    if (/(secretaria|correo|email|mail|responder mensaje|bandeja|administracion|planilla)/.test(norm)) {
      return ILLUSTRATIONS.secretariaVirtual;
    }
    if (/(medit|mindfulness|respiracion consciente|respiracion 4-6|respirar)/.test(norm)) {
      return ILLUSTRATIONS.meditacion;
    }
    if (/(yoga|vinyasa|hatha|asana|saludo al sol)/.test(norm)) {
      return ILLUSTRATIONS.yoga;
    }
    if (/(descanso|siesta|dormir|cafe|desayuno|merienda|te |mate|leer|libro|lectura|autocuidado|spa|relax|pausa|libre|respiro|caminar|caminata)/.test(norm)) {
      return ILLUSTRATIONS.descanso;
    }
    if (/(proyecto|idea|curso|ebook|web|pagina|membresia|instagram|reel|tiktok|contenido|marketing|diseno|disenar|estudiar|estudio|taller|seminario|publicar|anuncio|campana|lanzar|lanzamiento|newsletter|grabar|video|canva|guion)/.test(norm)) {
      return ILLUSTRATIONS.agendaProyecto;
    }
    if (/(reunion|call|cliente|charla|oficina|trabajo|compu|laptop|notebook|presentacion|llamada|junta|equipo|consulta)/.test(norm)) {
      return ILLUSTRATIONS.agendaReunion;
    }
  }

  if (item.kind === 'reminder') {
    return ILLUSTRATIONS.avisos;
  }

  if (item.category === 'bienestar') return ILLUSTRATIONS.descanso;
  if (item.category === 'proyectos') return ILLUSTRATIONS.agendaProyecto;
  if (item.category === 'trabajo') return ILLUSTRATIONS.agendaReunion;

  return getAgendaKindIcon(item.kind);
}

export function getAgendaKindLabel(kind: AgendaItemKind): string {
  switch (kind) {
    case 'event':
      return 'Evento';
    case 'task':
      return 'Tarea';
    case 'reminder':
      return 'Recordatorio';
    case 'note':
    default:
      return 'Nota';
  }
}

export function normalizeAgendaText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function parseYmdLocal(ymd: string): Date {
  const [y, m, d] = (ymd || getTodayDateStr()).split('-').map(Number);
  return new Date(y || new Date().getFullYear(), (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function formatYmdLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysYmd(ymd: string, delta: number): string {
  const d = parseYmdLocal(ymd);
  d.setDate(d.getDate() + delta);
  return formatYmdLocal(d);
}

export function addMonthsYmd(ymd: string, delta: number): string {
  const d = parseYmdLocal(ymd);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + delta);
  const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, maxDay));
  return formatYmdLocal(d);
}

export function getStartOfWeekYmd(ymd: string): string {
  const d = parseYmdLocal(ymd);
  const day = d.getDay(); // 0 = Sun, 1 = Mon
  const offset = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offset);
  return formatYmdLocal(d);
}

export function getWeekDates(ymd: string): string[] {
  const start = getStartOfWeekYmd(ymd);
  return Array.from({ length: 7 }, (_, i) => addDaysYmd(start, i));
}

export function getMonthGridDates(ymd: string): { date: string; inCurrentMonth: boolean }[] {
  const d = parseYmdLocal(ymd);
  const firstOfMonth = new Date(d.getFullYear(), d.getMonth(), 1);
  const startOffset = firstOfMonth.getDay() === 0 ? 6 : firstOfMonth.getDay() - 1;
  const gridStart = new Date(firstOfMonth);
  gridStart.setDate(firstOfMonth.getDate() - startOffset);

  const cells: { date: string; inCurrentMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const cur = new Date(gridStart);
    cur.setDate(gridStart.getDate() + i);
    cells.push({
      date: formatYmdLocal(cur),
      inCurrentMonth: cur.getMonth() === d.getMonth(),
    });
  }
  return cells;
}

export function formatAgendaDateEs(ymd: string, opts?: { long?: boolean }): string {
  if (!ymd) return 'Sin fecha';
  const d = parseYmdLocal(ymd);
  if (opts?.long) {
    return d.toLocaleDateString('es-AR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  }
  return d.toLocaleDateString('es-AR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function formatMonthTitleEs(ymd: string): string {
  const d = parseYmdLocal(ymd);
  const str = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function timeToMinutes(hhmm: string): number | null {
  const match = (hhmm || '').match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesToTime(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function addHourToTime(hhmm: string, durationMin = 60): string {
  const start = timeToMinutes(hhmm);
  if (start === null) return '';
  return minutesToTime(Math.min(23 * 60 + 45, start + durationMin));
}

export function detectTimeConflicts(
  items: AgendaItem[],
  candidate: { id?: string; date: string; startTime: string; endTime?: string }
): AgendaItem[] {
  if (!candidate.date || !candidate.startTime) return [];
  const cStart = timeToMinutes(candidate.startTime);
  if (cStart === null) return [];
  const cEnd = timeToMinutes(candidate.endTime || '') ?? cStart + 60;

  return items.filter((item) => {
    if (item.id === candidate.id) return false;
    if (item.completed || item.syncState === 'pending_delete') return false;
    if (item.date !== candidate.date || !item.startTime) return false;
    const iStart = timeToMinutes(item.startTime);
    if (iStart === null) return false;
    const iEnd = timeToMinutes(item.endTime || '') ?? iStart + 60;
    return cStart < iEnd && cEnd > iStart;
  });
}

export function findFreeTimeBlocks(
  items: AgendaItem[],
  date: string,
  dayStartMin = 8 * 60,
  dayEndMin = 21 * 60,
  minBlockMin = 45
): { start: string; end: string; minutes: number }[] {
  const busy: [number, number][] = [];
  for (const item of items) {
    if (item.completed || item.syncState === 'pending_delete') continue;
    if (item.date !== date || !item.startTime) continue;
    const s = timeToMinutes(item.startTime);
    if (s === null) continue;
    const e = Math.max(s + 30, timeToMinutes(item.endTime || '') ?? s + 60);
    busy.push([Math.max(dayStartMin, s), Math.min(dayEndMin, e)]);
  }
  busy.sort((a, b) => a[0] - b[0]);

  const merged: [number, number][] = [];
  for (const [s, e] of busy) {
    if (e <= s) continue;
    if (merged.length === 0 || s > merged[merged.length - 1][1]) {
      merged.push([s, e]);
    } else {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
    }
  }

  const free: { start: string; end: string; minutes: number }[] = [];
  let cursor = dayStartMin;
  for (const [s, e] of merged) {
    if (s - cursor >= minBlockMin) {
      free.push({ start: minutesToTime(cursor), end: minutesToTime(s), minutes: s - cursor });
    }
    cursor = Math.max(cursor, e);
  }
  if (dayEndMin - cursor >= minBlockMin) {
    free.push({
      start: minutesToTime(cursor),
      end: minutesToTime(dayEndMin),
      minutes: dayEndMin - cursor,
    });
  }
  return free;
}

export function buildDailyBriefing(params: {
  date: string;
  items: AgendaItem[];
  calendarEvents?: CalendarEventItem[];
  reminders?: PaymentReminder[];
}): {
  headline: string;
  summaryText: string;
  eventsCount: number;
  tasksPendingCount: number;
  remindersCount: number;
  conflictsCount: number;
  freeBlocks: { start: string; end: string; minutes: number }[];
} {
  const { date, items, calendarEvents = [], reminders = [] } = params;
  const activeToday = items.filter(
    (i) => i.syncState !== 'pending_delete' && i.date === date && !i.completed
  );
  const eventsToday = activeToday
    .filter((i) => i.kind === 'event')
    .sort((a, b) => (a.startTime || '99:99').localeCompare(b.startTime || '99:99'));
  const tasksToday = activeToday.filter((i) => i.kind === 'task');
  const remindersToday = activeToday.filter((i) => i.kind === 'reminder');
  const calToday = calendarEvents.filter((c) => c.startDate === date);
  const dayNum = Number(date.slice(8, 10));
  const payRemindersToday = reminders.filter((r) => r.enabled && r.dueDay === dayNum);

  let conflictsCount = 0;
  for (const ev of eventsToday) {
    if (ev.startTime && detectTimeConflicts(eventsToday, ev).length > 0) {
      conflictsCount += 1;
    }
  }
  const freeBlocks = findFreeTimeBlocks(items, date);
  const totalEvents = eventsToday.length + calToday.length;
  const totalReminders = remindersToday.length + payRemindersToday.length;

  const isToday = date === getTodayDateStr();
  const headline = isToday ? 'Mi día de hoy' : formatAgendaDateEs(date, { long: true });

  const parts: string[] = [];
  if (totalEvents === 0 && tasksToday.length === 0 && totalReminders === 0) {
    parts.push('Tenés el día liviano y despejado para avanzar en lo que elijas.');
  } else {
    if (totalEvents > 0) {
      const first = eventsToday[0];
      parts.push(
        `${totalEvents} evento${totalEvents === 1 ? '' : 's'}${
          first?.startTime ? ` (arrancás ${first.startTime} con "${first.title}")` : ''
        }`
      );
    }
    if (tasksToday.length > 0) {
      parts.push(`${tasksToday.length} tarea${tasksToday.length === 1 ? '' : 's'} pendiente${tasksToday.length === 1 ? '' : 's'}`);
    }
    if (totalReminders > 0) {
      parts.push(`${totalReminders} recordatorio${totalReminders === 1 ? '' : 's'}`);
    }
  }

  let summaryText =
    totalEvents === 0 && tasksToday.length === 0 && totalReminders === 0
      ? parts[0]
      : `Hoy tenés ${parts.join(', ')}.`;

  if (conflictsCount > 0) {
    summaryText += ' Ojo: detecté horarios superpuestos.';
  } else if (freeBlocks.length > 0) {
    summaryText += ` Bloque libre destacado: ${freeBlocks[0].start}–${freeBlocks[0].end}.`;
  }

  return {
    headline,
    summaryText,
    eventsCount: totalEvents,
    tasksPendingCount: tasksToday.length,
    remindersCount: totalReminders,
    conflictsCount,
    freeBlocks,
  };
}

export function buildWeeklyBriefing(params: {
  startDate: string;
  items: AgendaItem[];
  calendarEvents?: CalendarEventItem[];
  reminders?: PaymentReminder[];
}): {
  days: {
    date: string;
    label: string;
    eventsCount: number;
    tasksCount: number;
    remindersCount: number;
    isDayOff: boolean;
    highlights: string[];
  }[];
  summaryText: string;
} {
  const { startDate, items, calendarEvents = [], reminders = [] } = params;
  const active = items.filter((i) => i.syncState !== 'pending_delete' && !i.completed);
  const days: {
    date: string;
    label: string;
    eventsCount: number;
    tasksCount: number;
    remindersCount: number;
    isDayOff: boolean;
    highlights: string[];
  }[] = [];

  for (let offset = 0; offset < 7; offset += 1) {
    const d = addDaysYmd(startDate, offset);
    const dayItems = active.filter((i) => i.date === d);
    const eventsDay = dayItems.filter((i) => i.kind === 'event');
    const tasksDay = dayItems.filter((i) => i.kind === 'task');
    const calDay = calendarEvents.filter((c) => c.startDate === d);
    const dayNum = Number(d.slice(8, 10));
    const remDay = [
      ...dayItems.filter((i) => i.kind === 'reminder'),
      ...reminders.filter((r) => r.enabled && r.dueDay === dayNum),
    ];
    const isDayOff =
      dayItems.some((i) => i.category === 'franco') ||
      calDay.some((ev) => isDayOffCalendarEvent(ev));
    const highlights = [
      ...eventsDay
        .sort((a, b) => (a.startTime || '99:99').localeCompare(b.startTime || '99:99'))
        .slice(0, 2)
        .map((e) => (e.startTime ? `${e.startTime} ${e.title}` : e.title)),
      ...calDay.slice(0, 1).map((c) => c.title),
    ].slice(0, 2);

    days.push({
      date: d,
      label: offset === 0 ? 'Hoy' : offset === 1 ? 'Mañana' : formatAgendaDateEs(d),
      eventsCount: eventsDay.length + calDay.length,
      tasksCount: tasksDay.length,
      remindersCount: remDay.length,
      isDayOff,
      highlights,
    });
  }

  const busyLines = days
    .filter((d) => d.eventsCount > 0 || d.tasksCount > 0 || d.remindersCount > 0 || d.isDayOff)
    .map((d) => {
      if (d.isDayOff && d.eventsCount === 0 && d.tasksCount === 0) {
        return `• ${d.label}: día libre / No trabajo`;
      }
      const chunks: string[] = [];
      if (d.eventsCount > 0) chunks.push(`${d.eventsCount} evento${d.eventsCount === 1 ? '' : 's'}`);
      if (d.tasksCount > 0) chunks.push(`${d.tasksCount} tarea${d.tasksCount === 1 ? '' : 's'}`);
      if (d.remindersCount > 0) {
        chunks.push(`${d.remindersCount} recordatorio${d.remindersCount === 1 ? '' : 's'}`);
      }
      const hl = d.highlights.length > 0 ? ` (${d.highlights.join(', ')})` : '';
      const offTag = d.isDayOff ? ' · Franco' : '';
      return `• ${d.label}: ${chunks.join(', ')}${hl}${offTag}`;
    });

  const summaryText =
    busyLines.length === 0
      ? 'Tenés los próximos 7 días bien despejados en tu Agenda. ¡Buen momento para descansar o avanzar en algún proyecto!'
      : `Así viene tu semana:\n${busyLines.join('\n')}`;

  return { days, summaryText };
}

export function buildOverdueAndPrioritySummary(params: {
  todayYmd: string;
  items: AgendaItem[];
}): {
  overdueItems: AgendaItem[];
  highPriorityItems: AgendaItem[];
  summaryText: string;
} {
  const { todayYmd, items } = params;
  const active = items.filter((i) => i.syncState !== 'pending_delete' && !i.completed);
  const overdueItems = active
    .filter((i) => Boolean(i.date) && i.date < todayYmd && (i.kind === 'task' || i.kind === 'reminder'))
    .sort((a, b) => a.date.localeCompare(b.date));
  const highPriorityItems = active
    .filter((i) => i.priority === 'alta' && (!i.date || i.date >= todayYmd))
    .sort((a, b) => (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99'));

  const lines: string[] = [];
  if (overdueItems.length > 0) {
    lines.push(
      `Pendientes atrasados (${overdueItems.length}): ${overdueItems
        .slice(0, 5)
        .map((i) => `«${i.title}» (${formatAgendaDateEs(i.date)})`)
        .join(', ')}.`
    );
  }
  if (highPriorityItems.length > 0) {
    lines.push(
      `Prioridad alta (${highPriorityItems.length}): ${highPriorityItems
        .slice(0, 5)
        .map((i) => `«${i.title}»${i.date ? ` (${formatAgendaDateEs(i.date)})` : ''}`)
        .join(', ')}.`
    );
  }
  if (lines.length === 0) {
    const todayPending = active.filter((i) => i.date === todayYmd || (!i.date && i.kind === 'task'));
    if (todayPending.length > 0) {
      return {
        overdueItems,
        highPriorityItems,
        summaryText: `¡Al día! No tenés nada atrasado ni marcado como urgente. Te sugiero elegir hasta 3 para hoy: ${todayPending
          .slice(0, 3)
          .map((i) => `«${i.title}»`)
          .join(', ')}.`,
      };
    }
    return {
      overdueItems,
      highPriorityItems,
      summaryText: '¡Al día! No tenés tareas atrasadas ni pendientes urgentes en tu Agenda.',
    };
  }
  return { overdueItems, highPriorityItems, summaryText: lines.join('\n') };
}

export function findUpcomingFreeSlots(params: {
  todayYmd: string;
  items: AgendaItem[];
  days?: number;
}): string {
  const { todayYmd, items, days = 3 } = params;
  const lines: string[] = [];
  for (let offset = 0; offset < days; offset += 1) {
    const d = addDaysYmd(todayYmd, offset);
    const label = offset === 0 ? 'Hoy' : offset === 1 ? 'Mañana' : formatAgendaDateEs(d);
    const blocks = findFreeTimeBlocks(items, d);
    if (blocks.length === 0) {
      lines.push(`• ${label}: agenda completa.`);
    } else {
      lines.push(
        `• ${label}: ${blocks
          .slice(0, 3)
          .map((b) => `${b.start}–${b.end}`)
          .join(', ')}`
      );
    }
  }
  return `Estos son tus horarios libres:\n${lines.join('\n')}`;
}

export function buildChecklistForTopic(topicRaw: string): { title: string; steps: string[] } {
  const clean = topicRaw.trim().replace(/[.?!]+$/, '') || 'tu pendiente';
  const norm = normalizeAgendaText(clean);
  if (/(viaj|vacacion|escapada|valija|vuelo)/.test(norm)) {
    return {
      title: clean,
      steps: [
        'Revisar DNI/pasaporte, pasajes y reservas',
        'Armar valija (ropa, cargadores, botiquín y neceser)',
        'Avisar ausencias y dejar pagos/clases cubiertos',
        'Cerrar llaves, gas y basura antes de salir',
      ],
    };
  }
  if (/(super|compra|mercado|despensa)/.test(norm)) {
    return {
      title: clean,
      steps: [
        'Revisar heladera y alacena para no duplicar',
        'Anotar frescos (verduras, frutas, proteínas, lácteos)',
        'Sumar secos, limpieza e higiene personal',
        'Llevar bolsas reutilizables y medio de pago',
      ],
    };
  }
  if (/(medico|turno|consulta|analisis|clinica|dentista|estudios)/.test(norm)) {
    return {
      title: clean,
      steps: [
        'Llevar DNI, credencial de obra social/prepaga y orden médica',
        'Llevar estudios o recetas anteriores',
        'Anotar 2 o 3 preguntas para no olvidarte en la consulta',
      ],
    };
  }
  if (/(reunion|entrevista|call|presentacion|client)/.test(norm)) {
    return {
      title: clean,
      steps: [
        'Repasar objetivo y acuerdos previos',
        'Anotar 3 puntos clave y preguntas concretas',
        'Probar link/micrófono o preparar materiales 10 min antes',
        'Definir próximo paso y fecha antes de cerrar',
      ],
    };
  }
  if (/(cumple|fiesta|evento|festejo|cena)/.test(norm)) {
    return {
      title: clean,
      steps: [
        'Confirmar fecha, horario y lista de invitados',
        'Definir menú, bebida o regalo',
        'Enviar recordatorio por WhatsApp 2 días antes',
      ],
    };
  }
  if (/(mes|cierre|factura|monotributo|impuesto|contador)/.test(norm)) {
    return {
      title: clean,
      steps: [
        'Reunir comprobantes de ingresos y gastos del mes',
        'Verificar facturas emitidas y cobros pendientes',
        'Chequear vencimiento de Monotributo e impuestos fijos',
        'Separar ahorro del mes en tus frasquitos',
      ],
    };
  }
  return {
    title: clean,
    steps: suggestStepsForGoal(clean),
  };
}

export function buildOfflineMessageDraft(question: string): string {
  const norm = normalizeAgendaText(question);
  if (/(reprogram|cambiar.*horario|mover.*turno|pasar.*clase|no\s+puedo\s+ir)/.test(norm)) {
    return 'Te dejo un borrador listo para copiar:\n\n«¡Hola! ¿Cómo estás? Te escribo porque me surgió un imprevisto y necesito reprogramar nuestro encuentro. ¿Te quedaría bien pasarlo para [día y horario alternativo]? Avisame qué te sirve mejor, ¡muchas gracias!»';
  }
  if (/(pago|cobro|factura|abono|cuota|transferencia|recordar.*pag)/.test(norm)) {
    return 'Te dejo un recordatorio amable listo para copiar:\n\n«¡Hola! ¿Cómo venís? Te paso un recordatorio amable sobre [detalle / factura del mes] con vencimiento [fecha]. Cualquier duda o si necesitás el alias/comprobante avisame. ¡Gracias!»';
  }
  if (/(confirmar|recordatorio.*turno|recordatorio.*clase|nos\s+vemos)/.test(norm)) {
    return 'Te dejo un mensaje corto listo para copiar:\n\n«¡Hola! ¿Todo bien? Te confirmo nuestro encuentro de [actividad] el [día] a las [hora] en [lugar / link]. Si necesitás cambiar algo avisame con tiempo. ¡Nos vemos!»';
  }
  if (/(presupuesto|tarifa|precio|aumento|actualiz)/.test(norm)) {
    return 'Te dejo un mensaje cercano listo para copiar:\n\n«¡Hola! ¿Cómo estás? Te cuento que a partir de [mes/fecha] actualizamos el valor de [servicio] a [nuevo monto] para seguir acompañándote con la misma dedicación. Cualquier consulta lo charlamos. ¡Gracias por elegirme!»';
  }
  if (/(gracias|agradec)/.test(norm)) {
    return 'Te dejo un mensaje listo para copiar:\n\n«¡Hola! Quería agradecerte de corazón por [motivo]. Me alegra un montón compartir este espacio con vos. ¡Seguimos en contacto!»';
  }
  if (/(disculp|demor|tarde)/.test(norm)) {
    return 'Te dejo un mensaje listo para copiar:\n\n«¡Hola! Perdón por la demora en responderte. Ya estoy con tu tema y te confirmo [detalle] a la brevedad. ¡Gracias por tu paciencia!»';
  }
  return 'Te dejo una base lista para copiar (y con Wi-Fi puedo personalizarla al detalle):\n\n«¡Hola! ¿Cómo estás? Te escribo por [tema breve]. Quería comentarte que [mensaje principal]. Avisame cómo lo ves y coordinamos. ¡Un abrazo!»';
}

export function inferAgendaCategory(rawText: string): AgendaCategory {
  const norm = normalizeAgendaText(rawText);
  if (/(cancelad[oa]|cancelacion|suspendid[oa]|se cancela|anulado|anulada)/.test(norm)) {
    return 'cancelacion';
  }
  const special = matchSpecialCalendarEvent({ title: rawText });
  if (special) {
    return special.category;
  }
  if (DAY_OFF_RE.test(norm)) {
    return 'franco';
  }
  if (/(reemplazo|reemplazar|suplencia|cubrir clase|cubrir turno|cambio de turno|cambio de clase)/.test(norm)) {
    return 'reemplazo';
  }
  if (/(entrevista|seleccion|rrhh|reclutamiento|postulacion|audicion)/.test(norm)) {
    return 'entrevista';
  }
  if (/\bpilates\b/.test(norm) && /\b(online|virtual|zoom|meet|vivo|live|remoto|casa|videollamada|streaming)\b/.test(norm)) {
    return 'pilates_online';
  }
  if (/(google meet|\bmeet\b|videollamada|video llamada|zoom|teams|call online|sesion online|clase online)/.test(norm)) {
    return 'meet';
  }
  if (/(cumple|aniversario|festejo|fiesta|torta)/.test(norm)) {
    return 'cumpleanos';
  }
  if (/(feriado|dia no laborable|puente turistico|vacacion)/.test(norm)) {
    return 'feriado';
  }
  if (/(medico|medica|doctor|doctora|turno|dentista|odontolog|clinica|hospital|analisis|laboratorio|terapia|psicolog|kinesiolog|nutricion|chequeo|oculista|ginecolog|dermatolog|vacuna|farmacia)/.test(norm)) {
    return 'medico';
  }
  if (/(pagar|pago|factura|monotributo|arca|afip|alquiler|expensa|impuesto|vencimiento|vence|luz|gas|internet|wifi|tarjeta|resumen|transferencia|cobrar|cobro)/.test(norm)) {
    return 'pago';
  }
  if (/\b(pilates|reformer|colchoneta|cadillac)\b/.test(norm)) {
    return 'pilates_presencial';
  }
  if (/(gym|gimnasio|yoga|medit|mindfulness|descanso|caminar|agua|salud|entrenar|autocuidado)/.test(norm)) {
    return 'bienestar';
  }
  if (/(web|membresia|curso|ebook|lanzamiento|reel|instagram|contenido|marketing|proyecto|producto digital|newsletter)/.test(norm)) {
    return 'proyectos';
  }
  if (/(cliente|reunion|call|secretaria|presupuesto|proveedor|trabajo|remoto|home office|desde casa|laptop|compu|notebook|clase|estudio)/.test(norm)) {
    return 'trabajo';
  }
  return 'personal';
}

const EXPLICIT_ICON_PHRASES: { re: RegExp; category: AgendaCategory }[] = [
  { re: /\b(no trabajo|franco|dia libre|descanso laboral)\b/, category: 'franco' },
  { re: /\b(dia de la madre|madre|mama)\b/, category: 'dia_madre' },
  { re: /\b(dia del padre|padre|papa)\b/, category: 'dia_padre' },
  { re: /\b(dia del trabajador|dia de la trabajadora|trabajador|trabajadora)\b/, category: 'dia_trabajador' },
  { re: /\b(dia del amigo|amigo|amiga|amistad)\b/, category: 'dia_amigo' },
  { re: /\b(dia de la ninez|dia del nino|ninez|nino|infancia)\b/, category: 'dia_ninez' },
  { re: /\b(primavera|dia de la primavera)\b/, category: 'primavera' },
  { re: /\b(pascua|pascuas|conejo|huevo de pascua)\b/, category: 'pascuas' },
  { re: /\b(ano nuevo|nochevieja|fin de ano)\b/, category: 'ano_nuevo' },
  { re: /\b(navidad|nochebuena|papa noel|arbolito)\b/, category: 'navidad' },
  { re: /\b(cumpleanos|cumple|torta|festejo)\b/, category: 'cumpleanos' },
  { re: /\b(cancelacion|cancelado|cancelada|suspendido|suspendida|cruz)\b/, category: 'cancelacion' },
  { re: /\b(reemplazo|suplencia)\b/, category: 'reemplazo' },
  { re: /\b(entrevista|rrhh)\b/, category: 'entrevista' },
  { re: /\b(pilates online|pilates virtual|pilates zoom|pilates meet|clases? online de pilates)\b/, category: 'pilates_online' },
  { re: /\b(pilates presencial|clases? de pilates|dar pilates|pilates)\b/, category: 'pilates_presencial' },
  { re: /\b(google meet|meet|videollamada|zoom)\b/, category: 'meet' },
  { re: /\b(medico|medica|doctor|salud|turno medico|dentista)\b/, category: 'medico' },
  { re: /\b(pago|pagar|factura|monotributo|dinero|plata|cobro)\b/, category: 'pago' },
  { re: /\b(feriado|vacaciones|fiesta patria)\b/, category: 'feriado' },
  { re: /\b(bienestar|gym|yoga|meditar|meditacion|mindfulness|autocuidado)\b/, category: 'bienestar' },
  { re: /\b(proyecto|proyectos|web|contenido|idea)\b/, category: 'proyectos' },
  { re: /\b(trabajo|trabajo remoto|remoto|home office|reunion|clase|laboral)\b/, category: 'trabajo' },
  { re: /\b(personal|evento|general)\b/, category: 'personal' },
];

export function getAgendaCategoryLabel(category: AgendaCategory): string {
  return AGENDA_CATEGORIES.find((c) => c.id === category)?.label || 'Personal';
}

export function resolveExplicitAgendaIconCategory(rawText: string): AgendaCategory | null {
  const norm = normalizeAgendaText(rawText);
  if (!norm) return null;

  // First check explicit phrase after "icono (de/del/la/el)?"
  const iconCueMatch = norm.match(
    /\b(?:con\s+(?:el\s+|un\s+)?|usando\s+(?:el\s+)?|pon(?:e|ele)?\s+(?:el\s+)?|us[aá]\s+(?:el\s+)?|asign[aá](?:le)?\s+(?:el\s+)?)?iconos?\s+(?:de(?:l|\s+la|\s+el)?\s+|para\s+)?([a-z0-9\s]{2,36})/
  );
  const candidate = iconCueMatch ? iconCueMatch[1].trim() : '';
  if (candidate) {
    for (const entry of EXPLICIT_ICON_PHRASES) {
      if (entry.re.test(candidate)) return entry.category;
    }
  }
  return null;
}

export function matchAgendaCategoryByName(rawName: string): AgendaCategory | null {
  const norm = normalizeAgendaText(rawName).trim();
  if (!norm) return null;
  for (const cat of AGENDA_CATEGORIES) {
    if (normalizeAgendaText(cat.label) === norm || cat.id === norm) {
      return cat.id;
    }
  }
  for (const entry of EXPLICIT_ICON_PHRASES) {
    if (entry.re.test(norm)) return entry.category;
  }
  return null;
}

function inferCategory(norm: string): AgendaCategory {
  return inferAgendaCategory(norm);
}

function inferPriority(norm: string): AgendaPriority {
  if (/(urgente|importante|prioridad|hoy mismo|vencimiento|vence|pagar|alquiler|monotributo|impuesto)/.test(norm)) {
    return 'alta';
  }
  if (/(cuando pueda|sin apuro|despues|mas adelante|baja)/.test(norm)) {
    return 'baja';
  }
  return 'media';
}

function inferRecurrence(norm: string): AgendaRecurrence {
  if (/(todos los anos|cada ano|anual|anualmente|cumpleanos|cumple\b)/.test(norm)) return 'yearly';
  if (/(todos los meses|mensual|cada mes|monotributo)/.test(norm)) return 'monthly';
  if (/(todos los dias|diario|cada dia)/.test(norm)) return 'daily';
  if (/(todas las semanas|semanal|cada semana|todos los (lunes|martes|miercoles|jueves|viernes|sabados|domingos))/.test(norm)) {
    return 'weekly';
  }
  return 'none';
}

const WEEKDAY_MAP: Record<string, number> = {
  domingo: 0,
  lunes: 1,
  martes: 2,
  miercoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
};

function parseDateFromSegment(norm: string, todayYmd: string): string | null {
  if (/\bpasado\s+manana\b/.test(norm)) return addDaysYmd(todayYmd, 2);
  if (/\bmanana\b/.test(norm)) return addDaysYmd(todayYmd, 1);
  if (/\bhoy\b/.test(norm)) return todayYmd;

  const isoMatch = norm.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  const slashMatch = norm.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (slashMatch) {
    const dd = Number(slashMatch[1]);
    const mm = Number(slashMatch[2]);
    const yyyy = slashMatch[3]
      ? slashMatch[3].length === 2
        ? 2000 + Number(slashMatch[3])
        : Number(slashMatch[3])
      : parseYmdLocal(todayYmd).getFullYear();
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
      return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }

  const wdMatch = norm.match(/\b(?:el\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/);
  if (wdMatch) {
    const targetDow = WEEKDAY_MAP[wdMatch[1]];
    const base = parseYmdLocal(todayYmd);
    let diff = targetDow - base.getDay();
    if (diff <= 0) diff += 7;
    return addDaysYmd(todayYmd, diff);
  }

  return null;
}

function parseTimeFromSegment(norm: string): string {
  const m = norm.match(/\b(?:a\s+las?|hs|hora)\s+(\d{1,2})(?::(\d{2}))?\b/);
  if (m) {
    const h = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
  }
  const m2 = norm.match(/\b(\d{1,2}):(\d{2})\b/);
  if (m2) {
    const h = Number(m2[1]);
    const min = Number(m2[2]);
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
  }
  return '';
}

function cleanDirectiveTitle(raw: string): string {
  let t = raw
    .replace(/^(?:che\s+)?(?:clara[,!\s]+)?/i, '')
    .replace(
      /^(?:por\s+favor\s+)?(?:y\s+|adem[aá]s\s+)?(?:anotame|agendame|agregame|agreg[aá]|sum[aá]|anot[aá]|recordame|haceme\s+acordar|guardame|creame|cre[aá]|poneme|programame|reprogramame|tildame|completame|marc[aá]\s+como\s+(?:hecha|lista|completada))\s+/i,
      ''
    )
    .replace(/^(?:en\s+(?:la\s+|mi\s+)?(?:agenda|calendario|lista(?:\s+de\s+tareas)?)\s*[:,-]?\s*)/i, '')
    .replace(/^(?:una?\s+(?:reuni[oó]n|tarea|evento|recordatorio|nota)\s+(?:de|para|con)?\s*)/i, (m) =>
      /reuni/i.test(m) ? 'Reunión ' : ''
    )
    .replace(/\b(?:a\s+mi\s+lista(?:\s+de\s+tareas)?|en\s+mi\s+agenda|en\s+el\s+calendario)\b/gi, '')
    .replace(/\b(?:pasado\s+ma[nñ]ana|ma[nñ]ana|hoy)\b/gi, '')
    .replace(/\b(?:el\s+)?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\b/gi, '')
    .replace(/\b(?:a\s+las?\s+)?\d{1,2}(?::\d{2})?\s*(?:hs|hrs|horas)?\b/gi, '')
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, '')
    .replace(/\b(?:todos?\s+los?\s+(?:d[ií]as|semanas|meses|a[nñ]os)|cada\s+(?:d[ií]a|semana|mes|a[nñ]o)|semanal|diario|mensual|anual(?:mente)?)\b/gi, '')
    .replace(/\s*(?:con|usando|pon[eé](?:le)?)\s+(?:el\s+|un\s+)?[ií]cono\s+(?:de(?:l|\s+la|\s+el)?\s+)?[a-záéíóúñ\s]{2,32}$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '')
    .trim();

  if (!t) return '';
  return t.charAt(0).toUpperCase() + t.slice(1).slice(0, 115);
}

export function classifyBrainDumpLine(line: string, todayYmd = getTodayDateStr()): {
  kind: AgendaItemKind;
  title: string;
  date: string;
  startTime: string;
  category: AgendaCategory;
  priority: AgendaPriority;
  recurrence: AgendaRecurrence;
} {
  const norm = normalizeAgendaText(line);
  const startTime = parseTimeFromSegment(norm);
  const date = parseDateFromSegment(norm, todayYmd) || '';
  const category = inferCategory(norm);
  const priority = inferPriority(norm);
  const recurrence = inferRecurrence(norm);

  let kind: AgendaItemKind = 'task';
  if (/(recordame|recordatorio|haceme acordar|no olvidar|vence|pagar)/.test(norm)) {
    kind = 'reminder';
  } else if (startTime || /(reunion|turno|clase|call|cena|cita|entrevista|evento|agendame)/.test(norm)) {
    kind = 'event';
  } else if (/(idea|nota|pensar|quizas|tal vez|inspiracion|guardar nota)/.test(norm)) {
    kind = 'note';
  }

  const title = cleanDirectiveTitle(line) || line.trim().slice(0, 110);
  return {
    kind,
    title,
    date: date || (kind === 'event' || kind === 'reminder' ? todayYmd : ''),
    startTime,
    category,
    priority,
    recurrence,
  };
}

export function suggestStepsForGoal(goalTitle: string): string[] {
  const clean = goalTitle.trim() || 'mi objetivo';
  const norm = normalizeAgendaText(clean);
  if (/(web|membresia|curso|producto digital|lanzar|ebook)/.test(norm)) {
    return [
      `Definir propuesta y precio de "${clean}"`,
      `Armar versión mínima (MVP) o estructura básica`,
      `Crear página de venta y link de cobro`,
      `Publicar anuncio simple y probar con primeras clientas`,
    ];
  }
  if (/(ordenar|finanzas|factura|monotributo|impuesto)/.test(norm)) {
    return [
      `Reunir comprobantes y saldos de "${clean}"`,
      `Separar pendientes urgentes de los del mes`,
      `Cargar y verificar los números en la app`,
    ];
  }
  return [
    `Anotar el primer paso chiquito (15 min) para "${clean}"`,
    `Reservar un bloque fijo en la Agenda esta semana`,
    `Completar el avance principal y tachar en tu lista`,
    `Revisar resultado y definir el siguiente paso`,
  ];
}

export interface OfflineAgendaParseResult {
  reply: string;
  actions: ClaraDataAction[];
  handled: boolean;
}

export function parseOfflineAgendaDirectives(params: {
  question: string;
  todayYmd: string;
  agendaItems: AgendaItem[];
  calendarEvents?: CalendarEventItem[];
  reminders?: PaymentReminder[];
}): OfflineAgendaParseResult {
  const { question, todayYmd, agendaItems, calendarEvents = [], reminders = [] } = params;
  const trimmed = question.trim();
  const norm = normalizeAgendaText(trimmed);

  // 1) Weekly briefing ("resumen de mi semana", "¿cómo viene mi semana?")
  if (
    /\b(resumen\s+(?:de\s+)?(?:mi\s+|la\s+)?semana|como\s+(?:viene|tengo)\s+(?:mi\s+|la\s+)?semana|que\s+tengo\s+(?:esta|en\s+la)\s+semana|agenda\s+de\s+la\s+semana)\b/.test(
      norm
    )
  ) {
    const weekly = buildWeeklyBriefing({
      startDate: todayYmd,
      items: agendaItems,
      calendarEvents,
      reminders,
    });
    return { handled: true, actions: [], reply: weekly.summaryText };
  }

  // 1b) Upcoming days off ("¿cuándo es mi próximo franco / no trabajo / día libre?")
  if (
    /\b(proximo\s+(?:franco|dia\s+libre|no\s+trabajo)|cuando\s+(?:no\s+trabajo|descanso|tengo\s+franco|tengo\s+libre))\b/.test(
      norm
    )
  ) {
    const nextOffFromAgenda = agendaItems
      .filter((i) => i.syncState !== 'pending_delete' && i.category === 'franco' && i.date >= todayYmd)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    const nextOffFromCal = calendarEvents
      .filter((ev) => ev.startDate >= todayYmd && isDayOffCalendarEvent(ev))
      .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    const bestDate =
      nextOffFromAgenda && nextOffFromCal
        ? nextOffFromAgenda.date <= nextOffFromCal.startDate
          ? nextOffFromAgenda.date
          : nextOffFromCal.startDate
        : nextOffFromAgenda?.date || nextOffFromCal?.startDate || '';
    if (bestDate) {
      return {
        handled: true,
        actions: [],
        reply: `Tu próximo día de descanso («No trabajo») agendado es el ${formatAgendaDateEs(bestDate, { long: true })}.`,
      };
    }
    return {
      handled: true,
      actions: [],
      reply: 'Todavía no tenés un día «No trabajo» cargado desde hoy. Si me decís la fecha, te lo agendo con su ícono.',
    };
  }

  // 1c) Overdue & high-priority triage ("¿qué tengo pendiente o atrasado?", "prioridades")
  if (
    /\b(atrasad[oa]s?|vencid[oa]s?|prioridad(?:es)?|que\s+priorizo|pendientes?\s+(?:urgentes?|atrasados?|de\s+hoy))\b/.test(
      norm
    ) &&
    !/\b(anot|agend|agreg|recorda|sum[aá]|cre[aá])\b/.test(norm)
  ) {
    const triage = buildOverdueAndPrioritySummary({ todayYmd, items: agendaItems });
    return { handled: true, actions: [], reply: triage.summaryText };
  }

  // 1d) Free time blocks ("¿qué horarios/huecos libres tengo?", "¿cuándo tengo libre?")
  if (
    /\b((?:horarios?|bloques?|huecos?|espacios?)\s+libres?|cuando\s+tengo\s+(?:un\s+)?(?:hueco|lugar|tiempo\s+libre))\b/.test(
      norm
    )
  ) {
    return {
      handled: true,
      actions: [],
      reply: findUpcomingFreeSlots({ todayYmd, items: agendaItems, days: 3 }),
    };
  }

  // 1e) Daily briefing query ("Mi día de hoy", "¿qué tengo hoy?", "¿qué tengo mañana?")
  if (
    /\b(mi\s+dia\s+de\s+hoy|resumen\s+(?:de\s+hoy|matutino|del\s+dia|de\s+manana)|que\s+tengo\s+(?:hoy|manana|agendado\s+hoy|para\s+hoy|para\s+manana)|como\s+tengo\s+(?:hoy|manana))\b/.test(
      norm
    ) &&
    !/\b(anot|agend|agreg|recorda|sum[aá]|cre[aá])\b/.test(norm)
  ) {
    const targetDate = /\bmanana\b/.test(norm) ? addDaysYmd(todayYmd, 1) : todayYmd;
    const briefing = buildDailyBriefing({
      date: targetDate,
      items: agendaItems,
      calendarEvents,
      reminders,
    });
    const overdue =
      targetDate === todayYmd
        ? buildOverdueAndPrioritySummary({ todayYmd, items: agendaItems }).overdueItems
        : [];
    const extra =
      overdue.length > 0
        ? ` Además tenés ${overdue.length} pendiente${overdue.length === 1 ? '' : 's'} atrasado${overdue.length === 1 ? '' : 's'}.`
        : '';
    return {
      handled: true,
      actions: [],
      reply: `${briefing.summaryText}${extra}`,
    };
  }

  // 1f) Offline message / WhatsApp / email drafting
  if (
    /\b(redact[aá](?:me)?|escrib[ií](?:me)?|arm[aá](?:me)?)\s+(?:un\s+|una\s+)?(mensaje|whatsapp|mail|correo|respuesta|texto)\b/.test(
      norm
    )
  ) {
    return {
      handled: true,
      actions: [],
      reply: buildOfflineMessageDraft(trimmed),
    };
  }

  // 1g) Topic checklist ("armame un checklist para...", "lista para...")
  const checklistMatch = trimmed.match(
    /(?:arm[aá](?:me)?|hac[eé](?:me)?|dame|cre[aá](?:me)?)\s+(?:una?\s+)?(?:checklist|lista(?:\s+de\s+chequeo)?)\s+(?:para|de)\s+(.+)/i
  );
  if (checklistMatch) {
    const topicText = checklistMatch[1].replace(/\s+(?:y\s+agreg|y\s+sum|en\s+mi\s+agenda).*$/i, '').trim();
    const shouldSave = /\b(agreg|sum|guard|anot|en\s+mi\s+agenda|en\s+mis\s+tareas)\b/i.test(trimmed);
    const { title, steps } = buildChecklistForTopic(topicText);
    const actions: ClaraDataAction[] = shouldSave
      ? steps.map((step) => ({
          actionType: 'create_agenda_item',
          agendaKind: 'task',
          agendaTitle: step,
          agendaCategory: inferCategory(normalizeAgendaText(title)),
          agendaPriority: 'media',
          date: todayYmd,
          summaryLabel: `Checklist: ${step}`,
        }))
      : [];
    const reply = shouldSave
      ? `Listo, armé tu checklist para «${title}» y lo sumé a tu lista de tareas:\n${steps.map((s) => `• ${s}`).join('\n')}`
      : `Acá tenés tu checklist para «${title}»:\n${steps.map((s) => `• ${s}`).join('\n')}\n(Si querés, decime «agregalo a mis tareas» y te lo guardo en la Agenda.)`;
    return { handled: true, actions, reply };
  }

  // 1h) Meeting / appointment prep ("preparame la reunión / turno / clase de...")
  const prepMatch = trimmed.match(
    /(?:prepar[aá](?:me)?|ayudame\s+a\s+preparar)\s+(?:la\s+|el\s+)?(?:reuni[oó]n|turno|clase|entrevista|llamada|call)\s+(?:de|con|para)?\s*(.+?)[.?!]?$/i
  );
  if (prepMatch) {
    const qName = normalizeAgendaText(prepMatch[1]);
    const matched = agendaItems.find(
      (i) => i.syncState !== 'pending_delete' && qName.length >= 2 && normalizeAgendaText(i.title).includes(qName)
    );
    const { steps } = buildChecklistForTopic(`reunion ${prepMatch[1]}`);
    const header = matched
      ? `Para «${matched.title}» (${formatAgendaDateEs(matched.date)}${matched.startTime ? ` · ${matched.startTime}` : ''}${matched.location ? ` · ${matched.location}` : ''}):`
      : `Para preparar «${prepMatch[1].trim()}»:`;
    const notesHint = matched?.description ? `\nNota guardada: ${matched.description}` : '';
    return {
      handled: true,
      actions: [],
      reply: `${header}${notesHint}\n${steps.map((s) => `• ${s}`).join('\n')}`,
    };
  }

  // 2) Break big goal into steps ("dividime en pasos...", "pasos simples para...")
  const splitMatch = trimmed.match(
    /(?:divid[ií](?:me)?|desglos[aá](?:me)?|pasos\s+(?:simples\s+)?para|part[ií](?:me)?\s+en\s+pasos)\s+(.+)/i
  );
  if (splitMatch && /(tarea|paso|meta|objetivo|proyecto|lista)/i.test(trimmed)) {
    const goalText = splitMatch[1].replace(/\s+en\s+(?:pasos|tareas).*$/i, '').trim();
    const steps = suggestStepsForGoal(goalText);
    const actions: ClaraDataAction[] = steps.map((step) => ({
      actionType: 'create_agenda_item',
      agendaKind: 'task',
      agendaTitle: step,
      agendaCategory: inferCategory(normalizeAgendaText(goalText)),
      agendaPriority: 'media',
      date: todayYmd,
      summaryLabel: `Tarea: ${step}`,
    }));
    return {
      handled: true,
      actions,
      reply: `Listo, te dividí "${goalText}" en ${steps.length} pasos simples y los sumé a tu lista de tareas para que arranques sin agobio.`,
    };
  }

  // 3) Toggle/complete task or event ("tildá...", "completá...", "ya hice...")
  const toggleMatch = trimmed.match(
    /^(?:clara[,!\s]+)?(?:tild[aá](?:me)?|complet[aá](?:me)?|marc[aá]\s+como\s+(?:hech[ao]|list[ao]|completad[ao])|ya\s+hice|termin[eé])\s+(?:la\s+tarea\s+|el\s+evento\s+)?(.+?)[.!]?$/i
  );
  if (toggleMatch) {
    const qName = normalizeAgendaText(toggleMatch[1]);
    const matchItem = agendaItems.find(
      (i) => i.syncState !== 'pending_delete' && normalizeAgendaText(i.title).includes(qName)
    );
    if (matchItem) {
      return {
        handled: true,
        actions: [
          {
            actionType: 'toggle_agenda_item',
            targetId: matchItem.id,
            targetName: matchItem.title,
            completed: true,
            summaryLabel: `Completada: ${matchItem.title}`,
          },
        ],
        reply: `Buenísimo, te marqué «${matchItem.title}» como completada en tu Agenda.`,
      };
    }
  }

  // 4) Delete/cancel event or task ("cancelá...", "borrá el evento/tarea...")
  const deleteMatch = trimmed.match(
    /^(?:clara[,!\s]+)?(?:cancel[aá](?:me)?|borr[aá](?:me)?|elimin[aá](?:me)?)\s+(?:el\s+evento|la\s+reuni[oó]n|la\s+tarea|el\s+recordatorio)\s+(.+?)[.!]?$/i
  );
  if (deleteMatch) {
    const qName = normalizeAgendaText(deleteMatch[1]);
    const matchItem = agendaItems.find(
      (i) => i.syncState !== 'pending_delete' && normalizeAgendaText(i.title).includes(qName)
    );
    if (matchItem) {
      return {
        handled: true,
        actions: [
          {
            actionType: 'delete_agenda_item',
            targetId: matchItem.id,
            targetName: matchItem.title,
            summaryLabel: `Eliminada: ${matchItem.title}`,
          },
        ],
        reply: `Listo, eliminé «${matchItem.title}» de tu Agenda.`,
      };
    }
  }

  // 5) Reschedule event or task ("pasame / moveme / reprogramame X para mañana a las 15")
  const rescheduleMatch = trimmed.match(
    /^(?:clara[,!\s]+)?(?:reprogram[aá](?:me)?|mov[eé](?:me)?|pas[aá](?:me)?|cambi[aá](?:me)?)\s+(?:el\s+evento\s+|la\s+tarea\s+|la\s+reuni[oó]n\s+)?(.+?)\s+(?:para|al)\s+(.+?)[.!]?$/i
  );
  if (rescheduleMatch && !/(tarifa|precio|presupuesto|frasco|factura)/i.test(trimmed)) {
    const qName = normalizeAgendaText(rescheduleMatch[1]);
    const whenNorm = normalizeAgendaText(rescheduleMatch[2]);
    const newDate = parseDateFromSegment(whenNorm, todayYmd);
    const newTime = parseTimeFromSegment(whenNorm);
    const matchItem = agendaItems.find(
      (i) => i.syncState !== 'pending_delete' && normalizeAgendaText(i.title).includes(qName)
    );
    if (matchItem && (newDate || newTime)) {
      return {
        handled: true,
        actions: [
          {
            actionType: 'update_agenda_item',
            targetId: matchItem.id,
            targetName: matchItem.title,
            date: newDate || matchItem.date,
            startTime: newTime || matchItem.startTime,
            endTime: newTime ? addHourToTime(newTime, 60) : matchItem.endTime,
            summaryLabel: `Reprogramado: ${matchItem.title}`,
          },
        ],
        reply: `Hecho, te pasé «${matchItem.title}» para ${formatAgendaDateEs(newDate || matchItem.date)}${
          newTime ? ` a las ${newTime}` : ''
        }.`,
      };
    }
  }

  // 5b) Explicit icon assignment / change ("cambiale el ícono a X por Y", "ponele el ícono de Y a X", "usá el ícono de Y para X")
  const iconAssignPatternA = trimmed.match(
    /^(?:clara[,!\s]+)?(?:cambi[aá](?:le|me)?|actualiz[aá](?:le|me)?|reemplaz[aá](?:le|me)?)\s+(?:el\s+)?[ií]cono\s+(?:a|de(?:l|\s+la)?)\s+(.+?)\s+(?:por|a|con)\s+(?:el\s+(?:de\s+)?)?(.+?)[.!]?$/i
  );
  const iconAssignPatternB = trimmed.match(
    /^(?:clara[,!\s]+)?(?:pon[eé](?:le|me)?|us[aá](?:le)?|asign[aá](?:le|me)?|agreg[aá](?:le|me)?)\s+(?:el\s+)?[ií]cono\s+(?:de(?:l|\s+la|\s+el)?\s+)?(.+?)\s+(?:a|en|para)\s+(?:el\s+evento\s+|la\s+tarea\s+|la\s+reuni[oó]n\s+|el\s+recordatorio\s+)?(.+?)[.!]?$/i
  );
  if (iconAssignPatternA || iconAssignPatternB) {
    const rawTarget = (iconAssignPatternA ? iconAssignPatternA[1] : iconAssignPatternB![2]).trim();
    const rawIconName = (iconAssignPatternA ? iconAssignPatternA[2] : iconAssignPatternB![1]).trim();
    const targetCategory = matchAgendaCategoryByName(rawIconName);
    const qName = normalizeAgendaText(rawTarget).replace(/^(?:el evento|la tarea|la reunion|el recordatorio)\s+/, '');
    const matchItem = agendaItems.find(
      (i) => i.syncState !== 'pending_delete' && qName.length >= 2 && normalizeAgendaText(i.title).includes(qName)
    );
    if (matchItem && targetCategory) {
      const catLabel = getAgendaCategoryLabel(targetCategory);
      return {
        handled: true,
        actions: [
          {
            actionType: 'update_agenda_item',
            targetId: matchItem.id,
            targetName: matchItem.title,
            agendaCategory: targetCategory,
            summaryLabel: `Ícono ${catLabel}: ${matchItem.title}`,
          },
        ],
        reply: `Listo, ya le puse el ícono de ${catLabel} a «${matchItem.title}» en tu Agenda.`,
      };
    }
  }

  // 6) Brain dump ("vaciado mental: ...") or explicit multi-directive create commands
  const isBrainDump = /\bvaciado\s+mental\b|\bideas?\s+sueltas?\b/i.test(trimmed);
  const hasExplicitAgendaVerb =
    /\b(anotame|agendame|agregame|agreg[aá]\s+a\s+mi\s+lista|recordame|haceme\s+acordar|programame|guardame\s+(?:una?\s+)?nota|sum[aá]\s+a\s+mi\s+lista|en\s+mi\s+agenda|en\s+el\s+calendario|lista\s+de\s+tareas)\b/i.test(
      trimmed
    );

  if (!isBrainDump && !hasExplicitAgendaVerb) {
    return { handled: false, actions: [], reply: '' };
  }

  // Don't hijack explicit finance expense/income commands unless agenda verbs appear
  if (
    !isBrainDump &&
    /\b(gast[eé]|pagu[eé]\s+\$|ingres[eé]|cobr[eé]|transfer[ií]|factura\s+[ce])\b/i.test(trimmed) &&
    !/\b(recordame|agendame|reuni[oó]n|lista\s+de\s+tareas)\b/i.test(trimmed)
  ) {
    return { handled: false, actions: [], reply: '' };
  }

  const body = isBrainDump
    ? trimmed.replace(/^.*?(?:vaciado\s+mental|ideas?\s+sueltas?)\s*[:,-]?\s*/i, '')
    : trimmed;

  const rawSegments = body
    .split(/(?:\n+|;\s*|,\s*(?=(?:y\s+)?(?:agreg|anot|agend|record|sum|guard|program|compr|pag|llam|envi|mand|prepar))|\s+y\s+(?=(?:adem[aá]s\s+)?(?:agreg|anot|agend|record|sum|guard|program|haceme\s+acordar)))/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);

  const segments = rawSegments.length > 0 ? rawSegments : [body.trim()];
  const actions: ClaraDataAction[] = [];
  const conflictNotes: string[] = [];

  for (const seg of segments) {
    const parsed = classifyBrainDumpLine(seg, todayYmd);
    if (!parsed.title || parsed.title.length < 2) continue;

    if (parsed.kind === 'event' && parsed.date && parsed.startTime) {
      const conflicts = detectTimeConflicts(agendaItems, {
        date: parsed.date,
        startTime: parsed.startTime,
        endTime: addHourToTime(parsed.startTime, 60),
      });
      if (conflicts.length > 0) {
        conflictNotes.push(
          `«${parsed.title}» se superpone con «${conflicts[0].title}» (${conflicts[0].startTime})`
        );
      }
    }

    const explicitIconCat = resolveExplicitAgendaIconCategory(seg);
    const finalCategory = explicitIconCat || parsed.category;

    actions.push({
      actionType: 'create_agenda_item',
      agendaKind: parsed.kind,
      agendaTitle: parsed.title,
      agendaCategory: finalCategory,
      agendaPriority: parsed.priority,
      date: parsed.date,
      startTime: parsed.startTime,
      endTime: parsed.startTime ? addHourToTime(parsed.startTime, 60) : '',
      recurrence: parsed.recurrence,
      summaryLabel: `${getAgendaKindLabel(parsed.kind)}: ${parsed.title}`,
    });
  }

  if (actions.length === 0) {
    return { handled: false, actions: [], reply: '' };
  }

  const summaryParts = actions.map(
    (a) => `${getAgendaKindLabel(a.agendaKind || 'task')}: «${a.agendaTitle}»`
  );
  let reply =
    actions.length === 1
      ? `Listo, te guardé ${summaryParts[0]} en tu Agenda.`
      : `Listo, ya te organicé ${actions.length} cosas en tu Agenda: ${summaryParts.join(', ')}.`;

  if (conflictNotes.length > 0) {
    reply += ` Ojo: ${conflictNotes[0]}. Podés arrastrarlo o editarlo directo desde la tarjeta.`;
  }

  return { handled: true, actions, reply };
}
