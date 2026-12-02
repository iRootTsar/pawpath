import {
  GROUP_WALK_MAX_DOGS,
  SLOTS,
  bookingViolations,
  isValidWalkWhen,
  ownerHasActiveBookingOnWalk,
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
 * Demo week for Fjord Paws: Monday 30 November 2026 through Friday 4 December 2026.
 * The first dog on a booking pays full price. Each further dog is 100 NOK less.
 * No owner has two bookings on the same walk, so nobody is already on the walk.
 * One free cancel (Erik, Thursday) and one late cancel (Liv, Friday) are included.
 * Freya and Storm are the two solo-only dogs.
 * Two finished check-ins carry small placeholder photos for the owner history.
 */

export const SEED_VERSION = 3;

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

const MON = '2026-11-30';
const TUE = '2026-12-01';
const WED = '2026-12-02';
const THU = '2026-12-03';
const FRI = '2026-12-04';

const walkerById = new Map(walkers.map((walker) => [walker.id, walker]));

const slotCode: Record<Slot, string> = {
  '8-10': '0810',
  '11-13': '1113',
  '15-17': '1517',
};

export function walkId(date: string, slot: Slot): string {
  return `walk_${date.replaceAll('-', '')}_${slotCode[slot]}`;
}

function scheduled(date: string, slot: Slot, duration: DurationMin, type: WalkType, walkerId: string): Walk {
  const walker = walkerById.get(walkerId);
  if (!walker) throw new Error(`Unknown walker ${walkerId}`);
  return {
    id: walkId(date, slot),
    date,
    slot,
    duration,
    type,
    walkerId: walker.id,
    walkerName: walker.name,
  };
}

export const walks: Walk[] = [
  scheduled(MON, '8-10', 60, 'group', 'walker_jonas'),
  scheduled(MON, '11-13', 60, 'solo', 'walker_kari'),
  scheduled(MON, '15-17', 30, 'group', 'walker_magnus'),
  scheduled(TUE, '8-10', 60, 'group', 'walker_silje'),
  scheduled(TUE, '11-13', 60, 'solo', 'walker_henrik'),
  scheduled(TUE, '15-17', 30, 'group', 'walker_nora'),
  scheduled(WED, '8-10', 60, 'group', 'walker_jonas'),
  scheduled(WED, '11-13', 30, 'group', 'walker_kari'),
  scheduled(WED, '15-17', 60, 'solo', 'walker_magnus'),
  scheduled(THU, '8-10', 60, 'group', 'walker_silje'),
  scheduled(THU, '11-13', 30, 'group', 'walker_henrik'),
  scheduled(THU, '15-17', 60, 'solo', 'walker_nora'),
  scheduled(FRI, '8-10', 60, 'group', 'walker_jonas'),
  scheduled(FRI, '11-13', 30, 'group', 'walker_magnus'),
  scheduled(FRI, '15-17', 60, 'solo', 'walker_kari'),
];

const walkById = new Map(walks.map((walk) => [walk.id, walk]));

interface BookingDraft {
  id: string;
  ownerId: string;
  dogIds: string[];
  date: string;
  slot: Slot;
  status: BookingStatus;
}

const builtBookings: Booking[] = [];

function book(draft: BookingDraft): Booking {
  const id = walkId(draft.date, draft.slot);
  const walk = walkById.get(id);
  if (!walk) throw new Error(`Unknown walk ${id}`);
  const row: Booking = {
    id: draft.id,
    ownerId: draft.ownerId,
    dogIds: draft.dogIds,
    walkId: id,
    status: draft.status,
    price: quoteBookingPrice(
      walk,
      draft.dogIds.length,
      ownerHasActiveBookingOnWalk(draft.ownerId, id, builtBookings),
    ),
  };
  builtBookings.push(row);
  return row;
}

export const bookings: Booking[] = [
  book({ id: 'book_mon_astrid', ownerId: 'owner_astrid', dogIds: ['dog_luna', 'dog_tassen'], date: MON, slot: '8-10', status: 'booked' }),
  book({ id: 'book_mon_erik', ownerId: 'owner_erik', dogIds: ['dog_balder'], date: MON, slot: '8-10', status: 'booked' }),
  book({ id: 'book_mon_marte', ownerId: 'owner_marte', dogIds: ['dog_freya'], date: MON, slot: '11-13', status: 'booked' }),
  book({ id: 'book_mon_liv', ownerId: 'owner_liv', dogIds: ['dog_nusse'], date: MON, slot: '15-17', status: 'booked' }),
  book({ id: 'book_mon_lars', ownerId: 'owner_lars', dogIds: ['dog_odin'], date: MON, slot: '15-17', status: 'booked' }),
  book({ id: 'book_mon_ole', ownerId: 'owner_ole', dogIds: ['dog_maja'], date: MON, slot: '15-17', status: 'booked' }),
  book({ id: 'book_mon_thomas', ownerId: 'owner_thomas', dogIds: ['dog_tiril'], date: MON, slot: '15-17', status: 'booked' }),

  book({ id: 'book_tue_erik', ownerId: 'owner_erik', dogIds: ['dog_pelle'], date: TUE, slot: '8-10', status: 'booked' }),
  book({ id: 'book_tue_marte', ownerId: 'owner_marte', dogIds: ['dog_saga'], date: TUE, slot: '8-10', status: 'booked' }),
  book({ id: 'book_tue_liv', ownerId: 'owner_liv', dogIds: ['dog_bjorn'], date: TUE, slot: '8-10', status: 'booked' }),
  book({ id: 'book_tue_hanna', ownerId: 'owner_hanna', dogIds: ['dog_storm'], date: TUE, slot: '11-13', status: 'booked' }),
  book({ id: 'book_tue_astrid', ownerId: 'owner_astrid', dogIds: ['dog_luna'], date: TUE, slot: '15-17', status: 'booked' }),

  book({ id: 'book_wed_thomas', ownerId: 'owner_thomas', dogIds: ['dog_tiril'], date: WED, slot: '8-10', status: 'booked' }),
  book({ id: 'book_wed_ole', ownerId: 'owner_ole', dogIds: ['dog_maja'], date: WED, slot: '8-10', status: 'booked' }),
  book({ id: 'book_wed_lars', ownerId: 'owner_lars', dogIds: ['dog_odin'], date: WED, slot: '8-10', status: 'booked' }),
  book({ id: 'book_wed_liv', ownerId: 'owner_liv', dogIds: ['dog_nusse', 'dog_bjorn'], date: WED, slot: '11-13', status: 'booked' }),
  book({ id: 'book_wed_erik', ownerId: 'owner_erik', dogIds: ['dog_balder'], date: WED, slot: '11-13', status: 'booked' }),
  book({ id: 'book_wed_marte', ownerId: 'owner_marte', dogIds: ['dog_freya'], date: WED, slot: '15-17', status: 'booked' }),

  book({ id: 'book_thu_astrid', ownerId: 'owner_astrid', dogIds: ['dog_luna', 'dog_tassen'], date: THU, slot: '8-10', status: 'booked' }),
  book({ id: 'book_thu_erik', ownerId: 'owner_erik', dogIds: ['dog_pelle'], date: THU, slot: '8-10', status: 'cancelled' }),
  book({ id: 'book_thu_ole', ownerId: 'owner_ole', dogIds: ['dog_maja'], date: THU, slot: '8-10', status: 'booked' }),
  book({ id: 'book_thu_lars', ownerId: 'owner_lars', dogIds: ['dog_odin'], date: THU, slot: '11-13', status: 'booked' }),
  book({ id: 'book_thu_thomas', ownerId: 'owner_thomas', dogIds: ['dog_tiril'], date: THU, slot: '11-13', status: 'booked' }),
  book({ id: 'book_thu_liv', ownerId: 'owner_liv', dogIds: ['dog_nusse'], date: THU, slot: '11-13', status: 'booked' }),
  book({ id: 'book_thu_hanna', ownerId: 'owner_hanna', dogIds: ['dog_storm'], date: THU, slot: '15-17', status: 'booked' }),

  book({ id: 'book_fri_marte', ownerId: 'owner_marte', dogIds: ['dog_saga'], date: FRI, slot: '8-10', status: 'booked' }),
  book({ id: 'book_fri_erik', ownerId: 'owner_erik', dogIds: ['dog_balder', 'dog_pelle'], date: FRI, slot: '8-10', status: 'booked' }),
  book({ id: 'book_fri_liv', ownerId: 'owner_liv', dogIds: ['dog_bjorn'], date: FRI, slot: '8-10', status: 'late_cancel' }),
  book({ id: 'book_fri_astrid', ownerId: 'owner_astrid', dogIds: ['dog_tassen'], date: FRI, slot: '11-13', status: 'booked' }),
  book({ id: 'book_fri_ole', ownerId: 'owner_ole', dogIds: ['dog_maja'], date: FRI, slot: '11-13', status: 'booked' }),
  book({ id: 'book_fri_lars', ownerId: 'owner_lars', dogIds: ['dog_odin'], date: FRI, slot: '11-13', status: 'booked' }),
  book({ id: 'book_fri_thomas', ownerId: 'owner_thomas', dogIds: ['dog_tiril'], date: FRI, slot: '11-13', status: 'booked' }),
  book({ id: 'book_fri_hanna', ownerId: 'owner_hanna', dogIds: ['dog_storm'], date: FRI, slot: '15-17', status: 'booked' }),
];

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

export const checkIns: CheckIn[] = [
  {
    id: 'check_mon_0810',
    walkId: walkId(MON, '8-10'),
    startedAt: '2026-11-30T08:04:00+01:00',
    endedAt: '2026-11-30T09:06:00+01:00',
    photo: placeholderPhoto('Park', 124),
    note: 'Luna and Tassen kept a steady pace. Balder found every puddle.',
  },
  {
    id: 'check_tue_1517',
    walkId: walkId(TUE, '15-17'),
    startedAt: '2026-12-01T15:05:00+01:00',
    endedAt: '2026-12-01T15:38:00+01:00',
    photo: placeholderPhoto('Loop', 28),
    note: 'Luna had a quiet loop and plenty of sniffs.',
  },
];

export const demoData: PawPathData = {
  admin,
  owners,
  dogs,
  walkers,
  walks,
  bookings,
  checkIns,
};

const DEMO_DATES = [MON, TUE, WED, THU, FRI];

/** Human-readable problems. An empty list means the demo week obeys the rules. */
export function auditDemoData(data: PawPathData = demoData): string[] {
  const problems: string[] = [];

  if (data.admin.name !== 'Ingrid Haugen') problems.push(`Admin is ${data.admin.name}, expected Ingrid Haugen.`);
  if (data.walkers.length !== 6) problems.push(`Expected 6 walkers, found ${data.walkers.length}.`);
  if (data.owners.length !== 8) problems.push(`Expected 8 owners, found ${data.owners.length}.`);
  if (data.dogs.length !== 12) problems.push(`Expected 12 dogs, found ${data.dogs.length}.`);

  const soloOnly = data.dogs.filter((dog) => dog.soloOnly);
  if (soloOnly.length !== 2) problems.push(`Expected 2 solo-only dogs, found ${soloOnly.length}.`);
  const soloNames = soloOnly.map((dog) => dog.name).sort();
  if (soloNames.join(',') !== 'Freya,Storm') problems.push(`Solo-only dogs are ${soloNames.join(', ')}.`);

  const ownerIds = new Set(data.owners.map((owner) => owner.id));
  for (const dog of data.dogs) {
    if (!ownerIds.has(dog.ownerId)) problems.push(`${dog.name} has no owner.`);
  }

  const dates = [...new Set(data.walks.map((walk) => walk.date))].sort();
  if (dates.join(',') !== DEMO_DATES.join(',')) {
    problems.push(`Walk dates are ${dates.join(', ')}.`);
  }

  const usedWalkers = new Set<string>();
  for (const date of DEMO_DATES) {
    const day = data.walks.filter((walk) => walk.date === date);
    if (day.length !== SLOTS.length) problems.push(`${date} has ${day.length} walks.`);
    for (const slot of SLOTS) {
      if (day.filter((walk) => walk.slot === slot).length !== 1) {
        problems.push(`${date} ${slot} is missing or duplicated.`);
      }
    }
  }

  for (const walk of data.walks) {
    if (!isValidWalkWhen(walk.date, walk.slot)) problems.push(`${walk.id} is not a weekday slot.`);
    if (walk.type === 'solo' && walk.duration !== 60) problems.push(`${walk.id} solo walk is not 60 minutes.`);
    const walker = data.walkers.find((item) => item.id === walk.walkerId);
    if (!walker) problems.push(`${walk.id} has unknown walker ${walk.walkerId}.`);
    else if (walker.name !== walk.walkerName) {
      problems.push(`${walk.id} snapshot "${walk.walkerName}" does not match ${walker.name}.`);
    }
    usedWalkers.add(walk.walkerId);
  }
  for (const walker of data.walkers) {
    if (!usedWalkers.has(walker.id)) problems.push(`${walker.name} has no walk this week.`);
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
    const alreadyThere = ownerHasActiveBookingOnWalk(
      booking.ownerId,
      walk.id,
      data.bookings.slice(0, index),
    );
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
    const seated = data.bookings
      .filter((booking) => booking.walkId === walk.id && booking.status === 'booked')
      .flatMap((booking) => booking.dogIds);
    if (walk.type === 'solo' && seated.length !== 1) {
      problems.push(`${walk.id} has ${seated.length} booked dogs.`);
    }
    if (walk.type === 'group' && (seated.length < 1 || seated.length > GROUP_WALK_MAX_DOGS)) {
      problems.push(`${walk.id} has ${seated.length} booked dogs.`);
    }
  }

  for (const checkIn of data.checkIns) {
    const walk = data.walks.find((item) => item.id === checkIn.walkId);
    if (!walk) {
      problems.push(`${checkIn.id} points at a missing walk.`);
      continue;
    }
    if (!checkIn.photo?.startsWith('data:image/')) problems.push(`${checkIn.id} needs a photo.`);
    if (!checkIn.note.trim()) problems.push(`${checkIn.id} needs a note.`);
    if (!checkIn.startedAt || !checkIn.endedAt) problems.push(`${checkIn.id} is missing a time.`);
  }

  return problems;
}
