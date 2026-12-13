// Exact backtracking solver. It knows nothing about the deduction rules in
// deduce.js, so tests can check the generator against an independent count.

import { EMPTY, FUEL, COOLANT, canPlace, findConflicts } from './rules.js';

export function countSolutions(puzzle, limit = 2, start = puzzle.givens) {
  const board = start.slice();
  if (findConflicts(puzzle, board).length > 0) return 0;
  const order = [];
  for (let i = 0; i < board.length; i++) if (board[i] === EMPTY) order.push(i);
  let count = 0;
  const rec = (k) => {
    if (count >= limit) return;
    if (k === order.length) {
      count++;
      return;
    }
    const idx = order[k];
    for (const v of [FUEL, COOLANT]) {
      if (canPlace(puzzle, board, idx, v)) {
        board[idx] = v;
        rec(k + 1);
        board[idx] = EMPTY;
        if (count >= limit) return;
      }
    }
  };
  rec(0);
  return count;
}

export function solveExact(puzzle, start = puzzle.givens) {
  const board = start.slice();
  if (findConflicts(puzzle, board).length > 0) return null;
  const order = [];
  for (let i = 0; i < board.length; i++) if (board[i] === EMPTY) order.push(i);
  const rec = (k) => {
    if (k === order.length) return true;
    const idx = order[k];
    for (const v of [FUEL, COOLANT]) {
      if (canPlace(puzzle, board, idx, v)) {
        board[idx] = v;
        if (rec(k + 1)) return true;
        board[idx] = EMPTY;
      }
    }
    return false;
  };
  return rec(0) ? board : null;
}

// Random full solution for a blank core, used by the generator.
export function randomSolution(size, zones, rng) {
  const shell = { size, zones, links: [] };
  const board = new Array(size * size).fill(EMPTY);
  const rec = (idx) => {
    if (idx === board.length) return true;
    const order = rng.next() < 0.5 ? [FUEL, COOLANT] : [COOLANT, FUEL];
    for (const v of order) {
      if (canPlace(shell, board, idx, v)) {
        board[idx] = v;
        if (rec(idx + 1)) return true;
        board[idx] = EMPTY;
      }
    }
    return false;
  };
  if (!rec(0)) throw new Error('No full solution exists for this core');
  return board;
}
