import { describe, expect, it } from 'vitest';
import { SEED_VERSION, demoData } from './seed';
import { STORAGE_KEY, loadState, saveState, type KeyValueStore } from './storage';

function memoryStore(initial?: string): KeyValueStore & { raw(): string | null } {
  const values = new Map<string, string>();
  if (initial !== undefined) values.set(STORAGE_KEY, initial);
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    raw: () => values.get(STORAGE_KEY) ?? null,
  };
}

describe('local demo data', () => {
  it('writes the seed the first time and reads it back', () => {
    const store = memoryStore();
    const first = loadState(store);
    expect(first.admin.name).toBe('Ingrid Haugen');
    expect(first.owners).toHaveLength(demoData.owners.length);
    expect(first.dogs).toHaveLength(12);
    expect(store.raw()).toContain(`"seedVersion":${SEED_VERSION}`);

    first.owners.push({
      id: 'owner_extra',
      name: 'Extra',
      phone: '+47 900 00 199',
      email: 'extra@example.com',
      area: 'Oslo',
    });
    const second = loadState(store);
    expect(second.owners).toHaveLength(demoData.owners.length);
  });

  it('replaces junk and an old seed version', () => {
    const junk = memoryStore('{');
    expect(loadState(junk).bookings.length).toBe(demoData.bookings.length);

    const stale = memoryStore(JSON.stringify({ seedVersion: 0, data: demoData }));
    const loaded = loadState(stale);
    expect(loaded.walks).toHaveLength(demoData.walks.length);
    expect(JSON.parse(stale.raw() ?? '{}').seedVersion).toBe(SEED_VERSION);
  });

  it('writes a later booking back into the same key', () => {
    const store = memoryStore();
    const first = loadState(store);
    const extra = { ...first.bookings[0], id: 'book_saved' };
    saveState({ ...first, bookings: [...first.bookings, extra] }, store);
    expect(loadState(store).bookings.some((booking) => booking.id === 'book_saved')).toBe(true);
  });
});
