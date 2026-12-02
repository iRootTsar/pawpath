import { nextWeekdays, osloIsoDate, previousWeekdays, weekDates } from './format';
import {
  GROUP_WALK_MAX_DOGS,
  assignmentViolations,
  bookingViolations,
  isValidWalkWhen,
  isWeekday,
  ownerHasActiveBookingOnWalk,
  parseIsoDate,
  quoteBookingPrice,
} from './rules';
import type { SeenState, SeenWalk } from './seen';
import type {
  Admin,
  Booking,
  BookingStatus,
  CheckIn,
  Dog,
  DurationMin,
  Owner,
  PawPathData,
  Slot,
  Walk,
  WalkType,
  Walker,
} from './types';

/**
 * Demo data is built from a clock, in Europe/Oslo.
 * The ten weekdays before today are finished walks. The next five weekdays,
 * the same ones the day picker offers, are still to come.
 * A finished walk stays `booked` so it is still owed, and its check-in has an end time.
 * When today is a weekday, Jonas has the morning, midday, and afternoon walks
 * (newly assigned, in progress, and done) and Kari has a second morning walk.
 * Freya and Storm are the two solo-only dogs.
 */

export const SEED_VERSION = 5;

export const admin: Admin = {
  id: 'admin_ingrid',
  name: 'Ingrid Haugen',
  phone: '+47 900 00 001',
  email: 'ingrid.haugen@example.com',
};

export const walkers: Walker[] = [
  { id: 'walker_jonas', name: 'Jonas Berg', phone: '+47 900 00 201' },
  { id: 'walker_kari', name: 'Kari Nilsen', phone: '+47 900 00 202' },
  { id: 'walker_magnus', name: 'Magnus Olsen', phone: '+47 900 00 203' },
  { id: 'walker_silje', name: 'Silje Andersen', phone: '+47 900 00 204' },
  { id: 'walker_henrik', name: 'Henrik Dahl', phone: '+47 900 00 205' },
  { id: 'walker_nora', name: 'Nora Solberg', phone: '+47 900 00 206' },
];

export const owners: Owner[] = [
  { id: 'owner_astrid', name: 'Astrid Bakke', phone: '+47 900 00 101', email: 'astrid.bakke@example.com', area: 'Grünerløkka' },
  { id: 'owner_erik', name: 'Erik Johansen', phone: '+47 900 00 102', email: 'erik.johansen@example.com', area: 'Majorstuen' },
  { id: 'owner_marte', name: 'Marte Solheim', phone: '+47 900 00 103', email: 'marte.solheim@example.com', area: 'Frogner' },
  { id: 'owner_lars', name: 'Lars Pedersen', phone: '+47 900 00 104', email: 'lars.pedersen@example.com', area: 'Tøyen' },
  { id: 'owner_liv', name: 'Liv Kristiansen', phone: '+47 900 00 105', email: 'liv.kristiansen@example.com', area: 'Sagene' },
  { id: 'owner_thomas', name: 'Thomas Bergstrøm', phone: '+47 900 00 106', email: 'thomas.bergstrom@example.com', area: 'St. Hanshaugen' },
  { id: 'owner_hanna', name: 'Hanna Vik', phone: '+47 900 00 107', email: 'hanna.vik@example.com', area: 'Grønland' },
  { id: 'owner_ole', name: 'Ole Martin Hauge', phone: '+47 900 00 108', email: 'ole.martin.hauge@example.com', area: 'Bislett' },
];

