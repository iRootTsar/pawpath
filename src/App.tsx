import { useEffect, useState } from 'react';
import { bookWalk, type BookInput } from './booking';
import { OwnerApp } from './components/OwnerApp';
import { buildDemoData } from './seed';
import { STORAGE_KEY, loadDemoForToday, loadState, reseedDemo, saveState, type KeyValueStore } from './storage';
import type { PawPathData } from './types';

type Role = 'owner' | 'walker' | 'admin';

const ROLE_KEY = 'pawpath.role';
const OWNER_KEY = 'pawpath.owner';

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

function readOwner(data: PawPathData): string {
  try {
    const saved = localStorage.getItem(OWNER_KEY);
    if (saved && data.owners.some((owner) => owner.id === saved)) return saved;
  } catch {
    // Fall through to the first owner.
  }
  return data.owners[0]?.id ?? '';
}

export function App({ now, store }: AppProps = {}) {
  const clock = () => now ?? new Date();
  const memory = store ?? browserStore();
  const [role, setRole] = useState<Role>(readRole);
  const [data, setData] = useState<PawPathData>(() => {
    const instant = now ?? new Date();
    try {
      return loadDemoForToday(memory, instant);
    } catch {
      return buildDemoData(instant);
    }
  });
  const [ownerId, setOwnerId] = useState(() => readOwner(data));

  useEffect(() => {
    if (!data.owners.some((owner) => owner.id === ownerId) && data.owners[0]) {
      setOwnerId(data.owners[0].id);
    }
  }, [data.owners, ownerId]);

  useEffect(() => {
    try {
      localStorage.setItem(OWNER_KEY, ownerId);
    } catch {
      // The picker still works for this visit.
    }
  }, [ownerId]);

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
    } catch {
      // The change stays on screen when storage is full.
    }
    setData(next);
  }

  function book(input: BookInput): string | null {
    const fresh = readFresh();
    const known = new Set(fresh.bookings.map((item) => item.id));
    const result = bookWalk(fresh, input);
    if (!result.ok) {
      setData(fresh);
      return null;
    }
    save(result.data);
    return result.data.bookings.find((item) => !known.has(item.id))?.id ?? null;
  }

  function resetDemo() {
    try {
      setData(reseedDemo(memory, clock()));
    } catch {
      setData(buildDemoData(clock()));
    }
  }

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return;
      try {
        setData(loadState(memory, buildDemoData(clock())));
      } catch {
        // Keep what this tab is already showing.
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [memory]);

  return (
    <div className="app">
      <div className="role-bar">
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
        <button type="button" className="reset-demo" onClick={resetDemo}>
          Reset demo data
        </button>
      </div>
      <main className="screen">
        {/* Stand-in mark. Replace public/logo-mark.svg when the client logo arrives. */}
        <header className="brand">
          <img src={`${import.meta.env.BASE_URL}logo-mark.svg`} width={26} height={40} alt="PawPath" />
          <span className="wordmark">PawPath</span>
        </header>
        {role === 'owner' ? (
          <OwnerApp data={data} ownerId={ownerId} now={clock} onBook={book} onRead={readFresh} onSave={save} onSync={setData} />
        ) : (
          <Later role={role} />
        )}
      </main>
    </div>
  );
}

function Later({ role }: { role: 'walker' | 'admin' }) {
  const title = role === 'walker' ? 'Walker' : 'Admin';
  const body =
    role === 'walker'
      ? "Today's walks, check-in, and photos are coming next."
      : 'The weekly schedule is coming next.';
  return (
    <section className="owner">
      <div className="titlebar">
        <h1>{title}</h1>
      </div>
      <div className="phone-body">
        <p className="later">{body}</p>
      </div>
    </section>
  );
}
