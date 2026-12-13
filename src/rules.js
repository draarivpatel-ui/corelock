// Board rules shared by the validator, the exact solver and the UI.
// A board is a flat array of size * size cells: 0 empty, 1 fuel, 2 coolant.

export const EMPTY = 0;
export const FUEL = 1;
export const COOLANT = 2;

export const ROD_NAME = { [FUEL]: 'Fuel', [COOLANT]: 'Coolant' };

export function opposite(value) {
  if (value === FUEL) return COOLANT;
  if (value === COOLANT) return FUEL;
  return EMPTY;
}

export function rowOf(puzzle, idx) {
  return Math.floor(idx / puzzle.size);
}

export function colOf(puzzle, idx) {
  return idx % puzzle.size;
}

export function cellLabel(puzzle, idx) {
  return `row ${rowOf(puzzle, idx) + 1}, column ${colOf(puzzle, idx) + 1}`;
}

// Thermal zones are 2 rows by 3 columns. Only the 6x6 Reactor Hard mode uses them.
export function buildZones(size) {
  if (size !== 6) throw new Error('Thermal zones are defined for 6x6 cores only');
  const zones = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      zones.push(Math.floor(r / 2) * 2 + Math.floor(c / 3));
    }
  }
  return zones;
}

const derivedCache = new WeakMap();

// Lines, zone groups and per cell link lists, computed once per puzzle.
export function derived(puzzle) {
  let d = derivedCache.get(puzzle);
  if (d) return d;
  const n = puzzle.size;
  const rows = [];
  const cols = [];
  for (let i = 0; i < n; i++) {
    const row = [];
    const col = [];
    for (let j = 0; j < n; j++) {
      row.push(i * n + j);
      col.push(j * n + i);
    }
    rows.push({ kind: 'row', index: i, cells: row });
    cols.push({ kind: 'column', index: i, cells: col });
  }
  const zoneGroups = [];
  if (puzzle.zones) {
    const count = Math.max(...puzzle.zones) + 1;
    for (let z = 0; z < count; z++) zoneGroups.push({ kind: 'zone', index: z, cells: [] });
    puzzle.zones.forEach((z, idx) => zoneGroups[z].cells.push(idx));
  }
  const linksByCell = Array.from({ length: n * n }, () => []);
  for (const link of puzzle.links) {
    linksByCell[link.a].push({ other: link.b, type: link.type, link });
    linksByCell[link.b].push({ other: link.a, type: link.type, link });
  }
  d = { rows, cols, lines: rows.concat(cols), zoneGroups, linksByCell, half: n / 2 };
  derivedCache.set(puzzle, d);
  return d;
}

export function lineName(group) {
  if (group.kind === 'zone') return `thermal zone ${group.index + 1}`;
  return `${group.kind} ${group.index + 1}`;
}

function countIn(board, cells, value) {
  let k = 0;
  for (const idx of cells) if (board[idx] === value) k++;
  return k;
}

// Would placing value at an empty cell keep every rule intact so far?
// Used by the exact backtracking solver and by the solution generator.
export function canPlace(puzzle, board, idx, value) {
  const n = puzzle.size;
  const d = derived(puzzle);
  const r = Math.floor(idx / n);
  const c = idx % n;
  const prev = board[idx];
  board[idx] = value;
  let ok = true;
  if (countIn(board, d.rows[r].cells, value) > d.half) ok = false;
  else if (countIn(board, d.cols[c].cells, value) > d.half) ok = false;
  else if (puzzle.zones && countIn(board, d.zoneGroups[puzzle.zones[idx]].cells, value) > d.half) ok = false;
  else if (makesTriple(board, n, r, c, value)) ok = false;
  else {
    for (const { other, type } of d.linksByCell[idx]) {
      const ov = board[other];
      if (ov === EMPTY) continue;
      if (type === 'same' && ov !== value) ok = false;
      if (type === 'diff' && ov === value) ok = false;
      if (!ok) break;
    }
  }
  board[idx] = prev;
  return ok;
}

function makesTriple(board, n, r, c, value) {
  const at = (rr, cc) => (rr >= 0 && rr < n && cc >= 0 && cc < n ? board[rr * n + cc] : -1);
  for (let s = -2; s <= 0; s++) {
    if (at(r, c + s) === value && at(r, c + s + 1) === value && at(r, c + s + 2) === value) return true;
    if (at(r + s, c) === value && at(r + s + 1, c) === value && at(r + s + 2, c) === value) return true;
  }
  return false;
}

// Every rule violation on a board, each with the cells involved and a plain message.
export function findConflicts(puzzle, board) {
  const d = derived(puzzle);
  const out = [];
  for (const line of d.lines) {
    for (let i = 0; i + 2 < line.cells.length; i++) {
      const [a, b, c] = [line.cells[i], line.cells[i + 1], line.cells[i + 2]];
      const v = board[a];
      if (v !== EMPTY && board[b] === v && board[c] === v) {
        out.push({
          kind: 'triple',
          cells: [a, b, c],
          message: `Thermal runaway in ${lineName(line)}: three ${ROD_NAME[v]} Rods sit side by side.`,
        });
      }
    }
  }
  const groups = d.lines.concat(d.zoneGroups);
  for (const group of groups) {
    for (const v of [FUEL, COOLANT]) {
      const cells = group.cells.filter((idx) => board[idx] === v);
      if (cells.length > d.half) {
        out.push({
          kind: group.kind === 'zone' ? 'zone' : 'count',
          cells,
          message: `${capitalize(lineName(group))} holds ${cells.length} ${ROD_NAME[v]} Rods, but the limit is ${d.half}.`,
        });
      }
    }
  }
  for (const link of puzzle.links) {
    const va = board[link.a];
    const vb = board[link.b];
    if (va === EMPTY || vb === EMPTY) continue;
    const broken = link.type === 'same' ? va !== vb : va === vb;
    if (broken) {
      out.push({
        kind: 'link',
        cells: [link.a, link.b],
        message:
          link.type === 'same'
            ? `The = link between ${cellLabel(puzzle, link.a)} and ${cellLabel(puzzle, link.b)} needs matching rods.`
            : `The x link between ${cellLabel(puzzle, link.a)} and ${cellLabel(puzzle, link.b)} needs opposite rods.`,
      });
    }
  }
  return out;
}

export function conflictCells(conflicts) {
  const set = new Set();
  for (const c of conflicts) for (const idx of c.cells) set.add(idx);
  return set;
}

export function isFull(board) {
  return board.every((v) => v !== EMPTY);
}

export function isSolved(puzzle, board) {
  return isFull(board) && findConflicts(puzzle, board).length === 0;
}

// Thermal stability, 0 to 100. Filled cells that break no rule count toward it;
// it reaches 100 only on a full board with zero conflicts, which is the solution.
export function stability(puzzle, board) {
  const total = board.length;
  let filled = 0;
  for (const v of board) if (v !== EMPTY) filled++;
  const bad = conflictCells(findConflicts(puzzle, board)).size;
  const pct = Math.round((100 * (filled - bad)) / total);
  return Math.max(0, Math.min(100, pct));
}

export function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
