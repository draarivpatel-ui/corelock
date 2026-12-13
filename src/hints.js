// Smart Deduction Hint Engine. It looks at the player's board and explains
// the single next step: a rule conflict first, then a wrong rod, then the
// simplest logical deduction.

import { EMPTY, cellLabel, capitalize, findConflicts, isSolved } from './rules.js';
import { nextStep } from './deduce.js';

export const RULE_TITLES = {
  conflict: 'Rule conflict',
  mistake: 'Unstable rod',
  pair: 'No three in a row',
  gap: 'No three in a row',
  link: 'Link constraint',
  count: 'Balance rule',
  zone: 'Thermal zone balance',
  line: 'Line analysis',
  solved: 'Core stable',
  reveal: 'Reveal',
};

export function getHint(puzzle, board) {
  if (isSolved(puzzle, board)) {
    return { type: 'solved', rule: 'solved', cells: [], cell: null, message: 'The core is stable. Every rule holds.' };
  }
  const conflicts = findConflicts(puzzle, board);
  if (conflicts.length > 0) {
    const c = conflicts[0];
    return {
      type: 'conflict',
      rule: 'conflict',
      cells: c.cells,
      cell: null,
      message: `${c.message} Clear or change one of the highlighted rods.`,
    };
  }
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== EMPTY && puzzle.givens[i] === EMPTY && board[i] !== puzzle.solution[i]) {
      return {
        type: 'mistake',
        rule: 'mistake',
        cells: [i],
        cell: i,
        message:
          `${capitalize(cellLabel(puzzle, i))} does not fit the only stable layout. ` +
          'No rule breaks yet, but this rod leads to a meltdown later. Clear it or undo.',
      };
    }
  }
  const step = nextStep(puzzle, board, { advanced: true });
  if (step) {
    return { type: 'deduction', rule: step.rule, cell: step.cell, value: step.value, cells: step.cells, message: step.message };
  }
  // Safety net. Generated puzzles never reach this, and tests prove it.
  const idx = board.findIndex((v) => v === EMPTY);
  return {
    type: 'reveal',
    rule: 'reveal',
    cell: idx,
    value: puzzle.solution[idx],
    cells: [],
    message: `No single rule applies right now, so here is one rod. ${capitalize(cellLabel(puzzle, idx))} is part of the stable layout.`,
  };
}
