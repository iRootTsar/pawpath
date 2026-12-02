import type { Booking, Dog, Slot, Walk, WalkType } from './types';

/**
 * Booking rules for Fjord Paws.
 *
 * The first dog on an owner's first active booking for a walk pays the
 * unit price. Each further dog on that booking, and every dog on a later
 * booking for the same walk, is EXTRA_DOG_DISCOUNT_NOK less.
 * `Booking.price` is that total, stored when the booking is created.
 * Cancelling another booking does not reprice this one.
 *
 *   group, 30 min → PRICE_NOK.group30 for the first dog
 *   group, 60 min → PRICE_NOK.group60 for the first dog
 *   solo,  60 min → PRICE_NOK.solo60  (one dog, so no extra-dog discount)
 *
 * Solo walks are 60 minutes only, and they hold exactly one dog.
 * A single dog on a group walk still pays the group rate.
 * `soloOnly` limits which walk a dog may join. It is not a separate price.
 *
 * Amount owed is `price` for `booked` and `late_cancel`, and 0 for `cancelled`.
 * A stored price that is negative, NaN, or any other non-finite number owes 0,
 * so one bad row cannot credit the owner or turn the month into NaN.
 * The month is the walk's calendar date, not the day the booking was made.
 *
 * A cancel is free only when it happens strictly before 20:00 Europe/Oslo
 * on the calendar day before the walk. 20:00 exactly is a late cancel.
 * A booking that is already `cancelled` or `late_cancel` stays that way.
 * Only `booked` rows occupy a seat and a dog's slot.
 *
 * A walker can be on one walk per slot on a given day. Two walks in the
 * same slot need two walkers.
 */

export const SLOTS = ['8-10', '11-13', '15-17'] as const satisfies readonly Slot[];

export const GROUP_WALK_MAX_DOGS = 4;

export const PRICE_NOK = {
  /** First dog on a 30-minute group walk. */
  group30: 199,
  /** First dog on a 60-minute group walk. */
  group60: 299,
  /** Solo walk, 60 minutes, one dog. Solo walks are only offered at 60 minutes. */
  solo60: 349,
} as const;

/** Flat discount for each dog after the first on that owner's walk. */
export const EXTRA_DOG_DISCOUNT_NOK = 100;

