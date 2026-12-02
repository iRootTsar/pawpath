import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { VIOLATION_FALLBACK } from './booking';
import { dotJoin, formatClock, formatKr, formatSlot } from './format';
import { amountOwed, classifyCancellation, monthlyAmountOwed } from './rules';
import { demoData } from './seed';
import { STORAGE_KEY, type KeyValueStore } from './storage';
import type { PawPathData } from './types';

const FREE_NOW = new Date('2026-12-02T12:00:00.000Z');
const LATE_NOW = new Date('2026-12-02T20:00:00.000Z');

function memoryStore(): KeyValueStore & { raw(): string | null } {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    raw: () => values.get(STORAGE_KEY) ?? null,
  };
}

function renderApp(now: Date, store = memoryStore()) {
  const user = userEvent.setup();
  const view = render(<App now={now} store={store} />);
  return { user, store, ...view };
}

function savedData(store: { raw(): string | null }): PawPathData {
  return JSON.parse(store.raw() ?? '{}').data as PawPathData;
}

beforeEach(() => {
  localStorage.clear();
});

describe('app shell', () => {
  it('puts a labelled role switcher above the PawPath logo', async () => {
    const { user } = renderApp(FREE_NOW);
    const switcher = screen.getByRole('radiogroup', { name: 'Role' });
    const logo = screen.getByRole('img', { name: 'PawPath' });
    const title = screen.getByRole('heading', { name: 'Book a walk' });

    expect(logo).toHaveAttribute('src', expect.stringContaining('logo-mark.svg'));
    expect(within(switcher).getByRole('radio', { name: 'Owner' })).toBeChecked();
    expect(within(switcher).getByRole('radio', { name: 'Walker' })).toBeInTheDocument();
    expect(within(switcher).getByRole('radio', { name: 'Admin' })).toBeInTheDocument();
    expect(switcher.compareDocumentPosition(logo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(logo.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByLabelText('Viewing as')).toHaveValue('owner_astrid');
    expect(screen.getAllByRole('option')).toHaveLength(demoData.owners.length);

    const walker = screen.getByRole('radio', { name: 'Walker' });
    walker.focus();
    expect(walker).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Admin' })).toBeChecked();
    expect(screen.getByRole('heading', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.getByText(/coming next/i)).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Walker' }));
    expect(screen.getByRole('heading', { name: 'Walker' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Book a walk' })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'PawPath' })).toBeInTheDocument();
  });
});

describe('owner booking', () => {
  it('books two dogs with the extra-dog discount and keeps the walk', async () => {
    const store = memoryStore();
    const { user, unmount } = renderApp(FREE_NOW, store);
    const luna = screen.getByRole('checkbox', { name: 'Luna' });
    luna.focus();
    await user.keyboard(' ');
    expect(luna).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'Tassen' }));
    await user.click(screen.getByRole('radio', { name: 'Monday 7 December' }));
    await user.click(screen.getByRole('radio', { name: '30 min 199 kr' }));

    expect(screen.getByText('Luna 199 + Tassen 99')).toBeInTheDocument();
    expect(screen.getByText('(100 kr off extra dog)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Book 2 dogs \u00b7 298 kr` })).toBeDisabled();
    expect(screen.getByText('Free cancellation until 20:00 the evening before')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: '60 min 299 kr' }));
    expect(screen.getByText('Luna 299 + Tassen 199')).toBeInTheDocument();
    expect(screen.getByText('(100 kr off extra dog)')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: formatSlot('8-10') }));
    await user.click(screen.getByRole('button', { name: `Book 2 dogs \u00b7 498 kr` }));

    expect(screen.getByRole('status')).toHaveTextContent('Booked! See it in My walks');
    expect(screen.getByRole('heading', { name: 'My walks' })).toBeInTheDocument();
    const booked = screen.getByRole('article', { name: /Mon 7 Dec/ });
    expect(within(booked).getByText('Walker to be assigned')).toBeInTheDocument();
    expect(within(booked).getByText('Confirmed')).toBeInTheDocument();

    const monday = screen.getByRole('article', { name: /Mon 30 Nov/ });
    expect(within(monday).getByRole('img', { name: 'Photo from Jonas Berg' })).toHaveAttribute(
      'src',
      expect.stringContaining('data:image'),
    );
    expect(within(monday).getByText(/kept a steady pace/)).toBeInTheDocument();
    expect(
      within(monday).getByText(
        `In ${formatClock('2026-11-30T08:04:00+01:00')} \u00b7 Out ${formatClock('2026-11-30T09:06:00+01:00')}`,
      ),
    ).toBeInTheDocument();
    expect(within(monday).getByText('Walked ✓')).toBeInTheDocument();

    const created = savedData(store).bookings.find((booking) => booking.id.startsWith('book_') && booking.id !== 'book_mon_astrid' && !demoData.bookings.some((seed) => seed.id === booking.id));
    expect(created).toMatchObject({
      ownerId: 'owner_astrid',
      dogIds: ['dog_luna', 'dog_tassen'],
      status: 'booked',
      price: 498,
    });

    unmount();
    renderApp(FREE_NOW, store);
    expect(screen.getByRole('checkbox', { name: 'Luna' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    expect(screen.getByRole('article', { name: /Mon 7 Dec/ })).toBeInTheDocument();
  });

  it('blocks a full walk and a dog that is already booked', async () => {
    const store = memoryStore();
    const { user } = renderApp(FREE_NOW, store);
    await user.click(screen.getByRole('checkbox', { name: 'Luna' }));
    await user.click(screen.getByRole('radio', { name: 'Friday 4 December' }));
    await user.click(screen.getByRole('radio', { name: '60 min 299 kr' }));
    await user.click(screen.getByRole('radio', { name: formatSlot('8-10') }));
    expect(screen.getByRole('button', { name: 'Book for 299 kr' })).toBeEnabled();

    await user.click(screen.getByRole('checkbox', { name: 'Tassen' }));
    expect(screen.getByRole('radio', { name: dotJoin(formatSlot('8-10'), 'full') })).toBeDisabled();
    expect(screen.getByText('That walk is full.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Book a walk' })).toBeDisabled();
    expect(savedData(store).bookings).toHaveLength(demoData.bookings.length);

    await user.click(screen.getByRole('radio', { name: 'Thursday 3 December' }));
    await user.click(screen.getByRole('checkbox', { name: 'Tassen' }));
    await user.click(screen.getByRole('radio', { name: '60 min 299 kr' }));
    expect(screen.getByText('Luna is already booked on this walk.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: dotJoin(formatSlot('8-10'), 'booked') })).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: '30 min 199 kr' }));
    expect(screen.getByText('Luna is already booked in that time slot.')).toBeInTheDocument();
    expect(savedData(store).bookings).toHaveLength(demoData.bookings.length);
  });

  it('blocks a solo-only dog on a group walk', async () => {
    const { user } = renderApp(FREE_NOW);
    await user.selectOptions(screen.getByLabelText('Viewing as'), 'owner_marte');
    await user.click(screen.getByRole('checkbox', { name: 'Freya' }));
    expect(screen.getByRole('radio', { name: '30 min 199 kr' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: '60 min 299 kr' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: '60 min solo 349 kr' })).toBeEnabled();
    expect(screen.getByText('Freya can only join a solo walk.')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Saga' }));
    expect(screen.getByRole('radio', { name: '60 min solo 349 kr' })).toBeDisabled();
    expect(screen.getByText('Solo walks are for one dog.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Book a walk' })).toBeDisabled();
  });
});

describe('owner cancellation', () => {
  it('cancels for free before the deadline', async () => {
    const store = memoryStore();
    const { user } = renderApp(FREE_NOW, store);
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    const card = screen.getByRole('article', { name: /Thu 3 Dec/ });
    await user.click(within(card).getByRole('button', { name: 'Cancel' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Cancel for free?');
    expect(dialog).toHaveTextContent("You won't be charged.");
    expect(within(dialog).getByRole('button', { name: 'Cancel for free' })).not.toHaveClass('btn-danger');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel for free' }));

    expect(screen.queryByRole('article', { name: /Thu 3 Dec/ })).not.toBeInTheDocument();
    const saved = savedData(store);
    const booking = saved.bookings.find((item) => item.id === 'book_thu_astrid');
    const walk = saved.walks.find((item) => item.id === booking?.walkId);
    expect(booking?.status).toBe('cancelled');
    expect(booking?.status).toBe(classifyCancellation(walk!.date, FREE_NOW));
    expect(amountOwed(booking!)).toBe(0);
    expect(screen.getByRole('button', { name: /December so far/ })).toHaveTextContent('398 kr');
    expect(monthlyAmountOwed('owner_astrid', 2026, 12, saved.bookings, saved.walks)).toBe(398);
  });

  it('charges a late cancel after the deadline', async () => {
    const store = memoryStore();
    const { user } = renderApp(LATE_NOW, store);
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    await user.click(within(screen.getByRole('article', { name: /Thu 3 Dec/ })).getByRole('button', { name: 'Cancel' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent("Late cancel, you'll be charged 498 NOK");
    expect(within(dialog).getByRole('button', { name: 'Cancel this walk' })).toHaveClass('btn-danger');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel this walk' }));

    const saved = savedData(store);
    const booking = saved.bookings.find((item) => item.id === 'book_thu_astrid');
    const walk = saved.walks.find((item) => item.id === booking?.walkId);
    expect(booking?.status).toBe('late_cancel');
    expect(booking?.status).toBe(classifyCancellation(walk!.date, LATE_NOW));
    expect(amountOwed(booking!)).toBe(498);
    expect(screen.getByRole('button', { name: /December so far/ })).toHaveTextContent('896 kr');
    expect(monthlyAmountOwed('owner_astrid', 2026, 12, saved.bookings, saved.walks)).toBe(896);

    await user.click(screen.getByRole('button', { name: /December so far/ }));
    const sheet = screen.getByRole('dialog');
    expect(sheet).toHaveTextContent('Late cancel');
    expect(sheet).toHaveTextContent('Thu 3 Dec');
    expect(sheet).toHaveTextContent('Pay by Vipps or invoice as usual');
    expect(sheet).toHaveTextContent('896 kr');
  });
});

describe('monthly total', () => {
  it('lists the walks and late cancels behind the month total', async () => {
    const { user } = renderApp(FREE_NOW);
    await user.selectOptions(screen.getByLabelText('Viewing as'), 'owner_liv');
    await user.click(screen.getByRole('button', { name: 'My walks' }));

    const expected = monthlyAmountOwed('owner_liv', 2026, 12, demoData.bookings, demoData.walks);
    expect(expected).toBe(1095);
    const card = screen.getByRole('button', { name: /December so far/ });
    expect(card).toHaveTextContent('1 late cancel');
    expect(card).toHaveTextContent(formatKr(expected));

    await user.click(card);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Late cancel');
    expect(dialog).toHaveTextContent('Bjørn');
    expect(dialog).toHaveTextContent(formatKr(expected));
    expect(dialog).toHaveTextContent('Pay by Vipps or invoice as usual');
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));

    await user.click(screen.getByRole('button', { name: 'This month' }));
    expect(screen.getByRole('heading', { name: 'December so far' })).toBeInTheDocument();
    expect(screen.getByText('Late cancel')).toBeInTheDocument();
    expect(screen.getByText('Pay by Vipps or invoice as usual')).toBeInTheDocument();
    expect(screen.getByText(formatKr(expected))).toBeInTheDocument();
  });
});

describe('rule copy', () => {
  it('has a plain-language sentence for every booking rule', () => {
    expect(Object.keys(VIOLATION_FALLBACK)).toHaveLength(12);
    for (const message of Object.values(VIOLATION_FALLBACK)) {
      expect(message.endsWith('.')).toBe(true);
      expect(message.length).toBeGreaterThan(10);
    }
  });
});
