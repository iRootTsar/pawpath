import { useEffect, useRef, useState, type FormEvent } from 'react';
import { emptyDraft, previewBooking, type BookDraft, type BookInput, type LengthId } from '../booking';
import { dayChoiceLabel, dayOfMonth, dotJoin, formatSlot, formatWalkDay, weekdayShort } from '../format';
import type { PawPathData, Slot } from '../types';

const BOOKING_PAUSE_MS = 160;
const CONFIRM_PAUSE_MS = 420;

export function BookScreen({
  data,
  ownerId,
  now,
  onBooked,
  onConfirmed,
}: {
  data: PawPathData;
  ownerId: string;
  now: () => Date;
  onBooked: (input: BookInput) => string | null;
  onConfirmed: (bookingId: string, message: string) => void;
}) {
  const [draft, setDraft] = useState<BookDraft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const lock = useRef(false);
  const timers = useRef<number[]>([]);
  const preview = previewBooking(data, ownerId, draft, now());
  const dogs = data.dogs.filter((dog) => dog.ownerId === ownerId);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const id of pending) window.clearTimeout(id);
    };
  }, []);

  function reconcile(next: BookDraft): BookDraft {
    if (!next.length) return next;
    const view = previewBooking(data, ownerId, next, now());
    const chosen = view.lengths.find((item) => item.id === next.length);
    if (chosen?.disabled) return { ...next, length: null };
    return next;
  }

  function onDog(id: string, checked: boolean) {
    setDraft((current) => {
      const dogIds = checked
        ? current.dogIds.includes(id)
          ? current.dogIds
          : [...current.dogIds, id]
        : current.dogIds.filter((dogId) => dogId !== id);
      return reconcile({ ...current, dogIds });
    });
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !preview.canBook || !draft.date || !draft.length || !draft.slot) return;
    lock.current = true;
    setBusy(true);
    const input: BookInput = {
      ownerId,
      dogIds: draft.dogIds,
      date: draft.date,
      length: draft.length,
      slot: draft.slot,
    };
    const message = `Booked! ${dotJoin(formatWalkDay(input.date), formatSlot(input.slot))}`;
    timers.current.push(
      window.setTimeout(() => {
        const bookingId = onBooked(input);
        if (!bookingId) {
          lock.current = false;
          setBusy(false);
          return;
        }
        setDraft({ dogIds: [], date: null, length: null, slot: null });
        setNotice(message);
        timers.current.push(
          window.setTimeout(() => {
            onConfirmed(bookingId, message);
          }, CONFIRM_PAUSE_MS),
        );
      }, BOOKING_PAUSE_MS),
    );
  }

  return (
    <form className="book" onSubmit={onSubmit}>
      <div role="group" aria-labelledby="dogs-label">
        <p id="dogs-label" className="lbl">
          Dogs
        </p>
        <div className="chips">
          {dogs.map((dog) => {
            const checked = draft.dogIds.includes(dog.id);
            return (
              <label key={dog.id} className="chip">
                <input
                  className="hit"
                  type="checkbox"
                  name="dogs"
                  value={dog.id}
                  checked={checked}
                  onChange={(event) => onDog(dog.id, event.target.checked)}
                />
                {checked ? (
                  <span aria-hidden="true" className="tick">
                    ✓{' '}
                  </span>
                ) : null}
                {dog.name}
              </label>
            );
          })}
        </div>
      </div>

      <div role="radiogroup" aria-labelledby="day-label">
        <p id="day-label" className="lbl">
          Day
        </p>
        <div className="days">
          {preview.days.map((iso) => (
            <label key={iso} className="day">
              <input
                className="hit"
                type="radio"
                name="pawpath-day"
                value={iso}
                checked={draft.date === iso}
                onChange={() => setDraft((current) => ({ ...current, date: iso }))}
              />
              <span className="sr">{dayChoiceLabel(iso)}</span>
              <span aria-hidden="true">{weekdayShort(iso)}</span>
              <span aria-hidden="true" className="num">
                {dayOfMonth(iso)}
              </span>
            </label>
          ))}
        </div>
      </div>

      <div role="radiogroup" aria-labelledby="walk-label">
        <p id="walk-label" className="lbl">
          Walk
        </p>
        {preview.lengths.map((length) => {
          const hint = length.id === 'solo' && length.reason ? length.reason : null;
          return (
            <label key={length.id} className="opt">
              <input
                className="hit"
                type="radio"
                name="pawpath-length"
                value={length.id}
                checked={draft.length === length.id}
                disabled={length.disabled}
                aria-labelledby={`${length.id}-title ${length.id}-price`}
                aria-describedby={hint ? `${length.id}-hint` : undefined}
                onChange={() => setDraft((current) => ({ ...current, length: length.id as LengthId }))}
              />
              <span className="opt-main">
                <span id={`${length.id}-title`}>{length.title}</span>
                {hint ? (
                  <span id={`${length.id}-hint`} className="opt-hint">
                    {hint}
                  </span>
                ) : null}
              </span>
              <span id={`${length.id}-price`}>{length.priceLabel}</span>
            </label>
          );
        })}
      </div>

      <div role="radiogroup" aria-labelledby="slot-label">
        <p id="slot-label" className="lbl">
          Time slot
        </p>
        <div className="chips">
          {preview.slots.map((slot) => (
            <label key={slot.slot} className={slot.flag ? 'chip slot-bad' : 'chip'}>
              <input
                className="hit"
                type="radio"
                name="pawpath-slot"
                value={slot.slot}
                checked={draft.slot === slot.slot}
                disabled={slot.disabled}
                onChange={() => setDraft((current) => ({ ...current, slot: slot.slot as Slot }))}
              />
              {slot.text}
            </label>
          ))}
        </div>
      </div>

      {preview.reasons.length > 0 ? (
        <div className="reasons" role="status">
          {preview.reasons.map((reason) => (
            <p key={reason}>{reason}</p>
          ))}
        </div>
      ) : null}

      {preview.breakdown ? (
        <p className="breakdown" aria-live="polite">
          {preview.breakdown.lead} <em>({preview.breakdown.note})</em>
        </p>
      ) : null}

      {notice ? (
        <p className="booked-banner" role="status">
          {notice}
        </p>
      ) : null}

      <button
        className="btn"
        type="submit"
        disabled={!preview.canBook || busy}
        aria-describedby={preview.showCancellationNote ? 'cancel-policy' : undefined}
      >
        {busy ? 'Booking…' : preview.buttonLabel}
      </button>
      {preview.showCancellationNote ? (
        <p id="cancel-policy" className="helper">
          Free cancellation until 20:00 the evening before
        </p>
      ) : null}
    </form>
  );
}
