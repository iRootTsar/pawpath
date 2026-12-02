import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { VIOLATION_FALLBACK } from './booking';
import { dotJoin, formatKr, formatSlot, osloCalendar } from './format';
import { amountOwed, classifyCancellation, monthlyAmountOwed } from './rules';
import { buildDemoData, demoData } from './seed';
import { STORAGE_KEY, type KeyValueStore } from './storage';
import type { PawPathData } from './types';

const FREE_NOW = new Date('2026-12-02T06:00:00.000Z');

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
    expect(screen.getByRole('navigation', { name: 'Demo controls' })).toContainElement(switcher);
    expect(within(switcher).getByRole('radio', { name: 'Owner' })).toBeChecked();
    expect(within(switcher).getByRole('radio', { name: 'Walker' })).toBeInTheDocument();
    expect(within(switcher).getByRole('radio', { name: 'Admin' })).toBeInTheDocument();
    expect(switcher.compareDocumentPosition(logo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(logo.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const viewing = screen.getByLabelText('Viewing as');
    expect(viewing.compareDocumentPosition(logo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(viewing).toHaveValue('owner_astrid');
    expect(screen.getByText('Day')).toBeInTheDocument();
    expect(screen.queryByText(/Day, week/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(demoData.owners.length);

    const walker = screen.getByRole('radio', { name: 'Walker' });
    walker.focus();
    expect(walker).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Admin' })).toBeChecked();
    expect(screen.getByRole('heading', { name: 'Schedule' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /needs a walker/ })).toBeInTheDocument();
    expect(screen.queryByText(/coming next/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Walker' }));
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Book a walk' })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'PawPath' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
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
    expect(screen.getByRole('button', { name: /Book 2 dogs · 298/ })).toBeDisabled();
    expect(screen.getByText('Free cancellation until 20:00 the evening before')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: '60 min 299 kr' }));
    expect(screen.getByText('Luna 299 + Tassen 199')).toBeInTheDocument();
    expect(screen.getByText('(100 kr off extra dog)')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: formatSlot('8-10') }));
    await user.click(screen.getByRole('button', { name: /Book 2 dogs · 498/ }));

    expect(screen.getByRole('status')).toHaveTextContent('Booked! See it in My walks');
    expect(screen.getByRole('heading', { name: 'My walks' })).toBeInTheDocument();
    const booked = screen.getByRole('article', { name: /Mon 7 Dec/ });
    expect(within(booked).getByText('Walker to be assigned')).toBeInTheDocument();
    expect(within(booked).getByText('Confirmed')).toBeInTheDocument();

    expect(screen.getAllByText('Confirmed').length).toBeGreaterThan(1);
    const illustrated = screen.getByText(/kept a steady pace/).closest('article');
    expect(illustrated).toBeTruthy();
    expect(within(illustrated as HTMLElement).getByRole('img', { name: /Photo from / })).toHaveAttribute(
      'src',
      expect.stringContaining('data:image'),
    );
    expect(within(illustrated as HTMLElement).getByText(/In \d{2}:\d{2}/)).toBeInTheDocument();
    expect(within(illustrated as HTMLElement).getByText('Walked ✓')).toBeInTheDocument();

    const seedIds = new Set(buildDemoData(FREE_NOW).bookings.map((booking) => booking.id));
    const created = savedData(store).bookings.find((booking) => !seedIds.has(booking.id));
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
    await user.click(screen.getByRole('radio', { name: 'Thursday 3 December' }));
    await user.click(screen.getByRole('radio', { name: '60 min 299 kr' }));
    expect(screen.getByRole('radio', { name: dotJoin(formatSlot('8-10'), 'full') })).toBeDisabled();
    expect(screen.getByText('That walk is full.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Book for 299/ })).toBeDisabled();
    expect(savedData(store).bookings).toHaveLength(buildDemoData(FREE_NOW).bookings.length);

    await user.click(screen.getByRole('radio', { name: 'Wednesday 2 December' }));
    expect(screen.getByText('Luna is already booked on this walk.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: dotJoin(formatSlot('8-10'), 'booked') })).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: '30 min 199 kr' }));
    expect(screen.getByText('Luna is already booked in that time slot.')).toBeInTheDocument();
    expect(savedData(store).bookings).toHaveLength(buildDemoData(FREE_NOW).bookings.length);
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
    const solo = screen.getByRole('radio', { name: '60 min solo 349 kr' });
    expect(solo).toBeDisabled();
    expect(solo).toHaveAccessibleDescription('Solo walks are for one dog.');
    expect(screen.getByText('Solo walks are for one dog.')).toHaveClass('opt-hint');
    expect(screen.getByRole('status')).not.toHaveTextContent('Solo walks are for one dog.');
    expect(screen.getByRole('button', { name: 'Book a walk' })).toBeDisabled();
  });

  it('hides another slot’s reason once the chosen slot can be booked', async () => {
    const { user } = renderApp(FREE_NOW);
    await user.click(screen.getByRole('checkbox', { name: 'Luna' }));
    await user.click(screen.getByRole('radio', { name: 'Thursday 3 December' }));
    await user.click(screen.getByRole('radio', { name: '60 min 299 kr' }));
    expect(screen.getByText('That walk is full.')).toHaveClass('slot-note');
    await user.click(screen.getByRole('radio', { name: formatSlot('15-17') }));
    expect(screen.getByRole('button', { name: /Book for 299/ })).toBeEnabled();
    expect(screen.queryByText('That walk is full.')).not.toBeInTheDocument();
  });
});

describe('owner cancellation', () => {
  it('cancels for free before the deadline', async () => {
    const store = memoryStore();
    const { user } = renderApp(FREE_NOW, store);
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    const later = screen.getByRole('article', { name: /Tue 8 Dec/ });
    await user.click(within(later).getByRole('button', { name: 'Cancel' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Cancel for free?');
    expect(dialog).toHaveTextContent("You won't be charged.");
    expect(within(dialog).getByRole('button', { name: 'Cancel for free' })).not.toHaveClass('btn-danger');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel for free' }));

    expect(screen.queryByRole('article', { name: /Tue 8 Dec/ })).not.toBeInTheDocument();
    const saved = savedData(store);
    const booking = saved.bookings.find((item) => item.dogIds.join() === 'dog_luna' && saved.walks.find((walk) => walk.id === item.walkId)?.date === '2026-12-08');
    const walk = saved.walks.find((item) => item.id === booking?.walkId);
    expect(booking?.status).toBe('cancelled');
    expect(booking?.status).toBe(classifyCancellation(walk!.date, FREE_NOW));
    expect(amountOwed(booking!)).toBe(0);
    const owed = monthlyAmountOwed('owner_astrid', 2026, 12, saved.bookings, saved.walks);
    expect(screen.getByRole('button', { name: /December ·/ }).textContent?.replaceAll('\u00a0', ' ')).toContain(
      formatKr(owed).replaceAll('\u00a0', ' '),
    );
  });

  it('charges a late cancel after the deadline', async () => {
    const store = memoryStore();
    const { user } = renderApp(FREE_NOW, store);
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    const today = screen.getByRole('article', { name: /Wed 2 Dec/ });
    await user.click(within(today).getByRole('button', { name: 'Cancel' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent("Late cancel, you'll be charged 498 NOK");
    expect(within(dialog).getByRole('button', { name: 'Cancel this walk' })).toHaveClass('btn-danger');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel this walk' }));

    const saved = savedData(store);
    const booking = saved.bookings.find((item) => item.dogIds.join() === 'dog_luna,dog_tassen' && saved.walks.find((walk) => walk.id === item.walkId)?.date === '2026-12-02');
    const walk = saved.walks.find((item) => item.id === booking?.walkId);
    expect(booking?.status).toBe('late_cancel');
    expect(booking?.status).toBe(classifyCancellation(walk!.date, FREE_NOW));
    expect(amountOwed(booking!)).toBe(498);
    const owed = monthlyAmountOwed('owner_astrid', 2026, 12, saved.bookings, saved.walks);
    expect(screen.getByRole('button', { name: /December ·/ }).textContent?.replaceAll('\u00a0', ' ')).toContain(
      formatKr(owed).replaceAll('\u00a0', ' '),
    );

    await user.click(screen.getByRole('button', { name: /December ·/ }));
    const sheet = screen.getByRole('dialog');
    expect(sheet).toHaveTextContent('Late cancel');
    expect(sheet).toHaveTextContent('December total');
    expect(sheet).toHaveTextContent('Wed 2 Dec');
    expect(sheet).toHaveTextContent('Pay by Vipps or invoice as usual');
    expect(sheet.textContent?.replaceAll('\u00a0', ' ')).toContain(formatKr(owed).replaceAll('\u00a0', ' '));
  });
});

describe('monthly total', () => {
  it('lists the walks and late cancels behind the month total', async () => {
    const { user } = renderApp(FREE_NOW);
    await user.selectOptions(screen.getByLabelText('Viewing as'), 'owner_liv');
    await user.click(screen.getByRole('button', { name: 'My walks' }));

    const seeded = buildDemoData(FREE_NOW);
    const month = osloCalendar(FREE_NOW);
    const expected = monthlyAmountOwed('owner_liv', month.year, month.month, seeded.bookings, seeded.walks);
    expect(expected).toBeGreaterThan(0);
    const card = screen.getByRole('button', { name: /December ·/ });
    expect(card).toHaveTextContent('1 late cancel');
    expect(card.textContent?.replaceAll('\u00a0', ' ')).toContain(formatKr(expected).replaceAll('\u00a0', ' '));
    expect(card).not.toHaveTextContent('so far');

    await user.click(card);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'December' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Late cancel');
    expect(dialog).toHaveTextContent('Upcoming');
    expect(dialog).toHaveTextContent('December total');
    expect(dialog).toHaveTextContent('Bjørn');
    expect(dialog.textContent?.replaceAll('\u00a0', ' ')).toContain(formatKr(expected).replaceAll('\u00a0', ' '));
    expect(dialog).toHaveTextContent('Pay by Vipps or invoice as usual');
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));

    await user.click(screen.getByRole('button', { name: 'This month' }));
    expect(screen.getByRole('heading', { name: 'December' })).toBeInTheDocument();
    expect(screen.getByText('December total')).toBeInTheDocument();
    expect(screen.getAllByText('Late cancel').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Upcoming').length).toBeGreaterThan(0);
    expect(screen.getByText('Pay by Vipps or invoice as usual')).toBeInTheDocument();
    expect(screen.getByText((_content, element) => element?.textContent?.replaceAll('\u00a0', ' ') === formatKr(expected).replaceAll('\u00a0', ' ') || false)).toBeInTheDocument();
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
