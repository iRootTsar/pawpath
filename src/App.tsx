import { useState } from 'react';
import { loadDemoState } from './storage';
import type { PawPathData } from './types';
import './App.css';

type Role = 'owner' | 'walker' | 'admin';

const ROLE_KEY = 'pawpath.role';

const ROLES: { id: Role; label: string }[] = [
  { id: 'owner', label: 'Owner' },
  { id: 'walker', label: 'Walker' },
  { id: 'admin', label: 'Admin' },
];

const COPY: Record<Role, { title: string; body: string; who: string }> = {
  owner: {
    title: 'Owner',
    body: 'Booking a slot, seeing who has your dog, and the month’s total will live here.',
    who: 'Demo owner, for example Astrid Bakke.',
  },
  walker: {
    title: 'Walker',
    body: 'Today’s walks, check-in, a note, and a photo will live here.',
    who: 'Demo walker, for example Jonas Berg.',
  },
  admin: {
    title: 'Admin',
    body: 'The week, the walkers, and what each owner owes will live here.',
    who: 'Ingrid Haugen, Fjord Paws.',
  },
};

function readRole(): Role {
  try {
    const saved = localStorage.getItem(ROLE_KEY);
    if (saved === 'owner' || saved === 'walker' || saved === 'admin') return saved;
  } catch {
    // Private mode: stay on the owner placeholder.
  }
  return 'owner';
}

function rememberRole(role: Role) {
  try {
    localStorage.setItem(ROLE_KEY, role);
  } catch {
    // The switcher still works for this visit.
  }
}

export function App() {
  const [role, setRole] = useState<Role>(readRole);
  const [data] = useState<PawPathData>(loadDemoState);
  const copy = COPY[role];

  return (
    <div className="app">
      <header className="masthead">
        <div className="brand">
          <span className="sun" aria-hidden="true" />
          <div>
            <p className="eyebrow">Fjord Paws · Oslo</p>
            <h1>PawPath</h1>
          </div>
        </div>
        <p className="tagline">Weekday walks for the neighbourhood dogs.</p>
      </header>

      <nav className="roles" aria-label="Role">
        {ROLES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={role === item.id}
            onClick={() => {
              setRole(item.id);
              rememberRole(item.id);
            }}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <main>
        <section className="placeholder" aria-labelledby="role-heading">
          <p className="kicker">Coming next</p>
          <h2 id="role-heading">{copy.title}</h2>
          <p>{copy.body}</p>
          <p className="who">{copy.who}</p>
          <p className="meta">
            Demo data in this browser: {data.owners.length} owners, {data.dogs.length} dogs,{' '}
            {data.walkers.length} walkers.
          </p>
        </section>
      </main>

      <p className="foot">No login. The role switcher is only a demo control.</p>
    </div>
  );
}
