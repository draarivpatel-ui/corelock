// Game state with unlimited undo and redo. No DOM here, so it runs in Node tests.

import { EMPTY, FUEL, COOLANT, isSolved } from './rules.js';

export const CYCLE = { [EMPTY]: FUEL, [FUEL]: COOLANT, [COOLANT]: EMPTY };

export class GameState {
  constructor(puzzle, saved = null) {
    this.puzzle = puzzle;
    this.board = puzzle.givens.slice();
    this.history = [];
    this.future = [];
    this.moves = 0;
    this.hintsUsed = 0;
    this.hintedCells = new Set();
    this.solved = false;
    if (saved && Array.isArray(saved.board) && saved.board.length === this.board.length) {
      saved.board.forEach((v, i) => {
        if (puzzle.givens[i] === EMPTY && (v === EMPTY || v === FUEL || v === COOLANT)) this.board[i] = v;
      });
      this.moves = Number.isFinite(saved.moves) ? saved.moves : 0;
      this.hintsUsed = Number.isFinite(saved.hintsUsed) ? saved.hintsUsed : 0;
      this.hintedCells = new Set(Array.isArray(saved.hintedCells) ? saved.hintedCells : []);
    }
    this.solved = isSolved(puzzle, this.board);
  }

  isGiven(idx) {
    return this.puzzle.givens[idx] !== EMPTY;
  }

  set(idx, value) {
    if (this.solved || this.isGiven(idx) || this.board[idx] === value) return false;
    this.history.push({ changes: [{ idx, from: this.board[idx], to: value }] });
    this.future = [];
    this.board[idx] = value;
    this.moves++;
    this.solved = isSolved(this.puzzle, this.board);
    return true;
  }

  cycle(idx) {
    return this.set(idx, CYCLE[this.board[idx]]);
  }

  reset() {
    if (this.solved) return false;
    const changes = [];
    this.board.forEach((v, idx) => {
      if (!this.isGiven(idx) && v !== EMPTY) changes.push({ idx, from: v, to: EMPTY });
    });
    if (changes.length === 0) return false;
    for (const ch of changes) this.board[ch.idx] = EMPTY;
    this.history.push({ changes });
    this.future = [];
    this.moves++;
    return true;
  }

  undo() {
    if (this.solved) return false;
    const entry = this.history.pop();
    if (!entry) return false;
    for (const ch of entry.changes) this.board[ch.idx] = ch.from;
    this.future.push(entry);
    this.solved = isSolved(this.puzzle, this.board);
    return true;
  }

  redo() {
    if (this.solved) return false;
    const entry = this.future.pop();
    if (!entry) return false;
    for (const ch of entry.changes) this.board[ch.idx] = ch.to;
    this.history.push(entry);
    this.solved = isSolved(this.puzzle, this.board);
    return true;
  }

  noteHint(hint) {
    this.hintsUsed++;
    if (hint && Number.isInteger(hint.cell) && hint.cell >= 0) this.hintedCells.add(hint.cell);
  }

  toJSON() {
    return {
      board: this.board.slice(),
      moves: this.moves,
      hintsUsed: this.hintsUsed,
      hintedCells: [...this.hintedCells],
      solved: this.solved,
    };
  }
}
