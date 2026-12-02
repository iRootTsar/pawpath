import { osloIsoDate } from './format';
import { SEED_VERSION, buildDemoData, demoData } from './seed';
import type { PawPathData } from './types';

export const STORAGE_KEY = 'pawpath.demo.v1';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface PersistedState {
  seedVersion: number;
  data: PawPathData;
  /** Oslo day the seed was built for, `YYYY-MM-DD`. */
  anchor?: string;
  /** True after a booking, cancel, assignment, check-in, or check-out. */
  modified?: boolean;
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

function readRaw(store: KeyValueStore): PersistedState | null {
  const raw = store.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as PersistedState;
  } catch {
    return null;
  }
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

/** Save a change and mark the demo modified so a later day does not wipe it. */
export function saveState(data: PawPathData, store: KeyValueStore, anchor?: string): void {
  const previous = readRaw(store);
  const payload: PersistedState = {
    seedVersion: SEED_VERSION,
    data,
    anchor: anchor ?? previous?.anchor,
    modified: true,
  };
  store.setItem(STORAGE_KEY, JSON.stringify(payload));
}

/** Replace whatever is stored with a fresh, unmodified seed for `now`. */
export function reseedDemo(store: KeyValueStore, now: Date = new Date()): PawPathData {
  const fresh = buildDemoData(now);
  const payload: PersistedState = {
    seedVersion: SEED_VERSION,
    data: fresh,
    anchor: osloIsoDate(now),
    modified: false,
  };
  store.setItem(STORAGE_KEY, JSON.stringify(payload));
  return structuredClone(fresh);
}

/**
 * Use the saved demo when it was seeded for today's Oslo date.
 * Any other day, including a save with no anchor, is rebuilt for `now`.
 * `modified` records that someone edited this copy; a new day still starts fresh.
 */
export function loadDemoForToday(store: KeyValueStore, now: Date = new Date()): PawPathData {
  const today = osloIsoDate(now);
  const stored = readRaw(store);
  if (stored && stored.anchor === today && stored.seedVersion === SEED_VERSION && isPersisted(stored)) {
    return stored.data;
  }
  return reseedDemo(store, now);
}
