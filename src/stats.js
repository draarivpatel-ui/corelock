// Streak, win rate and solve time stats. Pure functions over a plain object;
// storage is passed in, so tests use a fake and the browser uses localStorage.

import { addDays } from './dates.js';

export const STATS_KEY = 'corelock.stats.v1';
const MAX_TIMES = 200;

function emptyMode() {
  return { played: 0, wins: 0, currentStreak: 0, maxStreak: 0, lastDailyWin: null, times: [], seen: {} };
}

export function createStats() {
  return { version: 1, modes: {} };
}

function modeStats(stats, mode) {
  if (!stats.modes[mode]) stats.modes[mode] = emptyMode();
  return stats.modes[mode];
}

export function recordStart(stats, mode, puzzleId) {
  const m = modeStats(stats, mode);
  if (!m.seen[puzzleId]) {
    m.seen[puzzleId] = 'started';
    m.played++;
  }
  return stats;
}

// isTodayDaily is true only for today's daily core: archive solves count as
// wins but never extend the streak.
export function recordWin(stats, mode, { puzzleId, date, isTodayDaily, timeMs }) {
  const m = modeStats(stats, mode);
  if (m.seen[puzzleId] === 'won') return stats;
  if (!m.seen[puzzleId]) m.played++;
  m.seen[puzzleId] = 'won';
  m.wins++;
  if (Number.isFinite(timeMs) && timeMs >= 0) {
    m.times.push(Math.round(timeMs));
    if (m.times.length > MAX_TIMES) m.times.splice(0, m.times.length - MAX_TIMES);
  }
  if (isTodayDaily && date) {
    if (m.lastDailyWin === date) return stats;
    m.currentStreak = m.lastDailyWin === addDays(date, -1) ? m.currentStreak + 1 : 1;
    m.lastDailyWin = date;
    m.maxStreak = Math.max(m.maxStreak, m.currentStreak);
  }
  return stats;
}

export function summary(stats, mode, today) {
  const m = stats.modes[mode] || emptyMode();
  const alive = m.lastDailyWin === today || m.lastDailyWin === addDays(today, -1);
  const times = m.times;
  return {
    played: m.played,
    wins: m.wins,
    winRate: m.played === 0 ? 0 : Math.round((100 * m.wins) / m.played),
    currentStreak: alive ? m.currentStreak : 0,
    maxStreak: m.maxStreak,
    bestMs: times.length ? Math.min(...times) : null,
    averageMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
  };
}

export function loadStats(storage) {
  try {
    const raw = storage && storage.getItem(STATS_KEY);
    if (!raw) return createStats();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.modes !== 'object' || parsed.modes === null) return createStats();
    return parsed;
  } catch {
    return createStats();
  }
}

export function saveStats(storage, stats) {
  try {
    if (storage) storage.setItem(STATS_KEY, JSON.stringify(stats));
    return true;
  } catch {
    return false;
  }
}