export const CANCEL_TIME_ZONE = 'Europe/Oslo';
export const CANCEL_DEADLINE_HOUR = 20;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDate(isoDate: string): { year: number; month: number; day: number } {
  const match = ISO_DATE.exec(isoDate);
  if (!match) throw new Error(`Invalid date: ${isoDate}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new Error(`Invalid date: ${isoDate}`);
  }
  return { year, month, day };
}

/** 0 = Sunday … 6 = Saturday, for the civil date itself. */
export function weekdayIndex(isoDate: string): number {
  const { year, month, day } = parseIsoDate(isoDate);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Monday–Friday. Saturday and Sunday are not walking days. */
export function isWeekday(isoDate: string): boolean {
  const day = weekdayIndex(isoDate);
  return day >= 1 && day <= 5;
}

export function isValidSlot(slot: string): slot is Slot {
  return (SLOTS as readonly string[]).includes(slot);
}

export function isValidWalkWhen(date: string, slot: string): boolean {
  return isWeekday(date) && isValidSlot(slot);
}

export function previousIsoDate(isoDate: string): string {
  const { year, month, day } = parseIsoDate(isoDate);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  cursor.setUTCDate(cursor.getUTCDate() - 1);
  const y = cursor.getUTCFullYear();
  const m = String(cursor.getUTCMonth() + 1).padStart(2, '0');
  const d = String(cursor.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function osloWallClock(instant: Date): WallClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CANCEL_TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const value: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') value[part.type] = part.value;
  }
  let hour = Number(value.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(value.year),
    month: Number(value.month),
    day: Number(value.day),
    hour,
    minute: Number(value.minute),
    second: Number(value.second),
  };
}

/** Milliseconds to add to UTC to reach the Europe/Oslo wall clock. */
function osloOffsetMs(instant: Date): number {
  const wall = osloWallClock(instant);
  const wallAsUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  const instantSeconds = instant.getTime() - instant.getMilliseconds();
  return wallAsUtc - instantSeconds;
}

function osloLocalToUtc(isoDate: string, hour: number, minute: number): Date {
  const { year, month, day } = parseIsoDate(isoDate);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error(`Invalid time: ${hour}:${minute}`);
  }
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offset = osloOffsetMs(new Date(guess));
  let utc = guess - offset;
  const offsetAgain = osloOffsetMs(new Date(utc));
  if (offsetAgain !== offset) utc = guess - offsetAgain;
  return new Date(utc);
}

/** 20:00 Europe/Oslo on the calendar day before the walk. */
export function freeCancelDeadline(walkDate: string): Date {
  return osloLocalToUtc(previousIsoDate(walkDate), CANCEL_DEADLINE_HOUR, 0);
}

/**
 * `cancelled` when `cancelledAt` is strictly before the deadline.
 * `late_cancel` at the deadline and any time after it.
 */
export function classifyCancellation(walkDate: string, cancelledAt: Date): 'cancelled' | 'late_cancel' {
  return cancelledAt.getTime() < freeCancelDeadline(walkDate).getTime() ? 'cancelled' : 'late_cancel';
}

/**
 * Cancels a `booked` row.
 * A booking that is already `cancelled` or `late_cancel` is returned unchanged.
 * A booked walk cancelled after the deadline, including after the walk has
 * started, is still a late cancel.
 */
export function applyCancellation(booking: Booking, walkDate: string, cancelledAt: Date): Booking {
  if (booking.status === 'cancelled' || booking.status === 'late_cancel') return booking;
  return { ...booking, status: classifyCancellation(walkDate, cancelledAt) };
}

/** NOK for the first dog on this walk. */
export function unitPriceNok(walk: Pick<Walk, 'type' | 'duration'>): number {
  if (walk.type === 'solo') {
    if (walk.duration !== 60) throw new Error('Solo walks are 60 minutes.');
    return PRICE_NOK.solo60;
  }
  if (walk.duration === 30) return PRICE_NOK.group30;
  if (walk.duration === 60) return PRICE_NOK.group60;
  throw new Error(`Unknown walk duration: ${String(walk.duration)}`);
}

/** NOK for a dog who is not the full-price dog on this owner's walk. */
export function extraDogPriceNok(walk: Pick<Walk, 'type' | 'duration'>): number {
  const price = unitPriceNok(walk) - EXTRA_DOG_DISCOUNT_NOK;
  if (price < 0) throw new Error('Extra-dog discount is larger than the unit price.');
  return price;
}

/**
 * True when this owner already has a `booked` row on this walk.
 * `cancelled` and `late_cancel` do not count, so a new booking can pay full price again.
 */
export function ownerHasActiveBookingOnWalk(
  ownerId: string,
  walkId: string,
  bookings: readonly Booking[],
): boolean {
  return bookings.some(
    (booking) => booking.ownerId === ownerId && booking.walkId === walkId && booking.status === 'booked',
  );
}

/**
 * Quoted total for one booking.
 * The first dog pays `unitPriceNok` unless `ownerAlreadyBookedOnWalk` is set,
 * in which case every dog on this booking pays `extraDogPriceNok`.
 */
export function quoteBookingPrice(
  walk: Pick<Walk, 'type' | 'duration'>,
  dogCount: number,
  ownerAlreadyBookedOnWalk = false,
): number {
  if (!Number.isInteger(dogCount) || dogCount < 1) {
    throw new Error('A booking needs at least one dog.');
  }
  if (walk.type === 'solo' && dogCount !== 1) {
    throw new Error('A solo booking is exactly one dog.');
  }
  if (walk.type === 'group' && dogCount > GROUP_WALK_MAX_DOGS) {
    throw new Error(`A group booking can include at most ${GROUP_WALK_MAX_DOGS} dogs.`);
  }
  const fullPriceDogs = ownerAlreadyBookedOnWalk ? 0 : 1;
  const extraDogs = dogCount - fullPriceDogs;
  return fullPriceDogs * unitPriceNok(walk) + extraDogs * extraDogPriceNok(walk);
}

/** Dogs that still take a seat. Cancelled and late-cancelled bookings do not. */
export function bookedDogIds(walkId: string, bookings: readonly Booking[]): string[] {
  return bookings
    .filter((booking) => booking.walkId === walkId && booking.status === 'booked')
    .flatMap((booking) => booking.dogIds);
}

export function withinCapacity(type: WalkType, dogsAlreadyBooked: number, dogsToAdd: number): boolean {
  if (!Number.isInteger(dogsAlreadyBooked) || !Number.isInteger(dogsToAdd)) return false;
  if (dogsAlreadyBooked < 0 || dogsToAdd < 1) return false;
  if (type === 'solo') return dogsAlreadyBooked === 0 && dogsToAdd === 1;
  return dogsAlreadyBooked + dogsToAdd <= GROUP_WALK_MAX_DOGS;
}

/** A solo-only dog can join a solo walk. Any dog can join a solo walk. */
export function dogAllowedOnWalk(dog: Pick<Dog, 'soloOnly'>, walkType: WalkType): boolean {
  return walkType === 'solo' || !dog.soloOnly;
}

/**
 * Other booked walks that already have this dog in the same date and slot.
 * `cancelled` and `late_cancel` do not count.
 */
export function conflictingWalkIds(
  dogId: string,
  date: string,
  slot: Slot,
  walks: readonly Walk[],
  bookings: readonly Booking[],
): string[] {
  const walksById = new Map(walks.map((walk) => [walk.id, walk]));
  const hits = new Set<string>();
  for (const booking of bookings) {
    if (booking.status !== 'booked' || !booking.dogIds.includes(dogId)) continue;
    const walk = walksById.get(booking.walkId);
    if (!walk) continue;
    if (walk.date === date && walk.slot === slot) hits.add(walk.id);
  }
  return [...hits];
}

/** Every dog exists and belongs to this owner. An empty list does not. */
export function dogsBelongToOwner(
  ownerId: string,
  dogIds: readonly string[],
  dogs: readonly Dog[],
): boolean {
  if (dogIds.length === 0) return false;
  return dogIds.every((id) => dogs.some((dog) => dog.id === id && dog.ownerId === ownerId));
}

export type RuleViolation =
  | 'weekend'
  | 'bad_slot'
  | 'solo_duration'
  | 'no_dogs'
  | 'duplicate_dog'
  | 'unknown_dog'
  | 'not_owners_dog'
  | 'solo_only'
  | 'already_on_walk'
  | 'solo_capacity'
  | 'group_capacity'
  | 'slot_conflict';

export interface BookingCheck {
  ownerId: string;
  dogIds: readonly string[];
  walk: Walk;
  dogs: readonly Dog[];
  walks: readonly Walk[];
  /**
   * Bookings already saved. Omit the booking being edited, or its own dogs
   * look like a conflict with themselves.
   */
  bookings: readonly Booking[];
}

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

/** Everything that blocks saving this booking. Empty means it is allowed. */
export function bookingViolations(check: BookingCheck): RuleViolation[] {
  const violations: RuleViolation[] = [];
  const { walk } = check;

  if (!isWeekday(walk.date)) violations.push('weekend');
  if (!isValidSlot(walk.slot)) violations.push('bad_slot');
  if (walk.type === 'solo' && walk.duration !== 60) violations.push('solo_duration');

  const uniqueIds = unique(check.dogIds);
  if (uniqueIds.length === 0) violations.push('no_dogs');
  if (uniqueIds.length !== check.dogIds.length) violations.push('duplicate_dog');

  const selected: Dog[] = [];
  for (const id of uniqueIds) {
    const dog = check.dogs.find((item) => item.id === id);
    if (!dog) {
      violations.push('unknown_dog');
      continue;
    }
    selected.push(dog);
    if (dog.ownerId !== check.ownerId) violations.push('not_owners_dog');
    if (!dogAllowedOnWalk(dog, walk.type)) violations.push('solo_only');
  }

  const occupied = bookedDogIds(walk.id, check.bookings);
  if (uniqueIds.some((id) => occupied.includes(id))) violations.push('already_on_walk');

  if (uniqueIds.length > 0) {
    const fits = withinCapacity(walk.type, occupied.length, uniqueIds.length);
    if (!fits) violations.push(walk.type === 'solo' ? 'solo_capacity' : 'group_capacity');
  }

  if (isValidSlot(walk.slot)) {
    for (const id of uniqueIds) {
      const hits = conflictingWalkIds(id, walk.date, walk.slot, check.walks, check.bookings);
      if (hits.some((idOfWalk) => idOfWalk !== walk.id)) violations.push('slot_conflict');
    }
  }

  return unique(violations);
}

/**
 * 0 when the booking was cancelled in time.
 * Otherwise the quoted price, or 0 when that price is negative or not finite.
 */
export function amountOwed(booking: Pick<Booking, 'status' | 'price'>): number {
  if (booking.status === 'cancelled') return 0;
  if (!Number.isFinite(booking.price) || booking.price < 0) return 0;
  return booking.price;
}

/**
 * What this owner owes for walks in a calendar month.
 * `month` is 1–12. Booked walks and late cancels count. Free cancels do not.
 * A walk on 30 November is November, even if the booking was made in October.
 */
export function monthlyAmountOwed(
  ownerId: string,
  year: number,
  month: number,
  bookings: readonly Booking[],
  walks: readonly Walk[],
): number {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Month must be 1..12, got ${month}.`);
  }
  const walksById = new Map(walks.map((walk) => [walk.id, walk]));
  let total = 0;
  for (const booking of bookings) {
    if (booking.ownerId !== ownerId) continue;
    const walk = walksById.get(booking.walkId);
    if (!walk) throw new Error(`Unknown walk ${booking.walkId} on booking ${booking.id}.`);
    const when = parseIsoDate(walk.date);
    if (when.year !== year || when.month !== month) continue;
    total += amountOwed(booking);
  }
  return total;
}

export type AssignmentViolation = 'walker_busy';

/**
 * A walker cannot be on two walks in the same slot on the same day.
 * The walk being saved is left out, so keeping the same walker is fine.
 * An empty walker id is an unassigned walk and is not a clash.
 */
export function assignmentViolations(input: {
  walkerId: string;
  walk: Pick<Walk, 'id' | 'date' | 'slot'>;
  walks: readonly Walk[];
}): AssignmentViolation[] {
  if (!input.walkerId) return [];
  const busy = input.walks.some(
    (other) =>
      other.id !== input.walk.id &&
      other.walkerId === input.walkerId &&
      other.date === input.walk.date &&
      other.slot === input.walk.slot,
  );
  return busy ? ['walker_busy'] : [];
}

/** Plain language for a refused walker assignment. */
export const ASSIGNMENT_REASON: Record<AssignmentViolation, string> = {
  walker_busy: 'This walker already has a walk in that time slot.',
};
