import { ASSIGNMENT_REASON, assignmentViolations } from './rules';
import type { CheckIn, PawPathData } from './types';

export function assignWalker(
  data: PawPathData,
  walkId: string,
  walkerId: string,
): { ok: true; data: PawPathData } | { ok: false; reason: string } {
  const walk = data.walks.find((item) => item.id === walkId);
  const walker = data.walkers.find((item) => item.id === walkerId);
  if (!walk || !walker) return { ok: false, reason: 'That walk could not be found.' };
  if (walk.walkerId === walker.id) return { ok: true, data };
  if (assignmentViolations({ walkerId, walk, walks: data.walks }).includes('walker_busy')) {
    return { ok: false, reason: ASSIGNMENT_REASON.walker_busy };
  }
  return {
    ok: true,
    data: {
      ...data,
      walks: data.walks.map((item) =>
        item.id === walkId ? { ...item, walkerId: walker.id, walkerName: walker.name } : item,
      ),
    },
  };
}

export function checkInWalk(data: PawPathData, walkId: string, now: Date): PawPathData {
  if (!data.walks.some((walk) => walk.id === walkId)) return data;
  if (data.checkIns.some((item) => item.walkId === walkId)) return data;
  const checkIn: CheckIn = {
    id: `check_${crypto.randomUUID()}`,
    walkId,
    startedAt: now.toISOString(),
    endedAt: null,
    photo: null,
    note: '',
  };
  return { ...data, checkIns: [...data.checkIns, checkIn] };
}

export function checkOutWalk(
  data: PawPathData,
  walkId: string,
  now: Date,
  photo: string,
  note: string,
): { ok: true; data: PawPathData } | { ok: false; reason: string } {
  if (!photo.startsWith('data:image/')) return { ok: false, reason: 'Add a photo before checking out.' };
  const existing = data.checkIns.find((item) => item.walkId === walkId);
  if (!existing) return { ok: false, reason: 'Check in before checking out.' };
  if (existing.endedAt) return { ok: true, data };
  const next: CheckIn = { ...existing, endedAt: now.toISOString(), photo, note: note.trim() };
  return {
    ok: true,
    data: { ...data, checkIns: data.checkIns.map((item) => (item.walkId === walkId ? next : item)) },
  };
}
