import { describe, expect, it } from 'vitest';
import type { Booking, Dog, Walk } from './types';
import {
  CANCEL_DEADLINE_HOUR,
  CANCEL_TIME_ZONE,
  EXTRA_DOG_DISCOUNT_NOK,
  GROUP_WALK_MAX_DOGS,
  PRICE_NOK,
  SLOTS,
  ASSIGNMENT_REASON,
  amountOwed,
  applyCancellation,
  assignmentViolations,
  bookedDogIds,
  bookingViolations,
  classifyCancellation,
  conflictingWalkIds,
  dogAllowedOnWalk,
  dogsBelongToOwner,
  extraDogPriceNok,
  freeCancelDeadline,
  isValidSlot,
  isValidWalkWhen,
  isWeekday,
  monthlyAmountOwed,
  ownerHasActiveBookingOnWalk,
  previousIsoDate,
  quoteBookingPrice,
  unitPriceNok,
  weekdayIndex,
  withinCapacity,
} from './rules';

const astrid = 'owner_astrid';
const erik = 'owner_erik';

const luna: Dog = {
  id: 'dog_luna',
  ownerId: astrid,
  name: 'Luna',
  breed: 'Golden retriever',
  soloOnly: false,
};
const tassen: Dog = {
  id: 'dog_tassen',
  ownerId: astrid,
  name: 'Tassen',
  breed: 'Mixed',
  soloOnly: false,
};
const freya: Dog = {
  id: 'dog_freya',
  ownerId: 'owner_marte',
  name: 'Freya',
  breed: 'Border collie',
  soloOnly: true,
};
const dogs = [luna, tassen, freya];

function walk(partial: Partial<Walk> & Pick<Walk, 'id' | 'type'>): Walk {
  return {
    date: '2026-12-02',
    slot: '8-10',
    duration: partial.type === 'solo' ? 60 : 60,
    walkerId: 'walker_jonas',
    walkerName: 'Jonas Berg',
    ...partial,
  };
}

function booking(partial: Partial<Booking> & Pick<Booking, 'id' | 'dogIds' | 'walkId'>): Booking {
  return {
    ownerId: astrid,
    status: 'booked',
    price: 299,
    ...partial,
  };
}

describe('weekday slots', () => {
  it('treats Monday through Friday as walking days', () => {
    expect(weekdayIndex('2026-11-30')).toBe(1);
    expect(weekdayIndex('2026-12-02')).toBe(3);
    expect(weekdayIndex('2026-12-04')).toBe(5);
    expect(isWeekday('2026-11-30')).toBe(true);
    expect(isWeekday('2026-12-01')).toBe(true);
    expect(isWeekday('2026-12-02')).toBe(true);
    expect(isWeekday('2026-12-03')).toBe(true);
    expect(isWeekday('2026-12-04')).toBe(true);
  });

  it('rejects Saturday and Sunday', () => {
    expect(weekdayIndex('2026-12-05')).toBe(6);
    expect(weekdayIndex('2026-12-06')).toBe(0);
    expect(isWeekday('2026-12-05')).toBe(false);
    expect(isWeekday('2026-12-06')).toBe(false);
  });

  it('offers only the three weekday slots', () => {
    expect(SLOTS).toEqual(['8-10', '11-13', '15-17']);
    expect(isValidSlot('8-10')).toBe(true);
    expect(isValidSlot('11-13')).toBe(true);
    expect(isValidSlot('15-17')).toBe(true);
    expect(isValidSlot('9-11')).toBe(false);
    expect(isValidSlot('18-20')).toBe(false);
  });

  it('accepts a walk only when both the date and the slot are valid', () => {
    expect(isValidWalkWhen('2026-12-02', '11-13')).toBe(true);
    expect(isValidWalkWhen('2026-12-05', '8-10')).toBe(false);
    expect(isValidWalkWhen('2026-12-02', '12-14')).toBe(false);
  });

  it('rejects a calendar date that does not exist', () => {
    expect(() => isWeekday('2026-02-31')).toThrow(/Invalid date/);
    expect(() => isWeekday('02-12-2026')).toThrow(/Invalid date/);
  });

  it('flags a weekend walk when checking a booking', () => {
    const weekend = walk({ id: 'walk_sat', type: 'group', date: '2026-12-05', duration: 30 });
    expect(bookingViolations({ ownerId: astrid, dogIds: [luna.id], walk: weekend, dogs, walks: [weekend], bookings: [] })).toContain(
      'weekend',
    );
  });
});

