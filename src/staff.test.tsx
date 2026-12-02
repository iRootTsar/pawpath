import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { formatSlot, weekDates } from './format';
import { compressPhoto } from './photo';
import { buildDemoData } from './seed';
import { SEEN_KEY } from './seen';
import { STORAGE_KEY, type KeyValueStore } from './storage';
import type { PawPathData } from './types';

vi.mock('./photo', () => ({
  compressPhoto: vi.fn(async () => 'data:image/jpeg;base64,abc'),
}));

const FREE_NOW = new Date('2026-12-02T12:00:00.000Z');

function memoryStore(): KeyValueStore & { raw(): string | null; seen(): string | null } {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    raw: () => values.get(STORAGE_KEY) ?? null,
    seen: () => values.get(SEEN_KEY) ?? null,
  };
}

function savedData(store: { raw(): string | null }): PawPathData {
  return JSON.parse(store.raw() ?? '{}').data as PawPathData;
}

function renderApp(now: Date, store = memoryStore()) {
  const user = userEvent.setup();
  const view = render(<App now={now} store={store} />);
  return { user, store, ...view };
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(compressPhoto).mockClear();
});

describe('admin schedule', () => {
  it('assigns a free walker and blocks one who already has the slot', async () => {
    const store = memoryStore();
    const { user } = renderApp(FREE_NOW, store);
    const seeded = buildDemoData(FREE_NOW);
    const friday = seeded.walks.filter((walk) => walk.date === '2026-12-04' && walk.slot === '11-13');
    const open = friday.find((walk) => !walk.walkerId);
    const busy = friday.find((walk) => walk.walkerId);
    const free = seeded.walkers.find((walker) => walker.id !== busy?.walkerId);
    expect(open && busy && free).toBeTruthy();

    await user.click(screen.getByRole('radio', { name: 'Admin' }));
    const block = screen.getByRole('article', { name: /11–13 group 60 unassigned/ });
    await user.click(within(block).getByRole('button', { name: /Assign/ }));

    const busyOption = screen.getByRole('option', { name: new RegExp(busy!.walkerName) });
    expect(busyOption).toHaveAttribute('aria-disabled', 'true');
    expect(busyOption).toHaveTextContent('This walker already has a walk in that time slot.');
    await user.click(busyOption);
    expect(savedData(store).walks.find((walk) => walk.id === open!.id)?.walkerId).toBe('');

    await user.click(screen.getByRole('option', { name: free!.name }));
    expect(savedData(store).walks.find((walk) => walk.id === open!.id)).toMatchObject({
      walkerId: free!.id,
      walkerName: free!.name,
    });
    expect(JSON.parse(store.raw() ?? '{}').modified).toBe(true);
    expect(screen.getByText('All walks have a walker ✓')).toBeInTheDocument();
  });
});

