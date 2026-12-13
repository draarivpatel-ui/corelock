import test from 'node:test';
import assert from 'node:assert/strict';

import { hashString, mulberry32, createRng } from '../src/rng.js';
import { utcDateString, isDateString, addDays, daysBetween, clampArchiveDate, ARCHIVE_START } from '../src/dates.js';
import {
  EMPTY,
  FUEL,
  COOLANT,
  opposite,
  buildZones,
  canPlace,
  findConflicts,
  conflictCells,
  isSolved,
  stability,
  cellLabel,
} from '../src/rules.js';

const F = FUEL;
const C = COOLANT;
const _ = EMPTY;

function blank(size, extra = {}) {
  return { size, zones: null, links: [], givens: new Array(size * size).fill(EMPTY), ...extra };
}

// A valid 6x6 layout used as a fixture. Rows and columns are balanced, no triples,
// and every 2 by 3 thermal zone holds 3 and 3.
const SOLVED6 = [
  F, C, F, C, F, C,
  C, F, C, F, C, F,
  F, F, C, C, F, C,
  C, C, F, F, C, F,
  F, C, C, F, F, C,
  C, F, F, C, C, F,
];

/* rng */

test('hashString is deterministic and spreads nearby seeds', () => {
  assert.equal(hashString('2026-12-13'), hashString('2026-12-13'));
  assert.notEqual(hashString('2026-12-13'), hashString('2026-12-14'));
  assert.ok(Number.isInteger(hashString('x')) && hashString('x') >= 0);
});

test('mulberry32 stays inside [0, 1)', () => {
  const next = mulberry32(12345);
  for (let i = 0; i < 2000; i++) {
    const v = next();
    assert.ok(v >= 0 && v < 1);
  }
});

test('createRng with the same seed gives the same sequence', () => {
  const a = createRng('seed');
  const b = createRng('seed');
  for (let i = 0; i < 50; i++) assert.equal(a.next(), b.next());
  assert.notEqual(createRng('seed').next(), createRng('other').next());
});

test('shuffle returns a deterministic permutation and leaves the input alone', () => {
  const input = Array.from({ length: 36 }, (_, i) => i);
  const s1 = createRng('s').shuffle(input);
  const s2 = createRng('s').shuffle(input);
  assert.deepEqual(s1, s2);
  assert.deepEqual([...s1].sort((x, y) => x - y), input);
  assert.deepEqual(input, Array.from({ length: 36 }, (_, i) => i));
});

/* dates */

test('utcDateString uses the UTC calendar day, not local time', () => {
  assert.equal(utcDateString(new Date('2026-12-13T23:59:59Z')), '2026-12-13');
  assert.equal(utcDateString(new Date('2026-12-14T03:00:00+05:00')), '2026-12-13');
  assert.equal(utcDateString(new Date('2026-12-13T20:00:00-08:00')), '2026-12-14');
});

test('isDateString accepts real dates only', () => {
  assert.ok(isDateString('2026-12-16'));
  assert.ok(isDateString('2028-02-29'));
  assert.ok(!isDateString('2027-02-29'));
  assert.ok(!isDateString('2026-13-01'));
  assert.ok(!isDateString('2026-1-01'));
  assert.ok(!isDateString(20261216));
});

test('addDays and daysBetween cross month and year edges', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(daysBetween('2026-12-01', '2026-12-16'), 15);
  assert.equal(daysBetween('2026-12-16', '2026-12-01'), -15);
});

test('clampArchiveDate keeps archive picks between launch day and today', () => {
  assert.equal(clampArchiveDate('2026-12-05', '2026-12-13'), '2026-12-05');
  assert.equal(clampArchiveDate('2026-11-01', '2026-12-13'), ARCHIVE_START);
  assert.equal(clampArchiveDate('2027-01-01', '2026-12-13'), '2026-12-13');
  assert.equal(clampArchiveDate('garbage', '2026-12-13'), '2026-12-13');
});

/* rules */

test('opposite swaps Fuel and Coolant and leaves empty alone', () => {
  assert.equal(opposite(F), C);
  assert.equal(opposite(C), F);
  assert.equal(opposite(_), _);
});

