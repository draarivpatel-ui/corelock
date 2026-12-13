import test from 'node:test';
import assert from 'node:assert/strict';

import { EMPTY, FUEL, COOLANT } from '../src/rules.js';
import { GameState, CYCLE } from '../src/game.js';
import { dailyPuzzle } from '../src/generator.js';
import { buildShareText, shareGrid, formatDuration, formatClock, SHARE_TILES } from '../src/share.js';
import { createStats, recordStart, recordWin, summary, loadStats, saveStats, STATS_KEY } from '../src/stats.js';

const puzzle = dailyPuzzle('standard', '2026-12-16');
const firstEmpty = puzzle.givens.findIndex((v) => v === EMPTY);
const firstGiven = puzzle.givens.findIndex((v) => v !== EMPTY);

/* game state */

test('set places a rod, counts a move and refuses fixed cells', () => {
  const g = new GameState(puzzle);
  assert.equal(g.set(firstEmpty, FUEL), true);
  assert.equal(g.board[firstEmpty], FUEL);
  assert.equal(g.moves, 1);
  assert.equal(g.set(firstGiven, COOLANT), false);
  assert.equal(g.board[firstGiven], puzzle.givens[firstGiven]);
  assert.equal(g.set(firstEmpty, FUEL), false, 'same value is not a move');
});

test('cycle goes empty, Fuel, Coolant, empty', () => {
  assert.deepEqual(CYCLE, { [EMPTY]: FUEL, [FUEL]: COOLANT, [COOLANT]: EMPTY });
  const g = new GameState(puzzle);
  g.cycle(firstEmpty);
  assert.equal(g.board[firstEmpty], FUEL);
  g.cycle(firstEmpty);
  assert.equal(g.board[firstEmpty], COOLANT);
  g.cycle(firstEmpty);
  assert.equal(g.board[firstEmpty], EMPTY);
});

test('undo and redo are unlimited and a new move clears redo', () => {
  const g = new GameState(puzzle);
  const empties = puzzle.givens.map((v, i) => (v === EMPTY ? i : -1)).filter((i) => i >= 0).slice(0, 10);
  for (const i of empties) g.set(i, COOLANT);
  for (let k = 0; k < empties.length; k++) assert.equal(g.undo(), true);
  assert.deepEqual(g.board, puzzle.givens);
  assert.equal(g.undo(), false);
  for (let k = 0; k < empties.length; k++) assert.equal(g.redo(), true);
  assert.ok(empties.every((i) => g.board[i] === COOLANT));
  g.undo();
  g.set(empties[0], FUEL);
  assert.equal(g.redo(), false);
});

test('reset clears placed rods in one undoable step', () => {
  const g = new GameState(puzzle);
  g.set(firstEmpty, FUEL);
  const second = puzzle.givens.findIndex((v, i) => v === EMPTY && i > firstEmpty);
  g.set(second, COOLANT);
  assert.equal(g.reset(), true);
  assert.deepEqual(g.board, puzzle.givens);
  g.undo();
  assert.equal(g.board[firstEmpty], FUEL);
  assert.equal(g.board[second], COOLANT);
});

test('a solved game locks the board', () => {
  const g = new GameState(puzzle);
  puzzle.solution.forEach((v, i) => {
    if (puzzle.givens[i] === EMPTY) g.set(i, v);
  });
  assert.equal(g.solved, true);
  assert.equal(g.set(firstEmpty, EMPTY), false);
  assert.equal(g.undo(), false);
  assert.equal(g.reset(), false);
});

test('saved progress restores rods, counters and hinted cells but never overwrites givens', () => {
  const bogus = puzzle.givens.slice();
  bogus[firstEmpty] = COOLANT;
  bogus[firstGiven] = puzzle.givens[firstGiven] === FUEL ? COOLANT : FUEL;
  const g = new GameState(puzzle, { board: bogus, moves: 7, hintsUsed: 2, hintedCells: [firstEmpty] });
  assert.equal(g.board[firstEmpty], COOLANT);
  assert.equal(g.board[firstGiven], puzzle.givens[firstGiven]);
  assert.equal(g.moves, 7);
  assert.equal(g.hintsUsed, 2);
  assert.deepEqual([...g.hintedCells], [firstEmpty]);
  const json = g.toJSON();
  assert.equal(json.board.length, 36);
  assert.equal(json.solved, false);
});

test('noteHint counts every hint and remembers the target cell', () => {
  const g = new GameState(puzzle);
  g.noteHint({ cell: 5 });
  g.noteHint(null);
  assert.equal(g.hintsUsed, 2);
  assert.deepEqual([...g.hintedCells], [5]);
});

/* share grid */

test('formatDuration and formatClock read naturally', () => {
  assert.equal(formatDuration(45_000), '45s');
  assert.equal(formatDuration(222_000), '3m 42s');
  assert.equal(formatDuration(3_725_000), '1h 02m');
  assert.equal(formatClock(222_000), '03:42');
  assert.equal(formatClock(-5), '00:00');
});

