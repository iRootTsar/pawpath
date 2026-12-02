import { describe, expect, it } from 'vitest';
import { PRICE_NOK, amountOwed, monthlyAmountOwed } from './rules';
import { auditDemoData, bookings, demoData, walks } from './seed';

describe('seed data', () => {
  it('obeys every booking rule for the demo week', () => {
    expect(auditDemoData()).toEqual([]);
  });

  it('is Ingrid Haugen, 6 walkers, 8 owners, and 12 dogs with 2 solo-only', () => {
    expect(demoData.admin).toMatchObject({ name: 'Ingrid Haugen' });
    expect(demoData.walkers).toHaveLength(6);
    expect(demoData.owners).toHaveLength(8);
    expect(demoData.dogs).toHaveLength(12);
    expect(demoData.dogs.filter((dog) => dog.soloOnly).map((dog) => dog.name).sort()).toEqual(['Freya', 'Storm']);
    expect(demoData.checkIns).toHaveLength(2);
    for (const checkIn of demoData.checkIns) {
      expect(checkIn.photo).toMatch(/^data:image\//);
      expect(checkIn.note.trim().length).toBeGreaterThan(0);
      expect(checkIn.endedAt).toEqual(expect.any(String));
      expect(demoData.walks.some((walk) => walk.id === checkIn.walkId)).toBe(true);
    }
  });

  it('quotes a multi-dog booking with 100 NOK off each extra dog', () => {
    const astrid = bookings.find((booking) => booking.id === 'book_mon_astrid');
    const liv = bookings.find((booking) => booking.id === 'book_wed_liv');
    const erik = bookings.find((booking) => booking.id === 'book_fri_erik');
    expect(astrid?.dogIds).toHaveLength(2);
    expect(astrid?.price).toBe(498);
    expect(liv?.dogIds).toHaveLength(2);
    expect(liv?.price).toBe(298);
    expect(erik?.dogIds).toHaveLength(2);
    expect(erik?.price).toBe(498);
  });

  it('keeps the quote on a free cancel and still owes the late-cancel price', () => {
    const free = bookings.find((booking) => booking.id === 'book_thu_erik');
    const late = bookings.find((booking) => booking.id === 'book_fri_liv');
    expect(free?.status).toBe('cancelled');
    expect(free?.price).toBe(PRICE_NOK.group60);
    expect(amountOwed(free!)).toBe(0);
    expect(late?.status).toBe('late_cancel');
    expect(late?.price).toBe(PRICE_NOK.group60);
    expect(amountOwed(late!)).toBe(PRICE_NOK.group60);
  });

  it('bills November and December from the walk date', () => {
    const owed = (ownerId: string, month: number) =>
      monthlyAmountOwed(ownerId, 2026, month, bookings, walks);

    // Monday 30 November is the only November walking day in the seed.
    expect(owed('owner_astrid', 11)).toBe(498);
    expect(owed('owner_erik', 11)).toBe(299);
    expect(owed('owner_marte', 11)).toBe(349);
    expect(owed('owner_liv', 11)).toBe(199);
    expect(owed('owner_lars', 11)).toBe(199);
    expect(owed('owner_ole', 11)).toBe(199);
    expect(owed('owner_thomas', 11)).toBe(199);
    expect(owed('owner_hanna', 11)).toBe(0);

    // December: booked walks + Liv's late cancel. Erik's Thursday cancel is 0.
    expect(owed('owner_astrid', 12)).toBe(896);
    expect(owed('owner_erik', 12)).toBe(996);
    expect(owed('owner_marte', 12)).toBe(947);
    expect(owed('owner_liv', 12)).toBe(1095);
    expect(owed('owner_hanna', 12)).toBe(1047);
    expect(owed('owner_thomas', 12)).toBe(697);
    expect(owed('owner_ole', 12)).toBe(797);
    expect(owed('owner_lars', 12)).toBe(697);

    const owners = demoData.owners.map((owner) => owner.id);
    const november = owners.reduce((sum, id) => sum + owed(id, 11), 0);
    const december = owners.reduce((sum, id) => sum + owed(id, 12), 0);
    expect(november).toBe(1942);
    expect(december).toBe(7172);
  });
});
