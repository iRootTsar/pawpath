import { describe, expect, it } from 'vitest';
import { nextWeekdays, osloClock, osloIsoDate, previousWeekdays } from './format';
import { PRICE_NOK, amountOwed, quoteBookingPrice } from './rules';
import { auditDemoData, buildDemoData, demoData, foreignDogMentions } from './seed';

const CLOCKS = [
  ['a weekday', new Date('2026-12-02T12:00:00.000Z'), '2026-12-02'],
  ['a Saturday', new Date('2026-12-05T12:00:00.000Z'), '2026-12-05'],
  ['a day in January 2027', new Date('2027-01-13T11:00:00.000Z'), '2027-01-13'],
  ['midnight in Oslo', new Date('2026-12-02T23:30:00.000Z'), '2026-12-03'],
] as const;

describe('seed data', () => {
  it('is Ingrid Haugen, 6 walkers, 8 owners, and 12 dogs with 2 solo-only', () => {
    expect(demoData.admin).toMatchObject({ name: 'Ingrid Haugen' });
    expect(demoData.walkers).toHaveLength(6);
    expect(demoData.owners).toHaveLength(8);
    expect(demoData.dogs).toHaveLength(12);
    expect(demoData.dogs.filter((dog) => dog.soloOnly).map((dog) => dog.name).sort()).toEqual(['Freya', 'Storm']);
  });

  it.each(CLOCKS)('builds a valid fortnight for %s', (_label, now, osloDay) => {
    expect(osloIsoDate(now)).toBe(osloDay);
    const data = buildDemoData(now);
    expect(auditDemoData(data, now)).toEqual([]);

    const upcoming = nextWeekdays(now, 5);
    const past = previousWeekdays(now, 10);
    expect(upcoming).toHaveLength(5);
    expect(past).toHaveLength(10);
    expect(upcoming[0] >= osloDay).toBe(true);
    expect(past.every((date) => date < osloDay)).toBe(true);

    for (const date of upcoming) {
      const booked = data.bookings.some((booking) => {
        const walk = data.walks.find((item) => item.id === booking.walkId);
        return walk?.date === date && booking.status === 'booked';
      });
      expect(booked).toBe(true);
    }
    for (const date of past) {
      const walks = data.walks.filter((walk) => walk.date === date);
      expect(walks.length).toBeGreaterThan(0);
      expect(walks.every((walk) => walk.walkerName.length > 0)).toBe(true);
      const finished = walks.filter((walk) =>
        data.bookings.some((booking) => booking.walkId === walk.id && booking.status === 'booked'),
      );
      expect(finished.length).toBeGreaterThan(0);
      for (const walk of finished) {
        const checkIn = data.checkIns.find((item) => item.walkId === walk.id);
        expect(checkIn?.endedAt).toEqual(expect.any(String));
      }
    }

    const astridUpcoming = data.bookings.filter((booking) => {
      const walk = data.walks.find((item) => item.id === booking.walkId);
      return booking.ownerId === 'owner_astrid' && booking.status === 'booked' && !!walk && upcoming.includes(walk.date);
    });
    expect(astridUpcoming.length).toBeGreaterThan(0);
    expect(data.bookings.some((booking) => booking.status === 'late_cancel')).toBe(true);
    const finished = data.walks.filter(
      (walk) => past.includes(walk.date) && data.bookings.some((booking) => booking.walkId === walk.id && booking.status === 'booked'),
    );
    expect(finished.length).toBeGreaterThan(0);
    expect(finished.every((walk) => data.checkIns.some((item) => item.walkId === walk.id && item.photo && item.note && item.endedAt))).toBe(true);
  });

  it('never mentions another owner’s dog in bookings, notes, or check-ins', () => {
    for (const [, now] of CLOCKS) {
      expect(foreignDogMentions(buildDemoData(now))).toEqual([]);
    }
  });

  it('gives every finished walk a built-in photo, times, and a note', () => {
    for (const [, now] of CLOCKS) {
      const data = buildDemoData(now);
      const past = new Set(previousWeekdays(now, 10));
      const today = osloIsoDate(now);
      const { hour, minute } = osloClock(now);
      const mins = hour * 60 + minute;
      const finished = data.bookings.filter((booking) => {
        const walk = data.walks.find((item) => item.id === booking.walkId);
        if (!walk || booking.status !== 'booked') return false;
        const end = walk.slot === '8-10' ? 10 : walk.slot === '11-13' ? 13 : 17;
        const endedToday = walk.date === today && mins >= end * 60;
        return past.has(walk.date) || endedToday;
      });
      expect(finished.length).toBeGreaterThan(0);
      for (const booking of finished) {
        const checkIn = data.checkIns.find((item) => item.walkId === booking.walkId);
        expect(checkIn?.startedAt).toEqual(expect.any(String));
        expect(checkIn?.endedAt).toEqual(expect.any(String));
        expect(checkIn?.note.trim().length).toBeGreaterThan(0);
        expect(checkIn?.photo).toMatch(/^data:image\/svg\+xml/);
        expect(checkIn?.photo).not.toMatch(/^https?:/i);
      }
    }
  });

  it('quotes a multi-dog booking with 100 NOK off each extra dog', () => {
    const data = buildDemoData(new Date('2026-12-02T12:00:00.000Z'));
    const pair = data.bookings.find((booking) => booking.dogIds.length === 2 && booking.status === 'booked');
    const walk = data.walks.find((item) => item.id === pair?.walkId);
    expect(pair && walk).toBeTruthy();
    expect(pair?.price).toBe(quoteBookingPrice(walk!, pair!.dogIds.length));
    expect(data.bookings.some((booking) => booking.price === PRICE_NOK.group60 + (PRICE_NOK.group60 - 100))).toBe(true);
    expect(data.bookings.some((booking) => booking.price === PRICE_NOK.group30 + (PRICE_NOK.group30 - 100))).toBe(true);
  });

  it('keeps the quote on a free cancel and still owes the late-cancel price', () => {
    const data = buildDemoData(new Date('2026-12-02T12:00:00.000Z'));
    const free = data.bookings.find((booking) => booking.status === 'cancelled');
    const late = data.bookings.find((booking) => booking.status === 'late_cancel');
    expect(free?.price).toBeGreaterThan(0);
    expect(amountOwed(free!)).toBe(0);
    expect(late?.price).toBeGreaterThan(0);
    expect(amountOwed(late!)).toBe(late?.price);
  });
});
