import { useId, useState } from 'react';
import { formatClock, formatSlot, formatWalkDay, osloIsoDate, weekDates } from '../format';
import { SLOTS, bookedDogIds } from '../rules';
import { changeReasons, type SeenState } from '../seen';
import { checkInWalk, checkOutWalk } from '../staff';
import { compressPhoto } from '../photo';
import type { CheckIn, PawPathData, Walk } from '../types';

type Tab = 'today' | 'week';

export function WalkerApp({
  data,
  walkerId,
  now,
  seen,
  onCommit,
  onSeen,
}: {
  data: PawPathData;
  walkerId: string;
  now: () => Date;
  seen: SeenState;
  onCommit: (update: (current: PawPathData) => PawPathData) => void;
  onSeen: (walkId: string) => void;
}) {
  const [tab, setTab] = useState<Tab>('today');
  const today = osloIsoDate(now());
  const walks = data.walks.filter((walk) => walk.walkerId === walkerId);
  const todayWalks = walks
    .filter((walk) => walk.date === today)
    .sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
  const week = new Set(weekDates(today));
  const weekWalks = walks
    .filter((walk) => week.has(walk.date))
    .sort((a, b) => a.date.localeCompare(b.date) || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));

  return (
    <section className="owner">
      <div className="titlebar">
        <h1>{tab === 'today' ? 'Today' : 'This week'}</h1>
      </div>
      <div className="phone-body">
        {tab === 'today' ? (
          todayWalks.length === 0 ? (
            <div className="empty">
              <p>No walks today. Enjoy the fresh air!</p>
            </div>
          ) : (
            todayWalks.map((walk) => (
              <WalkCard key={walk.id} data={data} walk={walk} seen={seen} walkerId={walkerId} now={now} onCommit={onCommit} onSeen={onSeen} />
            ))
          )
        ) : weekWalks.length === 0 ? (
          <div className="empty">
            <p>No walks this week.</p>
          </div>
        ) : (
          weekWalks.map((walk) => (
            <WeekRow key={walk.id} data={data} walk={walk} seen={seen} walkerId={walkerId} onSeen={onSeen} />
          ))
        )}
      </div>
      <nav className="tabbar" aria-label="Walker">
        <button type="button" aria-current={tab === 'today' ? 'page' : undefined} onClick={() => setTab('today')}>
          Today
        </button>
        <button type="button" aria-current={tab === 'week' ? 'page' : undefined} onClick={() => setTab('week')}>
          Week
        </button>
      </nav>
    </section>
  );
}

function reasonsFor(data: PawPathData, walk: Walk, seen: SeenState, walkerId: string): string[] {
  const snapshot = seen.byWalker[walkerId]?.[walk.id] ?? null;
  return changeReasons(walk, data.bookings, data.dogs, snapshot, walkerId, data.admin.name);
}

function dogsOn(data: PawPathData, walk: Walk) {
  return bookedDogIds(walk.id, data.bookings).flatMap((id) => {
    const dog = data.dogs.find((item) => item.id === id);
    if (!dog) return [];
    const owner = data.owners.find((item) => item.id === dog.ownerId);
    return [{ dog, ownerName: owner?.name ?? 'Owner', note: dog.note?.trim() ?? '' }];
  });
}

function statusOf(checkIn: CheckIn | null): 'ready' | 'active' | 'done' {
  if (!checkIn) return 'ready';
  if (!checkIn.endedAt) return 'active';
  return 'done';
}

