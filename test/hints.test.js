import test from 'node:test';
import assert from 'node:assert/strict';

import { EMPTY, FUEL, COOLANT, buildZones, isSolved } from '../src/rules.js';
import { nextStep, logicSolve, lineCompletions } from '../src/deduce.js';
import { getHint, RULE_TITLES } from '../src/hints.js';
import { dailyPuzzle, MODE_KEYS, MODES } from '../src/generator.js';
import { createRng } from '../src/rng.js';
import { addDays } from '../src/dates.js';

const F = FUEL;
const C = COOLANT;

const SOLVED6 = [
  F, C, F, C, F, C,
  C, F, C, F, C, F,
  F, F, C, C, F, C,
  C, C, F, F, C, F,
  F, C, C, F, F, C,
  C, F, F, C, C, F,
];

function blank(size, extra = {}) {
  return { size, zones: null, links: [], givens: new Array(size * size).fill(EMPTY), ...extra };
}

const DASHES = /[\u2013\u2014]/;

/* Each deduction rule on a hand built board */

test('pair rule: two Fuel side by side force Coolant next to them', () => {
  const p = blank(6);
  const b = p.givens.slice();
  b[0] = F;
  b[1] = F;
  const s = nextStep(p, b);
  assert.equal(s.rule, 'pair');
  assert.equal(s.cell, 2);
  assert.equal(s.value, C);
  assert.deepEqual(s.cells, [0, 1]);
  assert.match(s.message, /thermal runaway/);
});

test('pair rule works down a column too', () => {
  const p = blank(6);
  const b = p.givens.slice();
  b[13] = C;
  b[19] = C;
  const s = nextStep(p, b);
  assert.equal(s.rule, 'pair');
  assert.ok([7, 25].includes(s.cell));
  assert.equal(s.value, F);
});

test('gap rule: X gap X forces the opposite rod into the gap', () => {
  const p = blank(6);
  const b = p.givens.slice();
  b[0] = C;
  b[2] = C;
  const s = nextStep(p, b);
  assert.equal(s.rule, 'gap');
  assert.equal(s.cell, 1);
  assert.equal(s.value, F);
  assert.match(s.message, /three in a row/);
});

test('link rule: = copies the known rod across the link', () => {
  const p = blank(6, { links: [{ a: 14, b: 15, type: 'same' }] });
  const b = p.givens.slice();
  b[14] = F;
  const s = nextStep(p, b);
  assert.equal(s.rule, 'link');
  assert.equal(s.cell, 15);
  assert.equal(s.value, F);
  assert.match(s.message, /The = link/);
});

test('link rule: x flips the known rod across the link', () => {
  const p = blank(6, { links: [{ a: 0, b: 6, type: 'diff' }] });
  const b = p.givens.slice();
  b[0] = C;
  const s = nextStep(p, b);
  assert.equal(s.rule, 'link');
  assert.equal(s.cell, 6);
  assert.equal(s.value, F);
  assert.match(s.message, /The x link/);
});

test('count rule: a 4x4 row with 2 Fuel fills the rest with Coolant', () => {
  const p = blank(4);
  const b = p.givens.slice();
  b[0] = F;
  b[3] = F;
  const s = nextStep(p, b);
  assert.equal(s.rule, 'count');
  assert.equal(s.cell, 1);
  assert.equal(s.value, C);
  assert.match(s.message, /limit/);
});

test('zone rule: a thermal zone with 3 Fuel fills the rest with Coolant', () => {
  const p = blank(6, { zones: buildZones(6) });
  const b = p.givens.slice();
  b[0] = F;
  b[1] = C;
  b[2] = F;
  b[7] = F;
  const s = nextStep(p, b);
  assert.equal(s.rule, 'zone');
  assert.equal(s.cell, 6);
  assert.equal(s.value, C);
  assert.match(s.message, /thermal zone 1/);
});

test('line analysis: F _ _ _ F _ forces Coolant in the last cell', () => {
  const p = blank(6);
  const b = p.givens.slice();
  b[0] = F;
  b[4] = F;
  assert.equal(nextStep(p, b, { advanced: false }), null);
  const s = nextStep(p, b, { advanced: true });
  assert.equal(s.rule, 'line');
  assert.equal(s.cell, 5);
  assert.equal(s.value, C);
  const { results } = lineCompletions(p, b, { kind: 'row', index: 0, cells: [0, 1, 2, 3, 4, 5] });
  assert.ok(results.length > 0);
  for (const r of results) assert.equal(r.find(([idx]) => idx === 5)[1], C);
});