export const dogs: Dog[] = [
  {
    id: 'dog_luna',
    ownerId: 'owner_astrid',
    name: 'Luna',
    breed: 'Golden retriever',
    soloOnly: false,
    note: 'Stays close. A calm voice works best.',
  },
  { id: 'dog_tassen', ownerId: 'owner_astrid', name: 'Tassen', breed: 'Mixed', soloOnly: false },
  { id: 'dog_balder', ownerId: 'owner_erik', name: 'Balder', breed: 'Labrador', soloOnly: false },
  { id: 'dog_pelle', ownerId: 'owner_erik', name: 'Pelle', breed: 'Dachshund', soloOnly: false },
  {
    id: 'dog_freya',
    ownerId: 'owner_marte',
    name: 'Freya',
    breed: 'Border collie',
    soloOnly: true,
    note: 'Pulls toward other dogs. Solo walks only.',
  },
  { id: 'dog_saga', ownerId: 'owner_marte', name: 'Saga', breed: 'Shetland sheepdog', soloOnly: false },
  { id: 'dog_odin', ownerId: 'owner_lars', name: 'Odin', breed: 'Siberian husky', soloOnly: false },
  {
    id: 'dog_nusse',
    ownerId: 'owner_liv',
    name: 'Nusse',
    breed: 'Cocker spaniel',
    soloOnly: false,
    note: 'Slow on stairs. Happy to sniff.',
  },
  { id: 'dog_bjorn', ownerId: 'owner_liv', name: 'Bjørn', breed: 'Newfoundland', soloOnly: false },
  { id: 'dog_tiril', ownerId: 'owner_thomas', name: 'Tiril', breed: 'Poodle', soloOnly: false },
  {
    id: 'dog_storm',
    ownerId: 'owner_hanna',
    name: 'Storm',
    breed: 'German shepherd',
    soloOnly: true,
    note: 'Overwhelmed in a group. Solo walks only.',
  },
  {
    id: 'dog_maja',
    ownerId: 'owner_ole',
    name: 'Maja',
    breed: 'Beagle',
    soloOnly: false,
    note: 'Loves puddles. Dry her paws after.',
  },
];


const slotCode: Record<Slot, string> = {
  '8-10': '0810',
  '11-13': '1113',
  '15-17': '1517',
};

interface Seat {
  ownerId: string;
  dogIds: string[];
  status?: BookingStatus;
}

interface DayPlan {
  slot: Slot;
  duration: DurationMin;
  type: WalkType;
  seats: Seat[];
  unassigned?: boolean;
}

/** Rotating past days. Each dog is in at most one slot that day. */
const PAST_TEMPLATES: DayPlan[][] = [
  [
    {
      slot: '8-10',
      duration: 60,
      type: 'group',
      seats: [
        { ownerId: 'owner_astrid', dogIds: ['dog_luna', 'dog_tassen'] },
        { ownerId: 'owner_erik', dogIds: ['dog_balder'] },
        { ownerId: 'owner_lars', dogIds: ['dog_odin'] },
      ],
    },
    {
      slot: '11-13',
      duration: 60,
      type: 'solo',
      seats: [{ ownerId: 'owner_marte', dogIds: ['dog_freya'] }],
    },
    {
      slot: '15-17',
      duration: 30,
      type: 'group',
      seats: [
        { ownerId: 'owner_liv', dogIds: ['dog_nusse', 'dog_bjorn'] },
        { ownerId: 'owner_ole', dogIds: ['dog_maja'] },
      ],
    },
  ],
  [
    {
      slot: '8-10',
      duration: 60,
      type: 'group',
      seats: [
        { ownerId: 'owner_erik', dogIds: ['dog_balder', 'dog_pelle'] },
        { ownerId: 'owner_ole', dogIds: ['dog_maja'] },
      ],
    },
    {
      slot: '11-13',
      duration: 60,
      type: 'solo',
      seats: [{ ownerId: 'owner_hanna', dogIds: ['dog_storm'] }],
    },
    {
      slot: '15-17',
      duration: 30,
      type: 'group',
      seats: [
        { ownerId: 'owner_astrid', dogIds: ['dog_luna'] },
        { ownerId: 'owner_marte', dogIds: ['dog_saga'] },
        { ownerId: 'owner_thomas', dogIds: ['dog_tiril'] },
      ],
    },
  ],
  [
    {
      slot: '8-10',
      duration: 30,
      type: 'group',
      seats: [
        { ownerId: 'owner_liv', dogIds: ['dog_nusse'] },
        { ownerId: 'owner_lars', dogIds: ['dog_odin'] },
        { ownerId: 'owner_thomas', dogIds: ['dog_tiril'] },
      ],
    },
    {
      slot: '11-13',
      duration: 60,
      type: 'group',
      seats: [
        { ownerId: 'owner_astrid', dogIds: ['dog_tassen'] },
        { ownerId: 'owner_erik', dogIds: ['dog_pelle'] },
      ],
    },
    {
      slot: '15-17',
      duration: 60,
      type: 'solo',
      seats: [{ ownerId: 'owner_marte', dogIds: ['dog_freya'] }],
    },
  ],
];

