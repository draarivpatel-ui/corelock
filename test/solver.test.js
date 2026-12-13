import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { EMPTY, FUEL, COOLANT, isSolved, buildZones } from '../src/rules.js';
import { countSolutions, solveExact } from '../src/solver.js';
import { logicSolve } from '../src/deduce.js';
import { dailyPuzzle, practicePuzzle, generatePuzzle, givenCount, MODES, MODE_KEYS } from '../src/generator.js';
import { addDays } from '../src/dates.js';

// Independent reference count: build whole rows, then check columns. This shares
// no code with the cell by cell solver in src/solver.js.
function referenceCount(size, zones) {
  const half = size / 2;
  const rows = [];
  for (let m = 0; m < 1 << size; m++) {
    const row = Array.from({ length: size }, (_, i) => ((m >> i) & 1 ? FUEL : COOLANT));
    if (row.filter((v) => v === FUEL).length !== half) continue;
    let ok = true;
    for (let i = 0; i + 2 < size; i++) if (row[i] === row[i + 1] && row[i] === row[i + 2]) ok = false;
    if (ok) rows.push(row);
  }
  let count = 0;
  const grid = [];
  const colsOk = () => {
    const r = grid.length;
    for (let c = 0; c < size; c++) {
      let fuel = 0;
      for (let i = 0; i < r; i++) if (grid[i][c] === FUEL) fuel++;
      if (fuel > half || r - fuel > half) return false;
      if (r >= 3 && grid[r - 1][c] === grid[r - 2][c] && grid[r - 1][c] === grid[r - 3][c]) return false;
    }
    if (zones && (r % 2 === 0)) {
      for (let zc = 0; zc < size; zc += 3) {
        let fuel = 0;
        for (let i = r - 2; i < r; i++) for (let c = zc; c < zc + 3; c++) if (grid[i][c] === FUEL) fuel++;
        if (fuel !== 3) return false;
      }
    }
    return true;
  };
  const rec = () => {
    if (grid.length === size) {
      count++;
      return;
    }
    for (const row of rows) {
      grid.push(row);
      if (colsOk()) rec();
      grid.pop();
    }
  };
  rec();
  return count;
}

test('exact solver counts all 90 stable 4x4 cores (matches the reference)', () => {
  const p = { size: 4, zones: null, links: [], givens: new Array(16).fill(EMPTY) };
  assert.equal(referenceCount(4, false), 90);
  assert.equal(countSolutions(p, 1e9), 90);
});

test('exact solver count of empty 6x6 cores matches an independent row enumeration', () => {
  const p = { size: 6, zones: null, links: [], givens: new Array(36).fill(EMPTY) };
  assert.equal(countSolutions(p, 1e9), referenceCount(6, false));
});

test('exact solver count of empty zoned 6x6 cores matches the reference', () => {
  const p = { size: 6, zones: buildZones(6), links: [], givens: new Array(36).fill(EMPTY) };
  const ref = referenceCount(6, true);
  assert.ok(ref > 0);
  assert.equal(countSolutions(p, 1e9), ref);
});

test('countSolutions stops at the limit and returns 0 for a broken start', () => {
  const p = { size: 6, zones: null, links: [], givens: new Array(36).fill(EMPTY) };
  assert.equal(countSolutions(p, 2), 2);
  const bad = p.givens.slice();
  bad[0] = FUEL;
  bad[1] = FUEL;
  bad[2] = FUEL;
  assert.equal(countSolutions(p, 2, bad), 0);
  assert.equal(solveExact(p, bad), null);
});

const SEEDS = Array.from({ length: 35 }, (_, i) => addDays('2026-12-01', i));

for (const mode of MODE_KEYS) {
  for (const date of SEEDS) {
    test(`${MODES[mode].label} daily ${date} has exactly one solution and needs no guessing`, () => {
      const p = dailyPuzzle(mode, date);
      assert.equal(p.size, MODES[mode].size);
      assert.equal(countSolutions(p, 2), 1);
      assert.ok(isSolved(p, p.solution));
      assert.deepEqual(solveExact(p), p.solution);
      p.givens.forEach((v, i) => {
        if (v !== EMPTY) assert.equal(v, p.solution[i]);
      });
      for (const link of p.links) {
        const same = p.solution[link.a] === p.solution[link.b];
        assert.equal(link.type, same ? 'same' : 'diff');
      }
      const logic = logicSolve(p, p.givens, { advanced: MODES[mode].advanced });
      assert.ok(logic.solved, 'deduction rules alone finish the core');
      assert.deepEqual(logic.board, p.solution);
    });
  }
}

