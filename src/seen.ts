import { formatSlot, formatWalkDay } from './format';
import type { Booking, Dog, Walk } from './types';

export const SEEN_KEY = 'pawpath.seen.v1';

interface SeenStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SeenWalk {
  date: string;
  slot: string;
  walkerId: string;
  bookings: { dogIds: string[]; status: string }[];
}

export interface SeenState {
  seedVersion: number;
  byWalker: Record<string, Record<string, SeenWalk>>;
}

function dogName(dogs: readonly Dog[], id: string): string {
  return dogs.find((dog) => dog.id === id)?.name ?? 'A dog';
}

export function loadSeen(store: SeenStore, fresh: SeenState): SeenState {
  const raw = store.getItem(SEEN_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<SeenState>;
      if (parsed.seedVersion === fresh.seedVersion && parsed.byWalker && typeof parsed.byWalker === 'object') {
        return { seedVersion: parsed.seedVersion, byWalker: parsed.byWalker };
      }
    } catch {
      // A bad copy is replaced below.
    }
  }
  store.setItem(SEEN_KEY, JSON.stringify(fresh));
  return fresh;
}

export function saveSeen(store: SeenStore, state: SeenState): void {
  store.setItem(SEEN_KEY, JSON.stringify(state));
}

export function markSeen(state: SeenState, bookings: readonly Booking[], walk: Walk, walkerId: string): SeenState {
  const snapshot: SeenWalk = {
    date: walk.date,
    slot: walk.slot,
    walkerId: walk.walkerId,
    bookings: bookings
      .filter((booking) => booking.walkId === walk.id)
      .map((booking) => ({ dogIds: [...booking.dogIds], status: booking.status })),
  };
  return {
    ...state,
    byWalker: {
      ...state.byWalker,
      [walkerId]: {
        ...(state.byWalker[walkerId] ?? {}),
        [walk.id]: snapshot,
      },
    },
  };
}

/**
 * Why this walk looks different from the last time this walker opened it.
 * A missing snapshot means the walk was assigned after they last looked.
 */
export function changeReasons(
  walk: Walk,
  bookings: readonly Booking[],
  dogs: readonly Dog[],
  seen: SeenWalk | null,
  walkerId: string,
  adminName: string,
): string[] {
  const first = adminName.trim().split(/\s+/)[0] || 'Ingrid';
  if (!seen || seen.walkerId !== walkerId) return [`Assigned to you by ${first}`];

  const reasons: string[] = [];
  if (seen.date !== walk.date || seen.slot !== walk.slot) {
    reasons.push(`Moved to ${formatWalkDay(walk.date)} ${formatSlot(walk.slot)}`);
  }

  const previous = new Map<string, string>();
  for (const booking of seen.bookings) {
    for (const id of booking.dogIds) previous.set(id, booking.status);
  }
  const current = new Map<string, string>();
  for (const booking of bookings) {
    if (booking.walkId !== walk.id) continue;
    for (const id of booking.dogIds) current.set(id, booking.status);
  }

  const cancelled: string[] = [];
  const added: string[] = [];
  for (const [id, status] of previous) {
    if (status === 'booked' && current.get(id) !== 'booked') cancelled.push(dogName(dogs, id));
  }
  for (const [id, status] of current) {
    if (status === 'booked' && previous.get(id) !== 'booked') added.push(dogName(dogs, id));
  }
  if (cancelled.length > 0) reasons.push(`Booking cancelled: ${cancelled.join(', ')}`);
  if (added.length > 0) reasons.push(`Booking added: ${added.join(', ')}`);
  return reasons;
}
