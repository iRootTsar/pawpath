import { nextWeekdays, osloClock, osloIsoDate, previousWeekdays } from './format';
import {
  GROUP_WALK_MAX_DOGS,
  bookingViolations,
  isValidWalkWhen,
  ownerHasActiveBookingOnWalk,
  parseIsoDate,
  quoteBookingPrice,
} from './rules';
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
 * A finished walk stays `booked` so it is still owed. Its check-in has a photo, times, and a note.
 * A note names dogs only when every dog on that walk belongs to the same owner.
 * Freya and Storm are the two solo-only dogs.
 */

export const SEED_VERSION = 6;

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
  { id: 'dog_luna', ownerId: 'owner_astrid', name: 'Luna', breed: 'Golden retriever', soloOnly: false },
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
  { id: 'dog_nusse', ownerId: 'owner_liv', name: 'Nusse', breed: 'Cocker spaniel', soloOnly: false },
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
  { id: 'dog_maja', ownerId: 'owner_ole', name: 'Maja', breed: 'Beagle', soloOnly: false },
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

function slotHasEnded(slot: Slot, day: string, now: Date): boolean {
  if (day !== osloIsoDate(now)) return false;
  const { hour, minute } = osloClock(now);
  const end = slot === '8-10' ? 10 : slot === '11-13' ? 13 : 17;
  return hour * 60 + minute >= end * 60;
}

function checkTimes(date: string, slot: Slot, duration: DurationMin): { startedAt: string; endedAt: string } {
  const [hour, minute] = slot === '8-10' ? [8, 6] : slot === '11-13' ? [11, 4] : [15, 5];
  const end = hour * 60 + minute + (duration === 60 ? 62 : 34);
  return {
    startedAt: osloInstant(date, hour, minute),
    endedAt: osloInstant(date, Math.floor(end / 60), end % 60),
  };
}

const CALM_NOTES = [
  'A calm loop and plenty of sniffs.',
  'Soft weather and an easy pace all the way.',
  'The park was quiet and everyone came home happy.',
  'A steady trot, then a long drink of water.',
];

const OWN_NOTES = [
  'kept a steady pace.',
  'had a quiet loop and plenty of sniffs.',
  'enjoyed the long way round the park.',
  'stayed close and came home tired.',
];

function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function walkNote(names: string[], variant: number): string {
  if (names.length === 0) return CALM_NOTES[variant % CALM_NOTES.length];
  return `${nameList(names)} ${OWN_NOTES[variant % OWN_NOTES.length]}`;
}

