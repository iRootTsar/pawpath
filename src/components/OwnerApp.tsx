import { useEffect, useRef, useState } from 'react';
import { cancelWalk, cancellationTerms, monthStatement, ownerWalks, type BookInput } from '../booking';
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
  now,
  onBook,
  onRead,
  onSave,
  onSync,
}: {
  data: PawPathData;
  ownerId: string;
  now: () => Date;
  onBook: (input: BookInput) => string | null;
  onRead: () => PawPathData;
  onSave: (data: PawPathData) => void;
  onSync: (data: PawPathData) => void;
}) {
  const [tab, setTab] = useState<Tab>('book');
  const [toast, setToast] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const calendar = osloCalendar(now());
  const statement = monthStatement(data, ownerId, calendar.year, calendar.month, calendar.iso, now());
  const walks = ownerWalks(data, ownerId, now());
  const terms = cancelId ? cancellationTerms(data, cancelId, now()) : null;
  const title = tab === 'book' ? 'Book a walk' : tab === 'walks' ? 'My walks' : 'This month';

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!highlightId) return;
    const id = window.setTimeout(() => setHighlightId(null), 2400);
    return () => window.clearTimeout(id);
  }, [highlightId]);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    if (typeof node.scrollTo === 'function') node.scrollTo(0, 0);
    else node.scrollTop = 0;
  }, [tab, ownerId]);

  return (
    <div className="owner">
      <div className="titlebar">
        <h1>{title}</h1>
      </div>
      <div className="phone-body" ref={scroller}>
        {tab === 'book' ? (
          <BookScreen
            key={ownerId}
            data={data}
            ownerId={ownerId}
            now={now}
            onBooked={onBook}
            onConfirmed={(bookingId, message) => {
              setHighlightId(bookingId);
              setTab('walks');
              setToast(message);
            }}
          />
        ) : null}
        {tab === 'walks' ? (
          <WalksScreen
            upcoming={walks.upcoming}
            past={walks.past}
            statement={statement}
            highlightId={highlightId}
            onBook={() => setTab('book')}
            onCancel={(id) => {
              setCancelNotice(null);
              setCancelId(id);
            }}
            onOpenMonth={() => setMonthOpen(true)}
          />
        ) : null}
        {tab === 'month' ? <MonthList statement={statement} /> : null}
      </div>
      {toast ? (
        <p className="toast" role="status" aria-live="polite">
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

      {cancelId && (cancelNotice || terms) ? (
        <Dialog
          titleId="cancel-title"
          onClose={() => {
            setCancelId(null);
            setCancelNotice(null);
          }}
        >
          {cancelNotice ? (
            <>
              <h2 id="cancel-title">{cancelNotice}</h2>
              <button
                type="button"
                className="btn-quiet"
                onClick={() => {
                  setCancelId(null);
                  setCancelNotice(null);
                }}
              >
                Close
              </button>
            </>
          ) : terms ? (
            <>
              <h2 id="cancel-title">
                {terms.kind === 'free' ? 'Cancel for free?' : `Late cancel, you'll be charged ${formatNok(terms.price)}`}
              </h2>
              <p>{terms.when}</p>
              <p className="muted">{terms.dogs}</p>
              {terms.kind === 'free' ? <p>You won't be charged.</p> : null}
              <button
                type="button"
                className="btn-quiet"
                onClick={() => {
                  setCancelId(null);
                  setCancelNotice(null);
                }}
              >
                Keep the walk
              </button>
              <button
                type="button"
                className={terms.kind === 'late' ? 'btn-danger' : 'btn-text-danger'}
                onClick={() => {
                  const fresh = onRead();
                  const booking = fresh.bookings.find((item) => item.id === cancelId);
                  if (!booking || booking.status !== 'booked') {
                    onSync(fresh);
                    setCancelNotice('This walk was already cancelled.');
                    return;
                  }
                  const latest = cancellationTerms(fresh, cancelId, now());
                  if (terms.kind === 'free' && latest.kind === 'late') {
                    onSync(fresh);
                    return;
                  }
                  onSave(cancelWalk(fresh, cancelId, now()));
                  setCancelId(null);
                  setCancelNotice(null);
                }}
              >
                {terms.kind === 'late' ? 'Cancel this walk' : 'Cancel for free'}
              </button>
            </>
          ) : null}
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
