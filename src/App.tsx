import { useEffect, useState } from 'react';
import { bookWalk, type BookInput } from './booking';
import { AdminSchedule } from './components/AdminSchedule';
import { OwnerApp } from './components/OwnerApp';
import { WalkerApp } from './components/WalkerApp';
import { osloIsoDate } from './format';
import { buildDemoData, buildInitialSeen } from './seed';
import { SEEN_KEY, loadSeen, markSeen, saveSeen, type SeenState } from './seen';
import { STORAGE_KEY, loadDemoForToday, loadState, reseedDemo, saveState, type KeyValueStore } from './storage';
import type { PawPathData } from './types';

type Role = 'owner' | 'walker' | 'admin';

const ROLE_KEY = 'pawpath.role';
const OWNER_KEY = 'pawpath.owner';
const WALKER_KEY = 'pawpath.walker';

const ROLES: { id: Role; label: string }[] = [
  { id: 'owner', label: 'Owner' },
  { id: 'walker', label: 'Walker' },
  { id: 'admin', label: 'Admin' },
];

export interface AppProps {
  /** Fixed clock for tests. The live app reads the current time. */
  now?: Date;
  /** Demo storage. Defaults to localStorage. */
  store?: KeyValueStore;
}

function browserStore(): KeyValueStore {
  return localStorage;
}

function readRole(): Role {
  try {
    const saved = localStorage.getItem(ROLE_KEY);
    if (saved === 'owner' || saved === 'walker' || saved === 'admin') return saved;
  } catch {
    // Private mode stays on the owner screens.
  }
  return 'owner';
}

function readId(key: string, ids: string[], fallback: string): string {
  try {
    const saved = localStorage.getItem(key);
    if (saved && ids.includes(saved)) return saved;
  } catch {
    // Fall through to the first person.
  }
  return fallback;
}

function storageError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  const code = typeof error === 'object' && error && 'code' in error ? Number((error as { code: number }).code) : 0;
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014) {
    return "This phone is out of space, so that wasn't saved.";
  }
  return "Couldn't save that just now. Try again.";
}