/** Side-on dogs: floppy or rounded ears, a snout, and a tail. No names, and no network URLs. */
function dogIllustration(variant: number): string {
  const coats = [
    { coat: '#e7c07a', shade: '#c49a4e' },
    { coat: '#f4f1ea', shade: '#cfc6b8' },
    { coat: '#6b4f3a', shade: '#3f2d1f' },
    { coat: '#d08a2a', shade: '#a56a16' },
    { coat: '#b9c4ce', shade: '#8d99a6' },
  ];
  const { coat, shade } = coats[variant % coats.length];
  const faceRight = variant % 2 === 1;
  const ear =
    variant % 3 === 2
      ? `<ellipse cx="74" cy="58" rx="16" ry="11" fill="${shade}"/>`
      : `<ellipse cx="80" cy="86" rx="13" ry="18" fill="${shade}"/>`;
  const dog =
    `<path d="M158 88 C198 78 206 46 174 40" fill="none" stroke="${coat}" stroke-width="12" stroke-linecap="round"/>` +
    `<rect x="130" y="104" width="14" height="30" rx="7" fill="${shade}"/>` +
    `<rect x="150" y="106" width="13" height="28" rx="6.5" fill="${coat}"/>` +
    `<ellipse cx="114" cy="96" rx="56" ry="26" fill="${coat}"/>` +
    `<rect x="66" y="106" width="14" height="30" rx="7" fill="${shade}"/>` +
    `<rect x="84" y="108" width="13" height="28" rx="6.5" fill="${coat}"/>` +
    `<circle cx="62" cy="78" r="26" fill="${coat}"/>` +
    ear +
    `<ellipse cx="36" cy="90" rx="18" ry="12" fill="${shade}"/>` +
    `<ellipse cx="20" cy="88" rx="6.5" ry="5" fill="#1e2a22"/>` +
    `<circle cx="52" cy="70" r="3.4" fill="#1e2a22"/>`;
  const x = 28 + (variant % 5) * 10;
  const sun = faceRight ? 70 : 250;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">` +
    `<rect width="320" height="180" fill="#e7f2ea"/>` +
    `<circle cx="${sun}" cy="52" r="16" fill="#FFC51C"/>` +
    `<rect y="136" width="320" height="44" fill="#1E5C33"/>` +
    `<g transform="translate(${faceRight ? 300 : 0},0) scale(${faceRight ? -1 : 1},1) translate(${x},0)">${dog}</g>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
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
    const finished = past.includes(walk.date) || slotHasEnded(walk.slot, walk.date, now);
    if (!finished) continue;
    const seats = bookings.filter((booking) => booking.walkId === walk.id && booking.status === 'booked');
    if (seats.length === 0) continue;
    const times = checkTimes(walk.date, walk.slot, walk.duration);
    const ownersOnWalk = new Set(bookings.filter((booking) => booking.walkId === walk.id).map((booking) => booking.ownerId));
    const names =
      ownersOnWalk.size === 1
        ? seats.flatMap((seat) => seat.dogIds).map((id) => dogs.find((dog) => dog.id === id)?.name ?? '')
        : [];
    const variant = [...walk.id].reduce((total, char) => total + char.charCodeAt(0), 0);
    checkIns.push({
      id: `check_${walk.id}`,
      walkId: walk.id,
      startedAt: times.startedAt,
      endedAt: times.endedAt,
      photo: dogIllustration(variant),
      note: walkNote(
        names.filter((name) => name.length > 0),
        variant,
      ),
    });
  }

  return { admin, owners, dogs, walkers, walks, bookings, checkIns };
}

export const demoData: PawPathData = buildDemoData();

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Bookings, check-in notes, and photos that name a dog from a different owner. */
export function foreignDogMentions(data: PawPathData): string[] {
  const problems: string[] = [];
  for (const owner of data.owners) {
    const others = data.dogs.filter((dog) => dog.ownerId !== owner.id);
    for (const booking of data.bookings.filter((item) => item.ownerId === owner.id)) {
      for (const dogId of booking.dogIds) {
        const dog = data.dogs.find((item) => item.id === dogId);
        if (!dog || dog.ownerId !== owner.id) {
          problems.push(`${booking.id} includes ${dog?.name ?? dogId}, who is not ${owner.name}'s dog.`);
        }
      }
      const checkIn = data.checkIns.find((item) => item.walkId === booking.walkId);
      const ownNotes = data.dogs
        .filter((dog) => booking.dogIds.includes(dog.id))
        .map((dog) => dog.note ?? '')
        .join('\n');
      const text = decoded([checkIn?.note ?? '', checkIn?.photo ?? '', ownNotes].join('\n')).toLowerCase();
      for (const other of others) {
        if (text.includes(other.name.toLowerCase())) {
          problems.push(`${owner.name}'s booking ${booking.id} mentions ${other.name}.`);
        }
      }
    }
  }
  return problems;
}

/** Human-readable problems. An empty list means this clock's demo obeys the rules. */
export function auditDemoData(data: PawPathData, now: Date): string[] {
  const problems: string[] = [];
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

  for (const walk of data.walks.filter((item) => past.includes(item.date) || slotHasEnded(item.slot, item.date, now))) {
    const walked = data.bookings.some((booking) => booking.walkId === walk.id && booking.status === 'booked');
    if (!walked) continue;
    const checkIn = data.checkIns.find((item) => item.walkId === walk.id);
    if (!checkIn?.endedAt || !checkIn.startedAt || !checkIn.note.trim()) {
      problems.push(`${walk.id} is missing a finished check-in.`);
    } else if (!checkIn.photo?.startsWith('data:image/')) {
      problems.push(`${walk.id} is missing a built-in photo.`);
    } else if (/^https?:/i.test(checkIn.photo)) {
      problems.push(`${walk.id} photo is an external URL.`);
    }
  }
  problems.push(...foreignDogMentions(data));
  for (const checkIn of data.checkIns) {
    const walk = data.walks.find((item) => item.id === checkIn.walkId);
    if (!walk) problems.push(`${checkIn.id} points at a missing walk.`);
    else if (!past.includes(walk.date) && !slotHasEnded(walk.slot, walk.date, now)) {
      problems.push(`${checkIn.id} is on a walk that has not happened.`);
    }
  }

  return problems;
}