test('share text has a header, a result line and one emoji row per core row', () => {
  const hinted = puzzle.givens.findIndex((v, i) => v === EMPTY && i > firstEmpty);
  const text = buildShareText({ puzzle, kind: 'daily', timeMs: 222_000, moves: 41, hintsUsed: 1, hintedCells: [hinted] });
  const lines = text.split('\n');
  assert.equal(lines[0], 'CoreLock Daily 2026-12-16 · Standard 6x6');
  assert.equal(lines[1], 'Stable in 3m 42s · 41 moves · 1 hint');
  assert.equal(lines.length, 2 + 6);
  for (const row of lines.slice(2)) assert.equal([...row].length, 6);
  const cells = [...lines.slice(2).join('')];
  assert.equal(cells.filter((t) => t === SHARE_TILES.given).length, puzzle.givens.filter((v) => v !== EMPTY).length);
  assert.equal(cells.filter((t) => t === SHARE_TILES.hinted).length, 1);
  assert.ok(!/[\u2013\u2014]/.test(text));
});

test('share grid is spoiler free: it never depends on which rod a cell holds', () => {
  const flipped = { ...puzzle, solution: puzzle.solution.map((v) => (v === FUEL ? COOLANT : FUEL)) };
  assert.equal(shareGrid(puzzle, [firstEmpty]), shareGrid(flipped, [firstEmpty]));
  const text = buildShareText({ puzzle, kind: 'daily', timeMs: 1000, moves: 1, hintsUsed: 0, hintedCells: [] });
  assert.ok(!/fuel|coolant/i.test(text));
  assert.ok([...text.split('\n').slice(2).join('')].every((t) => Object.values(SHARE_TILES).includes(t)));
});

test('share text labels archive and practice cores', () => {
  const archive = buildShareText({ puzzle, kind: 'archive', timeMs: 0, moves: 2, hintsUsed: 3, hintedCells: [] });
  assert.match(archive.split('\n')[0], /^CoreLock Archive 2026-12-16/);
  assert.match(archive.split('\n')[1], /2 moves · 3 hints/);
  const practice = buildShareText({ puzzle: { ...puzzle, date: null }, kind: 'practice', timeMs: 0, moves: 1, hintsUsed: 0, hintedCells: [] });
  assert.match(practice.split('\n')[0], /^CoreLock Practice · Standard 6x6$/);
  assert.match(practice.split('\n')[1], /1 move · 0 hints/);
});

/* stats */

test('stats count a started core once and a win once', () => {
  const s = createStats();
  recordStart(s, 'standard', 'a');
  recordStart(s, 'standard', 'a');
  recordWin(s, 'standard', { puzzleId: 'a', date: '2026-12-10', isTodayDaily: true, timeMs: 60_000 });
  recordWin(s, 'standard', { puzzleId: 'a', date: '2026-12-10', isTodayDaily: true, timeMs: 1 });
  recordStart(s, 'standard', 'b');
  const sum = summary(s, 'standard', '2026-12-10');
  assert.equal(sum.played, 2);
  assert.equal(sum.wins, 1);
  assert.equal(sum.winRate, 50);
  assert.equal(sum.bestMs, 60_000);
});

test('daily streak grows on consecutive days and restarts after a gap', () => {
  const s = createStats();
  for (const d of ['2026-12-10', '2026-12-11', '2026-12-12']) {
    recordWin(s, 'hard', { puzzleId: d, date: d, isTodayDaily: true, timeMs: 1000 });
  }
  assert.equal(summary(s, 'hard', '2026-12-12').currentStreak, 3);
  assert.equal(summary(s, 'hard', '2026-12-13').currentStreak, 3, 'still alive the next day');
  assert.equal(summary(s, 'hard', '2026-12-14').currentStreak, 0, 'broken after a missed day');
  recordWin(s, 'hard', { puzzleId: 'x', date: '2026-12-15', isTodayDaily: true, timeMs: 1000 });
  const sum = summary(s, 'hard', '2026-12-15');
  assert.equal(sum.currentStreak, 1);
  assert.equal(sum.maxStreak, 3);
});

test('archive wins count as wins but never extend the streak', () => {
  const s = createStats();
  recordWin(s, 'compact', { puzzleId: 'old', date: '2026-12-01', isTodayDaily: false, timeMs: 5000 });
  const sum = summary(s, 'compact', '2026-12-13');
  assert.equal(sum.wins, 1);
  assert.equal(sum.currentStreak, 0);
  assert.equal(sum.maxStreak, 0);
});

test('stats keep each core type separate and average solve times', () => {
  const s = createStats();
  recordWin(s, 'standard', { puzzleId: '1', date: null, isTodayDaily: false, timeMs: 1000 });
  recordWin(s, 'standard', { puzzleId: '2', date: null, isTodayDaily: false, timeMs: 3000 });
  assert.equal(summary(s, 'standard', '2026-12-13').averageMs, 2000);
  assert.equal(summary(s, 'compact', '2026-12-13').played, 0);
  assert.equal(summary(s, 'compact', '2026-12-13').bestMs, null);
});

test('stats survive a round trip through storage and ignore broken data', () => {
  const mem = new Map();
  const fake = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  const s = createStats();
  recordStart(s, 'standard', 'z');
  assert.equal(saveStats(fake, s), true);
  assert.deepEqual(loadStats(fake), s);
  mem.set(STATS_KEY, '{not json');
  assert.deepEqual(loadStats(fake), createStats());
  mem.set(STATS_KEY, '{"modes":null}');
  assert.deepEqual(loadStats(fake), createStats());
  assert.deepEqual(loadStats(null), createStats());
});

test('a storage that throws never crashes the game', () => {
  const angry = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('full');
    },
  };
  assert.deepEqual(loadStats(angry), createStats());
  assert.equal(saveStats(angry, createStats()), false);
});
