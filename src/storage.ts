import { SEED_VERSION, demoData } from './seed';
import type { PawPathData } from './types';

export const STORAGE_KEY = 'pawpath.demo.v1';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface PersistedState {
  seedVersion: number;
  data: PawPathData;
}

function isPersisted(value: unknown): value is PersistedState {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<PersistedState>;
  const data = record.data;
  return (
    record.seedVersion === SEED_VERSION &&
    !!data &&
    typeof data === 'object' &&
    Array.isArray(data.owners) &&
    Array.isArray(data.dogs) &&
    Array.isArray(data.walkers) &&
    Array.isArray(data.walks) &&
    Array.isArray(data.bookings) &&
    Array.isArray(data.checkIns) &&
    !!data.admin
  );
}

/** Load the demo, or the copy already stored in this browser. */
export function loadState(store: KeyValueStore, data: PawPathData = demoData): PawPathData {
  const raw = store.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isPersisted(parsed)) return parsed.data;
    } catch {
      // Bad JSON is replaced with the seed below.
    }
  }
  const payload: PersistedState = { seedVersion: SEED_VERSION, data };
  store.setItem(STORAGE_KEY, JSON.stringify(payload));
  return structuredClone(data);
}

export function loadDemoState(): PawPathData {
  try {
    return loadState(localStorage);
  } catch {
    return structuredClone(demoData);
  }
}

export function saveState(data: PawPathData, store: KeyValueStore): void {
  const payload: PersistedState = { seedVersion: SEED_VERSION, data };
  store.setItem(STORAGE_KEY, JSON.stringify(payload));
}