test('rule priority: simple pair beats a link elsewhere', () => {
  const p = blank(6, { links: [{ a: 30, b: 31, type: 'same' }] });
  const b = p.givens.slice();
  b[30] = F;
  b[8] = C;
  b[9] = C;
  assert.equal(nextStep(p, b).rule, 'pair');
});

/* Hint engine on a known solution */

const FIXTURE = { ...blank(6), solution: SOLVED6 };

test('hint flags a thermal runaway conflict before anything else', () => {
  const b = FIXTURE.givens.slice();
  b[6] = F;
  b[7] = F;
  b[8] = F;
  const h = getHint(FIXTURE, b);
  assert.equal(h.type, 'conflict');
  assert.deepEqual(h.cells, [6, 7, 8]);
  assert.match(h.message, /Thermal runaway in row 2/);
});

test('hint flags a broken link as a conflict', () => {
  const p = { ...FIXTURE, links: [{ a: 0, b: 1, type: 'diff' }] };
  const b = p.givens.slice();
  b[0] = F;
  b[1] = F;
  const h = getHint(p, b);
  assert.equal(h.type, 'conflict');
  assert.match(h.message, /x link/);
});

test('hint catches a wrong rod that breaks no rule yet', () => {
  const b = FIXTURE.givens.slice();
  b[0] = C;
  const h = getHint(FIXTURE, b);
  assert.equal(h.type, 'mistake');
  assert.equal(h.cell, 0);
  assert.match(h.message, /^Row 1, column 1 does not fit/);
});

test('hint reports a solved core', () => {
  const h = getHint(FIXTURE, SOLVED6.slice());
  assert.equal(h.type, 'solved');
  assert.ok(RULE_TITLES[h.rule]);
});

test('every hint rule has a title', () => {
  for (const rule of ['conflict', 'mistake', 'pair', 'gap', 'link', 'count', 'zone', 'line', 'solved', 'reveal']) {
    assert.equal(typeof RULE_TITLES[rule], 'string');
  }
});

/* Hint accuracy on generated cores */

const DATES = Array.from({ length: 12 }, (_, i) => addDays('2026-12-05', i));

for (const mode of MODE_KEYS) {
  test(`${MODES[mode].label}: following only hints solves 12 daily cores with correct rods`, () => {
    for (const date of DATES) {
      const p = dailyPuzzle(mode, date);
      const board = p.givens.slice();
      let steps = 0;
      const empties = board.filter((v) => v === EMPTY).length;
      while (!isSolved(p, board)) {
        const h = getHint(p, board);
        assert.equal(h.type, 'deduction', `${date} step ${steps}: ${h.type}`);
        assert.equal(board[h.cell], EMPTY);
        assert.equal(h.value, p.solution[h.cell], `${date} ${h.rule} at ${h.cell}`);
        assert.ok(h.message.length > 20 && !DASHES.test(h.message) && !/undefined|NaN/.test(h.message));
        board[h.cell] = h.value;
        steps++;
        assert.ok(steps <= empties);
      }
      assert.equal(steps, empties);
      assert.equal(getHint(p, board).type, 'solved');
    }
  });

  test(`${MODES[mode].label}: hints from random partial boards always point at the solution`, () => {
    const rng = createRng(`partial-${mode}`);
    for (const date of DATES) {
      const p = dailyPuzzle(mode, date);
      for (let k = 0; k < 6; k++) {
        const board = p.givens.slice();
        for (let i = 0; i < board.length; i++) if (board[i] === EMPTY && rng.next() < 0.4) board[i] = p.solution[i];
        if (isSolved(p, board)) continue;
        const h = getHint(p, board);
        assert.equal(h.type, 'deduction');
        assert.equal(h.value, p.solution[h.cell]);
      }
    }
  });

  test(`${MODES[mode].label}: a wrong rod is caught as a mistake or conflict, never hinted past`, () => {
    for (const date of DATES.slice(0, 6)) {
      const p = dailyPuzzle(mode, date);
      const idx = p.givens.findIndex((v) => v === EMPTY);
      const board = p.givens.slice();
      board[idx] = p.solution[idx] === F ? C : F;
      const h = getHint(p, board);
      assert.ok(h.type === 'mistake' || h.type === 'conflict', h.type);
      assert.ok(h.cells.includes(idx));
    }
  });
}

test('Reactor Hard hints use line analysis once basic rules stall', () => {
  const p = dailyPuzzle('hard', '2026-12-16');
  const stuck = logicSolve(p, p.givens, { advanced: false });
  assert.equal(stuck.solved, false);
  const h = getHint(p, stuck.board);
  assert.equal(h.rule, 'line');
  assert.equal(h.value, p.solution[h.cell]);
});
