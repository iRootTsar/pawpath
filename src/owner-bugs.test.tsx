import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { dotJoin, formatKr, formatSlot, formatWalkDay } from './format';
import { buildDemoData } from './seed';
import { STORAGE_KEY, loadState, saveState, type KeyValueStore } from './storage';
import type { PawPathData } from './types';

const MORNING = new Date('2026-12-02T06:00:00.000Z');
const JUST_BEFORE_DEADLINE = new Date('2026-12-02T18:59:50.000Z');
const AFTERNOON = new Date('2026-12-02T13:00:00.000Z');
const MID_MORNING = new Date('2026-12-02T08:30:00.000Z');
const LATE_MORNING = new Date('2026-12-02T10:55:00.000Z');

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

function savedData(store: { raw(): string | null }): PawPathData {
  return JSON.parse(store.raw() ?? '{}').data as PawPathData;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('booking hints', () => {
  it('asks for a dog once the day, length, and slot are chosen', async () => {
    const user = userEvent.setup();
    render(<App now={MORNING} store={memoryStore()} />);
    await user.click(screen.getByRole('radio', { name: 'Monday 7 December' }));
    await user.click(screen.getByRole('radio', { name: '60 min 299 kr' }));
    await user.click(screen.getByRole('radio', { name: formatSlot('8-10') }));
    expect(screen.getByRole('status')).toHaveTextContent('Pick at least one dog.');
    expect(screen.getByRole('button', { name: 'Book a walk' })).toBeDisabled();
  });

  it('hides the free-cancellation note once that walk’s deadline has passed', async () => {
    const user = userEvent.setup();
    render(<App now={MORNING} store={memoryStore()} />);
    await user.click(screen.getByRole('radio', { name: 'Wednesday 2 December' }));
    expect(screen.queryByText('Free cancellation until 20:00 the evening before')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Monday 7 December' }));
    expect(screen.getByText('Free cancellation until 20:00 the evening before')).toBeInTheDocument();
  });

  it('keeps thousands and kr on one line', () => {
    expect(formatKr(1494)).toBe('1\u00a0494\u00a0kr');
  });
});

describe('cancel timing', () => {
  it('asks again when a free cancel becomes late before it is confirmed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(JUST_BEFORE_DEADLINE);
    const user = userEvent.setup();
    const store = memoryStore();
    render(<App store={store} />);
    await user.selectOptions(screen.getByLabelText('Viewing as'), 'owner_erik');
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    const card = screen.getByRole('article', { name: /Thu 3 Dec/ });
    await user.click(within(card).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Cancel for free?');
    expect(screen.getByRole('dialog')).toHaveTextContent("You won't be charged.");

    vi.setSystemTime(new Date(JUST_BEFORE_DEADLINE.getTime() + 15_000));
    await user.click(screen.getByRole('button', { name: 'Cancel for free' }));

    expect(screen.getByRole('dialog')).toHaveTextContent("Late cancel, you'll be charged 299 NOK");
    const stillBooked = savedData(store).bookings.find((booking) => {
      const walk = savedData(store).walks.find((item) => item.id === booking.walkId);
      return booking.ownerId === 'owner_erik' && walk?.date === '2026-12-03';
    });
    expect(stillBooked?.status).toBe('booked');

    await user.click(screen.getByRole('button', { name: 'Cancel this walk' }));
    const cancelled = savedData(store).bookings.find((booking) => booking.id === stillBooked?.id);
    expect(cancelled?.status).toBe('late_cancel');
    expect(cancelled?.price).toBe(299);
  });

  it('does not turn another tab’s free cancel into a late cancel', async () => {
    const user = userEvent.setup();
    const store = memoryStore();
    render(<App now={new Date('2026-12-02T19:30:00.000Z')} store={store} />);
    await user.selectOptions(screen.getByLabelText('Viewing as'), 'owner_erik');
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    const card = screen.getByRole('article', { name: /Thu 3 Dec/ });

    const current = savedData(store);
    const bookings = current.bookings.map((booking) => {
      const walk = current.walks.find((item) => item.id === booking.walkId);
      if (booking.ownerId === 'owner_erik' && walk?.date === '2026-12-03') {
        return { ...booking, status: 'cancelled' as const };
      }
      return booking;
    });
    saveState(
      { ...current, bookings: [...bookings, { ...current.bookings[0], id: 'book_from_other_tab' }] },
      store,
    );

    await user.click(within(card).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Cancel this walk' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('This walk was already cancelled.');

    const after = savedData(store);
    const row = after.bookings.find((booking) => {
      const walk = after.walks.find((item) => item.id === booking.walkId);
      return booking.ownerId === 'owner_erik' && walk?.date === '2026-12-03';
    });
    expect(row?.status).toBe('cancelled');
    expect(after.bookings.some((booking) => booking.id === 'book_from_other_tab')).toBe(true);
  });

  it('refreshes when another tab writes the demo', async () => {
    const user = userEvent.setup();
    const store = memoryStore();
    render(<App now={MORNING} store={store} />);
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    expect(screen.getByRole('article', { name: /Wed 2 Dec/ })).toBeInTheDocument();

    const current = savedData(store);
    saveState(
      {
        ...current,
        bookings: current.bookings.map((booking) => {
          const walk = current.walks.find((item) => item.id === booking.walkId);
          if (booking.ownerId === 'owner_astrid' && walk?.date === '2026-12-02') {
            return { ...booking, status: 'cancelled' as const };
          }
          return booking;
        }),
      },
      store,
    );
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
    });
    expect(screen.queryByRole('article', { name: /Wed 2 Dec/ })).not.toBeInTheDocument();
  });
});

describe('today’s slots', () => {
  it('hides a slot once it has ended and disables one that has started', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(AFTERNOON);
    const user = userEvent.setup();
    const afternoon = render(<App store={memoryStore()} />);
    await user.click(screen.getByRole('radio', { name: 'Wednesday 2 December' }));
    await user.click(screen.getByRole('radio', { name: '60 min 299 kr' }));
    expect(screen.queryByRole('radio', { name: formatSlot('8-10') })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: formatSlot('11-13') })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: formatSlot('15-17') })).toBeEnabled();
    afternoon.unmount();

    vi.setSystemTime(MID_MORNING);
    render(<App store={memoryStore()} />);
    await user.click(screen.getByRole('radio', { name: 'Wednesday 2 December' }));
    await user.click(screen.getByRole('radio', { name: '60 min 299 kr' }));
    expect(screen.getByRole('radio', { name: dotJoin(formatSlot('8-10'), 'started') })).toBeDisabled();
    expect(screen.queryByText(`${formatSlot('8-10')} has already started.`)).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: formatSlot('15-17') }));
    expect(screen.queryByText(`${formatSlot('8-10')} has already started.`)).not.toBeInTheDocument();
    expect(screen.queryByText('That walk is full.')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: formatSlot('15-17') })).toBeEnabled();
  });

  it('tags a finished slot today as Walked and leaves a later walk Upcoming', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(LATE_MORNING);
    const user = userEvent.setup();
    render(<App store={memoryStore()} />);
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    const card = screen.getByRole('article', { name: /Wed 2 Dec/ });
    expect(within(card).getByText('Walked ✓')).toBeInTheDocument();
    expect(screen.getByText('Past').compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /December ·/ }));
    const dialog = screen.getByRole('dialog');
    const today = dotJoin(formatWalkDay('2026-12-02'), formatSlot('8-10'));
    const row = within(dialog).getByText(today).closest('li');
    expect(row).toBeTruthy();
    expect(within(row as HTMLElement).getByText('Walked ✓')).toHaveClass('tag-g');
    expect(within(row as HTMLElement).queryByText('Done')).not.toBeInTheDocument();
    expect(within(row as HTMLElement).queryByText('Upcoming')).not.toBeInTheDocument();
    expect(within(dialog).getAllByText('Upcoming').length).toBeGreaterThan(0);
  });

  it('keeps today’s walk under Upcoming with a Today tag until checkout or the slot ends', async () => {
    const user = userEvent.setup();
    const morning = render(<App now={MORNING} store={memoryStore()} />);
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    const card = screen.getByRole('article', { name: /Wed 2 Dec/ });
    expect(within(card).getByText('Today')).toBeInTheDocument();
    expect(screen.getByText('Upcoming').compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(screen.getByText('Past')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /December ·/ }));
    const row = within(screen.getByRole('dialog'))
      .getByText(dotJoin(formatWalkDay('2026-12-02'), formatSlot('8-10')))
      .closest('li');
    expect(within(row as HTMLElement).getByText('Today')).toBeInTheDocument();
    expect(within(row as HTMLElement).queryByText('Walked ✓')).not.toBeInTheDocument();
    morning.unmount();

    const store = memoryStore();
    const data = buildDemoData(MORNING);
    const walk = data.walks.find(
      (item) =>
        item.date === '2026-12-02' &&
        item.slot === '8-10' &&
        data.bookings.some((booking) => booking.walkId === item.id && booking.ownerId === 'owner_astrid' && booking.status === 'booked'),
    );
    data.checkIns.push({
      id: 'check_today',
      walkId: walk!.id,
      startedAt: '2026-12-02T06:10:00.000Z',
      endedAt: '2026-12-02T06:40:00.000Z',
      photo: null,
      note: 'Home early.',
    });
    saveState(data, store, '2026-12-02');
    render(<App now={MORNING} store={store} />);
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    const finished = screen.getByRole('article', { name: /Wed 2 Dec/ });
    expect(within(finished).getByText('Walked ✓')).toBeInTheDocument();
    expect(screen.getByText('Past').compareDocumentPosition(finished) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /December ·/ }));
    const done = within(screen.getByRole('dialog'))
      .getByText(dotJoin(formatWalkDay('2026-12-02'), formatSlot('8-10')))
      .closest('li');
    expect(within(done as HTMLElement).getByText('Walked ✓')).toHaveClass('tag-g');
    expect(within(done as HTMLElement).queryByText('Done')).not.toBeInTheDocument();
    expect(within(done as HTMLElement).queryByText('Today')).not.toBeInTheDocument();
  });
});