/** Next five weekdays. Day 3 leaves 08–10 open so a new 60-minute booking can be created. */
const UPCOMING: DayPlan[][] = [
  [
    {
      slot: '8-10',
      duration: 60,
      type: 'group',
      seats: [
        { ownerId: 'owner_astrid', dogIds: ['dog_luna', 'dog_tassen'] },
        { ownerId: 'owner_erik', dogIds: ['dog_balder'] },
      ],
    },
    {
      slot: '11-13',
      duration: 60,
      type: 'solo',
      seats: [{ ownerId: 'owner_marte', dogIds: ['dog_freya'] }],
    },
    {
      slot: '15-17',
      duration: 30,
      type: 'group',
      seats: [
        { ownerId: 'owner_liv', dogIds: ['dog_nusse'] },
        { ownerId: 'owner_ole', dogIds: ['dog_maja'] },
      ],
    },
  ],
  [
    {
      slot: '8-10',
      duration: 60,
      type: 'group',
      seats: [
        { ownerId: 'owner_erik', dogIds: ['dog_balder'] },
        { ownerId: 'owner_lars', dogIds: ['dog_odin'] },
        { ownerId: 'owner_thomas', dogIds: ['dog_tiril'] },
        { ownerId: 'owner_ole', dogIds: ['dog_maja'] },
      ],
    },
    {
      slot: '11-13',
      duration: 60,
      type: 'solo',
      seats: [{ ownerId: 'owner_hanna', dogIds: ['dog_storm'] }],
    },
    {
      slot: '15-17',
      duration: 30,
      type: 'group',
      seats: [{ ownerId: 'owner_marte', dogIds: ['dog_saga'] }],
    },
  ],
  [
    {
      slot: '8-10',
      duration: 30,
      type: 'group',
      seats: [{ ownerId: 'owner_liv', dogIds: ['dog_bjorn'] }],
    },
    {
      slot: '11-13',
      duration: 60,
      type: 'group',
      unassigned: true,
      seats: [
        { ownerId: 'owner_marte', dogIds: ['dog_saga'] },
        { ownerId: 'owner_lars', dogIds: ['dog_odin'] },
      ],
    },
    {
      slot: '15-17',
      duration: 60,
      type: 'solo',
      seats: [{ ownerId: 'owner_hanna', dogIds: ['dog_storm'] }],
    },
    {
      slot: '11-13',
      duration: 60,
      type: 'solo',
      seats: [{ ownerId: 'owner_astrid', dogIds: ['dog_luna'] }],
    },
  ],
  [
    {
      slot: '11-13',
      duration: 30,
      type: 'group',
      seats: [{ ownerId: 'owner_marte', dogIds: ['dog_saga'] }],
    },
    {
      slot: '15-17',
      duration: 60,
      type: 'solo',
      seats: [{ ownerId: 'owner_marte', dogIds: ['dog_freya'] }],
    },
  ],
  [
    {
      slot: '8-10',
      duration: 60,
      type: 'group',
      seats: [
        { ownerId: 'owner_astrid', dogIds: ['dog_luna'] },
        { ownerId: 'owner_erik', dogIds: ['dog_pelle'] },
      ],
    },
    {
      slot: '11-13',
      duration: 30,
      type: 'group',
      seats: [
        { ownerId: 'owner_ole', dogIds: ['dog_maja'] },
        { ownerId: 'owner_lars', dogIds: ['dog_odin'] },
      ],
    },
    {
      slot: '15-17',
      duration: 60,
      type: 'solo',
      seats: [{ ownerId: 'owner_hanna', dogIds: ['dog_storm'] }],
    },
  ],
];

function osloInstant(isoDate: string, hour: number, minute: number): string {
  const { year, month, day } = parseIsoDate(isoDate);
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offsetAt = (utc: number) => {
    const instant = new Date(utc);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Oslo',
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
    let wallHour = Number(value.hour);
    if (wallHour === 24) wallHour = 0;
    const wallAsUtc = Date.UTC(
      Number(value.year),
      Number(value.month) - 1,
      Number(value.day),
      wallHour,
      Number(value.minute),
      Number(value.second),
    );
    return wallAsUtc - (instant.getTime() - instant.getMilliseconds());
  };
  const offset = offsetAt(guess);
  let utc = guess - offset;
  const again = offsetAt(utc);
  if (again !== offset) utc = guess - again;
  return new Date(utc).toISOString();
}