describe('prices', () => {
  it('keeps the Fjord Paws rates in one config object', () => {
    expect(PRICE_NOK).toEqual({ group30: 199, group60: 299, solo60: 349 });
    expect(EXTRA_DOG_DISCOUNT_NOK).toBe(100);
    expect(unitPriceNok({ type: 'group', duration: 30 })).toBe(PRICE_NOK.group30);
    expect(unitPriceNok({ type: 'group', duration: 60 })).toBe(PRICE_NOK.group60);
    expect(unitPriceNok({ type: 'solo', duration: 60 })).toBe(PRICE_NOK.solo60);
    expect(extraDogPriceNok({ type: 'group', duration: 30 })).toBe(99);
    expect(extraDogPriceNok({ type: 'group', duration: 60 })).toBe(199);
  });

  it('discounts each extra dog by 100 NOK on the same booking', () => {
    expect(quoteBookingPrice({ type: 'group', duration: 60 }, 2)).toBe(498);
    expect(quoteBookingPrice({ type: 'group', duration: 30 }, 2)).toBe(298);
    expect(quoteBookingPrice({ type: 'group', duration: 60 }, 4)).toBe(896);
    expect(quoteBookingPrice({ type: 'group', duration: 60 }, 4)).toBe(299 + 3 * 199);
    expect(quoteBookingPrice({ type: 'solo', duration: 60 }, 1)).toBe(349);
  });

  it('still uses the group rate when a group walk has only one dog', () => {
    expect(quoteBookingPrice({ type: 'group', duration: 60 }, 1)).toBe(299);
    expect(quoteBookingPrice({ type: 'group', duration: 30 }, 1)).toBe(199);
  });

  it('charges every dog on a second booking at the extra-dog rate', () => {
    const group60 = { type: 'group' as const, duration: 60 as const };
    const group30 = { type: 'group' as const, duration: 30 as const };
    const first = booking({
      id: 'first',
      dogIds: [luna.id],
      walkId: 'walk_group',
      price: quoteBookingPrice(group60, 1),
    });
    expect(ownerHasActiveBookingOnWalk(astrid, 'walk_group', [first])).toBe(true);
    expect(quoteBookingPrice(group60, 1, true)).toBe(199);
    expect(quoteBookingPrice(group60, 2, true)).toBe(398);
    expect(quoteBookingPrice(group30, 1, true)).toBe(99);
    expect(quoteBookingPrice(group30, 2, true)).toBe(198);
  });

  it('gives the next booking a full-price dog once nothing is still booked', () => {
    const cancelled = booking({
      id: 'first',
      dogIds: [luna.id],
      walkId: 'walk_group',
      status: 'cancelled',
      price: 299,
    });
    const late = booking({
      id: 'late',
      dogIds: [tassen.id],
      walkId: 'walk_group',
      status: 'late_cancel',
      price: 299,
    });
    const someoneElse = booking({
      id: 'other',
      ownerId: erik,
      dogIds: ['dog_balder'],
      walkId: 'walk_group',
      price: 299,
    });
    expect(ownerHasActiveBookingOnWalk(astrid, 'walk_group', [cancelled, late, someoneElse])).toBe(false);
    expect(quoteBookingPrice({ type: 'group', duration: 60 }, 1, false)).toBe(299);
  });

  it('does not offer a 30-minute solo walk', () => {
    expect(() => unitPriceNok({ type: 'solo', duration: 30 })).toThrow(/60 minutes/);
    expect(() => quoteBookingPrice({ type: 'solo', duration: 30 }, 1)).toThrow(/60 minutes/);
  });

  it('refuses a quote that could not be a legal booking', () => {
    expect(() => quoteBookingPrice({ type: 'group', duration: 60 }, 0)).toThrow(/at least one/);
    expect(() => quoteBookingPrice({ type: 'group', duration: 60 }, 5)).toThrow(/at most 4/);
    expect(() => quoteBookingPrice({ type: 'solo', duration: 60 }, 2)).toThrow(/exactly one/);
  });
});

