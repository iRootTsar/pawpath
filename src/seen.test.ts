import { describe, expect, it } from 'vitest';
import { changeReasons, type SeenWalk } from './seen';
import type { Booking, Dog, Walk } from './types';

const luna: Dog = { id: 'dog_luna', ownerId: 'owner_astrid', name: 'Luna', breed: 'Retriever', soloOnly: false };
const tassen: Dog = { id: 'dog_tassen', ownerId: 'owner_astrid', name: 'Tassen', breed: 'Mixed', soloOnly: false };
const dogs = [luna, tassen];

function walk(partial: Partial<Walk> = {}): Walk {
  return {
    id: 'walk_1',
    date: '2026-12-02',
    slot: '8-10',
    duration: 60,
    type: 'group',
    walkerId: 'walker_jonas',
    walkerName: 'Jonas Berg',
    ...partial,
  };
}

function booking(partial: Partial<Booking> & Pick<Booking, 'dogIds' | 'status'>): Booking {
  return {
    id: 'book_1',
    ownerId: 'owner_astrid',
    walkId: 'walk_1',
    price: 299,
    ...partial,
  };
}

const seen: SeenWalk = {
  date: '2026-12-02',
  slot: '8-10',
  walkerId: 'walker_jonas',
  bookings: [{ dogIds: ['dog_luna', 'dog_tassen'], status: 'booked' }],
};

describe('changed walks', () => {
  it('says when the walk was assigned, cancelled, added, or moved', () => {
    const current = walk();
    expect(changeReasons(current, [], dogs, null, 'walker_jonas', 'Ingrid Haugen')).toEqual([
      'Assigned to you by Ingrid',
    ]);

    const cancelled = [booking({ dogIds: ['dog_luna'], status: 'booked' }), booking({ id: 'book_2', dogIds: ['dog_tassen'], status: 'cancelled' })];
    expect(changeReasons(current, cancelled, dogs, seen, 'walker_jonas', 'Ingrid Haugen')).toEqual([
      'Booking cancelled: Tassen',
    ]);

    const added = [booking({ dogIds: ['dog_luna', 'dog_tassen'], status: 'booked' })];
    const withoutTassen: SeenWalk = { ...seen, bookings: [{ dogIds: ['dog_luna'], status: 'booked' }] };
    expect(changeReasons(current, added, dogs, withoutTassen, 'walker_jonas', 'Ingrid Haugen')).toEqual([
      'Booking added: Tassen',
    ]);

    const moved = walk({ date: '2026-12-03', slot: '15-17' });
    expect(changeReasons(moved, added, dogs, seen, 'walker_jonas', 'Ingrid Haugen')[0]).toBe('Moved to Thu 3 Dec 15–17');
  });
});