export function App({ now, store }: AppProps = {}) {
  const clock = () => now ?? new Date();
  const memory = store ?? browserStore();
  const [role, setRole] = useState<Role>(readRole);
  const [notice, setNotice] = useState<string | null>(null);
  const [data, setData] = useState<PawPathData>(() => {
    const instant = now ?? new Date();
    try {
      const before = memory.getItem(STORAGE_KEY);
      const next = loadDemoForToday(memory, instant);
      if (memory.getItem(STORAGE_KEY) !== before) {
        saveSeen(memory, buildInitialSeen(next, osloIsoDate(instant)));
      }
      return next;
    } catch {
      return buildDemoData(instant);
    }
  });
  const [seen, setSeen] = useState<SeenState>(() => {
    const fresh = buildInitialSeen(data, osloIsoDate(now ?? new Date()));
    try {
      return loadSeen(memory, fresh);
    } catch {
      return fresh;
    }
  });
  const [ownerId, setOwnerId] = useState(() => readId(OWNER_KEY, data.owners.map((item) => item.id), data.owners[0]?.id ?? ''));
  const [walkerId, setWalkerId] = useState(() =>
    readId(WALKER_KEY, data.walkers.map((item) => item.id), data.walkers[0]?.id ?? ''),
  );

  useEffect(() => {
    if (!data.owners.some((owner) => owner.id === ownerId) && data.owners[0]) setOwnerId(data.owners[0].id);
  }, [data.owners, ownerId]);

  useEffect(() => {
    if (!data.walkers.some((walker) => walker.id === walkerId) && data.walkers[0]) setWalkerId(data.walkers[0].id);
  }, [data.walkers, walkerId]);

  useEffect(() => {
    try {
      localStorage.setItem(OWNER_KEY, ownerId);
    } catch {
      // The picker still works for this visit.
    }
  }, [ownerId]);

  useEffect(() => {
    try {
      localStorage.setItem(WALKER_KEY, walkerId);
    } catch {
      // The picker still works for this visit.
    }
  }, [walkerId]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEY && event.key !== SEEN_KEY && event.key !== null) return;
      const instant = clock();
      try {
        const next = loadState(memory, buildDemoData(instant));
        setData(next);
        setSeen(loadSeen(memory, buildInitialSeen(next, osloIsoDate(instant))));
      } catch {
        // Keep what this tab is already showing.
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [memory]);

  function chooseRole(next: Role) {
    setRole(next);
    try {
      localStorage.setItem(ROLE_KEY, next);
    } catch {
      // The switcher still works for this visit.
    }
  }

  function readFresh(): PawPathData {
    try {
      return loadState(memory, buildDemoData(clock()));
    } catch {
      return data;
    }
  }

  function save(next: PawPathData) {
    try {
      saveState(next, memory);
      setNotice(null);
    } catch (error) {
      setNotice(storageError(error));
    }
    setData(next);
  }

  function book(input: BookInput): boolean {
    const fresh = readFresh();
    const result = bookWalk(fresh, input);
    if (!result.ok) {
      setData(fresh);
      return false;
    }
    save(result.data);
    return true;
  }

  function commit(update: (current: PawPathData) => PawPathData) {
    const current = readFresh();
    const next = update(current);
    if (next === current) return;
    save(next);
  }

  function remember(walkId: string) {
    const walk = data.walks.find((item) => item.id === walkId);
    if (!walk) return;
    const next = markSeen(seen, data.bookings, walk, walkerId);
    setSeen(next);
    try {
      saveSeen(memory, next);
    } catch {
      // The flag still clears for this visit.
    }
  }

  function reset() {
    const instant = clock();
    try {
      const next = reseedDemo(memory, instant);
      const fresh = buildInitialSeen(next, osloIsoDate(instant));
      saveSeen(memory, fresh);
      setData(next);
      setSeen(fresh);
      setNotice(null);
    } catch (error) {
      setNotice(storageError(error));
    }
  }

  return (
    <div className={role === 'admin' ? 'app app-wide' : 'app'}>
      <nav className="role-bar" aria-label="Demo controls">
        <div className="role-switch" role="radiogroup" aria-label="Role">
          {ROLES.map((item) => (
            <label key={item.id}>
              <input
                className="hit"
                type="radio"
                name="pawpath-role"
                value={item.id}
                checked={role === item.id}
                onChange={() => chooseRole(item.id)}
              />
              {item.label}
            </label>
          ))}
        </div>
        {role === 'owner' ? (
          <label className="viewer">
            Viewing as
            <select value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
              {data.owners.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {role === 'walker' ? (
          <label className="viewer">
            Viewing as
            <select value={walkerId} onChange={(event) => setWalkerId(event.target.value)}>
              {data.walkers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button type="button" className="reset-demo" onClick={reset}>
          Reset demo data
        </button>
      </nav>
      <main className="screen">
        {/* Stand-in mark. Replace public/logo-mark.svg when the client logo arrives. */}
        <header className="brand">
          <img src={`${import.meta.env.BASE_URL}logo-mark.svg`} width={26} height={40} alt="PawPath" />
          <span className="wordmark">PawPath</span>
        </header>
        {notice ? (
          <p className="save-error" role="alert">
            {notice}
          </p>
        ) : null}
        {role === 'owner' ? (
          <OwnerApp data={data} ownerId={ownerId} now={clock} onBook={book} onRead={readFresh} onSave={save} onSync={setData} />
        ) : null}
        {role === 'walker' ? (
          <WalkerApp data={data} walkerId={walkerId} now={clock} seen={seen} onCommit={commit} onSeen={remember} />
        ) : null}
        {role === 'admin' ? <AdminSchedule data={data} now={clock} onCommit={commit} /> : null}
      </main>
    </div>
  );
}
