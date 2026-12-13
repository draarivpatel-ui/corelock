// UTC calendar helpers. Daily puzzles are keyed by the UTC date, so every
// player in every time zone gets the same reactor on the same day.

export const ARCHIVE_START = '2026-12-01';

export function utcDateString(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function isDateString(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const parsed = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text;
}

export function addDays(text, days) {
  const d = new Date(`${text}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return utcDateString(d);
}

export function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

export function clampArchiveDate(text, today) {
  if (!isDateString(text)) return today;
  if (daysBetween(ARCHIVE_START, text) < 0) return ARCHIVE_START;
  if (daysBetween(text, today) < 0) return today;
  return text;
}