describe('capacity and solo-only dogs', () => {
  const group = walk({ id: 'walk_group', type: 'group', duration: 60 });
  const solo = walk({ id: 'walk_solo', type: 'solo', slot: '11-13' });

  it('allows at most 4 dogs on a group walk and exactly 1 on a solo walk', () => {
    expect(GROUP_WALK_MAX_DOGS).toBe(4);
    expect(withinCapacity('group', 0, 4)).toBe(true);
    expect(withinCapacity('group', 3, 1)).toBe(true);
    expect(withinCapacity('group', 4, 1)).toBe(false);
    expect(withinCapacity('group', 2, 3)).toBe(false);
    expect(withinCapacity('solo', 0, 1)).toBe(true);
    expect(withinCapacity('solo', 1, 1)).toBe(false);
    expect(withinCapacity('solo', 0, 2)).toBe(false);
  });

  it('lets a solo-only dog onto a solo walk and nowhere else', () => {
    expect(dogAllowedOnWalk(freya, 'solo')).toBe(true);
    expect(dogAllowedOnWalk(freya, 'group')).toBe(false);
    expect(dogAllowedOnWalk(luna, 'group')).toBe(true);
    expect(dogAllowedOnWalk(luna, 'solo')).toBe(true);
  });

  it('rejects a fifth group dog and a second solo dog when booking', () => {
    const full = ['a', 'b', 'c', 'd'].map((id) =>
      booking({ id: `book_${id}`, dogIds: [id], walkId: group.id, ownerId: erik }),
    );
    expect(
      bookingViolations({
        ownerId: astrid,
        dogIds: [luna.id],
        walk: group,
        dogs,
        walks: [group],
        bookings: full,
      }),
    ).toContain('group_capacity');

    const taken = booking({ id: 'book_solo', dogIds: [luna.id], walkId: solo.id });
    expect(
      bookingViolations({
        ownerId: 'owner_marte',
        dogIds: [freya.id],
        walk: solo,
        dogs,
        walks: [solo],
        bookings: [taken],
      }),
    ).toContain('solo_capacity');
  });

  it('rejects a solo-only dog on a group walk', () => {
    expect(
      bookingViolations({
        ownerId: 'owner_marte',
        dogIds: [freya.id],
        walk: group,
        dogs,
        walks: [group],
        bookings: [],
      }),
    ).toContain('solo_only');
  });

  it('ignores cancelled bookings when counting seats', () => {
    const rows = [
      booking({ id: 'kept', dogIds: [luna.id], walkId: group.id }),
      booking({ id: 'free', dogIds: ['dog_x'], walkId: group.id, status: 'cancelled' }),
      booking({ id: 'late', dogIds: ['dog_y'], walkId: group.id, status: 'late_cancel' }),
    ];
    expect(bookedDogIds(group.id, rows)).toEqual([luna.id]);
  });
});

describe('one slot per dog', () => {
  const morning = walk({ id: 'walk_morning', type: 'group', duration: 30, date: '2026-12-02', slot: '8-10' });
  const sameSlot = walk({
    id: 'walk_same_slot',
    type: 'group',
    duration: 60,
    date: '2026-12-02',
    slot: '8-10',
    walkerName: 'Kari Nilsen',
  });
  const afternoon = walk({ id: 'walk_afternoon', type: 'group', duration: 30, date: '2026-12-02', slot: '15-17' });
  const nextDay = walk({ id: 'walk_next', type: 'group', duration: 30, date: '2026-12-03', slot: '8-10' });
  const walks = [morning, sameSlot, afternoon, nextDay];

  it('finds another booked walk in the same date and slot', () => {
    const existing = booking({ id: 'book_luna', dogIds: [luna.id], walkId: morning.id });
    expect(conflictingWalkIds(luna.id, '2026-12-02', '8-10', walks, [existing])).toEqual([morning.id]);
    expect(
      bookingViolations({
        ownerId: astrid,
        dogIds: [luna.id],
        walk: sameSlot,
        dogs,
        walks,
        bookings: [existing],
      }),
    ).toContain('slot_conflict');
  });

  it('allows the same dog in a different slot or on a different day', () => {
    const existing = booking({ id: 'book_luna', dogIds: [luna.id], walkId: morning.id });
    expect(conflictingWalkIds(luna.id, '2026-12-02', '15-17', walks, [existing])).toEqual([]);
    expect(conflictingWalkIds(luna.id, '2026-12-03', '8-10', walks, [existing])).toEqual([]);
    expect(
      bookingViolations({
        ownerId: astrid,
        dogIds: [luna.id],
        walk: afternoon,
        dogs,
        walks,
        bookings: [existing],
      }),
    ).not.toContain('slot_conflict');
    expect(
      bookingViolations({
        ownerId: astrid,
        dogIds: [luna.id],
        walk: nextDay,
        dogs,
        walks,
        bookings: [existing],
      }),
    ).toEqual([]);
  });

  it('frees the slot after a free cancel or a late cancel', () => {
    const cancelled = booking({ id: 'book_cancel', dogIds: [luna.id], walkId: morning.id, status: 'cancelled' });
    const late = booking({ id: 'book_late', dogIds: [luna.id], walkId: morning.id, status: 'late_cancel' });
    expect(conflictingWalkIds(luna.id, '2026-12-02', '8-10', walks, [cancelled])).toEqual([]);
    expect(conflictingWalkIds(luna.id, '2026-12-02', '8-10', walks, [late])).toEqual([]);
  });

  it('does not put the same dog on one walk twice', () => {
    const existing = booking({ id: 'book_luna', dogIds: [luna.id], walkId: morning.id });
    expect(
      bookingViolations({
        ownerId: astrid,
        dogIds: [luna.id],
        walk: morning,
        dogs,
        walks,
        bookings: [existing],
      }),
    ).toContain('already_on_walk');
  });
});

