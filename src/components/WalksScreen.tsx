import { describeLength, type MonthStatement, type OwnerWalk } from '../booking';
import { dotJoin, formatClock, formatSlot, formatWalkDay, photoCredit, walkerLine } from '../format';

export function WalksScreen({
  upcoming,
  past,
  statement,
  highlightId,
  onBook,
  onCancel,
  onOpenMonth,
}: {
  upcoming: OwnerWalk[];
  past: OwnerWalk[];
  statement: MonthStatement;
  highlightId?: string | null;
  onBook: () => void;
  onCancel: (bookingId: string) => void;
  onOpenMonth: () => void;
}) {
  return (
    <div className="walks">
      <p className="lbl">Upcoming</p>
      {upcoming.length === 0 ? (
        <div className="empty">
          <p>No walks booked yet</p>
          <button type="button" className="btn" onClick={onBook}>
            Book a walk
          </button>
        </div>
      ) : (
        upcoming.map((item) => (
          <article
            key={item.booking.id}
            className={item.booking.id === highlightId ? 'card card-fresh' : 'card'}
            aria-label={cardLabel(item)}
          >
            <h2>{dotJoin(formatWalkDay(item.walk.date), formatSlot(item.walk.slot))}</h2>
            <p className="muted">
              {describeLength(item.walk)} · {item.dogs}
            </p>
            <p className="muted">{walkerLine(item.walk.walkerName)}</p>
            <div className="card-row">
              {item.timing === 'today' ? <span className="tag tag-today">Today</span> : <span className="tag tag-g">Confirmed</span>}
              <button type="button" className="cancel" onClick={() => onCancel(item.booking.id)}>
                Cancel
              </button>
            </div>
          </article>
        ))
      )}

      {past.length > 0 ? <p className="lbl">Past</p> : null}
      {past.map((item) => {
        const credit = photoCredit(item.walk.walkerName);
        return (
          <article
            key={item.booking.id}
            className={item.booking.id === highlightId ? 'card card-fresh' : 'card'}
            aria-label={cardLabel(item)}
          >
            <div className="card-row">
              <h2>{dotJoin(formatWalkDay(item.walk.date), formatSlot(item.walk.slot))}</h2>
              <span className="tag tag-g">Walked ✓</span>
            </div>
            <p className="muted">
              {describeLength(item.walk)} · {item.dogs}
            </p>
            {item.checkIn?.photo ? (
              <figure className="photo">
                <img src={item.checkIn.photo} alt={credit} />
                <figcaption>{credit}</figcaption>
              </figure>
            ) : (
              <p className="muted">{walkerLine(item.walk.walkerName)}</p>
            )}
            {item.checkIn ? (
              <p className="muted">
                In {formatClock(item.checkIn.startedAt)}
                {item.checkIn.endedAt ? ` · Out ${formatClock(item.checkIn.endedAt)}` : ''}
              </p>
            ) : null}
            {item.checkIn?.note ? <p className="note">“{item.checkIn.note}”</p> : null}
          </article>
        );
      })}

      <button type="button" className="month-card" onClick={onOpenMonth} aria-haspopup="dialog">
        <span>{statement.summary}</span>
        <span aria-hidden="true">›</span>
      </button>
    </div>
  );
}

function cardLabel(item: OwnerWalk): string {
  return `${formatWalkDay(item.walk.date)} ${formatSlot(item.walk.slot)} ${item.dogs}`;
}
