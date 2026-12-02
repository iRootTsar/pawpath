import { isWeekday, parseIsoDate, previousIsoDate, weekdayIndex } from './rules';
import type { WalkType } from './types';

const EN = '\u2013';
const DOT = '\u00b7';

export function osloIsoDate(instant: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Oslo',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const value: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') value[part.type] = part.value;
  }
  return `${value.year}-${value.month}-${value.day}`;
}

export function osloCalendar(instant: Date): { iso: string; year: number; month: number } {
  const iso = osloIsoDate(instant);
  const { year, month } = parseIsoDate(iso);
  return { iso, year, month };
}

export function nextIsoDate(iso: string): string {
  const { year, month, day } = parseIsoDate(iso);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  const y = cursor.getUTCFullYear();
  const m = String(cursor.getUTCMonth() + 1).padStart(2, '0');
  const d = String(cursor.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** The next `count` weekdays, including today when today is a weekday. */
export function nextWeekdays(from: Date, count = 5): string[] {
  const dates: string[] = [];
  let cursor = osloIsoDate(from);
  for (let guard = 0; dates.length < count && guard < 21; guard += 1) {
    if (isWeekday(cursor)) dates.push(cursor);
    cursor = nextIsoDate(cursor);
  }
  return dates;
}

/** The `count` weekdays strictly before today in Europe/Oslo, oldest first. */
export function previousWeekdays(from: Date, count: number): string[] {
  const dates: string[] = [];
  let cursor = previousIsoDate(osloIsoDate(from));
  for (let guard = 0; dates.length < count && guard < 40; guard += 1) {
    if (isWeekday(cursor)) dates.push(cursor);
    cursor = previousIsoDate(cursor);
  }
  return dates.reverse();
}

function utcDate(iso: string): Date {
  const { year, month, day } = parseIsoDate(iso);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatWalkDay(iso: string): string {
  const date = utcDate(iso);
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(date);
  const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(date);
  return `${weekday} ${date.getUTCDate()} ${month}`;
}

export function dayChoiceLabel(iso: string): string {
  const date = utcDate(iso);
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(date);
  const month = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(date);
  return `${weekday} ${date.getUTCDate()} ${month}`;
}

export function weekdayShort(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(utcDate(iso));
}

export function monthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

export function dayOfMonth(iso: string): number {
  return utcDate(iso).getUTCDate();
}

/** ISO week number for a civil date. */
export function isoWeek(iso: string): number {
  const date = utcDate(iso);
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function formatSlot(slot: string): string {
  const [start, end] = slot.split('-');
  return `${start.padStart(2, '0')}${EN}${end.padStart(2, '0')}`;
}

export function dotJoin(left: string, right: string): string {
  return `${left} ${DOT} ${right}`;
}

const NBSP = '\u00a0';

function grouped(amount: number, separator: string): string {
  const body = String(Math.abs(Math.round(amount))).replace(/\B(?=(\d{3})+(?!\d))/g, separator);
  return `${amount < 0 ? '-' : ''}${body}`;
}

export function formatKr(amount: number): string {
  return `${grouped(amount, NBSP)}${NBSP}kr`;
}

export function formatNok(amount: number): string {
  return `${grouped(amount, ' ')} NOK`;
}

/** Hour and minute on the Europe/Oslo wall clock. */
export function osloClock(instant: Date): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Oslo',
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(instant);
  const value: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') value[part.type] = part.value;
  }
  let hour = Number(value.hour);
  if (hour === 24) hour = 0;
  return { hour, minute: Number(value.minute) };
}

export function formatClock(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Oslo',
  }).format(new Date(iso));
}

export function walkLengthLabel(walk: { type: WalkType; duration: number }): string {
  if (walk.type === 'solo') return '60 min solo';
  return `${walk.duration} min`;
}

export function walkerLine(name: string): string {
  const trimmed = name.trim();
  return trimmed ? `Walker: ${trimmed}` : 'Walker to be assigned';
}

export function photoCredit(name: string): string {
  const trimmed = name.trim();
  return `Photo from ${trimmed || 'the walker'}`;
}

export function addDays(iso: string, days: number): string {
  let cursor = iso;
  const step = days < 0 ? previousIsoDate : nextIsoDate;
  for (let i = 0; i < Math.abs(days); i += 1) cursor = step(cursor);
  return cursor;
}

/** Monday of the calendar week that contains this civil date. */
export function mondayOf(iso: string): string {
  const index = weekdayIndex(iso);
  const back = index === 0 ? 6 : index - 1;
  return addDays(iso, -back);
}

/** Monday–Friday of the week that contains this date. */
export function weekDates(iso: string): string[] {
  const monday = mondayOf(iso);
  return [0, 1, 2, 3, 4].map((offset) => addDays(monday, offset));
}

export function formatShortDate(iso: string): string {
  const date = utcDate(iso);
  const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(date);
  return `${date.getUTCDate()} ${month}`;
}

export function formatWeekSpan(iso: string): string {
  const monday = mondayOf(iso);
  return `${formatShortDate(monday)} ${EN} ${formatShortDate(addDays(monday, 4))}`;
}