describe('one owner, several dogs', () => {
  const group = walk({ id: 'walk_group', type: 'group', duration: 60, slot: '11-13' });

  it('lets one owner book several of their own dogs onto one group walk', () => {
    expect(dogsBelongToOwner(astrid, [luna.id, tassen.id], dogs)).toBe(true);
    expect(
      bookingViolations({
        ownerId: astrid,
        dogIds: [luna.id, tassen.id],
        walk: group,
        dogs,
        walks: [group],
        bookings: [],
      }),
    ).toEqual([]);
    expect(quoteBookingPrice(group, 2)).toBe(498);
  });

  it('rejects a dog that belongs to someone else', () => {
    expect(dogsBelongToOwner(astrid, [luna.id, freya.id], dogs)).toBe(false);
    expect(
      bookingViolations({
        ownerId: astrid,
        dogIds: [luna.id, freya.id],
        walk: group,
        dogs,
        walks: [group],
        bookings: [],
      }),
    ).toEqual(expect.arrayContaining(['not_owners_dog', 'solo_only']));
  });

  it('does not let several dogs share a solo walk, even from the same owner', () => {
    const solo = walk({ id: 'walk_solo', type: 'solo', slot: '15-17' });
    expect(withinCapacity('solo', 0, 2)).toBe(false);
    expect(
      bookingViolations({
        ownerId: astrid,
        dogIds: [luna.id, tassen.id],
        walk: solo,
        dogs,
        walks: [solo],
        bookings: [],
      }),
    ).toContain('solo_capacity');
  });

  it('rejects an empty dog list', () => {
    expect(dogsBelongToOwner(astrid, [], dogs)).toBe(false);
  });
});