describe('a new day', () => {
  it('rebuilds the demo when the stored day is not today', async () => {
    const user = userEvent.setup();
    const store = memoryStore();
    saveState(buildDemoData(new Date('2026-12-02T12:00:00.000Z')), store, '2026-12-02');
    render(<App now={new Date('2027-01-13T12:00:00.000Z')} store={store} />);
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    const card = screen.getByRole('button', { name: /January ·/ });
    expect(card.textContent ?? '').not.toMatch(/· 0 walks/);
    expect(screen.queryByText('No walks booked yet')).not.toBeInTheDocument();
    expect(JSON.parse(store.raw() ?? '{}').anchor).toBe('2027-01-13');
  });

  it('resets the demo from the role bar', async () => {
    const user = userEvent.setup();
    const store = memoryStore();
    render(<App now={MORNING} store={store} />);
    const current = savedData(store);
    saveState({ ...current, bookings: [...current.bookings, { ...current.bookings[0], id: 'book_extra' }] }, store);
    await user.click(screen.getByRole('button', { name: 'Reset demo data' }));
    const after = loadState(store);
    expect(after.bookings.some((booking) => booking.id === 'book_extra')).toBe(false);
    expect(after.bookings).toHaveLength(buildDemoData(MORNING).bookings.length);
  });
});