test('buildZones makes six 2 by 3 zones of six cells', () => {
  const zones = buildZones(6);
  assert.equal(zones.length, 36);
  for (let z = 0; z < 6; z++) assert.equal(zones.filter((v) => v === z).length, 6);
  assert.equal(zones[0], 0);
  assert.equal(zones[3], 1);
  assert.equal(zones[12], 2);
  assert.equal(zones[35], 5);
  assert.throws(() => buildZones(4));
});

test('fixture layout is a valid solution with and without zones', () => {
  assert.ok(isSolved(blank(6), SOLVED6));
  assert.ok(isSolved(blank(6, { zones: buildZones(6) }), SOLVED6));
});

test('canPlace refuses a third identical rod in a row or column', () => {
  const p = blank(6);
  const b = p.givens.slice();
  b[0] = F;
  b[1] = F;
  assert.equal(canPlace(p, b, 2, F), false);
  assert.equal(canPlace(p, b, 2, C), true);
  const v = p.givens.slice();
  v[0] = C;
  v[12] = C;
  assert.equal(canPlace(p, v, 6, C), false);
});

test('canPlace refuses a fourth Fuel in a 6 cell row', () => {
  const p = blank(6);
  const b = p.givens.slice();
  b[0] = F;
  b[2] = F;
  b[4] = F;
  assert.equal(canPlace(p, b, 5, F), false);
  assert.equal(canPlace(p, b, 5, C), true);
});

test('canPlace respects = and x links', () => {
  const p = blank(6, { links: [{ a: 0, b: 1, type: 'same' }, { a: 7, b: 13, type: 'diff' }] });
  const b = p.givens.slice();
  b[0] = F;
  b[7] = C;
  assert.equal(canPlace(p, b, 1, C), false);
  assert.equal(canPlace(p, b, 1, F), true);
  assert.equal(canPlace(p, b, 13, C), false);
  assert.equal(canPlace(p, b, 13, F), true);
});

test('canPlace enforces thermal zone balance in Reactor Hard', () => {
  const p = blank(6, { zones: buildZones(6) });
  const b = p.givens.slice();
  b[0] = F;
  b[2] = F;
  b[7] = F;
  assert.equal(canPlace(p, b, 8, F), false);
  assert.equal(canPlace(blank(6), b, 8, F), true);
});

test('findConflicts reports thermal runaway with the three cells', () => {
  const p = blank(6);
  const b = p.givens.slice();
  b[6] = C;
  b[7] = C;
  b[8] = C;
  const conflicts = findConflicts(p, b);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].kind, 'triple');
  assert.deepEqual(conflicts[0].cells, [6, 7, 8]);
  assert.match(conflicts[0].message, /row 2/);
});

test('findConflicts reports count overflow, broken links and zone overflow', () => {
  const p = blank(6, { zones: buildZones(6), links: [{ a: 30, b: 31, type: 'diff' }] });
  const b = p.givens.slice();
  b[0] = F;
  b[2] = F;
  b[4] = F;
  b[5] = F;
  b[30] = C;
  b[31] = C;
  const kinds = findConflicts(p, b).map((c) => c.kind).sort();
  assert.ok(kinds.includes('count'));
  assert.ok(kinds.includes('link'));
  const z = p.givens.slice();
  z[0] = F;
  z[1] = F;
  z[6] = F;
  z[8] = F;
  assert.ok(findConflicts(p, z).some((c) => c.kind === 'zone'));
});

test('conflictCells collects every cell in every conflict', () => {
  const set = conflictCells([{ cells: [1, 2] }, { cells: [2, 9] }]);
  assert.deepEqual([...set].sort((a, b) => a - b), [1, 2, 9]);
});

test('stability is 100 only for a solved core and drops with conflicts', () => {
  const p = blank(6);
  assert.equal(stability(p, p.givens), 0);
  assert.equal(stability(p, SOLVED6), 100);
  const half = SOLVED6.map((v, i) => (i < 18 ? v : EMPTY));
  assert.equal(stability(p, half), 50);
  const broken = half.slice();
  broken[0] = opposite(broken[0]);
  assert.ok(stability(p, broken) < stability(p, half));
});

test('cellLabel uses one based plain language coordinates', () => {
  assert.equal(cellLabel(blank(6), 0), 'row 1, column 1');
  assert.equal(cellLabel(blank(6), 17), 'row 3, column 6');
  assert.equal(cellLabel(blank(4), 15), 'row 4, column 4');
});