function assignedWalker(dayIndex: number, slotIndex: number): Walker {
  return walkers[(dayIndex + slotIndex * 2) % walkers.length];
}

function plansForPast(index: number): DayPlan[] {
  const plans = structuredClone(PAST_TEMPLATES[index % PAST_TEMPLATES.length]);
  if (index === 8) {
    for (const plan of plans) {
      for (const seat of plan.seats) {
        if (seat.ownerId === 'owner_thomas') seat.status = 'cancelled';
      }
    }
  }
  if (index === 9) {
    for (const plan of plans) {
      for (const seat of plan.seats) {
        if (seat.ownerId === 'owner_liv') seat.status = 'late_cancel';
      }
    }
    const afternoon = plans.find((plan) => plan.slot === '15-17');
    afternoon?.seats.push({ ownerId: 'owner_astrid', dogIds: ['dog_tassen'], status: 'late_cancel' });
  }
  return plans;
}

function addPlans(
  date: string,
  dayIndex: number,
  plans: DayPlan[],
  walks: Walk[],
  bookings: Booking[],
  past: boolean,
) {
  plans.forEach((plan, slotIndex) => {
    const walker = plan.unassigned ? null : assignedWalker(past ? dayIndex : dayIndex + 3, slotIndex);
    const walk: Walk = {
      id: `walk_${date.replaceAll('-', '')}_${slotCode[plan.slot]}_${plan.type}${plan.duration}`,
      date,
      slot: plan.slot,
      duration: plan.duration,
      type: plan.type,
      walkerId: walker?.id ?? '',
      walkerName: walker?.name ?? '',
    };
    walks.push(walk);
    for (const seat of plan.seats) {
      bookings.push({
        id: `book_${date}_${slotCode[plan.slot]}_${seat.ownerId}`,
        ownerId: seat.ownerId,
        dogIds: [...seat.dogIds],
        walkId: walk.id,
        status: seat.status ?? 'booked',
        price: quoteBookingPrice(walk, seat.dogIds.length, ownerHasActiveBookingOnWalk(seat.ownerId, walk.id, bookings)),
      });
    }
  });
}

function checkTimes(date: string, slot: Slot, duration: DurationMin): { startedAt: string; endedAt: string } {
  const [hour, minute] = slot === '8-10' ? [8, 6] : slot === '11-13' ? [11, 4] : [15, 5];
  const end = hour * 60 + minute + (duration === 60 ? 62 : 34);
  return {
    startedAt: osloInstant(date, hour, minute),
    endedAt: osloInstant(date, Math.floor(end / 60), end % 60),
  };
}

function placeholderPhoto(caption: string, sunX: number): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="96" viewBox="0 0 160 96">` +
    `<rect width="160" height="96" fill="#1E5C33"/>` +
    `<circle cx="${sunX}" cy="26" r="12" fill="#FFC51C"/>` +
    `<path d="M0 72 L36 48 L68 64 L108 40 L160 70 L160 96 L0 96 Z" fill="#164626"/>` +
    `<text x="10" y="90" fill="#ffffff" font-size="12" font-family="Nunito,sans-serif">${caption}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * On a weekday, give Jonas three walks today and Kari a second morning walk,
 * so the walker screen has a changed walk, one in progress, and one done.
 */