function WalkCard({
  data,
  walk,
  seen,
  walkerId,
  now,
  onCommit,
  onSeen,
}: {
  data: PawPathData;
  walk: Walk;
  seen: SeenState;
  walkerId: string;
  now: () => Date;
  onCommit: (update: (current: PawPathData) => PawPathData) => void;
  onSeen: (walkId: string) => void;
}) {
  const noteId = useId();
  const dogs = dogsOn(data, walk);
  const owners = [...new Set(dogs.map((item) => item.ownerName))];
  const checkIn = data.checkIns.find((item) => item.walkId === walk.id) ?? null;
  const status = statusOf(checkIn);
  const reasons = reasonsFor(data, walk, seen, walkerId);
  const [openDog, setOpenDog] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const length = walk.type === 'solo' ? `Solo · ${walk.duration} min` : `Group · ${walk.duration} min`;
  const label = [formatSlot(walk.slot), dogs.map((item) => item.dog.name).join(', ')].filter(Boolean).join(' ');

  function remember() {
    if (reasons.length > 0) onSeen(walk.id);
  }

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoError(null);
    try {
      setPhoto(await compressPhoto(file));
    } catch {
      setPhoto(null);
      setPhotoError('Could not use that photo. Try another one.');
    }
  }

  return (
    <article className={status === 'active' ? 'card card-live' : 'card'} aria-label={label} onClick={remember}>
      <div className="card-row">
        <h2>{formatSlot(walk.slot)}</h2>
        <span className="card-tags">
          {reasons.length > 0 ? <span className="tag tag-r">Changed</span> : null}
          {status === 'active' ? <span className="tag tag-y">In progress</span> : null}
          {status === 'done' ? <span className="tag tag-g">Walked ✓</span> : null}
        </span>
      </div>
      <p className="muted">{length}</p>
      {reasons.map((reason) => (
        <p key={reason} className="change-reason">
          {reason}
        </p>
      ))}
      <div className="chips">
        {dogs.map((item) => {
          const open = openDog === item.dog.id;
          return (
            <span key={item.dog.id} className="dog-chip">
              <button
                type="button"
                className="chip"
                aria-expanded={open}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpenDog(open ? null : item.dog.id);
                  remember();
                }}
              >
                {item.dog.name}
              </button>
              {open ? (
                <span className="owner-note">
                  <strong>{item.ownerName}</strong>
                  <span>{item.note || `No note from ${item.ownerName}.`}</span>
                </span>
              ) : null}
            </span>
          );
        })}
      </div>
      <p className="muted">{owners.join(' · ')}</p>

      {status === 'ready' ? (
        <button
          type="button"
          className="btn"
          onClick={(event) => {
            event.stopPropagation();
            onCommit((current) => checkInWalk(current, walk.id, now()));
            onSeen(walk.id);
          }}
        >
          Check in
        </button>
      ) : null}

      {status === 'active' ? (
        <div className="checkout" onClick={(event) => event.stopPropagation()}>
          <label className="btn btn-quiet file-btn">
            Add photo
            <input
              className="hit"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void onPhoto(file);
              }}
            />
          </label>
          {photo ? (
            <figure className="photo">
              <img src={photo} alt="Photo for this walk" />
            </figure>
          ) : null}
          {photoError ? <p className="rule-error">{photoError}</p> : null}
          <label className="note-label" htmlFor={noteId}>
            Note for the owner
            <textarea id={noteId} className="walk-note" value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          {!photo ? <p className="helper">Add a photo to check out.</p> : null}
          <button
            type="button"
            className="btn btn-go"
            disabled={!photo}
            onClick={() => {
              if (!photo) return;
              onCommit((current) => {
                const result = checkOutWalk(current, walk.id, now(), photo, note);
                return result.ok ? result.data : current;
              });
              onSeen(walk.id);
            }}
          >
            Check out
          </button>
        </div>
      ) : null}

      {status === 'done' && checkIn ? (
        <div className="summary">
          {checkIn.photo ? (
            <figure className="photo">
              <img src={checkIn.photo} alt="Walk photo" />
            </figure>
          ) : null}
          <p className="muted">
            In {formatClock(checkIn.startedAt)}
            {checkIn.endedAt ? ` · Out ${formatClock(checkIn.endedAt)}` : ''}
          </p>
          {checkIn.note ? <p className="note">“{checkIn.note}”</p> : null}
        </div>
      ) : null}
    </article>
  );
}

function WeekRow({
  data,
  walk,
  seen,
  walkerId,
  onSeen,
}: {
  data: PawPathData;
  walk: Walk;
  seen: SeenState;
  walkerId: string;
  onSeen: (walkId: string) => void;
}) {
  const dogs = dogsOn(data, walk);
  const reasons = reasonsFor(data, walk, seen, walkerId);
  const checkIn = data.checkIns.find((item) => item.walkId === walk.id) ?? null;
  const status = statusOf(checkIn);
  return (
    <article className="card" onClick={() => onSeen(walk.id)}>
      <div className="card-row">
        <h2>
          {formatWalkDay(walk.date)} · {formatSlot(walk.slot)}
        </h2>
        {reasons.length > 0 ? <span className="tag tag-r">Changed</span> : null}
        {status === 'done' ? <span className="tag tag-g">Walked ✓</span> : null}
        {status === 'active' ? <span className="tag tag-y">In progress</span> : null}
      </div>
      <p className="muted">{dogs.map((item) => item.dog.name).join(', ')}</p>
      {reasons.map((reason) => (
        <p key={reason} className="change-reason">
          {reason}
        </p>
      ))}
    </article>
  );
}
