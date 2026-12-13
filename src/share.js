// Spoiler free share text. The grid shows how each cell was filled (preloaded,
// placed by you, or placed after a hint pointed at it), never which rod it holds.

export const SHARE_TILES = { given: '\u{1F7E6}', placed: '\u{1F7E9}', hinted: '\u{1F7E8}' };

export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export function shareGrid(puzzle, hintedCells) {
  const hinted = new Set(hintedCells);
  const rows = [];
  for (let r = 0; r < puzzle.size; r++) {
    let row = '';
    for (let c = 0; c < puzzle.size; c++) {
      const idx = r * puzzle.size + c;
      if (puzzle.givens[idx] !== 0) row += SHARE_TILES.given;
      else if (hinted.has(idx)) row += SHARE_TILES.hinted;
      else row += SHARE_TILES.placed;
    }
    rows.push(row);
  }
  return rows.join('\n');
}

export function buildShareText({ puzzle, kind, timeMs, moves, hintsUsed, hintedCells }) {
  const where = kind === 'practice' ? 'Practice' : `${kind === 'archive' ? 'Archive' : 'Daily'} ${puzzle.date}`;
  const head = `CoreLock ${where} · ${puzzle.label}`;
  const line = `Stable in ${formatDuration(timeMs)} · ${plural(moves, 'move')} · ${plural(hintsUsed, 'hint')}`;
  return `${head}\n${line}\n${shareGrid(puzzle, hintedCells)}`;
}
