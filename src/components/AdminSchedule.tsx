import { useEffect, useState } from 'react';
import { addDays, dayOfMonth, formatSlot, formatWalkDay, formatWeekSpan, osloIsoDate, weekdayShort, weekDates } from '../format';
import { ASSIGNMENT_REASON, GROUP_WALK_MAX_DOGS, SLOTS, assignmentViolations, bookedDogIds } from '../rules';
import { assignWalker } from '../staff';
import type { PawPathData, Walk, Walker } from '../types';

export function AdminSchedule({
  data,
  now,
  onCommit,
}: {
  data: PawPathData;
  now: () => Date;
  onCommit: (update: (current: PawPathData) => PawPathData) => void;
}) {
  const [cursor, setCursor] = useState(() => osloIsoDate(now()));
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const today = osloIsoDate(now());
  const days = weekDates(cursor);
  const weekWalks = data.walks.filter((walk) => days.includes(walk.date));
  const openCount = weekWalks.filter((walk) => !walk.walkerId).length;

  useEffect(() => {
    if (openCount === 0) setOnlyOpen(false);
  }, [openCount]);

  useEffect(() => {
    if (!openId) return;
    function onPointer(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('.block')) return;
      setOpenId(null);
    }
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [openId]);

  function shift(daysDelta: number) {
    setCursor(addDays(days[0], daysDelta));
    setOpenId(null);
  }

  return (
    <section className="admin">
      <div className="titlebar schedule-head">
        <h1>Schedule</h1>
        <div className="week-nav">
          <button type="button" className="nav-arrow" aria-label="Previous week" onClick={() => shift(-7)}>
            ‹
          </button>
          <p>{formatWeekSpan(cursor)}</p>
          <button type="button" className="nav-arrow" aria-label="Next week" onClick={() => shift(7)}>
            ›
          </button>
        </div>
        {openCount === 0 ? (
          <p className="need-pill need-pill-ok" role="status">
            All walks have a walker ✓
          </p>
        ) : (
          <button
            type="button"
            className="need-pill"
            aria-pressed={onlyOpen}
            onClick={() => setOnlyOpen((value) => !value)}
          >
            ⚠ {openCount} {openCount === 1 ? 'needs' : 'need'} a walker · Show only these
          </button>
        )}
      </div>
      <div className="schedule-scroll">
        <div className="week-grid">
          <div />
          {days.map((date) => (
            <div key={date} className={date === today ? 'day-head day-today' : 'day-head'}>
              <span>{weekdayShort(date)}</span>
              <strong>{dayOfMonth(date)}</strong>
            </div>
          ))}
          {SLOTS.map((slot) => (
            <div key={slot} className="slot-row">
              <div className="slot-label">{formatSlot(slot)}</div>
              {days.map((date) => {
                const blocks = weekWalks
                  .filter((walk) => walk.date === date && walk.slot === slot)
                  .filter((walk) => !onlyOpen || !walk.walkerId)
                  .sort(compareBlocks);
                return (
                  <div key={date} className="cell">
                    {blocks.map((walk) => (
                      <WalkBlock
                        key={walk.id}
                        data={data}
                        walk={walk}
                        open={openId === walk.id}
                        onToggle={() => setOpenId((current) => (current === walk.id ? null : walk.id))}
                        onAssign={(walkerId) => {
                          let reason: string | null = null;
                          onCommit((current) => {
                            const result = assignWalker(current, walk.id, walkerId);
                            if (!result.ok) {
                              reason = result.reason;
                              return current;
                            }
                            return result.data;
                          });
                          if (!reason) setOpenId(null);
                          return reason;
                        }}
                      />
                    ))}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function compareBlocks(a: Walk, b: Walk): number {
  return Number(Boolean(a.walkerId)) - Number(Boolean(b.walkerId)) || a.id.localeCompare(b.id);
}

function WalkBlock({
  data,
  walk,
  open,
  onToggle,
  onAssign,
}: {
  data: PawPathData;
  walk: Walk;
  open: boolean;
  onToggle: () => void;
  onAssign: (walkerId: string) => string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const names = bookedDogIds(walk.id, data.bookings).map(
    (id) => data.dogs.find((dog) => dog.id === id)?.name ?? 'Dog',
  );
  const capacity = walk.type === 'solo' ? 1 : GROUP_WALK_MAX_DOGS;
  const title = walk.type === 'solo' ? `Solo · ${walk.duration} min (solo)` : `Group · ${walk.duration} min`;
  const openWalk = !walk.walkerId;
  const tone = openWalk ? 'block block-open' : walk.type === 'solo' ? 'block block-solo' : 'block block-assigned';

  return (
    <article
      className={tone}
      aria-label={`${formatWalkDay(walk.date)} ${formatSlot(walk.slot)} ${walk.type} ${walk.duration} ${walk.walkerName || 'unassigned'}`}
    >
      <p>{openWalk ? `⚠ ${title}` : title}</p>
      <p>{names.join(', ')}</p>
      <p className="block-count">
        {names.length}/{capacity}
      </p>
      {walk.walkerName ? <p className="block-walker">{walk.walkerName}</p> : null}
      <button
        type="button"
        className="assign-pill"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => {
          setError(null);
          onToggle();
        }}
      >
        {openWalk ? 'Assign ▾' : 'Change ▾'}
      </button>
      {open ? (
        <ul className="assign-menu" role="listbox" aria-label="Walkers">
          {data.walkers.map((walker) => (
            <WalkerOption
              key={walker.id}
              walker={walker}
              busy={assignmentViolations({ walkerId: walker.id, walk, walks: data.walks }).includes('walker_busy')}
              selected={walker.id === walk.walkerId}
              onPick={() => {
                const reason = onAssign(walker.id);
                setError(reason);
              }}
            />
          ))}
          {error ? (
            <li className="rule-error" role="alert">
              {error}
            </li>
          ) : null}
        </ul>
      ) : null}
    </article>
  );
}

function WalkerOption({
  walker,
  busy,
  selected,
  onPick,
}: {
  walker: Walker;
  busy: boolean;
  selected: boolean;
  onPick: () => void;
}) {
  return (
    <li role="presentation">
      <button
        type="button"
        className="assign-option"
        role="option"
        aria-selected={selected}
        aria-disabled={busy || undefined}
        onClick={onPick}
      >
        {walker.name}
        {busy ? <span className="rule-error">{ASSIGNMENT_REASON.walker_busy}</span> : null}
      </button>
    </li>
  );
}
