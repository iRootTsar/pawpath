import {
  dotJoin,
  formatKr,
  formatSlot,
  formatWalkDay,
  monthLabel,
  nextWeekdays,
  osloClock,
  osloIsoDate,
  walkLengthLabel,
} from './format';
import {
  EXTRA_DOG_DISCOUNT_NOK,
  PRICE_NOK,
  SLOTS,
  amountOwed,
  applyCancellation,
  bookedDogIds,
  bookingViolations,
  classifyCancellation,
  conflictingWalkIds,
  dogAllowedOnWalk,
  extraDogPriceNok,
  freeCancelDeadline,
  monthlyAmountOwed,
  ownerHasActiveBookingOnWalk,
  parseIsoDate,
  quoteBookingPrice,
  unitPriceNok,
  type RuleViolation,
} from './rules';
import type { Booking, CheckIn, Dog, DurationMin, PawPathData, Slot, Walk, WalkType } from './types';

export type LengthId = '30' | '60' | 'solo';

export interface BookDraft {
  dogIds: string[];
  date: string | null;
  length: LengthId | null;
  slot: Slot | null;
}

export const emptyDraft: BookDraft = { dogIds: [], date: null, length: null, slot: null };

export interface BookInput {
  ownerId: string;
  dogIds: readonly string[];
  date: string;
  length: LengthId;
  slot: Slot;
}

export type BookResult = { ok: true; data: PawPathData } | { ok: false; reasons: string[] };

export interface PriceLine {
  name: string;
  nok: number;
}

export interface LengthChoice {
  id: LengthId;
  title: string;
  priceLabel: string;
  disabled: boolean;
  reason: string | null;
}

export interface SlotChoice {
  slot: Slot;
  label: string;
  text: string;
  disabled: boolean;
  flag: 'full' | 'booked' | null;
  reasons: string[];
  /** Shown even when this slot is not the selected one. */
  timeNote: string | null;
}

export interface BookPreview {
  days: string[];
  lengths: LengthChoice[];
  slots: SlotChoice[];
  reasons: string[];
  lines: PriceLine[];
  breakdown: { lead: string; note: string } | null;
  price: number | null;
  canBook: boolean;
  buttonLabel: string;
  /** False once 20:00 Oslo on the evening before the selected day has passed. */
  showCancellationNote: boolean;
}

export type WalkTiming = 'upcoming' | 'today' | 'done';

export interface OwnerWalk {
  booking: Booking;
  walk: Walk;
  dogs: string;
  checkIn: CheckIn | null;
  timing: WalkTiming;
}

export interface MonthLine {
  id: string;
  date: string;
  slot: Slot;
  when: string;
  dogs: string;
  price: number;
  late: boolean;
  /** One clock for My walks and the month list. Late cancel still wins the tag. */
  timing: WalkTiming;
}

export interface MonthStatement {
  year: number;
  month: number;
  label: string;
  title: string;
  summary: string;
  total: number;
  walkCount: number;
  lateCount: number;
  lines: MonthLine[];
}

/** Plain language for every rule, used when a more specific name is not available. */
export const VIOLATION_FALLBACK = {
  weekend: 'Walks run on weekdays only.',
  bad_slot: 'That time slot is not offered.',
  solo_duration: 'Solo walks are 60 minutes.',
  no_dogs: 'Pick at least one dog.',
  duplicate_dog: 'That dog is listed twice.',
  unknown_dog: 'One of those dogs is not in the demo.',
  not_owners_dog: 'That dog belongs to another owner.',
  solo_only: 'That dog can only join a solo walk.',
  already_on_walk: 'That dog is already booked on this walk.',
  solo_capacity: 'Solo walks are for one dog.',
  group_capacity: 'That walk is full.',
  slot_conflict: 'That dog is already booked in that time slot.',
} as const satisfies Record<RuleViolation, string>;

const LENGTHS: { id: LengthId; title: string; nok: number }[] = [
  { id: '30', title: '30 min', nok: PRICE_NOK.group30 },
  { id: '60', title: '60 min', nok: PRICE_NOK.group60 },
  { id: 'solo', title: '60 min solo', nok: PRICE_NOK.solo60 },
];