test('Reactor Hard cores need line analysis while Standard and Compact never do', () => {
  for (const date of SEEDS.slice(0, 15)) {
    assert.ok(logicSolve(dailyPuzzle('standard', date), dailyPuzzle('standard', date).givens, { advanced: false }).solved);
    assert.ok(logicSolve(dailyPuzzle('compact', date), dailyPuzzle('compact', date).givens, { advanced: false }).solved);
    const hard = dailyPuzzle('hard', date);
    assert.equal(logicSolve(hard, hard.givens, { advanced: false }).solved, false);
  }
});

test('generation is deterministic for the same date and mode', () => {
  for (const mode of MODE_KEYS) {
    const a = dailyPuzzle(mode, '2026-12-16');
    const b = dailyPuzzle(mode, '2026-12-16');
    assert.deepEqual(a, b);
  }
});

test('golden fingerprints for 2026-12-13 never drift between versions or devices', () => {
  const golden = {
    standard: '9f75c1c9ace2d68dddf81dc980279e250de684dd54ba9596063b925b6661a56d',
    compact: 'bf9b486022350aca4f0204642f94211d2160687fd2d4fe858b1f85c824898177',
    hard: '2d848b77a9db52754d9b41a48d487ba011cb630ee3bdbef8069d86491c644faa',
  };
  for (const mode of MODE_KEYS) {
    const p = dailyPuzzle(mode, '2026-12-13');
    const digest = createHash('sha256').update(JSON.stringify({ g: p.givens, l: p.links, s: p.solution })).digest('hex');
    assert.equal(digest, golden[mode], mode);
  }
});

test('different dates and different modes give different cores', () => {
  const fingerprints = new Set(SEEDS.map((d) => JSON.stringify(dailyPuzzle('standard', d).givens) + JSON.stringify(dailyPuzzle('standard', d).links)));
  assert.equal(fingerprints.size, SEEDS.length);
  assert.notDeepEqual(dailyPuzzle('standard', '2026-12-16').solution, dailyPuzzle('hard', '2026-12-16').solution);
});

test('daily ids and practice ids are stable and distinct', () => {
  assert.equal(dailyPuzzle('compact', '2026-12-16').id, 'daily-compact-2026-12-16');
  const a = practicePuzzle('standard', 'abc123');
  assert.equal(a.id, 'practice-standard-abc123');
  assert.equal(a.date, null);
  assert.deepEqual(practicePuzzle('standard', 'abc123').givens, a.givens);
  assert.equal(countSolutions(a, 2), 1);
});

test('mode settings shape the core: sizes, link counts, zones', () => {
  const s = dailyPuzzle('standard', '2026-12-16');
  const c = dailyPuzzle('compact', '2026-12-16');
  const h = dailyPuzzle('hard', '2026-12-16');
  assert.equal(s.givens.length, 36);
  assert.equal(c.givens.length, 16);
  assert.equal(s.links.length, MODES.standard.links);
  assert.equal(c.links.length, MODES.compact.links);
  assert.equal(h.links.length, MODES.hard.links);
  assert.equal(s.zones, null);
  assert.deepEqual(h.zones, buildZones(6));
  assert.ok(givenCount(s) < 36 && givenCount(c) < 16 && givenCount(h) < 36);
});

test('links only join orthogonal neighbours', () => {
  for (const mode of MODE_KEYS) {
    const p = dailyPuzzle(mode, '2026-12-20');
    for (const { a, b } of p.links) {
      const horizontal = b === a + 1 && Math.floor(a / p.size) === Math.floor(b / p.size);
      const vertical = b === a + p.size;
      assert.ok(horizontal || vertical, `${a}-${b}`);
    }
  }
});

test('generatePuzzle rejects an unknown mode', () => {
  assert.throws(() => generatePuzzle('mega', '2026-12-16'), /Unknown mode/);
});
