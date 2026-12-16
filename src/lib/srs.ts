import type { LocalBank, SrsCardState } from '../types';

const DECK_STORAGE_KEY = 'ems_recall_local_bank_v1';
const SRS_STORAGE_KEY = 'ems_recall_local_srs_v1';

export function loadLocalBank(): LocalBank | null {
  try {
    const raw = localStorage.getItem(DECK_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as LocalBank;
  } catch {
    return null;
  }
}

export function saveLocalBank(bank: LocalBank): void {
  try {
    localStorage.setItem(DECK_STORAGE_KEY, JSON.stringify(bank));
  } catch (err) {
    console.warn('Unable to save question bank to localStorage:', err);
  }
}

export function clearLocalBank(): void {
  try {
    localStorage.removeItem(DECK_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function loadSrsMap(): Record<string, SrsCardState> {
  try {
    const raw = localStorage.getItem(SRS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, SrsCardState>;
  } catch {
    return {};
  }
}

export function saveSrsMap(map: Record<string, SrsCardState>): void {
  try {
    localStorage.setItem(SRS_STORAGE_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn('Unable to save SRS progress to localStorage:', err);
  }
}

export function nextIntervalMinutes(
  prev: SrsCardState | undefined,
  known: boolean
): number {
  if (!known) return 0;
  const reps = prev?.reps ?? 0;
  if (reps === 0) return 12 * 60; // 12 hours
  if (reps === 1) return 24 * 60; // 1 day
  if (reps === 2) return 3 * 24 * 60; // 3 days
  const prevMins = prev?.intervalMinutes || 3 * 24 * 60;
  return Math.round(prevMins * 2.2);
}

export function applySrsReview(
  prev: SrsCardState | undefined,
  known: boolean,
  now = Date.now()
): SrsCardState {
  if (!known) {
    return {
      reps: 0,
      lapses: (prev?.lapses ?? 0) + 1,
      intervalMinutes: 0,
      dueAt: now,
      lastReviewedAt: now,
    };
  }

  const intervalMinutes = nextIntervalMinutes(prev, true);
  return {
    reps: (prev?.reps ?? 0) + 1,
    lapses: prev?.lapses ?? 0,
    intervalMinutes,
    dueAt: now + intervalMinutes * 60 * 1000,
    lastReviewedAt: now,
  };
}

export function formatIntervalLabel(minutes: number): string {
  if (minutes <= 0) return 'Again soon';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  return `${days}d`;
}

export function isCardDue(state: SrsCardState | undefined, now = Date.now()): boolean {
  if (!state) return true;
  return state.dueAt <= now;
}
