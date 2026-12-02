import { useEffect, useRef, useState } from 'react';
import { cancelWalk, cancellationTerms, monthStatement, ownerWalks } from '../booking';
import { formatNok, osloCalendar } from '../format';
import type { PawPathData } from '../types';
import { BookScreen } from './BookScreen';
import { Dialog } from './Dialog';
import { MonthList } from './MonthList';
import { WalksScreen } from './WalksScreen';

type Tab = 'book' | 'walks' | 'month';

const TABS: { id: Tab; label: string }[] = [
  { id: 'book', label: 'Book' },
  { id: 'walks', label: 'My walks' },
  { id: 'month', label: 'This month' },
];

export function OwnerApp({
  data,
  ownerId,
  owners,
  onOwner,
  now,
  onChange,
}: {
  data: PawPathData;
  ownerId: string;
  owners: PawPathData['owners'];
  onOwner: (ownerId: string) => void;
  now: () => Date;
  onChange: (data: PawPathData) => void;
}) {
  const [tab, setTab] = useState<Tab>('book');
  const [toast, setToast] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const calendar = osloCalendar(now());
  const owner = owners.find((item) => item.id === ownerId) ?? owners[0];
  const statement = monthStatement(data, owner.id, calendar.year, calendar.month);
  const walks = ownerWalks(data, owner.id, calendar.iso);
  const terms = cancelId ? cancellationTerms(data, cancelId, now()) : null;
  const title = tab === 'book' ? 'Book a walk' : tab === 'walks' ? 'My walks' : 'This month';

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    if (typeof node.scrollTo === 'function') node.scrollTo(0, 0);
    else node.scrollTop = 0;
  }, [tab, owner.id]);

  return (
    <div className="owner">
      <div className="titlebar">
        <h1>{title}</h1>
      </div>
      <label className="viewer">
        <span>Viewing as</span>
        <select value={owner.id} onChange={(event) => onOwner(event.target.value)}>
          {owners.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <div className="phone-body" ref={scroller}>
        {tab === 'book' ? (
          <BookScreen
            key={owner.id}
            data={data}
            ownerId={owner.id}
            now={now}
            onBooked={(next) => {
              onChange(next);
              setTab('walks');
              setToast('Booked! See it in My walks');
            }}
          />
        ) : null}
        {tab === 'walks' ? (
          <WalksScreen
            upcoming={walks.upcoming}
            past={walks.past}
            statement={statement}
            onBook={() => setTab('book')}
            onCancel={setCancelId}
            onOpenMonth={() => setMonthOpen(true)}
          />
        ) : null}
        {tab === 'month' ? <MonthList statement={statement} /> : null}
      </div>
      {toast ? (
        <p className="toast" role="status">
          {toast}
        </p>
      ) : null}
      <nav className="tabbar" aria-label="Owner">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={tab === item.id ? 'page' : undefined}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {terms && cancelId ? (
        <Dialog titleId="cancel-title" onClose={() => setCancelId(null)}>
          <h2 id="cancel-title">
            {terms.kind === 'free' ? 'Cancel for free?' : `Late cancel, you'll be charged ${formatNok(terms.price)}`}
          </h2>
          <p>{terms.when}</p>
          <p className="muted">{terms.dogs}</p>
          {terms.kind === 'free' ? <p>You won't be charged.</p> : null}
          <button type="button" className="btn-quiet" onClick={() => setCancelId(null)}>
            Keep the walk
          </button>
          <button
            type="button"
            className={terms.kind === 'late' ? 'btn-danger' : 'btn-text-danger'}
            onClick={() => {
              onChange(cancelWalk(data, cancelId, now()));
              setCancelId(null);
            }}
          >
            {terms.kind === 'late' ? 'Cancel this walk' : 'Cancel for free'}
          </button>
        </Dialog>
      ) : null}

      {monthOpen ? (
        <Dialog titleId="month-title" onClose={() => setMonthOpen(false)}>
          <MonthList statement={statement} />
          <button type="button" className="btn-quiet" onClick={() => setMonthOpen(false)}>
            Close
          </button>
        </Dialog>
      ) : null}
    </div>
  );
}