describe('cancellation deadline', () => {
  it('uses 20:00 Europe/Oslo on the evening before the walk', () => {
    expect(CANCEL_TIME_ZONE).toBe('Europe/Oslo');
    expect(CANCEL_DEADLINE_HOUR).toBe(20);
    expect(previousIsoDate('2026-12-03')).toBe('2026-12-02');
    expect(previousIsoDate('2026-03-01')).toBe('2026-02-28');
    expect(previousIsoDate('2028-03-01')).toBe('2028-02-29');
  });

  it('is 19:00 UTC in winter (CET) and 18:00 UTC in summer (CEST)', () => {
    expect(freeCancelDeadline('2026-12-03').toISOString()).toBe('2026-12-02T19:00:00.000Z');
    expect(freeCancelDeadline('2026-07-15').toISOString()).toBe('2026-07-14T18:00:00.000Z');
    expect(freeCancelDeadline('2026-03-01').toISOString()).toBe('2026-02-28T19:00:00.000Z');
  });

  it('is free strictly before 20:00 and a late cancel at 20:00', () => {
    const deadline = freeCancelDeadline('2026-12-03');
    expect(classifyCancellation('2026-12-03', new Date(deadline.getTime() - 1000))).toBe('cancelled');
    expect(classifyCancellation('2026-12-03', deadline)).toBe('late_cancel');
    expect(classifyCancellation('2026-12-03', new Date(deadline.getTime() + 1000))).toBe('late_cancel');
  });

  it('reads the clock in Oslo, not UTC', () => {
    expect(classifyCancellation('2026-12-03', new Date('2026-12-02T18:30:00Z'))).toBe('cancelled');
    expect(classifyCancellation('2026-12-03', new Date('2026-12-02T19:30:00Z'))).toBe('late_cancel');
    expect(classifyCancellation('2026-07-15', new Date('2026-07-14T17:30:00Z'))).toBe('cancelled');
    expect(classifyCancellation('2026-07-15', new Date('2026-07-14T18:30:00Z'))).toBe('late_cancel');
  });

  it('keeps the quoted price and owes nothing on a free cancel', () => {
    const original = booking({ id: 'book_1', dogIds: [luna.id], walkId: 'walk_1', price: 299, status: 'booked' });
    const next = applyCancellation(original, '2026-12-03', new Date('2026-12-01T12:00:00Z'));
    expect(original.status).toBe('booked');
    expect(next.status).toBe('cancelled');
    expect(next.price).toBe(299);
    expect(amountOwed(next)).toBe(0);
  });

  it('owes the full quoted price on a late cancel', () => {
    const quoted = quoteBookingPrice({ type: 'group', duration: 60 }, 2);
    expect(quoted).toBe(498);
    const original = booking({ id: 'book_1', dogIds: [luna.id, tassen.id], walkId: 'walk_1', price: quoted });
    const next = applyCancellation(original, '2026-12-03', new Date('2026-12-03T06:00:00Z'));
    expect(next.status).toBe('late_cancel');
    expect(next.price).toBe(498);
    expect(amountOwed(next)).toBe(498);
    expect(amountOwed(original)).toBe(498);
  });

  it('leaves an already cancelled booking cancelled', () => {
    const original = booking({
      id: 'book_free',
      dogIds: [luna.id],
      walkId: 'walk_1',
      status: 'cancelled',
      price: 299,
    });
    const next = applyCancellation(original, '2026-12-03', new Date('2026-12-03T10:00:00Z'));
    expect(next).toBe(original);
    expect(next.status).toBe('cancelled');
    expect(next.price).toBe(299);
    expect(amountOwed(next)).toBe(0);
  });

  it('leaves an already late-cancelled booking as a late cancel', () => {
    const original = booking({
      id: 'book_late',
      dogIds: [luna.id],
      walkId: 'walk_1',
      status: 'late_cancel',
      price: 299,
    });
    const next = applyCancellation(original, '2026-12-03', new Date('2026-12-01T12:00:00Z'));
    expect(next).toBe(original);
    expect(next.status).toBe('late_cancel');
    expect(next.price).toBe(299);
    expect(amountOwed(next)).toBe(299);
  });

  it('leaves a later booking at its extra-dog snapshot when the full-price booking is cancelled', () => {
    const group = walk({ id: 'walk_group', type: 'group', duration: 60 });
    const first = booking({
      id: 'first',
      dogIds: [luna.id],
      walkId: group.id,
      price: quoteBookingPrice(group, 1, false),
    });
    const second = booking({
      id: 'second',
      dogIds: [tassen.id],
      walkId: group.id,
      price: quoteBookingPrice(group, 1, true),
    });
    expect(first.price).toBe(299);
    expect(second.price).toBe(199);

    const cancelled = applyCancellation(first, group.date, new Date('2026-12-01T12:00:00Z'));
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.price).toBe(299);
    expect(amountOwed(cancelled)).toBe(0);
    expect(second.price).toBe(199);
    expect(amountOwed(second)).toBe(199);

    const late = applyCancellation(first, group.date, new Date('2026-12-02T08:00:00Z'));
    expect(late.status).toBe('late_cancel');
    expect(late.price).toBe(299);
    expect(amountOwed(late) + amountOwed(second)).toBe(498);
  });
});

