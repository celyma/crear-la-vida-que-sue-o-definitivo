import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  CloudOff,
  ListChecks,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AGENDA_CATEGORIES,
  AGENDA_PRIORITIES,
  ILLUSTRATIONS,
  type AgendaCategory,
  type AgendaItem,
  type AgendaItemKind,
  type AgendaPriority,
  type AgendaRecurrence,
  type PaymentReminder,
} from '../../types.ts';
import type { AgendaItemInput, PaymentReminderInput } from '../../lib/firestoreService.ts';
import type { CalendarEventItem } from '../../lib/googleCalendar.ts';
import {
  addDaysYmd,
  addHourToTime,
  addMonthsYmd,
  buildDailyBriefing,
  classifyBrainDumpLine,
  detectTimeConflicts,
  formatAgendaDateEs,
  formatMonthTitleEs,
  getAgendaItemIcon,
  getAgendaKindLabel,
  getBirthdayCalendarIcon,
  getBuiltinSpecialEventsForYear,
  getHolidayCalendarIcon,
  getMonthGridDates,
  getWeekDates,
  inferAgendaCategory,
  isDayOffCalendarEvent,
  isMyBirthdayCalendarEvent,
  matchSpecialCalendarEvent,
  suggestStepsForGoal,
} from '../../lib/agendaHelpers.ts';
import { getTodayDateStr } from '../../lib/currency.ts';
import { ConfirmModal, EmptyStateCard, PhotoIllustrationImg } from '../DoodleChrome.tsx';

type AgendaViewMode = 'month' | 'week' | 'day' | 'tasks';

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const DAY_HOURS = Array.from({ length: 16 }, (_, i) => `${String(i + 7).padStart(2, '0')}:00`);

const RECURRENCE_LABELS: Record<AgendaRecurrence, string> = {
  none: 'Sin repetir',
  daily: 'Todos los días',
  weekly: 'Cada semana',
  monthly: 'Cada mes (ej. Monotributo)',
  yearly: 'Cada año (ej. cumpleaños)',
};

interface AgendaSectionProps {
  items: AgendaItem[];
  calendarEvents: CalendarEventItem[];
  hiddenCalendarEventIds?: string[];
  paymentReminders: PaymentReminder[];
  isOnline: boolean;
  googleConnected: boolean;
  googleSyncing: boolean;
  googleSyncQueueCount: number;
  googleCalendarNeedsReconnect?: boolean;
  googleSyncError?: string | null;
  googleLastSyncedAt: string | null;
  focusItemId?: string | null;
  onClearFocusItem?: () => void;
  onSyncGoogle: () => Promise<void>;
  onCreateItem: (input: AgendaItemInput) => Promise<AgendaItem | null>;
  onUpdateItem: (id: string, patch: Partial<AgendaItemInput>, existing?: AgendaItem) => Promise<void>;
  onToggleComplete: (item: AgendaItem) => Promise<void>;
  onDeleteItem: (item: AgendaItem) => Promise<void>;
  onDeleteCalendarEvent?: (ev: CalendarEventItem) => Promise<void>;
  onHideCalendarEvent?: (eventId: string) => void;
  onUpdatePaymentReminder?: (id: string, input: PaymentReminderInput) => Promise<void>;
  onRemovePaymentReminder?: (id: string) => Promise<void>;
  onAskClaraDay?: (prompt: string) => void;
}

function getCategoryMeta(cat: AgendaCategory) {
  return AGENDA_CATEGORIES.find((c) => c.id === cat) || AGENDA_CATEGORIES[1];
}

function getPriorityMeta(prio: AgendaPriority) {
  return AGENDA_PRIORITIES.find((p) => p.id === prio) || AGENDA_PRIORITIES[1];
}

function getCalendarEventIcon(ev: CalendarEventItem): string {
  if (isMyBirthdayCalendarEvent(ev)) return ILLUSTRATIONS.agendaMiCumpleanos;
  const special = matchSpecialCalendarEvent(ev);
  if (special) return special.icon;
  if (isDayOffCalendarEvent(ev)) return ILLUSTRATIONS.agendaNoTrabajo;
  if (ev.kind === 'holiday') return getHolidayCalendarIcon(ev);
  if (ev.kind === 'birthday') return getBirthdayCalendarIcon(ev);
  return getAgendaItemIcon({
    kind: 'event',
    title: ev.title,
    description: ev.description,
    date: ev.startDate,
  });
}

function isSameGoogleEvent(localItems: AgendaItem[], ev: CalendarEventItem): boolean {
  return localItems.some(
    (item) =>
      item.syncState !== 'pending_delete' &&
      item.externalId &&
      item.externalId === ev.id
  );
}

