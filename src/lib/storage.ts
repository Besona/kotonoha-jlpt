import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DEFAULT_SETTINGS,
  type BackupPayload,
  type DailyActivityLog,
  type FsrsProgressRecord,
  type UserSettings,
} from '../types';

interface KotonohaDB extends DBSchema {
  progress: {
    key: string;
    value: FsrsProgressRecord;
    indexes: { 'by-level': string; 'by-due': string };
  };
  dailyLogs: {
    key: string;
    value: DailyActivityLog;
  };
  meta: {
    key: string;
    value: { key: string; value: unknown };
  };
}

const DB_NAME = 'kotonoha-jlpt-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<KotonohaDB>> | null = null;

function getDb(): Promise<IDBPDatabase<KotonohaDB>> {
  if (!dbPromise) {
    dbPromise = openDB<KotonohaDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('progress')) {
          const pStore = db.createObjectStore('progress', { keyPath: 'wordId' });
          pStore.createIndex('by-level', 'level');
          pStore.createIndex('by-due', 'due');
        }
        if (!db.objectStoreNames.contains('dailyLogs')) {
          db.createObjectStore('dailyLogs', { keyPath: 'date' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function loadSettings(): Promise<UserSettings> {
  const db = await getDb();
  const row = await db.get('meta', 'settings');
  if (!row || !row.value || typeof row.value !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }
  return { ...DEFAULT_SETTINGS, ...(row.value as Partial<UserSettings>) };
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: 'settings', value: settings });
}

export async function loadAllProgress(): Promise<Map<string, FsrsProgressRecord>> {
  const db = await getDb();
  const rows = await db.getAll('progress');
  const map = new Map<string, FsrsProgressRecord>();
  for (const r of rows) {
    map.set(r.wordId, r);
  }
  return map;
}

export async function putProgress(record: FsrsProgressRecord): Promise<void> {
  const db = await getDb();
  await db.put('progress', record);
}

export async function deleteProgress(wordId: string): Promise<void> {
  const db = await getDb();
  await db.delete('progress', wordId);
}

export async function loadAllDailyLogs(): Promise<Map<string, DailyActivityLog>> {
  const db = await getDb();
  const rows = await db.getAll('dailyLogs');
  const map = new Map<string, DailyActivityLog>();
  for (const r of rows) {
    map.set(r.date, r);
  }
  return map;
}

export async function putDailyLog(log: DailyActivityLog): Promise<void> {
  const db = await getDb();
  await db.put('dailyLogs', log);
}

export async function buildBackupPayload(
  settings: UserSettings,
  progressMap: Map<string, FsrsProgressRecord>,
  dailyLogsMap: Map<string, DailyActivityLog>,
): Promise<BackupPayload> {
  const { gistToken: _omit, ...safeSettings } = settings;
  return {
    schemaVersion: 1,
    app: 'kotonoha-jlpt',
    exportedAt: new Date().toISOString(),
    settings: safeSettings,
    progress: Array.from(progressMap.values()),
    dailyLogs: Array.from(dailyLogsMap.values()),
  };
}

export function mergeBackups(
  localProgress: Map<string, FsrsProgressRecord>,
  localLogs: Map<string, DailyActivityLog>,
  incoming: BackupPayload,
): {
  mergedProgress: Map<string, FsrsProgressRecord>;
  mergedLogs: Map<string, DailyActivityLog>;
} {
  const mergedProgress = new Map<string, FsrsProgressRecord>(localProgress);
  for (const item of incoming.progress || []) {
    if (!item || !item.wordId) continue;
    const existing = mergedProgress.get(item.wordId);
    if (!existing) {
      mergedProgress.set(item.wordId, item);
      continue;
    }
    const existingTs = existing.updatedAt || 0;
    const incomingTs = item.updatedAt || 0;
    if (incomingTs > existingTs || (incomingTs === existingTs && item.reps > existing.reps)) {
      mergedProgress.set(item.wordId, item);
    }
  }

  const mergedLogs = new Map<string, DailyActivityLog>(localLogs);
  for (const log of incoming.dailyLogs || []) {
    if (!log || !log.date) continue;
    const existing = mergedLogs.get(log.date);
    if (!existing) {
      mergedLogs.set(log.date, log);
    } else {
      mergedLogs.set(log.date, {
        date: log.date,
        reviewed: Math.max(existing.reviewed, log.reviewed),
        newLearned: Math.max(existing.newLearned, log.newLearned),
        againCount: Math.max(existing.againCount, log.againCount),
        goodOrEasy: Math.max(existing.goodOrEasy, log.goodOrEasy),
        updatedAt: Math.max(existing.updatedAt || 0, log.updatedAt || 0),
      });
    }
  }

  return { mergedProgress, mergedLogs };
}

export async function replaceAllData(
  progressMap: Map<string, FsrsProgressRecord>,
  dailyLogsMap: Map<string, DailyActivityLog>,
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['progress', 'dailyLogs'], 'readwrite');
  await tx.objectStore('progress').clear();
  await tx.objectStore('dailyLogs').clear();
  for (const r of progressMap.values()) {
    await tx.objectStore('progress').put(r);
  }
  for (const l of dailyLogsMap.values()) {
    await tx.objectStore('dailyLogs').put(l);
  }
  await tx.done;
}

export async function clearAllProgress(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['progress', 'dailyLogs'], 'readwrite');
  await tx.objectStore('progress').clear();
  await tx.objectStore('dailyLogs').clear();
  await tx.done;
}