function stageToday(now: Date, walks: Walk[], bookings: Booking[], checkIns: CheckIn[]) {
  const today = osloIsoDate(now);
  if (!isWeekday(today)) return;
  const todays = walks.filter((walk) => walk.date === today);
  if (todays.length === 0) return;
  const jonas = walkers.find((walker) => walker.id === 'walker_jonas');
  const kari = walkers.find((walker) => walker.id === 'walker_kari');
  if (!jonas || !kari) return;
  for (const walk of todays) {
    walk.walkerId = jonas.id;
    walk.walkerName = jonas.name;
  }

  const midday = todays.find((walk) => walk.slot === '11-13');
  const afternoon = todays.find((walk) => walk.slot === '15-17');
  if (!midday || !afternoon) return;

  const extra: Walk = {
    id: `walk_${today.replaceAll('-', '')}_0810_group30_kari`,
    date: today,
    slot: '8-10',
    duration: 30,
    type: 'group',
    walkerId: kari.id,
    walkerName: kari.name,
  };
  walks.push(extra);
  for (const seat of [
    { ownerId: 'owner_marte', dogIds: ['dog_saga'] },
    { ownerId: 'owner_lars', dogIds: ['dog_odin'] },
  ]) {
    bookings.push({
      id: `book_${today}_0810_kari_${seat.ownerId}`,
      ownerId: seat.ownerId,
      dogIds: [...seat.dogIds],
      walkId: extra.id,
      status: 'booked',
      price: quoteBookingPrice(extra, seat.dogIds.length, false),
    });
  }

  bookings.push({
    id: `book_${today}_1517_tassen_cancelled`,
    ownerId: 'owner_astrid',
    dogIds: ['dog_tassen'],
    walkId: afternoon.id,
    status: 'cancelled',
    price: quoteBookingPrice(afternoon, 1, false),
  });

  checkIns.push({
    id: `check_${today}_1113_live`,
    walkId: midday.id,
    startedAt: osloInstant(today, 11, 2),
    endedAt: null,
    photo: null,
    note: '',
  });
  checkIns.push({
    id: `check_${today}_1517_done`,
    walkId: afternoon.id,
    startedAt: osloInstant(today, 15, 5),
    endedAt: osloInstant(today, 15, 36),
    photo: placeholderPhoto('Park', 110),
    note: 'Nusse found a puddle. Maja stayed close.',
  });
}

/** People, walks, and bookings for the fortnight before `now` and the next five weekdays. */
export function buildDemoData(now: Date = new Date()): PawPathData {
  const past = previousWeekdays(now, 10);
  const upcoming = nextWeekdays(now, 5);
  const walks: Walk[] = [];
  const bookings: Booking[] = [];
  const checkIns: CheckIn[] = [];

  past.forEach((date, index) => addPlans(date, index, plansForPast(index), walks, bookings, true));
  upcoming.forEach((date, index) => addPlans(date, index, UPCOMING[index], walks, bookings, false));

  for (const walk of walks) {
    if (!past.includes(walk.date)) continue;
    if (!bookings.some((booking) => booking.walkId === walk.id && booking.status === 'booked')) continue;
    const times = checkTimes(walk.date, walk.slot, walk.duration);
    checkIns.push({
      id: `check_${walk.date}_${slotCode[walk.slot]}`,
      walkId: walk.id,
      startedAt: times.startedAt,
      endedAt: times.endedAt,
      photo: null,
      note: 'A calm loop and plenty of sniffs.',
    });
  }

  const illustrated = walks
    .filter(
      (walk) =>
        past.includes(walk.date) &&
        bookings.some((booking) => booking.walkId === walk.id && booking.status === 'booked' && booking.dogIds.includes('dog_luna')),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || a.slot.localeCompare(b.slot));
  const captions = [
    { caption: 'Park', sun: 124, note: 'Luna and Tassen kept a steady pace. Balder found every puddle.' },
    { caption: 'Loop', sun: 28, note: 'Luna had a quiet loop and plenty of sniffs.' },
  ];
  illustrated.slice(0, 2).forEach((walk, index) => {
    const checkIn = checkIns.find((item) => item.walkId === walk.id);
    const caption = captions[index];
    if (!checkIn || !caption) return;
    checkIn.photo = placeholderPhoto(caption.caption, caption.sun);
    checkIn.note = caption.note;
  });

  stageToday(now, walks, bookings, checkIns);

  return { admin, owners, dogs, walkers, walks, bookings, checkIns };
}

function unseenMorning(walk: Walk, today: string): boolean {
  return (
    walk.date === today &&
    walk.slot === '8-10' &&
    walk.type === 'group' &&
    walk.duration === 60 &&
    walk.walkerId === 'walker_jonas'
  );
}

function seenSnapshot(data: PawPathData, walk: Walk, today: string): SeenWalk {
  const pretend =
    walk.date === today && walk.slot === '15-17' && walk.walkerId === 'walker_jonas';
  return {
    date: walk.date,
    slot: walk.slot,
    walkerId: walk.walkerId,
    bookings: data.bookings
      .filter((booking) => booking.walkId === walk.id)
      .map((booking) => ({
        dogIds: [...booking.dogIds],
        status:
          pretend && booking.dogIds.includes('dog_tassen') && booking.status === 'cancelled'
            ? 'booked'
            : booking.status,
      })),
  };
}

/**
 * What each walker has already opened.
 * Jonas's morning walk is left unseen, and his afternoon walk still lists Tassen as booked.
 */