export function lengthShape(length: LengthId): { type: WalkType; duration: DurationMin } {
  if (length === '30') return { type: 'group', duration: 30 };
  if (length === '60') return { type: 'group', duration: 60 };
  return { type: 'solo', duration: 60 };
}

function selectedDogs(data: PawPathData, dogIds: readonly string[]): Dog[] {
  return dogIds.flatMap((id) => {
    const dog = data.dogs.find((item) => item.id === id);
    return dog ? [dog] : [];
  });
}

function dogNames(data: PawPathData, dogIds: readonly string[]): string {
  return dogIds.map((id) => data.dogs.find((dog) => dog.id === id)?.name ?? 'Dog').join(', ');
}

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function sentence(names: string[], one: string, many: string, fallback: string): string {
  if (names.length === 0) return fallback;
  if (names.length === 1) return `${names[0]} ${one}.`;
  return `${joinNames(names)} ${many}.`;
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

function slotCode(slot: Slot): string {
  if (slot === '8-10') return '0810';
  if (slot === '11-13') return '1113';
  return '1517';
}

function findMatching(
  walks: readonly Walk[],
  date: string,
  slot: Slot,
  shape: { type: WalkType; duration: DurationMin },
): Walk | undefined {
  return walks.find(
    (walk) => walk.date === date && walk.slot === slot && walk.type === shape.type && walk.duration === shape.duration,
  );
}

function materialise(
  data: PawPathData,
  date: string,
  slot: Slot,
  shape: { type: WalkType; duration: DurationMin },
): { walk: Walk; isNew: boolean } {
  const found = findMatching(data.walks, date, slot, shape);
  if (found) return { walk: found, isNew: false };
  return {
    isNew: true,
    walk: {
      id: `walk_${date.replaceAll('-', '')}_${slotCode(slot)}_${shape.type}_${shape.duration}`,
      date,
      slot,
      duration: shape.duration,
      type: shape.type,
      walkerId: '',
      walkerName: '',
    },
  };
}

function explainViolations(
  codes: readonly RuleViolation[],
  data: PawPathData,
  dogIds: readonly string[],
  walk: Walk,
): string[] {
  const selected = selectedDogs(data, dogIds);
  return codes.map((code) => {
    if (code === 'solo_only') {
      const names = selected.filter((dog) => !dogAllowedOnWalk(dog, walk.type)).map((dog) => dog.name);
      return sentence(names, 'can only join a solo walk', 'can only join a solo walk', VIOLATION_FALLBACK.solo_only);
    }
    if (code === 'already_on_walk') {
      const occupied = new Set(bookedDogIds(walk.id, data.bookings));
      const names = selected.filter((dog) => occupied.has(dog.id)).map((dog) => dog.name);
      return sentence(
        names,
        'is already booked on this walk',
        'are already booked on this walk',
        VIOLATION_FALLBACK.already_on_walk,
      );
    }
    if (code === 'slot_conflict') {
      const names = selected
        .filter((dog) =>
          conflictingWalkIds(dog.id, walk.date, walk.slot, data.walks, data.bookings).some((id) => id !== walk.id),
        )
        .map((dog) => dog.name);
      return sentence(
        names,
        'is already booked in that time slot',
        'are already booked in that time slot',
        VIOLATION_FALLBACK.slot_conflict,
      );
    }
    if (code === 'solo_capacity') {
      return selected.length > 1 ? 'Solo walks are for one dog.' : 'That solo walk already has a dog.';
    }
    return VIOLATION_FALLBACK[code];
  });
}

function lengthReason(data: PawPathData, dogIds: readonly string[], length: LengthId): string | null {
  if (length === 'solo' && dogIds.length > 1) return 'Solo walks are for one dog.';
  const shape = lengthShape(length);
  const blocked = selectedDogs(data, dogIds)
    .filter((dog) => !dogAllowedOnWalk(dog, shape.type))
    .map((dog) => dog.name);
  if (blocked.length === 0) return null;
  return sentence(blocked, 'can only join a solo walk', 'can only join a solo walk', VIOLATION_FALLBACK.solo_only);
}

function assessSlot(data: PawPathData, ownerId: string, dogIds: readonly string[], date: string, length: LengthId, slot: Slot): SlotChoice {
  const shape = lengthShape(length);
  const { walk, isNew } = materialise(data, date, slot, shape);
  const walks = isNew ? [...data.walks, walk] : data.walks;
  const violations = bookingViolations({
    ownerId,
    dogIds,
    walk,
    dogs: data.dogs,
    walks,
    bookings: data.bookings,
  });
  const occupied = bookedDogIds(walk.id, data.bookings).length;
  const full = violations.includes('group_capacity') || (violations.includes('solo_capacity') && occupied > 0);
  const taken = violations.includes('already_on_walk') || violations.includes('slot_conflict');
  const flag = full ? 'full' : taken ? 'booked' : null;
  const label = formatSlot(slot);
  return {
    slot,
    label,
    text: flag ? dotJoin(label, flag) : label,
    disabled: violations.length > 0,
    flag,
    reasons: explainViolations(violations, data, dogIds, walk),
    timeNote: null,
  };
}

const SLOT_HOURS: Record<Slot, { start: number; end: number }> = {
  '8-10': { start: 8, end: 10 },
  '11-13': { start: 11, end: 13 },
  '15-17': { start: 15, end: 17 },
};

/**
 * Upcoming, still today, or finished.
 * Today stays 'today' until the slot has ended or the walker has checked out.
 */
export function walkTiming(
  walk: { date: string; slot: Slot },
  now: Date,
  checkIn?: { endedAt: string | null } | null,
): WalkTiming {
  const today = osloIsoDate(now);
  if (walk.date > today) return 'upcoming';
  if (walk.date < today) return 'done';
  if (checkIn?.endedAt) return 'done';
  if (slotPhase(walk.slot, walk.date, now) === 'ended') return 'done';
  return 'today';
}

/** Where `now` falls inside this slot on `day`. Other days are still open. */
export function slotPhase(slot: Slot, day: string, now: Date): 'open' | 'started' | 'ended' {
  if (day !== osloIsoDate(now)) return 'open';
  const { hour, minute } = osloClock(now);
  const mins = hour * 60 + minute;
  const window = SLOT_HOURS[slot];
  if (mins >= window.end * 60) return 'ended';
  if (mins >= window.start * 60) return 'started';
  return 'open';
}

interface Quote {
  price: number;
  lines: PriceLine[];
  breakdown: { lead: string; note: string } | null;
}

function quoteDraft(data: PawPathData, ownerId: string, draft: BookDraft, lengthBlocked: boolean): Quote | null {
  if (!draft.length || draft.dogIds.length === 0 || lengthBlocked) return null;
  const shape = lengthShape(draft.length);
  const dogs = selectedDogs(data, draft.dogIds);
  if (dogs.length !== draft.dogIds.length) return null;
  if (dogs.some((dog) => !dogAllowedOnWalk(dog, shape.type))) return null;

  let already = false;
  if (draft.date && draft.slot) {
    const { walk, isNew } = materialise(data, draft.date, draft.slot, shape);
    const walks = isNew ? [...data.walks, walk] : data.walks;
    const violations = bookingViolations({
      ownerId,
      dogIds: draft.dogIds,
      walk,
      dogs: data.dogs,
      walks,
      bookings: data.bookings,
    });
    if (violations.length > 0) return null;
    already = ownerHasActiveBookingOnWalk(ownerId, walk.id, data.bookings);
  }

  let price: number;
  try {
    price = quoteBookingPrice(shape, dogs.length, already);
  } catch {
    return null;
  }
  const lines = dogs.map((dog, index) => ({
    name: dog.name,
    nok: already || index > 0 ? extraDogPriceNok(shape) : unitPriceNok(shape),
  }));
  const summed = lines.reduce((sum, line) => sum + line.nok, 0);
  if (summed !== price) throw new Error(`Price lines add up to ${summed}, quote is ${price}.`);
  return {
    price,
    lines,
    breakdown:
      lines.length >= 2
        ? {
            lead: lines.map((line) => `${line.name} ${line.nok}`).join(' + '),
            note: `${EXTRA_DOG_DISCOUNT_NOK} kr off extra dog`,
          }
        : null,
  };
}

function buttonLabel(dogCount: number, price: number | null): string {
  if (price === null || dogCount < 1) return 'Book a walk';
  if (dogCount === 1) return `Book for ${formatKr(price)}`;
  return `Book ${dogCount} dogs ${'\u00b7'} ${formatKr(price)}`;
}

export function previewBooking(data: PawPathData, ownerId: string, draft: BookDraft, now: Date): BookPreview {
  const days = nextWeekdays(now);
  const lengths: LengthChoice[] = LENGTHS.map((item) => {
    const reason = lengthReason(data, draft.dogIds, item.id);
    return {
      id: item.id,
      title: item.title,
      priceLabel: `${item.nok} kr`,
      disabled: reason !== null,
      reason,
    };
  });
  const selectedLength = draft.length ? lengths.find((item) => item.id === draft.length) : undefined;
  const lengthReady = Boolean(draft.date && draft.length && selectedLength && !selectedLength.disabled);
  const dogsReady = draft.dogIds.length > 0;
  const slots = SLOTS.flatMap((slot) => {
    if (draft.date && slotPhase(slot, draft.date, now) === 'ended') return [];
    const label = formatSlot(slot);
    const started = Boolean(draft.date && slotPhase(slot, draft.date, now) === 'started');
    const timeNote = started ? `${label} has already started.` : null;
    const assessed =
      lengthReady && dogsReady
        ? assessSlot(data, ownerId, draft.dogIds, draft.date as string, draft.length as LengthId, slot)
        : ({
            slot,
            label,
            text: label,
            disabled: false,
            flag: null,
            reasons: [],
            timeNote: null,
          } satisfies SlotChoice);
    return [
      {
        ...assessed,
        text: started ? dotJoin(label, 'started') : assessed.text,
        disabled: assessed.disabled || started,
        timeNote,
        reasons: started ? unique([timeNote as string, ...assessed.reasons]) : assessed.reasons,
      },
    ];
  });
  const quote = quoteDraft(data, ownerId, draft, Boolean(selectedLength?.disabled));
  const chosen = draft.slot ? slots.find((slot) => slot.slot === draft.slot) : undefined;
  const canBook = Boolean(lengthReady && dogsReady && quote && chosen && !chosen.disabled);
  const reasons = unique([
    ...lengths.flatMap((item) => (item.id === 'solo' || !item.reason ? [] : [item.reason])),
    ...(chosen ? chosen.reasons.filter((reason) => reason !== 'Solo walks are for one dog.') : []),
  ]);
  if (draft.date && draft.length && draft.slot && draft.dogIds.length === 0) {
    reasons.unshift(VIOLATION_FALLBACK.no_dogs);
  }
  const showCancellationNote = !draft.date || now.getTime() < freeCancelDeadline(draft.date).getTime();
  return {
    days,
    lengths,
    slots,
    reasons,
    lines: quote?.lines ?? [],
    breakdown: quote?.breakdown ?? null,
    price: quote?.price ?? null,
    canBook,
    buttonLabel: buttonLabel(draft.dogIds.length, quote?.price ?? null),
    showCancellationNote,
  };
}

export function bookWalk(data: PawPathData, input: BookInput): BookResult {
  const shape = lengthShape(input.length);
  const { walk, isNew } = materialise(data, input.date, input.slot, shape);
  const walks = isNew ? [...data.walks, walk] : data.walks;
  const violations = bookingViolations({
    ownerId: input.ownerId,
    dogIds: input.dogIds,
    walk,
    dogs: data.dogs,
    walks,
    bookings: data.bookings,
  });
  if (violations.length > 0) {
    return { ok: false, reasons: explainViolations(violations, data, input.dogIds, walk) };
  }
  const already = ownerHasActiveBookingOnWalk(input.ownerId, walk.id, data.bookings);
  const price = quoteBookingPrice(walk, input.dogIds.length, already);
  const booking: Booking = {
    id: `book_${crypto.randomUUID()}`,
    ownerId: input.ownerId,
    dogIds: [...input.dogIds],
    walkId: walk.id,
    status: 'booked',
    price,
  };
  return {
    ok: true,
    data: {
      ...data,
      walks,
      bookings: [...data.bookings, booking],
    },
  };
}

export function cancellationTerms(
  data: PawPathData,
  bookingId: string,
  now: Date,
): { kind: 'free' | 'late'; price: number; when: string; dogs: string } {
  const booking = data.bookings.find((item) => item.id === bookingId);
  if (!booking) throw new Error(`Unknown booking ${bookingId}.`);
  const walk = data.walks.find((item) => item.id === booking.walkId);
  if (!walk) throw new Error(`Unknown walk ${booking.walkId}.`);
  const status = classifyCancellation(walk.date, now);
  return {
    kind: status === 'cancelled' ? 'free' : 'late',
    price: booking.price,
    when: dotJoin(formatWalkDay(walk.date), formatSlot(walk.slot)),
    dogs: dogNames(data, booking.dogIds),
  };
}

export function cancelWalk(data: PawPathData, bookingId: string, now: Date): PawPathData {
  const booking = data.bookings.find((item) => item.id === bookingId);
  if (!booking || booking.status !== 'booked') throw new Error('Only a booked walk can be cancelled.');
  const walk = data.walks.find((item) => item.id === booking.walkId);
  if (!walk) throw new Error(`Unknown walk ${booking.walkId}.`);
  const next = applyCancellation(booking, walk.date, now);
  return {
    ...data,
    bookings: data.bookings.map((item) => (item.id === bookingId ? next : item)),
  };
}

export function ownerWalks(data: PawPathData, ownerId: string, now: Date): { upcoming: OwnerWalk[]; past: OwnerWalk[] } {
  const upcoming: OwnerWalk[] = [];
  const past: OwnerWalk[] = [];
  for (const booking of data.bookings) {
    if (booking.ownerId !== ownerId || booking.status !== 'booked') continue;
    const walk = data.walks.find((item) => item.id === booking.walkId);
    if (!walk) continue;
    const checkIn = data.checkIns.find((item) => item.walkId === walk.id) ?? null;
    const timing = walkTiming(walk, now, checkIn);
    const item: OwnerWalk = {
      booking,
      walk,
      dogs: dogNames(data, booking.dogIds),
      checkIn,
      timing,
    };
    if (timing === 'done') past.push(item);
    else upcoming.push(item);
  }
  const byStart = (a: OwnerWalk, b: OwnerWalk) =>
    a.walk.date.localeCompare(b.walk.date) || SLOTS.indexOf(a.walk.slot) - SLOTS.indexOf(b.walk.slot);
  upcoming.sort(byStart);
  past.sort((a, b) => b.walk.date.localeCompare(a.walk.date) || SLOTS.indexOf(a.walk.slot) - SLOTS.indexOf(b.walk.slot));
  return { upcoming, past };
}

export function monthStatement(
  data: PawPathData,
  ownerId: string,
  year: number,
  month: number,
  today: string,
  now?: Date,
): MonthStatement {
  const total = monthlyAmountOwed(ownerId, year, month, data.bookings, data.walks);
  const lines: MonthLine[] = [];
  for (const booking of data.bookings) {
    if (booking.ownerId !== ownerId || booking.status === 'cancelled') continue;
    const walk = data.walks.find((item) => item.id === booking.walkId);
    if (!walk) continue;
    const when = parseIsoDate(walk.date);
    if (when.year !== year || when.month !== month) continue;
    const late = booking.status === 'late_cancel';
    const checkIn = data.checkIns.find((item) => item.walkId === walk.id) ?? null;
    const timing = now ? walkTiming(walk, now, checkIn) : walk.date > today ? 'upcoming' : walk.date < today ? 'done' : 'today';
    lines.push({
      id: booking.id,
      date: walk.date,
      slot: walk.slot,
      when: dotJoin(formatWalkDay(walk.date), formatSlot(walk.slot)),
      dogs: dogNames(data, booking.dogIds),
      price: amountOwed(booking),
      late,
      timing,
    });
  }
  lines.sort((a, b) => a.date.localeCompare(b.date) || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
  const walkCount = lines.filter((line) => !line.late).length;
  const lateCount = lines.filter((line) => line.late).length;
  const label = monthLabel(year, month);
  const walks = `${walkCount} ${walkCount === 1 ? 'walk' : 'walks'}`;
  const counts =
    lateCount > 0 ? `${walks} + ${lateCount} late ${lateCount === 1 ? 'cancel' : 'cancels'}` : walks;
  const parts = [label, counts, formatKr(total)];
  return {
    year,
    month,
    label,
    title: label,
    summary: parts.join(' \u00b7 '),
    total,
    walkCount,
    lateCount,
    lines,
  };
}

export function describeLength(walk: Walk): string {
  return walkLengthLabel(walk);
}
