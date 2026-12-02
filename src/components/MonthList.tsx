import { formatKr } from '../format';
import type { MonthStatement } from '../booking';

export function MonthList({ statement }: { statement: MonthStatement }) {
  return (
    <div className="month-list">
      <h2 id="month-title">{statement.title}</h2>
      {statement.lines.length === 0 ? <p className="muted">No walks this month yet.</p> : null}
      <ul>
        {statement.lines.map((line) => (
          <li key={line.id}>
            <span>
              <span className="line-when">{line.when}</span>
              <span className="muted">{line.dogs}</span>
            </span>
            <span className="line-end">
              {line.late ? <span className="tag tag-r">Late cancel</span> : null}
              {!line.late && line.timing === 'today' ? <span className="tag tag-today">Today</span> : null}
              {!line.late && line.timing === 'done' ? <span className="tag tag-g">Walked ✓</span> : null}
              {!line.late && line.timing === 'upcoming' ? <span className="tag tag-upcoming">Upcoming</span> : null}
              <strong>{formatKr(line.price)}</strong>
            </span>
          </li>
        ))}
      </ul>
      <p className="month-total-row">
        <span>{statement.label} total</span>
        <strong>{formatKr(statement.total)}</strong>
      </p>
      <p className="pay">Pay by Vipps or invoice as usual</p>
    </div>
  );
}