describe('monthly amount owed', () => {
  const november = walk({ id: 'walk_nov', type: 'group', duration: 60, date: '2026-11-30', slot: '8-10' });
  const december = walk({ id: 'walk_dec', type: 'group', duration: 30, date: '2026-12-04', slot: '15-17' });
  const walks = [november, december];

  const rows: Booking[] = [
    booking({ id: 'book_nov', ownerId: astrid, dogIds: [luna.id, tassen.id], walkId: november.id, price: 498 }),
    booking({ id: 'book_dec', ownerId: astrid, dogIds: [luna.id], walkId: december.id, price: 199 }),
    booking({
      id: 'book_late',
      ownerId: astrid,
      dogIds: [tassen.id],
      walkId: december.id,
      status: 'late_cancel',
      price: 199,
    }),
    booking({
      id: 'book_free',
      ownerId: astrid,
      dogIds: [luna.id],
      walkId: december.id,
      status: 'cancelled',
      price: 199,
    }),
    booking({ id: 'book_other', ownerId: erik, dogIds: ['dog_balder'], walkId: december.id, price: 199 }),
  ];

  it('adds booked walks and late cancels in that month', () => {
    expect(monthlyAmountOwed(astrid, 2026, 12, rows, walks)).toBe(199 + 199);
  });

  it('leaves out free cancels and other owners', () => {
    expect(monthlyAmountOwed(astrid, 2026, 12, rows, walks)).toBe(398);
    expect(monthlyAmountOwed(erik, 2026, 12, rows, walks)).toBe(199);
  });

  it('uses the walk date, so 30 November stays in November', () => {
    expect(monthlyAmountOwed(astrid, 2026, 11, rows, walks)).toBe(498);
    expect(monthlyAmountOwed(astrid, 2026, 10, rows, walks)).toBe(0);
  });

  it('rejects a month outside 1..12 and a booking whose walk is missing', () => {
    expect(() => monthlyAmountOwed(astrid, 2026, 13, rows, walks)).toThrow(/Month/);
    const orphan = booking({ id: 'book_missing', dogIds: [luna.id], walkId: 'walk_missing', price: 199 });
    expect(() => monthlyAmountOwed(astrid, 2026, 12, [orphan], walks)).toThrow(/Unknown walk/);
  });

  it('counts a negative or non-finite stored price as 0', () => {
    expect(amountOwed({ status: 'booked', price: -1 })).toBe(0);
    expect(amountOwed({ status: 'late_cancel', price: Number.NaN })).toBe(0);
    expect(amountOwed({ status: 'booked', price: Number.POSITIVE_INFINITY })).toBe(0);
    expect(amountOwed({ status: 'cancelled', price: -50 })).toBe(0);
    expect(amountOwed({ status: 'late_cancel', price: 299 })).toBe(299);
    const bad = booking({ id: 'bad', dogIds: [luna.id], walkId: december.id, price: Number.NaN });
    const credit = booking({ id: 'credit', dogIds: [tassen.id], walkId: december.id, price: -100 });
    expect(monthlyAmountOwed(astrid, 2026, 12, [bad, credit], walks)).toBe(0);
  });
});

describe('walker assignment', () => {
  const morning = walk({ id: 'walk_morning', type: 'group', slot: '8-10', walkerId: 'walker_jonas', walkerName: 'Jonas Berg' });
  const midday = walk({ id: 'walk_midday', type: 'solo', slot: '11-13', walkerId: 'walker_kari', walkerName: 'Kari Nilsen' });

  it('lets a walker keep their walk and take a different slot', () => {
    expect(assignmentViolations({ walkerId: 'walker_jonas', walk: morning, walks: [morning, midday] })).toEqual([]);
    const afternoon = walk({ id: 'walk_afternoon', type: 'group', slot: '15-17', date: morning.date });
    expect(assignmentViolations({ walkerId: 'walker_jonas', walk: afternoon, walks: [morning, afternoon] })).toEqual([]);
  });

  it('blocks a walker who already has that slot on that day', () => {
    const other = walk({ id: 'walk_other', type: 'group', slot: '11-13', duration: 30, walkerId: '', walkerName: '' });
    expect(assignmentViolations({ walkerId: 'walker_kari', walk: other, walks: [midday, other] })).toEqual(['walker_busy']);
    expect(ASSIGNMENT_REASON.walker_busy).toBe('This walker already has a walk in that time slot.');
    expect(ASSIGNMENT_REASON.walker_busy.endsWith('.')).toBe(true);
  });

  it('allows the same slot on another day and an unassigned walk', () => {
    const nextDay = walk({ id: 'walk_next', type: 'group', slot: '11-13', date: '2026-12-03' });
    expect(assignmentViolations({ walkerId: 'walker_kari', walk: nextDay, walks: [midday, nextDay] })).toEqual([]);
    expect(assignmentViolations({ walkerId: '', walk: nextDay, walks: [midday, nextDay] })).toEqual([]);
  });
});
