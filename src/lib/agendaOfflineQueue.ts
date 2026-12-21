import type { AgendaItem } from '../types.ts';

export type GoogleSyncOpType = 'upsert_event' | 'delete_event' | 'upsert_task' | 'delete_task';

export interface GoogleSyncQueueEntry {
  id: string;
  op: GoogleSyncOpType;
  itemId: string;
  externalId?: string;
  externalCalendarId?: string;
  snapshot?: Omit<AgendaItem, 'createdAt' | 'updatedAt'>;
  enqueuedAtMs: number;
  retries: number;
}

const QUEUE_PREFIX = 'cely_agenda_google_queue_v1_';

export function readGoogleSyncQueue(uid: string): GoogleSyncQueueEntry[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(`${QUEUE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GoogleSyncQueueEntry[]) : [];
  } catch {
    return [];
  }
}

export function writeGoogleSyncQueue(uid: string, entries: GoogleSyncQueueEntry[]): void {
  if (!uid) return;
  try {
    localStorage.setItem(`${QUEUE_PREFIX}${uid}`, JSON.stringify(entries.slice(-120)));
  } catch {
    // Ignore storage quota issues safely
  }
}

export function enqueueGoogleSyncOp(
  uid: string,
  entry: Omit<GoogleSyncQueueEntry, 'id' | 'enqueuedAtMs' | 'retries'>
): GoogleSyncQueueEntry[] {
  const current = readGoogleSyncQueue(uid);
  // Deduplicate by itemId so rapid edits only push the latest state
  const filtered = current.filter((e) => e.itemId !== entry.itemId);
  const next: GoogleSyncQueueEntry[] = [
    ...filtered,
    {
      ...entry,
      id: `gq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      enqueuedAtMs: Date.now(),
      retries: 0,
    },
  ];
  writeGoogleSyncQueue(uid, next);
  return next;
}

export function removeGoogleSyncOp(uid: string, entryId: string): GoogleSyncQueueEntry[] {
  const next = readGoogleSyncQueue(uid).filter((e) => e.id !== entryId);
  writeGoogleSyncQueue(uid, next);
  return next;
}

export function clearGoogleSyncQueue(uid: string): void {
  if (!uid) return;
  try {
    localStorage.removeItem(`${QUEUE_PREFIX}${uid}`);
  } catch {
    // Ignore
  }
}