export function AgendaSection({
  items,
  calendarEvents,
  hiddenCalendarEventIds = [],
  paymentReminders,
  isOnline,
  googleConnected,
  googleSyncing,
  googleSyncQueueCount,
  googleCalendarNeedsReconnect = false,
  googleSyncError = null,
  googleLastSyncedAt,
  focusItemId,
  onClearFocusItem,
  onSyncGoogle,
  onCreateItem,
  onUpdateItem,
  onToggleComplete,
  onDeleteItem,
  onDeleteCalendarEvent,
  onHideCalendarEvent,
  onUpdatePaymentReminder,
  onRemovePaymentReminder,
  onAskClaraDay,
}: AgendaSectionProps) {
  const todayStr = getTodayDateStr();
  const [viewMode, setViewMode] = useState<AgendaViewMode>('month');
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [taskKindFilter, setTaskKindFilter] = useState<'all' | AgendaItemKind>('all');
  const [taskCategoryFilter, setTaskCategoryFilter] = useState<'all' | AgendaCategory>('all');
  const [showCompletedTasks, setShowCompletedTasks] = useState(false);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AgendaItem | null>(null);
  const [editingCalEvent, setEditingCalEvent] = useState<CalendarEventItem | null>(null);
  const [draft, setDraft] = useState<AgendaItemInput>({
    kind: 'event',
    title: '',
    description: '',
    category: 'personal',
    priority: 'media',
    date: todayStr,
    startTime: '',
    endTime: '',
    completed: false,
    recurrence: 'none',
    location: '',
  });
  const [saving, setSaving] = useState(false);
  const [manualCategoryPicked, setManualCategoryPicked] = useState(false);
  const [manualRecurrencePicked, setManualRecurrencePicked] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  type DeleteTargetState =
    | { type: 'item'; item: AgendaItem }
    | { type: 'cal'; ev: CalendarEventItem }
    | { type: 'reminder'; rem: PaymentReminder };
  const [deleteTarget, setDeleteTarget] = useState<DeleteTargetState | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [editingReminder, setEditingReminder] = useState<PaymentReminder | null>(null);
  const [reminderDraft, setReminderDraft] = useState<PaymentReminderInput | null>(null);
  const [savingReminder, setSavingReminder] = useState(false);
  const [reminderError, setReminderError] = useState<string | null>(null);

  const [statusFeedback, setStatusFeedback] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  const [brainDumpText, setBrainDumpText] = useState('');
  const [brainDumpBusy, setBrainDumpBusy] = useState(false);
  const [brainDumpFeedback, setBrainDumpFeedback] = useState<string | null>(null);

  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({});
  const [splittingId, setSplittingId] = useState<string | null>(null);
  const [newStepDrafts, setNewStepDrafts] = useState<Record<string, string>>({});
  const [savingStepTaskId, setSavingStepTaskId] = useState<string | null>(null);

  const showStatus = (tone: 'ok' | 'error', text: string) => {
    setStatusFeedback({ tone, text });
  };

  useEffect(() => {
    if (!statusFeedback || statusFeedback.tone !== 'ok') return;
    const t = window.setTimeout(() => setStatusFeedback(null), 3200);
    return () => window.clearTimeout(t);
  }, [statusFeedback]);

  const hiddenCalIdSet = useMemo(() => new Set(hiddenCalendarEventIds), [hiddenCalendarEventIds]);

  const visibleItems = useMemo(
    () => items.filter((i) => i.syncState !== 'pending_delete'),
    [items]
  );

  const selectedYear = Number(selectedDate.slice(0, 4)) || new Date().getFullYear();

  const readOnlyCalendarEvents = useMemo(() => {
    const base = calendarEvents.filter(
      (ev) => !hiddenCalIdSet.has(ev.id) && !isSameGoogleEvent(visibleItems, ev)
    );
    const extras: CalendarEventItem[] = [];
    for (const yr of [selectedYear - 1, selectedYear, selectedYear + 1]) {
      for (const builtIn of getBuiltinSpecialEventsForYear(yr)) {
        if (hiddenCalIdSet.has(builtIn.id)) continue;
        if (builtIn.kind === 'birthday' && isMyBirthdayCalendarEvent(builtIn)) {
          const hasBdayCal = base.some(
            (ev) => ev.startDate === builtIn.startDate && isMyBirthdayCalendarEvent(ev)
          );
          const hasBdayLocal = visibleItems.some(
            (item) =>
              item.date === builtIn.startDate &&
              isMyBirthdayCalendarEvent({
                title: item.title,
                description: item.description,
                startDate: item.date,
                kind: item.category === 'cumpleanos' ? 'birthday' : undefined,
              })
          );
          if (!hasBdayCal && !hasBdayLocal) {
            extras.push(builtIn);
          }
          continue;
        }

        const builtInMatch = matchSpecialCalendarEvent(builtIn);
        if (!builtInMatch) continue;
        const hasCal = base.some(
          (ev) =>
            ev.startDate === builtIn.startDate &&
            matchSpecialCalendarEvent(ev)?.category === builtInMatch.category
        );
        const hasLocal = visibleItems.some(
          (item) =>
            item.date === builtIn.startDate &&
            (item.category === builtInMatch.category ||
              matchSpecialCalendarEvent({
                title: item.title,
                description: item.description,
                startDate: item.date,
                kind: item.category === 'feriado' ? 'holiday' : undefined,
                category: item.category,
              })?.category === builtInMatch.category)
        );
        if (!hasCal && !hasLocal) {
          extras.push(builtIn);
        }
      }
    }
    return extras.length > 0 ? [...base, ...extras] : base;
  }, [calendarEvents, visibleItems, selectedYear, hiddenCalIdSet]);

  useEffect(() => {
    if (!focusItemId) return;
    const found = visibleItems.find((i) => i.id === focusItemId);
    if (found) {
      if (found.date) setSelectedDate(found.date);
      openEditModal(found);
      onClearFocusItem?.();
    } else {
      onClearFocusItem?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusItemId]);

  const dailyBriefing = useMemo(
    () =>
      buildDailyBriefing({
        date: selectedDate,
        items: visibleItems,
        calendarEvents: readOnlyCalendarEvents,
        reminders: paymentReminders,
      }),
    [selectedDate, visibleItems, readOnlyCalendarEvents, paymentReminders]
  );

  const itemsByDate = useMemo(() => {
    const map = new Map<string, AgendaItem[]>();
    const addAt = (ymd: string, entry: AgendaItem) => {
      const list = map.get(ymd) || [];
      if (!list.some((x) => x.id === entry.id)) {
        list.push(entry);
        map.set(ymd, list);
      }
    };

    const selY = Number(selectedDate.slice(0, 4)) || new Date().getFullYear();
    const selM = Number(selectedDate.slice(5, 7)) || new Date().getMonth() + 1;
    const winStartDate = new Date(selY, selM - 2, 20);
    const winEndDate = new Date(selY, selM + 1, 10);
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const toYmd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const clampYmd = (y: number, m1: number, desiredDay: number) => {
      const maxD = new Date(y, m1, 0).getDate();
      return `${y}-${pad2(m1)}-${pad2(Math.min(Math.max(1, desiredDay), maxD))}`;
    };
    const winStartYmd = toYmd(winStartDate);
    const winEndYmd = toYmd(winEndDate);

    for (const item of visibleItems) {
      if (!item.date) continue;
      addAt(item.date, item);

      if (item.completed) continue;
      const baseParts = item.date.split('-').map(Number);
      if (baseParts.length !== 3 || !baseParts[0]) continue;

      if (item.recurrence === 'yearly') {
        for (const yr of [selY - 1, selY, selY + 1]) {
          const occ = clampYmd(yr, baseParts[1], baseParts[2]);
          if (occ > item.date && occ >= winStartYmd && occ <= winEndYmd) {
            addAt(occ, item);
          }
        }
      } else if (item.recurrence === 'monthly') {
        for (const off of [-1, 0, 1]) {
          const ref = new Date(selY, selM - 1 + off, 1);
          const occ = clampYmd(ref.getFullYear(), ref.getMonth() + 1, baseParts[2]);
          if (occ > item.date && occ >= winStartYmd && occ <= winEndYmd) {
            addAt(occ, item);
          }
        }
      } else if (item.recurrence === 'weekly') {
        const cur = new Date(baseParts[0], baseParts[1] - 1, baseParts[2]);
        if (cur < winStartDate) {
          const diffDays = Math.floor((winStartDate.getTime() - cur.getTime()) / 86400000);
          cur.setDate(cur.getDate() + Math.ceil(diffDays / 7) * 7);
        } else {
          cur.setDate(cur.getDate() + 7);
        }
        let safety = 0;
        while (cur <= winEndDate && safety < 16) {
          const occ = toYmd(cur);
          if (occ > item.date) addAt(occ, item);
          cur.setDate(cur.getDate() + 7);
          safety += 1;
        }
      }
    }

    for (const [, list] of map.entries()) {
      list.sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const ta = a.startTime || '99:99';
        const tb = b.startTime || '99:99';
        if (ta !== tb) return ta.localeCompare(tb);
        return a.title.localeCompare(b.title);
      });
    }
    return map;
  }, [visibleItems, selectedDate]);

  const calEventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of readOnlyCalendarEvents) {
      if (!ev.startDate) continue;
      const list = map.get(ev.startDate) || [];
      list.push(ev);
      map.set(ev.startDate, list);
    }
    return map;
  }, [readOnlyCalendarEvents]);

  const payRemindersByDay = useMemo(() => {
    const map = new Map<number, PaymentReminder[]>();
    for (const r of paymentReminders) {
      if (!r.enabled) continue;
      const list = map.get(r.dueDay) || [];
      list.push(r);
      map.set(r.dueDay, list);
    }
    return map;
  }, [paymentReminders]);

  const monthCells = useMemo(() => getMonthGridDates(selectedDate), [selectedDate]);
  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate]);

  const selectedDayItems = useMemo(() => itemsByDate.get(selectedDate) || [], [itemsByDate, selectedDate]);
  const selectedDayCalEvents = useMemo(
    () => calEventsByDate.get(selectedDate) || [],
    [calEventsByDate, selectedDate]
  );
  const selectedDayPayReminders = useMemo(
    () => payRemindersByDay.get(Number(selectedDate.slice(8, 10))) || [],
    [payRemindersByDay, selectedDate]
  );

  const subStepsByParent = useMemo(() => {
    const map = new Map<string, AgendaItem[]>();
    for (const item of visibleItems) {
      if (!item.parentTaskId) continue;
      const list = map.get(item.parentTaskId) || [];
      list.push(item);
      map.set(item.parentTaskId, list);
    }
    return map;
  }, [visibleItems]);

  const filteredTasks = useMemo(() => {
    const prioOrder: Record<AgendaPriority, number> = { alta: 0, media: 1, baja: 2 };
    return visibleItems
      .filter((item) => !item.parentTaskId)
      .filter((item) => (taskKindFilter === 'all' ? true : item.kind === taskKindFilter))
      .filter((item) => taskCategoryFilter === 'all' || item.category === taskCategoryFilter)
      .filter((item) => showCompletedTasks || !item.completed)
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (prioOrder[a.priority] !== prioOrder[b.priority]) {
          return prioOrder[a.priority] - prioOrder[b.priority];
        }
        const da = a.date || '9999-99-99';
        const db = b.date || '9999-99-99';
        return da.localeCompare(db);
      });
  }, [visibleItems, taskKindFilter, taskCategoryFilter, showCompletedTasks]);

  const draftConflicts = useMemo(() => {
    if (!modalOpen || !draft.date || !draft.startTime) return [];
    return detectTimeConflicts(visibleItems, {
      id: editingItem?.id,
      date: draft.date,
      startTime: draft.startTime,
      endTime: draft.endTime,
    });
  }, [modalOpen, draft.date, draft.startTime, draft.endTime, visibleItems, editingItem?.id]);

  const openCreateModal = (opts?: { kind?: AgendaItemKind; date?: string; startTime?: string }) => {
    setEditingItem(null);
    setEditingCalEvent(null);
    setFormError(null);
    setManualCategoryPicked(false);
    setManualRecurrencePicked(false);
    const startTime = opts?.startTime || '';
    setDraft({
      kind: opts?.kind || (startTime ? 'event' : 'task'),
      title: '',
      description: '',
      category: 'personal',
      priority: 'media',
      date: opts?.date ?? selectedDate,
      startTime,
      endTime: startTime ? addHourToTime(startTime, 60) : '',
      completed: false,
      recurrence: 'none',
      location: '',
      parentTaskId: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (item: AgendaItem) => {
    setEditingItem(item);
    setEditingCalEvent(null);
    setFormError(null);
    setManualCategoryPicked(true);
    setManualRecurrencePicked(true);
    setDraft({
      kind: item.kind,
      title: item.title,
      description: item.description,
      category: item.category,
      priority: item.priority,
      date: item.date,
      startTime: item.startTime,
      endTime: item.endTime,
      completed: item.completed,
      recurrence: item.recurrence,
      location: item.location,
      parentTaskId: item.parentTaskId,
    });
    setModalOpen(true);
  };

  const openEditCalendarEvent = (ev: CalendarEventItem) => {
    const linked = visibleItems.find((i) => i.externalId && i.externalId === ev.id);
    if (linked) {
      openEditModal(linked);
      return;
    }
    const special = matchSpecialCalendarEvent(ev);
    const inferredCategory: AgendaCategory = isMyBirthdayCalendarEvent(ev)
      ? 'cumpleanos'
      : special?.category
      ? special.category
      : isDayOffCalendarEvent(ev)
      ? 'franco'
      : ev.kind === 'holiday'
      ? 'feriado'
      : ev.kind === 'birthday'
      ? 'cumpleanos'
      : inferAgendaCategory(`${ev.title} ${ev.description || ''}`);
    const startTime = ev.isAllDay ? '' : ev.startTimeLabel || '';
    const endTime = ev.isAllDay
      ? ''
      : ev.endTimeLabel || (startTime ? addHourToTime(startTime, 60) : '');

    setEditingItem(null);
    setEditingCalEvent(ev);
    setFormError(null);
    setManualCategoryPicked(true);
    setManualRecurrencePicked(true);
    setDraft({
      kind: 'event',
      title: ev.title,
      description: ev.description || '',
      category: inferredCategory,
      priority: 'media',
      date: ev.startDate || selectedDate,
      startTime,
      endTime,
      completed: false,
      recurrence:
        ev.kind === 'birthday' || special !== null || ev.id.startsWith('builtin-')
          ? 'yearly'
          : 'none',
      location: ev.location || '',
      parentTaskId: '',
    });
    setModalOpen(true);
  };

  const openEditReminderModal = (rem: PaymentReminder) => {
    setEditingReminder(rem);
    setReminderError(null);
    setReminderDraft({
      name: rem.name,
      category: rem.category,
      dueDay: rem.dueDay,
      advanceDays: rem.advanceDays,
      requiresInvoiceCheck: rem.requiresInvoiceCheck,
      expectedAmount: rem.expectedAmount,
      currency: rem.currency,
      enabled: rem.enabled,
      notes: rem.notes,
    });
  };

  const computeAutoDraftPatch = (
    prev: AgendaItemInput,
    nextTitle: string,
    nextDescription: string
  ): Partial<AgendaItemInput> => {
    const combined = `${nextTitle} ${nextDescription}`.trim();
    if (!combined) {
      return {
        category: 'personal',
        recurrence: !editingItem && !manualRecurrencePicked ? 'none' : prev.recurrence,
      };
    }
    const inferred = inferAgendaCategory(combined);
    const patch: Partial<AgendaItemInput> = { category: inferred };
    if (!editingItem && !manualRecurrencePicked) {
      if (inferred === 'cumpleanos' && (prev.recurrence || 'none') === 'none') {
        patch.recurrence = 'yearly';
      } else if (
        /\bmonotributo\b/i.test(combined) &&
        (prev.recurrence || 'none') === 'none'
      ) {
        patch.recurrence = 'monthly';
      }
    }
    return patch;
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      setFormError('Escribí un título corto para guardarlo en tu Agenda.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const normalizedEnd =
        draft.startTime && (!draft.endTime || draft.endTime <= draft.startTime)
          ? addHourToTime(draft.startTime, 60)
          : draft.endTime || '';
      if (editingItem) {
        await onUpdateItem(editingItem.id, { ...draft, endTime: normalizedEnd }, editingItem);
        showStatus('ok', 'Cambios guardados en tu Agenda.');
      } else if (editingCalEvent) {
        const isBuiltin =
          editingCalEvent.calendarId === 'builtin' || editingCalEvent.id.startsWith('builtin-');
        if (isBuiltin) {
          onHideCalendarEvent?.(editingCalEvent.id);
          await onCreateItem({
            ...draft,
            endTime: normalizedEnd,
            source: 'local',
            externalId: '',
            externalCalendarId: '',
          });
        } else {
          await onCreateItem({
            ...draft,
            endTime: normalizedEnd,
            source: 'google_calendar',
            externalId: editingCalEvent.id,
            externalCalendarId: editingCalEvent.calendarId || 'primary',
          });
        }
        showStatus('ok', 'Evento guardado y actualizado en tu Agenda.');
      } else {
        await onCreateItem({ ...draft, endTime: normalizedEnd });
        showStatus('ok', 'Guardado en tu Agenda.');
      }
      setEditingCalEvent(null);
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar en la Agenda.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveReminderModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReminder || !reminderDraft || !onUpdatePaymentReminder) return;
    if (!reminderDraft.name.trim()) {
      setReminderError('Escribí un nombre para el vencimiento.');
      return;
    }
    setSavingReminder(true);
    setReminderError(null);
    try {
      await onUpdatePaymentReminder(editingReminder.id, {
        ...reminderDraft,
        name: reminderDraft.name.trim(),
        dueDay: Math.min(31, Math.max(1, Math.round(Number(reminderDraft.dueDay) || 1))),
        expectedAmount: Math.max(0, Number(reminderDraft.expectedAmount) || 0),
      });
      setEditingReminder(null);
      setReminderDraft(null);
      showStatus('ok', 'Vencimiento mensual actualizado.');
    } catch (err) {
      setReminderError(
        err instanceof Error ? err.message : 'No se pudo guardar el vencimiento.'
      );
    } finally {
      setSavingReminder(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === 'item') {
        await onDeleteItem(deleteTarget.item);
        if (editingItem?.id === deleteTarget.item.id) {
          setModalOpen(false);
        }
        showStatus('ok', 'Se eliminó de tu Agenda.');
      } else if (deleteTarget.type === 'cal') {
        if (onDeleteCalendarEvent) {
          await onDeleteCalendarEvent(deleteTarget.ev);
        } else {
          onHideCalendarEvent?.(deleteTarget.ev.id);
        }
        if (editingCalEvent?.id === deleteTarget.ev.id) {
          setModalOpen(false);
          setEditingCalEvent(null);
        }
        showStatus('ok', 'Evento quitado de tu Agenda.');
      } else if (deleteTarget.type === 'reminder') {
        if (onRemovePaymentReminder) {
          await onRemovePaymentReminder(deleteTarget.rem.id);
        }
        if (editingReminder?.id === deleteTarget.rem.id) {
          setEditingReminder(null);
          setReminderDraft(null);
        }
        showStatus('ok', 'Vencimiento mensual eliminado.');
      }
      setDeleteTarget(null);
    } catch (err) {
      showStatus(
        'error',
        err instanceof Error ? err.message : 'No se pudo eliminar. Probá de nuevo.'
      );
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleAddInlineSubStep = async (parent: AgendaItem) => {
    const title = (newStepDrafts[parent.id] || '').trim();
    if (!title) return;
    setSavingStepTaskId(parent.id);
    try {
      await onCreateItem({
        kind: 'task',
        title,
        category: parent.category,
        priority: parent.priority,
        date: parent.date || selectedDate,
        parentTaskId: parent.id,
        source: 'local',
      });
      setNewStepDrafts((prev) => ({ ...prev, [parent.id]: '' }));
      setExpandedTaskIds((prev) => ({ ...prev, [parent.id]: true }));
      showStatus('ok', 'Paso guardado.');
    } catch (err) {
      showStatus('error', err instanceof Error ? err.message : 'No se pudo guardar el paso.');
    } finally {
      setSavingStepTaskId(null);
    }
  };

  const handleShiftPeriod = (dir: -1 | 1) => {
    if (viewMode === 'month') {
      setSelectedDate((prev) => addMonthsYmd(prev, dir));
    } else if (viewMode === 'week') {
      setSelectedDate((prev) => addDaysYmd(prev, dir * 7));
    } else {
      setSelectedDate((prev) => addDaysYmd(prev, dir));
    }
  };

  const periodTitle = useMemo(() => {
    if (viewMode === 'month') return formatMonthTitleEs(selectedDate);
    if (viewMode === 'week') {
      const first = weekDates[0];
      const last = weekDates[6];
      return `${formatAgendaDateEs(first)} – ${formatAgendaDateEs(last)}`;
    }
    return formatAgendaDateEs(selectedDate, { long: true });
  }, [viewMode, selectedDate, weekDates]);

  const handleDragStart = (e: React.DragEvent, itemId: string) => {
    setDraggingId(itemId);
    e.dataTransfer.setData('text/plain', itemId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropOnDate = async (e: React.DragEvent, targetDate: string, targetTime?: string) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || draggingId;
    setDraggingId(null);
    setDropTargetKey(null);
    if (!id) return;
    const item = visibleItems.find((i) => i.id === id);
    if (!item) return;
    if (item.date === targetDate && (!targetTime || item.startTime === targetTime)) return;

    const patch: Partial<AgendaItemInput> = { date: targetDate };
    if (targetTime) {
      patch.startTime = targetTime;
      patch.endTime = addHourToTime(targetTime, 60);
    }
    await onUpdateItem(item.id, patch, item);
  };

  const handleBrainDumpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = brainDumpText.trim();
    if (!raw) return;
    setBrainDumpBusy(true);
    setBrainDumpFeedback(null);
    try {
      const lines = raw
        .split(/(?:\n+|;\s*)/)
        .map((l) => l.replace(/^[-*•]\s*/, '').trim())
        .filter((l) => l.length >= 3);
      let createdCount = 0;
      for (const line of lines) {
        const parsed = classifyBrainDumpLine(line, todayStr);
        if (!parsed.title) continue;
        await onCreateItem({
          kind: parsed.kind,
          title: parsed.title,
          date: parsed.date,
          startTime: parsed.startTime,
          endTime: parsed.startTime ? addHourToTime(parsed.startTime, 60) : '',
          category: parsed.category,
          priority: parsed.priority,
          recurrence: parsed.recurrence,
          source: 'clara',
        });
        createdCount += 1;
      }
      setBrainDumpText('');
      setBrainDumpFeedback(
        createdCount > 0
          ? `Listo: Clara clasificó y guardó ${createdCount} elemento${createdCount === 1 ? '' : 's'} en tu Agenda.`
          : 'No detecté ideas válidas para sumar.'
      );
    } finally {
      setBrainDumpBusy(false);
    }
  };

  const handleSplitIntoSteps = async (item: AgendaItem) => {
    setSplittingId(item.id);
    try {
      const steps = suggestStepsForGoal(item.title);
      for (const step of steps) {
        await onCreateItem({
          kind: 'task',
          title: step,
          category: item.category,
          priority: item.priority,
          date: item.date || selectedDate,
          parentTaskId: item.id,
          source: 'clara',
        });
      }
      setExpandedTaskIds((prev) => ({ ...prev, [item.id]: true }));
    } finally {
      setSplittingId(null);
    }
  };

  const renderItemChip = (item: AgendaItem, compact = false, variant: 'chip' | 'day' = 'chip') => {
    const cat = getCategoryMeta(item.category);
    const isTask = item.kind === 'task';

    if (variant === 'day') {
      const prio = getPriorityMeta(item.priority);
      return (
        <div
          key={item.id}
          draggable
          onDragStart={(e) => handleDragStart(e, item.id)}
          onDragEnd={() => {
            setDraggingId(null);
            setDropTargetKey(null);
          }}
          onClick={(e) => {
            e.stopPropagation();
            openEditModal(item);
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              openEditModal(item);
            }
          }}
          title={`${getAgendaKindLabel(item.kind)}: ${item.title} (arrastrá para reprogramar)`}
          className={`group relative flex flex-col min-[420px]:flex-row min-[420px]:items-center gap-2.5 sm:gap-4 rounded-2xl border-2 p-3 sm:p-3.5 cursor-grab active:cursor-grabbing transition-all text-left min-w-0 shadow-[0_3px_0_rgba(74,46,27,0.09)] ${
            item.completed
              ? 'bg-[#F5EFE0] border-[#4A2E1B]/20 text-[#7B583E] line-through opacity-75'
              : item.category === 'cancelacion'
              ? 'bg-[#F5E2DF]/85 border-[#C5422D]/40 text-[#8C3226] line-through opacity-85'
              : isTask
              ? 'bg-[#FFFDF7] border-dashed border-[#4A2E1B]/45 text-[#4A2E1B]'
              : item.kind === 'reminder'
              ? 'bg-[#FAD3CB]/65 border-[#C5422D]/40 text-[#4A2E1B]'
              : `${cat.bg} border-[#4A2E1B]/35 ${cat.text}`
          }`}
        >
          <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
            <div className="relative shrink-0">
              <PhotoIllustrationImg
                src={getAgendaItemIcon(item)}
                alt={cat.label}
                framed
                className="w-20 h-20 sm:w-24 sm:h-24"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void onToggleComplete(item);
                }}
                aria-label={item.completed ? 'Marcar como pendiente' : 'Marcar como completado'}
                className="absolute -top-1.5 -left-1.5 w-7 h-7 rounded-full bg-[#FFFDF7] border-2 border-[#4A2E1B] shadow-xs flex items-center justify-center shrink-0 cursor-pointer hover:scale-110 transition-transform"
              >
                {item.completed ? (
                  <CheckCircle2 className="w-4 h-4 text-[#3C6E29]" />
                ) : isTask ? (
                  <Circle className="w-4 h-4 text-[#7B583E]" />
                ) : item.kind === 'reminder' ? (
                  <Bell className="w-3.5 h-3.5 text-[#C5422D]" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-[#4A2E1B]" />
                )}
              </button>
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-[15px] sm:text-base font-display font-bold leading-snug line-clamp-2">
                {item.title}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs font-semibold">
                {item.startTime && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFFDF7]/85 border border-[#4A2E1B]/20 text-[#4A2E1B] font-bold">
                    <Clock className="w-3 h-3" />
                    {item.startTime}
                    {item.endTime ? `–${item.endTime}` : ''}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold border border-[#4A2E1B]/15 bg-[#FFFDF7]/80 text-[#4A2E1B]">
                  {cat.label}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${prio.badge}`}>
                  {prio.label}
                </span>
                {item.location && (
                  <span className="inline-flex items-center gap-0.5 opacity-85 truncate max-w-[180px]">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">{item.location}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-1.5 pt-2 min-[420px]:pt-0 border-t min-[420px]:border-t-0 border-[#4A2E1B]/10 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openEditModal(item);
              }}
              aria-label={`Editar ${item.title}`}
              className="min-h-[34px] px-2.5 min-[420px]:px-0 min-[420px]:w-8 min-[420px]:h-8 rounded-full bg-[#FFFDF7]/90 hover:bg-[#FCE79C] border border-[#4A2E1B]/20 flex items-center justify-center gap-1 cursor-pointer text-[11px] font-display font-bold text-[#4A2E1B]"
            >
              <Pencil className="w-3.5 h-3.5 text-[#4A2E1B]" />
              <span className="min-[420px]:hidden">Editar</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDeleteTarget({ type: 'item', item });
              }}
              aria-label={`Eliminar ${item.title}`}
              className="min-h-[34px] px-2.5 min-[420px]:px-0 min-[420px]:w-8 min-[420px]:h-8 rounded-full bg-[#FFFDF7]/90 hover:bg-[#FAD3CB] border border-[#4A2E1B]/20 flex items-center justify-center gap-1 cursor-pointer text-[11px] font-display font-bold text-[#C5422D]"
            >
              <Trash2 className="w-3.5 h-3.5 text-[#C5422D]" />
              <span className="min-[420px]:hidden">Borrar</span>
            </button>
          </div>
          {item.syncState !== 'synced' && (
            <span
              title="Pendiente de sincronizar con Google Calendar"
              className="absolute top-2 left-2 w-2.5 h-2.5 rounded-full bg-[#F58E3C] shrink-0"
            />
          )}
        </div>
      );
    }

    return (
      <div
        key={item.id}
        draggable
        onDragStart={(e) => handleDragStart(e, item.id)}
        onDragEnd={() => {
          setDraggingId(null);
          setDropTargetKey(null);
        }}
        onClick={(e) => {
          e.stopPropagation();
          openEditModal(item);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            openEditModal(item);
          }
        }}
        title={`${getAgendaKindLabel(item.kind)}: ${item.title} (arrastrá para reprogramar)`}
        className={`group relative flex items-center gap-2 rounded-xl border px-1.5 py-1.5 cursor-grab active:cursor-grabbing transition-all text-left min-w-0 ${
          item.completed
            ? 'bg-[#F5EFE0] border-[#4A2E1B]/15 text-[#7B583E] line-through opacity-70'
            : item.category === 'cancelacion'
            ? 'bg-[#F5E2DF]/80 border-[#C5422D]/35 text-[#8C3226] line-through opacity-85'
            : isTask
            ? 'bg-[#FFFDF7] border-dashed border-[#4A2E1B]/45 text-[#4A2E1B]'
            : item.kind === 'reminder'
            ? 'bg-[#FAD3CB]/65 border-[#C5422D]/40 text-[#4A2E1B]'
            : `${cat.bg} border-[#4A2E1B]/35 ${cat.text}`
        }`}
      >
        <div className="relative shrink-0">
          <img
            src={getAgendaItemIcon(item)}
            alt=""
            className={`${
              compact ? 'w-7 h-7 rounded-lg' : 'w-12 h-12 rounded-xl'
            } border border-[#4A2E1B]/25 bg-[#FAF4E4] object-contain shrink-0 select-none pointer-events-none`}
            draggable={false}
          />
          {!compact && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void onToggleComplete(item);
              }}
              aria-label={item.completed ? 'Marcar como pendiente' : 'Marcar como completado'}
              className="absolute -top-1 -left-1 w-5 h-5 rounded-full bg-[#FFFDF7] border border-[#4A2E1B] flex items-center justify-center shrink-0 cursor-pointer hover:scale-110 transition-transform"
            >
              {item.completed ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#3C6E29]" />
              ) : isTask ? (
                <Circle className="w-3 h-3 text-[#7B583E]" />
              ) : item.kind === 'reminder' ? (
                <Bell className="w-3 h-3 text-[#C5422D]" />
              ) : (
                <Clock className="w-3 h-3 text-[#4A2E1B]" />
              )}
            </button>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {!compact && item.startTime && (
            <span className="block text-[10.5px] font-bold opacity-85 leading-tight">{item.startTime}</span>
          )}
          <span className={`block font-semibold ${compact ? 'text-[11px] truncate' : 'text-xs leading-snug line-clamp-2'}`}>
            {item.title}
          </span>
        </div>
        {!compact && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteTarget({ type: 'item', item });
            }}
            aria-label={`Eliminar ${item.title}`}
            className="w-7 h-7 rounded-full hover:bg-[#FAD3CB] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-[#C5422D]" />
          </button>
        )}
        {item.syncState !== 'synced' && (
          <span
            title="Pendiente de sincronizar con Google Calendar"
            className="w-1.5 h-1.5 rounded-full bg-[#F58E3C] shrink-0"
          />
        )}
      </div>
    );
  };

  return (
    <div className="h-full min-h-0 overflow-y-auto overscroll-contain pr-0.5 space-y-4 sm:space-y-5 pb-6">
      {/* HEADER */}
      <header className="doodle-card p-3 min-[360px]:p-4 sm:p-5 flex flex-col gap-3 sm:gap-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5 min-[360px]:gap-3.5 min-w-0">
          <PhotoIllustrationImg
            src={ILLUSTRATIONS.agenda}
            alt="Agenda y tareas"
            framed
            className="w-20 h-20 sm:w-24 sm:h-24 shrink-0"
          />
          <div className="min-w-0">
            <h1 className="font-display font-bold text-lg min-[360px]:text-xl sm:text-2xl text-[#4A2E1B] leading-tight">
              Agenda y tareas
            </h1>
            <p className="text-xs sm:text-sm text-[#7B583E] mt-0.5">
              Calendario, eventos, tareas, recordatorios y sincronización doble offline-first con tu Google Calendar.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={googleSyncing || !isOnline}
            onClick={() => void onSyncGoogle()}
            className={`doodle-pill-btn px-3.5 py-2 text-xs sm:text-sm font-display font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 min-h-[42px] ${
              googleCalendarNeedsReconnect
                ? 'bg-[#FAD3CB] hover:bg-[#F5B5A8]'
                : googleConnected
                ? 'bg-[#E8F2DF] hover:bg-[#D8EAC8]'
                : 'bg-[#FFFDF7] hover:bg-[#FBF5E6]'
            }`}
          >
            {googleSyncing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : !isOnline ? (
              <CloudOff className="w-4 h-4 text-[#B85B14]" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>
              {googleCalendarNeedsReconnect
                ? 'Reconectar Google'
                : googleConnected
                ? 'Sincronizar'
                : 'Conectar Google'}
            </span>
            {googleSyncQueueCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 text-[10px] rounded-full bg-[#F58E3C] text-[#FFFDF7] font-bold">
                {googleSyncQueueCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openCreateModal({ date: selectedDate, kind: viewMode === 'tasks' ? 'task' : 'event' })}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-2 text-xs sm:text-sm font-display font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[42px]"
          >
            <Plus className="w-4 h-4 stroke-[2.6]" />
            <span>Agregar</span>
          </button>
        </div>
      </header>

      {statusFeedback && (
        <div
          role="status"
          className={`rounded-2xl border-2 px-3.5 py-2.5 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 ${
            statusFeedback.tone === 'ok'
              ? 'bg-[#E8F2DF] border-[#3C6E29]/35 text-[#2F5B22]'
              : 'bg-[#FAD3CB] border-[#C5422D]/45 text-[#8C2819]'
          }`}
        >
          <span>{statusFeedback.text}</span>
          <button
            type="button"
            onClick={() => setStatusFeedback(null)}
            aria-label="Cerrar aviso"
            className="p-1 rounded-full hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* BRIEFING STRIP ("Mi día de hoy") */}
      <section className="doodle-card p-3.5 sm:p-4 bg-[#FFF8E3] flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <PhotoIllustrationImg
            src={ILLUSTRATIONS.contadoraAvatar}
            alt="Clara"
            framed
            className="w-16 h-16 sm:w-20 sm:h-20 shrink-0"
          />
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-display font-bold text-sm sm:text-base text-[#4A2E1B] capitalize">
                {dailyBriefing.headline}
              </p>
              {googleSyncQueueCount > 0 && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FCE79C] border border-[#4A2E1B]/30 text-[#4A2E1B]">
                  {googleSyncQueueCount} pendiente{googleSyncQueueCount === 1 ? '' : 's'} de subir
                </span>
              )}
              {!isOnline && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FAD3CB] border border-[#4A2E1B]/30 text-[#4A2E1B]">
                  Modo offline activo
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#63442F] leading-snug">
              {dailyBriefing.summaryText}
            </p>
            {googleSyncError && (
              <p className="text-[11px] font-bold text-[#A23220]">
                {googleSyncError}
              </p>
            )}
            {googleLastSyncedAt && (
              <p className="text-[11px] text-[#7B583E]">
                {googleConnected ? 'Sincronización doble activa (Calendar + Tareas) · ' : ''}
                Última sincronización Google:{' '}
                {new Date(googleLastSyncedAt).toLocaleString('es-AR', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            )}
            {!googleConnected && (
              <p className="text-[11px] text-[#7B583E] leading-snug">
                ¿Te sale «Google no ha verificado esta aplicación»? Es normal en tu app privada: tocá{' '}
                <strong className="text-[#4A2E1B]">Configuración avanzada → Ir a … (no seguro) → Continuar</strong>.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#4A2E1B]">
            <span className="px-2.5 py-1 rounded-full bg-[#FFFDF7] border border-[#4A2E1B]/25">
              {dailyBriefing.eventsCount} evento{dailyBriefing.eventsCount === 1 ? '' : 's'}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#FFFDF7] border border-[#4A2E1B]/25">
              {dailyBriefing.tasksPendingCount} tarea{dailyBriefing.tasksPendingCount === 1 ? '' : 's'}
            </span>
            {dailyBriefing.conflictsCount > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-[#FAD3CB] border border-[#C5422D]/50 text-[#A23220] inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                Superposición
              </span>
            )}
          </div>
          {onAskClaraDay && (
            <button
              type="button"
              onClick={() =>
                onAskClaraDay(
                  selectedDate === todayStr
                    ? 'Clara, dame mi resumen matutino de Mi día de hoy con prioridades y bloques libres.'
                    : `Clara, revisame qué tengo el ${formatAgendaDateEs(selectedDate, { long: true })} y sugerime bloques libres.`
                )
              }
              className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C]/60 px-3 py-1.5 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[36px]"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F58E3C]" />
              <span>Resumir con Clara</span>
            </button>
          )}
        </div>
      </section>

      {/* VIEW SWITCHER & PERIOD CONTROLS */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Vistas de agenda"
          className="grid grid-cols-2 min-[430px]:inline-flex items-center gap-1 p-1 rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] w-full sm:w-auto"
        >
          {(
            [
              { id: 'month', label: 'Mensual', icon: CalendarDays },
              { id: 'week', label: 'Semanal', icon: CalendarDays },
              { id: 'day', label: 'Diaria', icon: Clock },
              { id: 'tasks', label: 'Tareas', icon: ListChecks },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setViewMode(tab.id)}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-display font-bold transition-colors cursor-pointer whitespace-nowrap min-h-[40px] ${
                  active
                    ? 'bg-[#FCE79C] text-[#4A2E1B] border border-[#4A2E1B]/40'
                    : 'text-[#7B583E] hover:bg-[#FBF5E6]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {viewMode !== 'tasks' && (
          <div className="flex items-center justify-between sm:justify-end gap-2">
            <button
              type="button"
              onClick={() => handleShiftPeriod(-1)}
              aria-label="Período anterior"
              className="w-9 h-9 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 text-[#4A2E1B]" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(todayStr)}
              className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-3 py-1.5 text-xs font-display font-bold cursor-pointer min-h-[36px]"
            >
              Hoy
            </button>
            <span className="font-display font-bold text-xs min-[360px]:text-sm sm:text-base text-[#4A2E1B] px-1 capitalize text-center flex-1 min-w-0 truncate">
              {periodTitle}
            </span>
            <button
              type="button"
              onClick={() => handleShiftPeriod(1)}
              aria-label="Período siguiente"
              className="w-9 h-9 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4 text-[#4A2E1B]" />
            </button>
          </div>
        )}
      </div>

      {/* MONTH VIEW */}
      {viewMode === 'month' && (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-4">
          <div className="doodle-card p-2 sm:p-3.5 overflow-hidden">
            <div className="grid grid-cols-7 gap-1 mb-1.5">
              {WEEKDAY_HEADERS.map((wd) => (
                <div
                  key={wd}
                  className="text-center text-[11px] sm:text-xs font-display font-bold text-[#7B583E] py-1"
                >
                  {wd}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthCells.map((cell) => {
                const isToday = cell.date === todayStr;
                const isSelected = cell.date === selectedDate;
                const dayItems = itemsByDate.get(cell.date) || [];
                const dayCal = calEventsByDate.get(cell.date) || [];
                const dayNum = Number(cell.date.slice(8, 10));
                const dayPay = cell.inCurrentMonth ? payRemindersByDay.get(dayNum) || [] : [];
                const isDropTarget = dropTargetKey === `day:${cell.date}`;
                const totalEntries = dayItems.length + dayCal.length + dayPay.length;

                return (
                  <div
                    key={cell.date}
                    onClick={() => setSelectedDate(cell.date)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDropTargetKey(`day:${cell.date}`);
                    }}
                    onDragLeave={() => {
                      if (dropTargetKey === `day:${cell.date}`) setDropTargetKey(null);
                    }}
                    onDrop={(e) => void handleDropOnDate(e, cell.date)}
                    className={`min-h-[82px] sm:min-h-[118px] rounded-xl border p-1 sm:p-1.5 flex flex-col gap-1 transition-colors cursor-pointer min-w-0 ${
                      isDropTarget
                        ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] border-dashed'
                        : isSelected
                        ? 'bg-[#FFF5D1] border-2 border-[#4A2E1B]'
                        : isToday
                        ? 'bg-[#E8F2DF]/70 border-2 border-[#3C6E29]/60'
                        : cell.inCurrentMonth
                        ? 'bg-[#FFFDF7] border-[#4A2E1B]/15 hover:border-[#4A2E1B]/45'
                        : 'bg-[#F5EFE0]/60 border-[#4A2E1B]/10 opacity-60'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between items-center gap-0.5 sm:gap-1">
                      <span
                        className={`text-xs sm:text-[13px] font-display font-bold leading-none ${
                          isToday
                            ? 'px-1.5 py-0.5 rounded-full bg-[#3C6E29] text-[#FFFDF7]'
                            : 'text-[#4A2E1B]'
                        }`}
                      >
                        {dayNum}
                      </span>
                      <div className="flex items-center justify-center gap-0.5 flex-wrap">
                        {(() => {
                          let specialMatch = null as ReturnType<typeof matchSpecialCalendarEvent>;
                          for (const ev of dayCal) {
                            const m = matchSpecialCalendarEvent(ev);
                            if (m) {
                              specialMatch = m;
                              break;
                            }
                          }
                          if (!specialMatch) {
                            for (const item of dayItems) {
                              const m = matchSpecialCalendarEvent({
                                title: item.title,
                                description: item.description,
                                startDate: item.date,
                                kind: item.category === 'feriado' ? 'holiday' : undefined,
                                category: item.category,
                              });
                              if (m) {
                                specialMatch = m;
                                break;
                              }
                            }
                          }
                          const hasDayOff =
                            dayItems.some(
                              (i) =>
                                i.category === 'franco' ||
                                isDayOffCalendarEvent({
                                  title: i.title,
                                  description: i.description,
                                  category: i.category,
                                })
                            ) || dayCal.some((e) => isDayOffCalendarEvent(e));
                          const holidayCal = dayCal.find((e) => e.kind === 'holiday');
                          if (specialMatch) {
                            return (
                              <PhotoIllustrationImg
                                src={specialMatch.icon}
                                alt={specialMatch.label}
                                className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg border border-[#4A2E1B]/20"
                              />
                            );
                          }
                          if (hasDayOff) {
                            return (
                              <PhotoIllustrationImg
                                src={ILLUSTRATIONS.agendaNoTrabajo}
                                alt="No trabajo"
                                className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg border border-[#4A2E1B]/20"
                              />
                            );
                          }
                          if (holidayCal) {
                            return (
                              <PhotoIllustrationImg
                                src={getHolidayCalendarIcon(holidayCal)}
                                alt="Feriado"
                                className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg border border-[#4A2E1B]/20"
                              />
                            );
                          }
                          return null;
                        })()}
                        {(() => {
                          const hasMyBirthday =
                            dayCal.some((e) => isMyBirthdayCalendarEvent(e)) ||
                            dayItems.some((i) =>
                              isMyBirthdayCalendarEvent({
                                title: i.title,
                                description: i.description,
                                startDate: i.date,
                                kind: i.category === 'cumpleanos' ? 'birthday' : undefined,
                              })
                            );
                          if (hasMyBirthday) {
                            return (
                              <PhotoIllustrationImg
                                src={ILLUSTRATIONS.agendaMiCumpleanos}
                                alt="Mi cumpleaños"
                                className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg border border-[#4A2E1B]/20"
                              />
                            );
                          }
                          if (dayCal.some((e) => e.kind === 'birthday')) {
                            return (
                              <PhotoIllustrationImg
                                src={ILLUSTRATIONS.cumpleanos}
                                alt="Cumpleaños"
                                className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg border border-[#4A2E1B]/20"
                              />
                            );
                          }
                          return null;
                        })()}
                      </div>
                    </div>

                    {/* Desktop/Tablet chips */}
                    <div className="hidden sm:flex flex-col gap-1 min-w-0">
                      {dayItems.slice(0, 2).map((item) => renderItemChip(item, true))}
                      {dayItems.length < 2 &&
                        dayCal.slice(0, 2 - dayItems.length).map((ev) => {
                          const specialCat = matchSpecialCalendarEvent(ev)?.category;
                          const chipTone = isMyBirthdayCalendarEvent(ev)
                            ? 'bg-[#FFF3CF] border-[#D99B26]/45 text-[#7A4A0B]'
                            : specialCat === 'ano_nuevo'
                            ? 'bg-[#FFF3CF] border-[#B8860B]/35 text-[#6A4A0B]'
                            : specialCat === 'navidad'
                            ? 'bg-[#E6F0DF] border-[#3C6E29]/30 text-[#2F5B22]'
                            : specialCat === 'pascuas'
                            ? 'bg-[#FBE4DF] border-[#C97B63]/35 text-[#7E3A2B]'
                            : specialCat === 'dia_trabajador'
                            ? 'bg-[#FFF0CC] border-[#C78F2A]/35 text-[#7A4F0A]'
                            : specialCat === 'dia_padre'
                            ? 'bg-[#E4EFE6] border-[#4E7E58]/30 text-[#2E5536]'
                            : specialCat === 'dia_madre'
                            ? 'bg-[#FCE4DF] border-[#CE7E6A]/35 text-[#84382B]'
                            : specialCat === 'dia_amigo'
                            ? 'bg-[#F9E7DC] border-[#C48262]/35 text-[#7A3F26]'
                            : specialCat === 'dia_ninez'
                            ? 'bg-[#FBF0D9] border-[#C79C4A]/35 text-[#6E4D16]'
                            : specialCat === 'primavera'
                            ? 'bg-[#FDEBD3] border-[#D68B4B]/35 text-[#7A4818]'
                            : ev.kind === 'holiday'
                            ? 'bg-[#E3EEF7] border-[#285075]/30 text-[#285075]'
                            : ev.kind === 'birthday'
                            ? 'bg-[#FAD3CB]/70 border-[#A23220]/30 text-[#7A2F22]'
                            : 'bg-[#FBF5E6] border-[#4A2E1B]/20 text-[#4A2E1B]';
                          return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditCalendarEvent(ev);
                            }}
                            title={`Editar ${ev.title}`}
                            className={`w-full text-left flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[10.5px] font-semibold truncate border cursor-pointer hover:brightness-95 ${chipTone}`}
                          >
                            <PhotoIllustrationImg
                              src={getCalendarEventIcon(ev)}
                              alt=""
                              className="w-6 h-6 shrink-0 rounded-md"
                            />
                            <span className="truncate">{ev.title}</span>
                          </button>
                          );
                        })}
                      {totalEntries > 2 && (
                        <span className="text-[10px] font-bold text-[#7B583E] px-1">
                          +{totalEntries - 2} más
                        </span>
                      )}
                    </div>

                    {/* Mobile count dots */}
                    {totalEntries > 0 && (
                      <div className="flex sm:hidden flex-wrap items-center gap-1 mt-auto">
                        {dayItems.slice(0, 3).map((i) => (
                          <span
                            key={i.id}
                            className={`w-2 h-2 rounded-full ${
                              i.completed
                                ? 'bg-[#A5C48D]'
                                : i.kind === 'event'
                                ? 'bg-[#F58E3C]'
                                : i.kind === 'reminder'
                                ? 'bg-[#C5422D]'
                                : 'bg-[#4A2E1B]'
                            }`}
                          />
                        ))}
                        {dayCal.length > 0 && (
                          <span className="w-2 h-2 rounded-full bg-[#3B7CA8]" />
                        )}
                        {totalEntries > 3 && (
                          <span className="text-[9px] font-bold text-[#7B583E]">+{totalEntries - 3}</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Day Detail Panel */}
          <aside className="doodle-card p-4 space-y-3 h-fit">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#7B583E]">
                  Día seleccionado
                </p>
                <h2 className="font-display font-bold text-lg text-[#4A2E1B] capitalize">
                  {formatAgendaDateEs(selectedDate, { long: true })}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => openCreateModal({ date: selectedDate, kind: 'event' })}
                className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 py-1.5 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 min-h-[36px]"
              >
                <Plus className="w-3.5 h-3.5" />
                Sumar
              </button>
            </div>

            {selectedDayItems.length === 0 &&
            selectedDayCalEvents.length === 0 &&
            selectedDayPayReminders.length === 0 ? (
              <div className="py-6 text-center space-y-2.5 border-2 border-dashed border-[#4A2E1B]/15 rounded-2xl bg-[#FBF5E6]/60 px-3">
                <PhotoIllustrationImg
                  src={ILLUSTRATIONS.agendaEvento}
                  alt=""
                  framed
                  className="w-24 h-24 mx-auto"
                />
                <p className="text-xs font-semibold text-[#7B583E]">
                  No tenés nada cargado este día. Tocá &ldquo;Sumar&rdquo; o arrastrá un elemento desde otro día.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedDayItems.map((item) => {
                  const cat = getCategoryMeta(item.category);
                  const prio = getPriorityMeta(item.priority);
                  return (
                    <div
                      key={item.id}
                      onClick={() => openEditModal(item)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openEditModal(item);
                        }
                      }}
                      className={`p-3 rounded-2xl border-2 flex flex-col gap-2.5 transition-colors cursor-pointer ${
                        item.completed
                          ? 'bg-[#F5EFE0] border-[#4A2E1B]/15 opacity-75'
                          : 'bg-[#FFFDF7] border-[#4A2E1B]/25 hover:border-[#4A2E1B]/50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative shrink-0">
                          <PhotoIllustrationImg
                            src={getAgendaItemIcon(item)}
                            alt=""
                            framed
                            className="w-20 h-20"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onToggleComplete(item);
                            }}
                            aria-label={item.completed ? 'Marcar pendiente' : 'Marcar completado'}
                            className="absolute -top-1.5 -left-1.5 w-7 h-7 rounded-full bg-[#FFFDF7] border-2 border-[#4A2E1B] flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            {item.completed ? (
                              <CheckCircle2 className="w-4 h-4 text-[#3C6E29]" />
                            ) : (
                              <Circle className="w-4 h-4 text-[#7B583E]" />
                            )}
                          </button>
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p
                            className={`text-sm sm:text-[15px] font-display font-bold text-[#4A2E1B] leading-snug ${
                              item.completed ? 'line-through' : ''
                            }`}
                          >
                            {item.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-1">
                            {item.startTime && (
                              <span className="text-[11px] font-bold text-[#63442F] inline-flex items-center gap-0.5">
                                <Clock className="w-3 h-3" />
                                {item.startTime}
                                {item.endTime ? `–${item.endTime}` : ''}
                              </span>
                            )}
                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${cat.bg} ${cat.text}`}>
                              {cat.label}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${prio.badge}`}>
                              {prio.label}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#4A2E1B]/10">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(item);
                          }}
                          className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[32px]"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#4A2E1B]" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget({ type: 'item', item });
                          }}
                          className="doodle-pill-btn bg-[#FAD3CB]/70 hover:bg-[#FAD3CB] px-2.5 py-1 text-[11px] font-display font-bold text-[#A23220] inline-flex items-center gap-1 cursor-pointer min-h-[32px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Borrar</span>
                        </button>
                      </div>
                    </div>
                  );
                })}

                {selectedDayCalEvents.map((ev) => (
                  <div
                    key={ev.id}
                    onClick={() => openEditCalendarEvent(ev)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openEditCalendarEvent(ev);
                      }
                    }}
                    className="p-2.5 min-[360px]:p-3 rounded-2xl border-2 border-[#4A2E1B]/20 hover:border-[#4A2E1B]/45 bg-[#FBF5E6] flex flex-col gap-2.5 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-[360px]:gap-3 min-w-0">
                      <PhotoIllustrationImg
                        src={getCalendarEventIcon(ev)}
                        alt=""
                        framed
                        className="w-20 h-20 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm sm:text-[15px] font-display font-bold text-[#4A2E1B] leading-snug">
                          {ev.title}
                        </p>
                        <p className="text-xs font-semibold text-[#7B583E]">
                          {ev.calendarId === 'builtin' ? 'Fecha especial' : 'Google Calendar'}{' '}
                          {ev.startTimeLabel ? `· ${ev.startTimeLabel}` : '· Todo el día'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#4A2E1B]/10">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditCalendarEvent(ev);
                        }}
                        className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[32px]"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#4A2E1B]" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget({ type: 'cal', ev });
                        }}
                        className="doodle-pill-btn bg-[#FAD3CB]/70 hover:bg-[#FAD3CB] px-2.5 py-1 text-[11px] font-display font-bold text-[#A23220] inline-flex items-center gap-1 cursor-pointer min-h-[32px]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Borrar</span>
                      </button>
                    </div>
                  </div>
                ))}

                {selectedDayPayReminders.map((r) => (
                  <div
                    key={r.id}
                    className="p-2.5 min-[360px]:p-3 rounded-2xl border-2 border-[#C5422D]/30 bg-[#FAD3CB]/45 flex flex-col gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-[360px]:gap-3 min-w-0">
                      <PhotoIllustrationImg
                        src={ILLUSTRATIONS.avisos}
                        alt=""
                        framed
                        className="w-20 h-20 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm sm:text-[15px] font-display font-bold text-[#4A2E1B]">{r.name}</p>
                        <p className="text-xs font-semibold text-[#7A2F22]">
                          Vencimiento mensual · {r.category}
                        </p>
                      </div>
                    </div>
                    {(onUpdatePaymentReminder || onRemovePaymentReminder) && (
                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#C5422D]/20">
                        {onUpdatePaymentReminder && (
                          <button
                            type="button"
                            onClick={() => openEditReminderModal(r)}
                            className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[32px]"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#4A2E1B]" />
                            <span>Editar</span>
                          </button>
                        )}
                        {onRemovePaymentReminder && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'reminder', rem: r })}
                            className="doodle-pill-btn bg-[#FAD3CB] hover:bg-[#F5B5A8] px-2.5 py-1 text-[11px] font-display font-bold text-[#A23220] inline-flex items-center gap-1 cursor-pointer min-h-[32px]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Borrar</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {dailyBriefing.freeBlocks.length > 0 && (
              <div className="pt-2 border-t border-[#4A2E1B]/10 space-y-1.5">
                <p className="text-[11px] font-display font-bold text-[#3C6E29]">
                  Bloques libres sugeridos
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {dailyBriefing.freeBlocks.slice(0, 3).map((b) => (
                    <button
                      key={`${b.start}-${b.end}`}
                      type="button"
                      onClick={() => openCreateModal({ date: selectedDate, startTime: b.start, kind: 'event' })}
                      className="px-2.5 py-1 rounded-full bg-[#E8F2DF] hover:bg-[#D8EAC8] border border-[#3C6E29]/30 text-[11px] font-bold text-[#3C6E29] cursor-pointer"
                    >
                      + {b.start}–{b.end}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* WEEK VIEW */}
      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
          {weekDates.map((d) => {
            const isToday = d === todayStr;
            const isSelected = d === selectedDate;
            const dayItems = itemsByDate.get(d) || [];
            const dayCal = calEventsByDate.get(d) || [];
            const isDrop = dropTargetKey === `week:${d}`;

            return (
              <div
                key={d}
                onClick={() => setSelectedDate(d)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropTargetKey(`week:${d}`);
                }}
                onDragLeave={() => {
                  if (dropTargetKey === `week:${d}`) setDropTargetKey(null);
                }}
                onDrop={(e) => void handleDropOnDate(e, d)}
                className={`doodle-card p-3.5 min-h-[168px] flex flex-col gap-2.5 cursor-pointer transition-colors ${
                  isDrop
                    ? 'bg-[#FCE79C] border-dashed'
                    : isSelected
                    ? 'bg-[#FFF5D1]'
                    : isToday
                    ? 'bg-[#E8F2DF]/65'
                    : 'bg-[#FFFDF7]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-[#4A2E1B]/10">
                  <span className="font-display font-bold text-sm capitalize text-[#4A2E1B]">
                    {formatAgendaDateEs(d)}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openCreateModal({ date: d, kind: 'task' });
                    }}
                    aria-label={`Agregar el ${d}`}
                    className="w-7 h-7 rounded-full bg-[#FCE79C] hover:bg-[#F6D55C] border border-[#4A2E1B]/40 flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#4A2E1B]" />
                  </button>
                </div>

                <div className="space-y-2 flex-1">
                  {dayItems.map((item) => renderItemChip(item))}
                  {dayCal.map((ev) => (
                    <div
                      key={ev.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditCalendarEvent(ev);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          openEditCalendarEvent(ev);
                        }
                      }}
                      className="flex items-center gap-2 rounded-xl bg-[#FBF5E6] border border-[#4A2E1B]/20 hover:border-[#4A2E1B]/45 p-2 text-xs font-semibold text-[#4A2E1B] cursor-pointer"
                    >
                      <PhotoIllustrationImg
                        src={getCalendarEventIcon(ev)}
                        alt=""
                        framed
                        className="w-12 h-12 shrink-0"
                      />
                      <span className="line-clamp-2 leading-snug flex-1 min-w-0">{ev.title}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget({ type: 'cal', ev });
                        }}
                        aria-label={`Eliminar ${ev.title}`}
                        className="w-7 h-7 rounded-full hover:bg-[#FAD3CB] flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-[#C5422D]" />
                      </button>
                    </div>
                  ))}
                  {dayItems.length === 0 && dayCal.length === 0 && (
                    <p className="text-xs text-[#7B583E]/70 italic pt-2">Libre</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* DAY VIEW */}
      {viewMode === 'day' && (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-4">
          <div className="doodle-card p-3 sm:p-4 space-y-1.5">
            <h2 className="font-display font-bold text-base sm:text-lg text-[#4A2E1B] mb-2">
              Bloques horarios · Tocá una hora para agendar o arrastrá un evento
            </h2>
            <div className="divide-y divide-[#4A2E1B]/10">
              {DAY_HOURS.map((hour) => {
                const hourPrefix = hour.slice(0, 2);
                const slotItems = selectedDayItems.filter((i) => i.startTime?.startsWith(hourPrefix));
                const isDrop = dropTargetKey === `hour:${hour}`;
                const hasItems = slotItems.length > 0;
                return (
                  <div
                    key={hour}
                    onClick={() => openCreateModal({ date: selectedDate, startTime: hour, kind: 'event' })}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDropTargetKey(`hour:${hour}`);
                    }}
                    onDragLeave={() => {
                      if (dropTargetKey === `hour:${hour}`) setDropTargetKey(null);
                    }}
                    onDrop={(e) => void handleDropOnDate(e, selectedDate, hour)}
                    className={`flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-3 py-3 px-2 rounded-2xl cursor-pointer transition-colors ${
                      hasItems ? 'min-h-[112px]' : 'min-h-[54px]'
                    } ${
                      isDrop ? 'bg-[#FCE79C] ring-2 ring-[#4A2E1B] ring-inset' : 'hover:bg-[#FBF5E6]/80'
                    }`}
                  >
                    <span className="self-start px-2.5 py-0.5 rounded-full bg-[#FBF5E6] border border-[#4A2E1B]/15 text-xs sm:text-sm font-display font-bold text-[#7B583E] sm:w-16 sm:text-center shrink-0 sm:mt-2">
                      {hour}
                    </span>
                    <div className="flex-1 min-w-0 flex flex-col gap-2.5 w-full">
                      {slotItems.map((item) => renderItemChip(item, false, 'day'))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <aside className="space-y-4">
            <div className="doodle-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-[#4A2E1B]">
                  Sin horario / Tareas del día
                </h3>
                <button
                  type="button"
                  onClick={() => openCreateModal({ date: selectedDate, kind: 'task' })}
                  className="text-xs font-bold text-[#B85B14] hover:underline cursor-pointer"
                >
                  + Tarea
                </button>
              </div>
              {selectedDayItems.filter((i) => !i.startTime).length === 0 ? (
                <p className="text-xs text-[#7B583E]">No hay tareas sin horario para hoy.</p>
              ) : (
                <div className="space-y-2.5">
                  {selectedDayItems
                    .filter((i) => !i.startTime)
                    .map((item) => renderItemChip(item, false, 'day'))}
                </div>
              )}
            </div>

            {selectedDayCalEvents.length > 0 && (
              <div className="doodle-card p-4 space-y-3">
                <h3 className="font-display font-bold text-base text-[#4A2E1B]">Google Calendar</h3>
                <div className="space-y-2.5">
                  {selectedDayCalEvents.map((ev) => (
                    <div
                      key={ev.id}
                      onClick={() => openEditCalendarEvent(ev)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openEditCalendarEvent(ev);
                        }
                      }}
                      className="flex flex-col gap-2.5 p-2.5 rounded-2xl border-2 border-[#4A2E1B]/15 hover:border-[#4A2E1B]/45 bg-[#FBF5E6] cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <PhotoIllustrationImg
                          src={getCalendarEventIcon(ev)}
                          alt=""
                          framed
                          className="w-20 h-20 sm:w-[88px] sm:h-[88px] shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-[15px] font-display font-bold text-[#4A2E1B] leading-snug line-clamp-2">
                            {ev.title}
                          </p>
                          <p className="text-xs font-semibold text-[#7B583E]">
                            {ev.startTimeLabel || 'Todo el día'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#4A2E1B]/10">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditCalendarEvent(ev);
                          }}
                          className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[32px]"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#4A2E1B]" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget({ type: 'cal', ev });
                          }}
                          className="doodle-pill-btn bg-[#FAD3CB]/70 hover:bg-[#FAD3CB] px-2.5 py-1 text-[11px] font-display font-bold text-[#A23220] inline-flex items-center gap-1 cursor-pointer min-h-[32px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Borrar</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="doodle-card p-4 space-y-2 bg-[#E8F2DF]/55">
              <h3 className="font-display font-bold text-sm text-[#3C6E29]">Bloques libres</h3>
              {dailyBriefing.freeBlocks.length === 0 ? (
                <p className="text-xs text-[#3C6E29]/80">Día completo ocupado.</p>
              ) : (
                <div className="space-y-1.5">
                  {dailyBriefing.freeBlocks.map((b) => (
                    <button
                      key={`${b.start}-${b.end}`}
                      type="button"
                      onClick={() => openCreateModal({ date: selectedDate, startTime: b.start, kind: 'event' })}
                      className="w-full text-left px-3 py-2 rounded-xl bg-[#FFFDF7] border border-[#3C6E29]/30 text-xs font-bold text-[#3C6E29] hover:bg-[#FCE79C]/50 cursor-pointer flex items-center justify-between"
                    >
                      <span>
                        {b.start} – {b.end}
                      </span>
                      <span className="text-[11px] opacity-80">{b.minutes} min</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* TASKS / BRAIN DUMP VIEW */}
      {viewMode === 'tasks' && (
        <div className="space-y-4">
          {/* Vaciado Mental */}
          <form onSubmit={handleBrainDumpSubmit} className="doodle-card p-4 bg-[#FFF8E3] space-y-2.5">
            <div className="flex items-center gap-3">
              <PhotoIllustrationImg
                src={ILLUSTRATIONS.agendaTarea}
                alt=""
                framed
                className="w-16 h-16 sm:w-20 sm:h-20 shrink-0"
              />
              <div>
                <h2 className="font-display font-bold text-base sm:text-lg text-[#4A2E1B]">
                  Vaciado mental rápido
                </h2>
                <p className="text-xs text-[#7B583E]">
                  Escribí ideas sueltas o pendientes (uno por línea). Se clasifican solos en evento, tarea, recordatorio o nota.
                </p>
              </div>
            </div>
            <textarea
              value={brainDumpText}
              onChange={(e) => setBrainDumpText(e.target.value)}
              rows={3}
              placeholder={'Ej:\nMañana a las 10 reunión con alumna\nComprar insumos de Pilates\nRecordame el viernes pagar el alquiler\nIdea: mini curso de espalda sana'}
              className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3.5 py-2.5 text-sm text-[#4A2E1B] focus:outline-none focus:border-[#4A2E1B]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#3C6E29]">
                {brainDumpFeedback || ''}
              </span>
              <button
                type="submit"
                disabled={brainDumpBusy || !brainDumpText.trim()}
                className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-2 text-xs sm:text-sm font-display font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[40px]"
              >
                {brainDumpBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 text-[#F58E3C]" />
                )}
                <span>Clasificar y guardar</span>
              </button>
            </div>
          </form>

          {/* Kind Filter Strip (Tasks, Events, Reminders, Notes) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Todo' },
                { id: 'task', label: 'Tareas' },
                { id: 'event', label: 'Eventos' },
                { id: 'reminder', label: 'Recordatorios' },
                { id: 'note', label: 'Notas' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTaskKindFilter(opt.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-display font-bold border-2 cursor-pointer transition-colors min-h-[34px] ${
                  taskKindFilter === opt.id
                    ? 'bg-[#4A2E1B] border-[#4A2E1B] text-[#FFFDF7]'
                    : 'bg-[#FFFDF7] border-[#4A2E1B]/20 text-[#7B583E] hover:border-[#4A2E1B]/45'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Category Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 min-w-0">
              <button
                type="button"
                onClick={() => setTaskCategoryFilter('all')}
                className={`px-3.5 py-2 rounded-full text-xs font-display font-bold border-2 cursor-pointer shrink-0 ${
                  taskCategoryFilter === 'all'
                    ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                    : 'bg-[#FFFDF7] border-[#4A2E1B]/20 text-[#7B583E]'
                }`}
              >
                Todas
              </button>
              {AGENDA_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setTaskCategoryFilter(cat.id)}
                  className={`inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1.5 rounded-full text-xs font-display font-bold border-2 cursor-pointer shrink-0 ${
                    taskCategoryFilter === cat.id
                      ? `${cat.bg} border-[#4A2E1B] ${cat.text}`
                      : 'bg-[#FFFDF7] border-[#4A2E1B]/20 text-[#7B583E]'
                  }`}
                >
                  <img
                    src={cat.icon}
                    alt=""
                    className="w-8 h-8 rounded-lg border border-[#4A2E1B]/25 bg-[#FAF4E4] object-contain shrink-0 select-none pointer-events-none"
                    draggable={false}
                  />
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#7B583E] cursor-pointer">
              <input
                type="checkbox"
                checked={showCompletedTasks}
                onChange={(e) => setShowCompletedTasks(e.target.checked)}
                className="w-4 h-4 accent-[#4A2E1B]"
              />
              Ver completadas
            </label>
          </div>

          {filteredTasks.length === 0 ? (
            <EmptyStateCard
              illustration={ILLUSTRATIONS.agendaTarea}
              title="Tu lista está despejada"
              description="Agregá una tarea nueva o usá el vaciado mental de arriba para ordenar tus pendientes."
              actionLabel="+ Agregar tarea"
              onAction={() => openCreateModal({ kind: 'task', date: todayStr })}
            />
          ) : (
            <div className="space-y-2.5">
              {filteredTasks.map((task) => {
                const cat = getCategoryMeta(task.category);
                const prio = getPriorityMeta(task.priority);
                const subSteps = subStepsByParent.get(task.id) || [];
                const isExpanded = Boolean(expandedTaskIds[task.id]);

                return (
                  <div
                    key={task.id}
                    className={`doodle-card p-3.5 space-y-2.5 ${
                      task.completed ? 'opacity-70 bg-[#F5EFE0]' : 'bg-[#FFFDF7]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                      <div className="flex items-start gap-3.5 flex-1 min-w-0">
                        <div className="relative shrink-0">
                          <PhotoIllustrationImg
                            src={getAgendaItemIcon(task)}
                            alt=""
                            framed
                            className="w-20 h-20 sm:w-24 sm:h-24"
                          />
                          <button
                            type="button"
                            onClick={() => void onToggleComplete(task)}
                            aria-label={task.completed ? 'Marcar pendiente' : 'Marcar completada'}
                            className="absolute -top-1.5 -left-1.5 w-7 h-7 rounded-full bg-[#FFFDF7] border-2 border-[#4A2E1B] flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            {task.completed ? (
                              <CheckCircle2 className="w-4 h-4 text-[#3C6E29]" />
                            ) : (
                              <Circle className="w-4 h-4 text-[#7B583E]" />
                            )}
                          </button>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p
                            className={`font-display font-bold text-[15px] sm:text-base text-[#4A2E1B] leading-snug ${
                              task.completed ? 'line-through' : ''
                            }`}
                          >
                            {task.title}
                          </p>
                          {task.description && (
                            <p className="text-xs text-[#7B583E] line-clamp-2">{task.description}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${cat.bg} ${cat.text}`}>
                              {cat.label}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${prio.badge}`}>
                              {prio.label}
                            </span>
                            <span className="text-[11px] font-semibold text-[#7B583E]">
                              {getAgendaKindLabel(task.kind)}
                            </span>
                            {task.date && (
                              <span className="text-[11px] font-semibold text-[#63442F]">
                                · {formatAgendaDateEs(task.date)}
                              </span>
                            )}
                            {task.recurrence !== 'none' && (
                              <span className="text-[11px] font-semibold text-[#63442F] inline-flex items-center gap-0.5">
                                <Repeat className="w-3 h-3" />
                                {RECURRENCE_LABELS[task.recurrence]}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-[#4A2E1B]/10 shrink-0">
                        {task.kind === 'task' && !task.completed && subSteps.length === 0 && (
                          <button
                            type="button"
                            disabled={splittingId === task.id}
                            onClick={() => void handleSplitIntoSteps(task)}
                            title="Dividir esta meta en pasos simples"
                            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1.5 text-[11px] font-display font-bold cursor-pointer inline-flex items-center gap-1 mr-auto sm:mr-0"
                          >
                            {splittingId === task.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-[#3C6E29]" />
                            )}
                            <span>Pasos</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(task)}
                          aria-label="Editar"
                          className="p-2 rounded-full hover:bg-[#FCE79C] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4 text-[#4A2E1B]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ type: 'item', item: task })}
                          aria-label="Eliminar"
                          className="p-2 rounded-full hover:bg-[#FAD3CB] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4 text-[#C5422D]" />
                        </button>
                      </div>
                    </div>

                    {(subSteps.length > 0 || task.kind === 'task') && (
                      <div className="pl-2 sm:pl-9 space-y-2 border-t border-[#4A2E1B]/10 pt-2">
                        {subSteps.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTaskIds((prev) => ({ ...prev, [task.id]: !isExpanded }))
                            }
                            className="text-xs font-display font-bold text-[#7B583E] hover:text-[#4A2E1B] cursor-pointer"
                          >
                            {subSteps.filter((s) => s.completed).length}/{subSteps.length} pasos completados{' '}
                            {isExpanded ? '▴' : '▾'}
                          </button>
                        )}
                        {(isExpanded || subSteps.length === 0) && task.kind === 'task' && (
                          <div className="space-y-1.5">
                            {subSteps.map((step) => (
                              <div
                                key={step.id}
                                className="flex items-center gap-1.5 py-1 px-2 rounded-xl hover:bg-[#FBF5E6]"
                              >
                                <button
                                  type="button"
                                  onClick={() => void onToggleComplete(step)}
                                  className="flex-1 flex items-center gap-2 text-left text-xs min-w-0 cursor-pointer"
                                >
                                  {step.completed ? (
                                    <Check className="w-4 h-4 text-[#3C6E29] shrink-0" />
                                  ) : (
                                    <Circle className="w-4 h-4 text-[#7B583E] shrink-0" />
                                  )}
                                  <span
                                    className={`min-w-0 break-words ${
                                      step.completed
                                        ? 'line-through text-[#7B583E]'
                                        : 'text-[#4A2E1B] font-semibold'
                                    }`}
                                  >
                                    {step.title}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(step)}
                                  aria-label={`Editar paso ${step.title}`}
                                  className="p-1.5 rounded-full hover:bg-[#FCE79C] cursor-pointer shrink-0"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-[#4A2E1B]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget({ type: 'item', item: step })}
                                  aria-label={`Eliminar paso ${step.title}`}
                                  className="p-1.5 rounded-full hover:bg-[#FAD3CB] cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-[#C5422D]" />
                                </button>
                              </div>
                            ))}

                            <div className="flex items-center gap-1.5 pt-1">
                              <input
                                type="text"
                                value={newStepDrafts[task.id] || ''}
                                onChange={(e) =>
                                  setNewStepDrafts((prev) => ({
                                    ...prev,
                                    [task.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleAddInlineSubStep(task);
                                  }
                                }}
                                placeholder="+ Agregar paso..."
                                className="flex-1 min-w-0 rounded-xl border border-[#4A2E1B]/25 bg-[#FFFDF7] px-2.5 py-1.5 text-xs text-[#4A2E1B] focus:outline-none focus:border-[#4A2E1B]"
                              />
                              <button
                                type="button"
                                disabled={
                                  savingStepTaskId === task.id ||
                                  !(newStepDrafts[task.id] || '').trim()
                                }
                                onClick={() => void handleAddInlineSubStep(task)}
                                className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1.5 text-[11px] font-display font-bold cursor-pointer disabled:opacity-50 shrink-0"
                              >
                                Guardar
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {modalOpen && (
        <div
          className="fixed modal-overlay-vv z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveModal}
            className="doodle-card modal-card-vv w-full max-w-lg overflow-y-auto overscroll-contain rounded-b-none sm:rounded-[26px] p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3.5">
                <PhotoIllustrationImg
                  src={getAgendaItemIcon({
                    kind: draft.kind,
                    title: draft.title,
                    description: draft.description,
                    category: draft.category,
                    date: draft.date,
                  })}
                  alt=""
                  framed
                  className="w-20 h-20 sm:w-24 sm:h-24 shrink-0"
                />
                <h2 className="font-display font-bold text-lg sm:text-xl text-[#4A2E1B]">
                  {editingItem || editingCalEvent ? 'Editar en tu Agenda' : 'Nuevo en tu Agenda'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4 text-[#4A2E1B]" />
              </button>
            </div>

            <div className="grid grid-cols-2 min-[380px]:grid-cols-4 gap-1.5">
              {(['event', 'task', 'reminder', 'note'] as AgendaItemKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, kind: k }))}
                  className={`py-2 px-1.5 rounded-xl border-2 text-[11px] min-[360px]:text-xs font-display font-bold cursor-pointer truncate ${
                    draft.kind === k
                      ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                      : 'bg-[#FFFDF7] border-[#4A2E1B]/20 text-[#7B583E]'
                  }`}
                >
                  {getAgendaKindLabel(k)}
                </button>
              ))}
            </div>

            <label className="block space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-display font-bold text-[#4A2E1B]">Título *</span>
                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-display font-bold text-[#7B583E]">
                  <img
                    src={getAgendaItemIcon({
                      kind: draft.kind,
                      title: draft.title,
                      description: draft.description,
                      category: draft.category,
                      date: draft.date,
                    })}
                    alt=""
                    className="w-9 h-9 rounded-lg border border-[#4A2E1B]/25 bg-[#FAF4E4] object-contain shrink-0"
                  />
                  <span>
                    {manualCategoryPicked ? 'Elegido' : 'Auto'} ·{' '}
                    {getCategoryMeta(draft.category || 'personal').label}
                  </span>
                </span>
              </div>
              <input
                type="text"
                required
                value={draft.title}
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  setDraft((prev) => ({
                    ...prev,
                    title: nextTitle,
                    ...(!manualCategoryPicked
                      ? computeAutoDraftPatch(prev, nextTitle, prev.description || '')
                      : {}),
                  }));
                }}
                placeholder="Ej: Reunión con clienta / Día de la Madre / No trabajo"
                className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3.5 py-2.5 text-sm text-[#4A2E1B] focus:outline-none focus:border-[#4A2E1B]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="block space-y-1">
                <span className="text-xs font-display font-bold text-[#4A2E1B]">Fecha</span>
                <input
                  type="date"
                  value={draft.date || ''}
                  onChange={(e) => setDraft((prev) => ({ ...prev, date: e.target.value }))}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3 py-2 text-sm text-[#4A2E1B]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-display font-bold text-[#4A2E1B]">Inicio</span>
                <input
                  type="time"
                  value={draft.startTime || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      startTime: e.target.value,
                      endTime: e.target.value ? addHourToTime(e.target.value, 60) : '',
                    }))
                  }
                  className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3 py-2 text-sm text-[#4A2E1B]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-display font-bold text-[#4A2E1B]">Fin</span>
                <input
                  type="time"
                  value={draft.endTime || ''}
                  onChange={(e) => setDraft((prev) => ({ ...prev, endTime: e.target.value }))}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3 py-2 text-sm text-[#4A2E1B]"
                />
              </label>
            </div>

            {draftConflicts.length > 0 && (
              <div className="p-2.5 rounded-2xl bg-[#FAD3CB]/70 border border-[#C5422D]/50 text-xs font-bold text-[#A23220] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Superposición detectada con «{draftConflicts[0].title}» ({draftConflicts[0].startTime}).
                </span>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="block text-xs font-display font-bold text-[#4A2E1B]">
                  Elegí el ícono / categoría
                </span>
                {manualCategoryPicked ? (
                  <button
                    type="button"
                    onClick={() => {
                      setManualCategoryPicked(false);
                      setDraft((prev) => ({
                        ...prev,
                        ...computeAutoDraftPatch(prev, prev.title || '', prev.description || ''),
                      }));
                    }}
                    className="text-[11px] font-display font-bold text-[#8E5B32] underline underline-offset-2 hover:text-[#4A2E1B] cursor-pointer"
                  >
                    Volver a automático
                  </button>
                ) : (
                  <span className="text-[10.5px] font-semibold text-[#7B583E]">
                    Se elige solo al escribir
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 min-[380px]:grid-cols-3 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-[380px] overflow-y-auto p-2 rounded-2xl border-2 border-[#4A2E1B]/15 bg-[#FBF5E6]/60">
                {AGENDA_CATEGORIES.map((c) => {
                  const selected = (draft.category || 'personal') === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setManualCategoryPicked(true);
                        setDraft((prev) => ({
                          ...prev,
                          category: c.id,
                          recurrence:
                            !editingItem &&
                            !manualRecurrencePicked &&
                            c.id === 'cumpleanos' &&
                            (prev.recurrence || 'none') === 'none'
                              ? 'yearly'
                              : prev.recurrence || 'none',
                        }));
                      }}
                      className={`flex flex-col items-center gap-1.5 p-2 rounded-2xl border-2 cursor-pointer transition-all active:scale-95 ${
                        selected
                          ? `${c.bg} border-[#4A2E1B] shadow-[0_2px_0_rgba(74,46,27,0.2)]`
                          : 'bg-[#FFFDF7] border-[#4A2E1B]/15 hover:border-[#4A2E1B]/45'
                      }`}
                    >
                      <img
                        src={c.icon}
                        alt=""
                        className="w-20 h-20 sm:w-[88px] sm:h-[88px] rounded-xl border border-[#4A2E1B]/20 bg-[#FAF4E4] object-contain shrink-0 select-none pointer-events-none"
                        draggable={false}
                      />
                      <span className="text-[11px] font-display font-bold text-[#4A2E1B] leading-tight text-center truncate max-w-full">
                        {c.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="text-xs font-display font-bold text-[#4A2E1B]">Prioridad</span>
                <select
                  value={draft.priority || 'media'}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, priority: e.target.value as AgendaPriority }))
                  }
                  className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3 py-2 text-sm text-[#4A2E1B]"
                >
                  {AGENDA_PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-display font-bold text-[#4A2E1B]">
                  Repetición (opcional)
                </span>
                <select
                  value={draft.recurrence || 'none'}
                  onChange={(e) => {
                    setManualRecurrencePicked(true);
                    setDraft((prev) => ({ ...prev, recurrence: e.target.value as AgendaRecurrence }));
                  }}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3 py-2 text-sm text-[#4A2E1B]"
                >
                  {(Object.keys(RECURRENCE_LABELS) as AgendaRecurrence[]).map((r) => (
                    <option key={r} value={r}>
                      {RECURRENCE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <span className="block text-[10.5px] text-[#7B583E] leading-tight">
                  Vos elegís si se repite o queda «Sin repetir».
                </span>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-display font-bold text-[#4A2E1B] inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" /> Lugar / Link (opcional)
              </span>
              <input
                type="text"
                value={draft.location || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, location: e.target.value }))}
                placeholder="Estudio, Meet o dirección"
                className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#4A2E1B]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-display font-bold text-[#4A2E1B]">Notas</span>
              <textarea
                rows={2}
                value={draft.description || ''}
                onChange={(e) => {
                  const nextDesc = e.target.value;
                  setDraft((prev) => ({
                    ...prev,
                    description: nextDesc,
                    ...(!manualCategoryPicked
                      ? computeAutoDraftPatch(prev, prev.title || '', nextDesc)
                      : {}),
                  }));
                }}
                placeholder="Detalles, materiales o recordatorios extra..."
                className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#4A2E1B]"
              />
            </label>

            {formError && (
              <p className="text-xs font-bold text-[#C5422D]">{formError}</p>
            )}

            <div className="modal-footer-sticky flex flex-wrap items-center justify-between gap-2">
              {editingItem ? (
                <button
                  type="button"
                  onClick={() => setDeleteTarget({ type: 'item', item: editingItem })}
                  className="doodle-pill-btn bg-[#FAD3CB] hover:bg-[#F5B5A8] px-3.5 py-2 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[40px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar</span>
                </button>
              ) : editingCalEvent ? (
                <button
                  type="button"
                  onClick={() => setDeleteTarget({ type: 'cal', ev: editingCalEvent })}
                  className="doodle-pill-btn bg-[#FAD3CB] hover:bg-[#F5B5A8] px-3.5 py-2 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[40px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCalEvent(null);
                    setModalOpen(false);
                  }}
                  className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FBF5E6] px-4 py-2 text-xs font-display font-bold cursor-pointer min-h-[40px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-2 text-xs sm:text-sm font-display font-bold cursor-pointer disabled:opacity-60 min-h-[40px]"
                >
                  {saving
                    ? 'Guardando...'
                    : editingItem || editingCalEvent
                    ? 'Guardar cambios'
                    : 'Guardar'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* PAYMENT REMINDER EDIT MODAL */}
      {editingReminder && reminderDraft && (
        <div
          className="fixed modal-overlay-vv z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingReminder) {
              setEditingReminder(null);
              setReminderDraft(null);
            }
          }}
        >
          <form
            onSubmit={handleSaveReminderModal}
            className="doodle-card modal-card-vv w-full max-w-md overflow-y-auto overscroll-contain rounded-b-none sm:rounded-[26px] p-4 sm:p-6 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <PhotoIllustrationImg
                  src={ILLUSTRATIONS.avisos}
                  alt=""
                  framed
                  className="w-16 h-16 shrink-0"
                />
                <h2 className="font-display font-bold text-lg text-[#4A2E1B]">
                  Editar vencimiento
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingReminder(null);
                  setReminderDraft(null);
                }}
                className="w-9 h-9 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4 text-[#4A2E1B]" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-display font-bold text-[#4A2E1B]">Nombre *</span>
              <input
                type="text"
                required
                value={reminderDraft.name}
                onChange={(e) =>
                  setReminderDraft((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                }
                className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#4A2E1B]"
              />
            </label>

            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="text-xs font-display font-bold text-[#4A2E1B]">Día del mes</span>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={reminderDraft.dueDay}
                  onChange={(e) =>
                    setReminderDraft((prev) =>
                      prev ? { ...prev, dueDay: Number(e.target.value) } : prev
                    )
                  }
                  className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3 py-2 text-sm text-[#4A2E1B]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-display font-bold text-[#4A2E1B]">
                  Monto estimado
                </span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={reminderDraft.expectedAmount}
                  onChange={(e) =>
                    setReminderDraft((prev) =>
                      prev ? { ...prev, expectedAmount: Number(e.target.value) } : prev
                    )
                  }
                  className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3 py-2 text-sm text-[#4A2E1B]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-display font-bold text-[#4A2E1B]">Notas</span>
              <textarea
                rows={2}
                value={reminderDraft.notes}
                onChange={(e) =>
                  setReminderDraft((prev) => (prev ? { ...prev, notes: e.target.value } : prev))
                }
                className="w-full rounded-2xl border-2 border-[#4A2E1B]/30 bg-[#FFFDF7] px-3.5 py-2 text-sm text-[#4A2E1B]"
              />
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#4A2E1B] cursor-pointer">
              <input
                type="checkbox"
                checked={reminderDraft.enabled}
                onChange={(e) =>
                  setReminderDraft((prev) =>
                    prev ? { ...prev, enabled: e.target.checked } : prev
                  )
                }
                className="w-4 h-4 accent-[#4A2E1B]"
              />
              Aviso activo cada mes
            </label>

            {reminderError && <p className="text-xs font-bold text-[#C5422D]">{reminderError}</p>}

            <div className="modal-footer-sticky flex flex-wrap items-center justify-between gap-2">
              {onRemovePaymentReminder ? (
                <button
                  type="button"
                  onClick={() =>
                    setDeleteTarget({ type: 'reminder', rem: editingReminder })
                  }
                  className="doodle-pill-btn bg-[#FAD3CB] hover:bg-[#F5B5A8] px-3.5 py-2 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[40px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingReminder(null);
                    setReminderDraft(null);
                  }}
                  className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FBF5E6] px-4 py-2 text-xs font-display font-bold cursor-pointer min-h-[40px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingReminder}
                  className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-2 text-xs font-display font-bold cursor-pointer disabled:opacity-60 min-h-[40px]"
                >
                  {savingReminder ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.type === 'reminder'
            ? '¿Eliminar vencimiento?'
            : '¿Eliminar de tu Agenda?'
        }
        message={
          deleteTarget?.type === 'item'
            ? `Se quitará "${deleteTarget.item.title}" de tu agenda${
                (subStepsByParent.get(deleteTarget.item.id)?.length || 0) > 0
                  ? ` junto con sus ${subStepsByParent.get(deleteTarget.item.id)?.length} pasos`
                  : ''
              }${
                deleteTarget.item.externalId &&
                !deleteTarget.item.externalId.startsWith('builtin-')
                  ? ' y también de Google Calendar/Tasks al sincronizar'
                  : ''
              }.`
            : deleteTarget?.type === 'cal'
            ? `Se quitará "${deleteTarget.ev.title}" de tu calendario${
                deleteTarget.ev.isEditable && deleteTarget.ev.calendarId !== 'builtin'
                  ? ' y también de Google Calendar al sincronizar'
                  : ''
              }.`
            : deleteTarget?.type === 'reminder'
            ? `Se quitará el vencimiento mensual "${deleteTarget.rem.name}".`
            : ''
        }
        confirmLabel="Sí, eliminar"
        danger
        busy={deleting}
        illustration={deleteTarget?.type === 'reminder' ? ILLUSTRATIONS.avisos : ILLUSTRATIONS.agenda}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