describe('walker today', () => {
  it('shows a changed walk and clears the flag when the card is opened', async () => {
    const store = memoryStore();
    const { user } = renderApp(FREE_NOW, store);
    await user.click(screen.getByRole('radio', { name: 'Walker' }));
    expect(screen.getByLabelText('Viewing as')).toHaveValue('walker_jonas');

    const morning = screen.getByRole('article', { name: new RegExp(formatSlot('8-10')) });
    expect(within(morning).getByText('Changed')).toBeInTheDocument();
    expect(within(morning).getByText('Assigned to you by Ingrid')).toBeInTheDocument();
    await user.click(within(morning).getByRole('heading', { name: formatSlot('8-10') }));
    expect(within(morning).queryByText('Changed')).not.toBeInTheDocument();

    const afternoon = screen.getByRole('article', { name: new RegExp(formatSlot('15-17')) });
    expect(within(afternoon).getByText('Booking cancelled: Tassen')).toBeInTheDocument();
    expect(within(afternoon).getByText('Walked ✓')).toBeInTheDocument();
    await user.click(within(afternoon).getByRole('heading', { name: formatSlot('15-17') }));
    expect(within(afternoon).queryByText('Changed')).not.toBeInTheDocument();
    expect(within(afternoon).queryByText('Booking cancelled: Tassen')).not.toBeInTheDocument();

    const seen = JSON.parse(store.seen() ?? '{}') as { byWalker: Record<string, Record<string, { bookings: { dogIds: string[]; status: string }[] }>> };
    const snapshots = Object.values(seen.byWalker.walker_jonas ?? {});
    const tassen = snapshots
      .flatMap((item) => item.bookings)
      .find((booking) => booking.dogIds.length === 1 && booking.dogIds[0] === 'dog_tassen');
    expect(tassen?.status).toBe('cancelled');
  });

  it('flags a walk that was just assigned, until the walker opens it', async () => {
    const store = memoryStore();
    const { user } = renderApp(FREE_NOW, store);
    const seeded = buildDemoData(FREE_NOW);
    const friday = seeded.walks.filter((walk) => walk.date === '2026-12-04' && walk.slot === '11-13');
    const busyId = friday.find((walk) => walk.walkerId)?.walkerId;
    const free = seeded.walkers.find((walker) => walker.id !== busyId && walker.id !== 'walker_jonas');
    expect(free).toBeTruthy();

    await user.click(screen.getByRole('radio', { name: 'Admin' }));
    const block = screen.getByRole('article', { name: /11–13 group 60 unassigned/ });
    await user.click(within(block).getByRole('button', { name: /Assign/ }));
    await user.click(screen.getByRole('option', { name: free!.name }));

    await user.click(screen.getByRole('radio', { name: 'Walker' }));
    await user.selectOptions(screen.getByLabelText('Viewing as'), free!.id);
    await user.click(screen.getByRole('button', { name: 'Week' }));
    const changed = screen.getByText('Assigned to you by Ingrid').closest('article');
    expect(changed).toBeTruthy();
    expect(within(changed as HTMLElement).getByText('Changed')).toBeInTheDocument();
    await user.click(within(changed as HTMLElement).getByRole('heading'));
    expect(within(changed as HTMLElement).queryByText('Changed')).not.toBeInTheDocument();
  });

  it('checks in, then checks out only after a photo', async () => {
    const store = memoryStore();
    const { user } = renderApp(FREE_NOW, store);
    await user.click(screen.getByRole('radio', { name: 'Walker' }));

    const morning = screen.getByRole('article', { name: new RegExp(formatSlot('8-10')) });
    await user.click(within(morning).getByRole('button', { name: 'Check in' }));
    expect(within(morning).getByText('In progress')).toBeInTheDocument();
    const afterCheckIn = savedData(store);
    const morningWalk = afterCheckIn.walks.find(
      (walk) => walk.date === '2026-12-02' && walk.slot === '8-10' && walk.duration === 60,
    );
    expect(morningWalk).toBeTruthy();
    expect(afterCheckIn.checkIns.find((item) => item.walkId === morningWalk?.id)?.startedAt).toBe(FREE_NOW.toISOString());

    const live = screen.getByRole('article', { name: /Freya/ });
    const checkout = within(live).getByRole('button', { name: 'Check out' });
    expect(checkout).toBeDisabled();
    const midday = savedData(store).walks.find(
      (walk) => walk.date === '2026-12-02' && walk.slot === '11-13' && walk.walkerId === 'walker_jonas',
    );
    expect(savedData(store).checkIns.find((item) => item.walkId === midday?.id)?.endedAt).toBeNull();

    const input = within(live).getByLabelText('Add photo');
    expect(input).toHaveAttribute('accept', 'image/*');
    expect(input).toHaveAttribute('capture', 'environment');
    await user.upload(input, new File(['walk'], 'walk.jpg', { type: 'image/jpeg' }));
    expect(compressPhoto).toHaveBeenCalled();
    expect(await within(live).findByRole('img', { name: 'Photo for this walk' })).toBeInTheDocument();
    await user.type(within(live).getByLabelText('Note for the owner'), 'Sunny loop');
    await user.click(within(live).getByRole('button', { name: 'Check out' }));
    expect(within(live).getByText('Walked ✓')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Owner' }));
    await user.selectOptions(screen.getByLabelText('Viewing as'), 'owner_marte');
    await user.click(screen.getByRole('button', { name: 'My walks' }));
    const past = screen.getByRole('article', { name: `Wed 2 Dec ${formatSlot('11-13')} Freya` });
    expect(within(past).getByRole('img', { name: 'Photo from Jonas Berg' })).toHaveAttribute('src', 'data:image/jpeg;base64,abc');
    expect(within(past).getByText('Photo from Jonas Berg')).toBeInTheDocument();
    expect(within(past).getByText(/Sunny loop/)).toBeInTheDocument();
    expect(within(past).getByText(/In \d{2}:\d{2}/)).toBeInTheDocument();
    expect(within(past).getByText(/Out \d{2}:\d{2}/)).toBeInTheDocument();
  });

  it('still lists the week when today is a Saturday', async () => {
    const saturday = new Date('2026-12-05T12:00:00.000Z');
    const seeded = buildDemoData(saturday);
    const week = new Set(weekDates('2026-12-05'));
    const walk = seeded.walks.find((item) => week.has(item.date) && item.walkerId);
    expect(walk).toBeTruthy();
    const { user } = renderApp(saturday);
    await user.click(screen.getByRole('radio', { name: 'Walker' }));
    await user.selectOptions(screen.getByLabelText('Viewing as'), walk!.walkerId);
    expect(screen.getByText('No walks today. Enjoy the fresh air!')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Week' }));
    expect(screen.getAllByRole('article').length).toBeGreaterThan(0);
  });
});

describe('photo storage', () => {
  it('explains when the phone is out of space', async () => {
    const store = memoryStore();
    const realSet = store.setItem;
    store.setItem = (key, value) => {
      if (value.includes('data:image/jpeg;base64,abc')) {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }
      realSet(key, value);
    };
    const { user } = renderApp(FREE_NOW, store);
    await user.click(screen.getByRole('radio', { name: 'Walker' }));
    const live = screen.getByRole('article', { name: /Freya/ });
    await user.upload(within(live).getByLabelText('Add photo'), new File(['walk'], 'walk.jpg', { type: 'image/jpeg' }));
    expect(await within(live).findByRole('img', { name: 'Photo for this walk' })).toBeInTheDocument();
    await user.click(within(live).getByRole('button', { name: 'Check out' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/out of space/i);
    expect(within(live).getByText('Walked ✓')).toBeInTheDocument();
    const saved = savedData(store);
    const midday = saved.walks.find(
      (walk) => walk.date === '2026-12-02' && walk.slot === '11-13' && walk.walkerId === 'walker_jonas',
    );
    expect(saved.checkIns.find((item) => item.walkId === midday?.id)?.endedAt ?? null).toBeNull();
  });
});
