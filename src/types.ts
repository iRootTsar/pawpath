/** Civil calendar date in Europe/Oslo, `YYYY-MM-DD`. */
export type IsoDate = string;

export type Slot = '8-10' | '11-13' | '15-17';

export type DurationMin = 30 | 60;

export type WalkType = 'group' | 'solo';

export type BookingStatus = 'booked' | 'cancelled' | 'late_cancel';

export interface Admin {
  id: string;
  name: string;
  phone: string;
  email: string;
}

export interface Owner {
  id: string;
  name: string;
  phone: string;
  email: string;
  /** Oslo neighbourhood. */
  area: string;
}

export interface Dog {
  id: string;
  ownerId: string;
  name: string;
  breed: string;
  /** When true, this dog can only be booked onto a solo walk. */
  soloOnly: boolean;
  note?: string;
}

export interface Walker {
  id: string;
  name: string;
  phone: string;
}

export interface Walk {
  id: string;
  date: IsoDate;
  slot: Slot;
  duration: DurationMin;
  type: WalkType;
  walkerId: string;
  /**
   * Snapshot of the walker's name.
   * History keeps showing it even if the walker record is renamed later.
   */
  walkerName: string;
}

export interface Booking {
  id: string;
  ownerId: string;
  dogIds: string[];
  walkId: string;
  status: BookingStatus;
  /**
   * Quoted total in NOK, frozen when the booking is created.
   * The first dog pays the unit price. Each further dog is
   * EXTRA_DOG_DISCOUNT_NOK less. A later booking on a walk this owner
   * already has booked is discounted on every dog.
   * Cancelling a different booking does not rewrite this snapshot.
   * A free cancel owes 0 because the status is `cancelled`.
   */
  price: number;
}

export interface CheckIn {
  id: string;
  walkId: string;
  /** ISO-8601 timestamp. */
  startedAt: string;
  /** ISO-8601 timestamp, or null while the walk is still out. */
  endedAt: string | null;
  /**
   * Compressed photo as a data URL (for example `data:image/jpeg;base64,...`).
   * Null when no photo was taken.
   */
  photo: string | null;
  note: string;
}

export interface PawPathData {
  admin: Admin;
  owners: Owner[];
  dogs: Dog[];
  walkers: Walker[];
  walks: Walk[];
  bookings: Booking[];
  checkIns: CheckIn[];
}