export function buildInitialSeen(data: PawPathData, today: string): SeenState {
  const byWalker: SeenState['byWalker'] = {};
  for (const walk of data.walks) {
    if (!walk.walkerId || unseenMorning(walk, today)) continue;
    const record = byWalker[walk.walkerId] ?? {};
    record[walk.id] = seenSnapshot(data, walk, today);
    byWalker[walk.walkerId] = record;
  }
  return { seedVersion: SEED_VERSION, byWalker };
}

export const demoData: PawPathData = buildDemoData();

/** Human-readable problems. An empty list means this clock's demo obeys the rules. */
export function auditDemoData(data: PawPathData, now: Date): string[] {
  const problems: string[] = [];
  const today = osloIsoDate(now);
  const past = previousWeekdays(now, 10);
  const upcoming = nextWeekdays(now, 5);
  const allowed = new Set([...past, ...upcoming]);

  if (data.admin.name !== 'Ingrid Haugen') problems.push(`Admin is ${data.admin.name}, expected Ingrid Haugen.`);
  if (data.walkers.length !== 6) problems.push(`Expected 6 walkers, found ${data.walkers.length}.`);
  if (data.owners.length !== 8) problems.push(`Expected 8 owners, found ${data.owners.length}.`);
  if (data.dogs.length !== 12) problems.push(`Expected 12 dogs, found ${data.dogs.length}.`);

  const soloOnly = data.dogs.filter((dog) => dog.soloOnly);
  if (soloOnly.length !== 2) problems.push(`Expected 2 solo-only dogs, found ${soloOnly.length}.`);
  if (soloOnly.map((dog) => dog.name).sort().join(',') !== 'Freya,Storm') {
    problems.push(`Solo-only dogs are ${soloOnly.map((dog) => dog.name).join(', ')}.`);
  }

  const ownerIds = new Set(data.owners.map((owner) => owner.id));
  for (const dog of data.dogs) {
    if (!ownerIds.has(dog.ownerId)) problems.push(`${dog.name} has no owner.`);
  }

  for (const walk of data.walks) {
    if (!allowed.has(walk.date)) problems.push(`${walk.id} is outside the demo fortnight.`);
    if (!isValidWalkWhen(walk.date, walk.slot)) problems.push(`${walk.id} is not a weekday slot.`);
    if (walk.type === 'solo' && walk.duration !== 60) problems.push(`${walk.id} solo walk is not 60 minutes.`);
    if (!walk.walkerId && !walk.walkerName) continue;
    const walker = data.walkers.find((item) => item.id === walk.walkerId);
    if (!walker) problems.push(`${walk.id} has unknown walker ${walk.walkerId}.`);
    else if (walker.name !== walk.walkerName) {
      problems.push(`${walk.id} snapshot "${walk.walkerName}" does not match ${walker.name}.`);
    }
    if (walk.walkerId && assignmentViolations({ walkerId: walk.walkerId, walk, walks: data.walks }).length > 0) {
      problems.push(`${walk.id} double-books ${walk.walkerName}.`);
    }
  }

  for (const date of past) {
    const day = data.walks.filter((walk) => walk.date === date);
    if (day.length === 0) problems.push(`${date} has no past walk.`);
    if (day.some((walk) => !walk.walkerId)) problems.push(`${date} has an unassigned past walk.`);
  }
  for (const date of upcoming) {
    const booked = data.bookings.some((booking) => {
      const walk = data.walks.find((item) => item.id === booking.walkId);
      return walk?.date === date && booking.status === 'booked';
    });
    if (!booked) problems.push(`${date} has no upcoming booking.`);
  }

  const upcomingWalks = data.walks.filter((walk) => upcoming.includes(walk.date));
  if (!upcomingWalks.some((walk) => !walk.walkerId && !walk.walkerName)) {
    problems.push('No upcoming walk is waiting for a walker.');
  }
  const seatedOn = (walk: Walk) =>
    data.bookings
      .filter((booking) => booking.walkId === walk.id && booking.status === 'booked')
      .flatMap((booking) => booking.dogIds);
  if (!upcomingWalks.some((walk) => walk.type === 'group' && seatedOn(walk).length === GROUP_WALK_MAX_DOGS)) {
    problems.push('No upcoming group walk is full.');
  }
  if (!upcomingWalks.some((walk) => walk.type === 'group' && seatedOn(walk).length < GROUP_WALK_MAX_DOGS)) {
    problems.push('Every upcoming group walk is full.');
  }
  const astridUpcoming = data.bookings.some((booking) => {
    const walk = data.walks.find((item) => item.id === booking.walkId);
    return booking.ownerId === 'owner_astrid' && booking.status === 'booked' && !!walk && upcoming.includes(walk.date);
  });
  if (!astridUpcoming) problems.push('Astrid has no upcoming walk.');

  const usedWalkers = new Set(data.walks.map((walk) => walk.walkerId).filter(Boolean));
  for (const walker of data.walkers) {
    if (!usedWalkers.has(walker.id)) problems.push(`${walker.name} has no walk.`);
  }

  const statuses = new Set(data.bookings.map((booking) => booking.status));
  for (const status of ['booked', 'cancelled', 'late_cancel'] as const) {
    if (!statuses.has(status)) problems.push(`No booking with status ${status}.`);
  }
  if (!data.bookings.some((booking) => booking.dogIds.length > 1)) {
    problems.push('No booking puts several dogs on one walk.');
  }

  data.bookings.forEach((booking, index) => {
    const walk = data.walks.find((item) => item.id === booking.walkId);
    if (!walk) {
      problems.push(`${booking.id} points at missing walk ${booking.walkId}.`);
      return;
    }
    const alreadyThere = ownerHasActiveBookingOnWalk(booking.ownerId, walk.id, data.bookings.slice(0, index));
    const expected = quoteBookingPrice(walk, booking.dogIds.length, alreadyThere);
    if (booking.price !== expected) problems.push(`${booking.id} price ${booking.price} should be ${expected}.`);
    const others = data.bookings.filter((item) => item.id !== booking.id);
    const violations = bookingViolations({
      ownerId: booking.ownerId,
      dogIds: booking.dogIds,
      walk,
      dogs: data.dogs,
      walks: data.walks,
      bookings: others,
    });
    if (violations.length > 0) problems.push(`${booking.id}: ${violations.join(', ')}.`);
  });

  for (const walk of data.walks) {
    const seated = seatedOn(walk);
    if (walk.type === 'solo' && seated.length !== 1) problems.push(`${walk.id} has ${seated.length} booked dogs.`);
    if (walk.type === 'group' && (seated.length < 1 || seated.length > GROUP_WALK_MAX_DOGS)) {
      problems.push(`${walk.id} has ${seated.length} booked dogs.`);
    }
  }

  const illustrated = data.checkIns.filter((checkIn) => checkIn.photo && checkIn.note.trim() && checkIn.endedAt);
  if (illustrated.length < 2) problems.push(`Expected at least 2 illustrated check-ins, found ${illustrated.length}.`);
  for (const walk of data.walks.filter((item) => past.includes(item.date))) {
    const walked = data.bookings.some((booking) => booking.walkId === walk.id && booking.status === 'booked');
    if (!walked) continue;
    const checkIn = data.checkIns.find((item) => item.walkId === walk.id);
    if (!checkIn?.endedAt || !checkIn.startedAt || !checkIn.note.trim()) {
      problems.push(`${walk.id} is missing a finished check-in.`);
    }
  }
  for (const checkIn of data.checkIns) {
    const walk = data.walks.find((item) => item.id === checkIn.walkId);
    if (!walk) problems.push(`${checkIn.id} points at a missing walk.`);
    else if (walk.date !== today && !past.includes(walk.date)) {
      problems.push(`${checkIn.id} is on a walk that has not happened.`);
    }
  }

  if (isWeekday(today)) {
    const todays = data.walks.filter((walk) => walk.date === today);
    const ids = new Set(todays.map((walk) => walk.walkerId).filter(Boolean));
    if (ids.size < 2) problems.push('Expected at least two walkers with a walk today.');
    const onToday = (item: CheckIn) => todays.some((walk) => walk.id === item.walkId);
    if (!data.checkIns.some((item) => onToday(item) && !item.endedAt)) {
      problems.push('Expected a walk in progress today.');
    }
    if (!data.checkIns.some((item) => onToday(item) && item.endedAt && item.photo && item.note.trim())) {
      problems.push('Expected a finished walk today.');
    }
  }
  if (!weekDates(today).some((date) => data.walks.some((walk) => walk.date === date))) {
    problems.push('This week has no walks.');
  }

  return problems;
}

