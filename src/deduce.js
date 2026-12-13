// Human style deduction rules. The hint engine explains these steps and the
// generator only accepts a puzzle that these rules alone can finish, so no
// daily core ever needs a guess.

import {
  EMPTY,
  FUEL,
  COOLANT,
  ROD_NAME,
  opposite,
  derived,
  lineName,
  cellLabel,
  capitalize,
  findConflicts,
  isFull,
} from './rules.js';

export const BASIC_RULES = ['pair', 'gap', 'link', 'count', 'zone'];
export const ADVANCED_RULES = ['line'];

function rod(value) {
  return `${ROD_NAME[value]} Rod`;
}

function pairRule(puzzle, board) {
  const out = [];
  for (const line of derived(puzzle).lines) {
    const cells = line.cells;
    for (let i = 0; i + 1 < cells.length; i++) {
      const v = board[cells[i]];
      if (v === EMPTY || board[cells[i + 1]] !== v) continue;
      for (const j of [i - 1, i + 2]) {
        if (j < 0 || j >= cells.length || board[cells[j]] !== EMPTY) continue;
        out.push({
          rule: 'pair',
          cell: cells[j],
          value: opposite(v),
          cells: [cells[i], cells[i + 1]],
          message:
            `${capitalize(cellLabel(puzzle, cells[i]))} and ${cellLabel(puzzle, cells[i + 1])} are both ${ROD_NAME[v]}. ` +
            `A third ${ROD_NAME[v]} beside them would cause thermal runaway, so ${cellLabel(puzzle, cells[j])} must be a ${rod(opposite(v))}.`,
        });
      }
    }
  }
  return out;
}

function gapRule(puzzle, board) {
  const out = [];
  for (const line of derived(puzzle).lines) {
    const cells = line.cells;
    for (let i = 0; i + 2 < cells.length; i++) {
      const v = board[cells[i]];
      if (v === EMPTY || board[cells[i + 2]] !== v || board[cells[i + 1]] !== EMPTY) continue;
      out.push({
        rule: 'gap',
        cell: cells[i + 1],
        value: opposite(v),
        cells: [cells[i], cells[i + 2]],
        message:
          `${capitalize(cellLabel(puzzle, cells[i]))} and ${cellLabel(puzzle, cells[i + 2])} are both ${ROD_NAME[v]} with one gap between them. ` +
          `Filling the gap with ${ROD_NAME[v]} would make three in a row, so ${cellLabel(puzzle, cells[i + 1])} must be a ${rod(opposite(v))}.`,
      });
    }
  }
  return out;
}

function linkRule(puzzle, board) {
  const out = [];
  for (const link of puzzle.links) {
    const va = board[link.a];
    const vb = board[link.b];
    if ((va === EMPTY) === (vb === EMPTY)) continue;
    const known = va === EMPTY ? link.b : link.a;
    const target = va === EMPTY ? link.a : link.b;
    const kv = board[known];
    const value = link.type === 'same' ? kv : opposite(kv);
    out.push({
      rule: 'link',
      cell: target,
      value,
      cells: [known],
      message:
        link.type === 'same'
          ? `The = link means these two rods match. ${capitalize(cellLabel(puzzle, known))} is ${ROD_NAME[kv]}, so ${cellLabel(puzzle, target)} must be a ${rod(value)} too.`
          : `The x link means these two rods are opposite. ${capitalize(cellLabel(puzzle, known))} is ${ROD_NAME[kv]}, so ${cellLabel(puzzle, target)} must be a ${rod(value)}.`,
    });
  }
  return out;
}

function countRuleFor(puzzle, board, groups, ruleName) {
  const out = [];
  const half = derived(puzzle).half;
  for (const group of groups) {
    for (const v of [FUEL, COOLANT]) {
      const have = group.cells.filter((idx) => board[idx] === v);
      if (have.length !== half) continue;
      const empties = group.cells.filter((idx) => board[idx] === EMPTY);
      for (const idx of empties) {
        out.push({
          rule: ruleName,
          cell: idx,
          value: opposite(v),
          cells: have,
          message:
            `${capitalize(lineName(group))} already holds ${half} ${ROD_NAME[v]} Rods, its limit. ` +
            `Every empty cell left in ${lineName(group)} must be a ${rod(opposite(v))}, starting with ${cellLabel(puzzle, idx)}.`,
        });
      }
    }
  }
  return out;
}

function countRule(puzzle, board) {
  return countRuleFor(puzzle, board, derived(puzzle).lines, 'count');
}

function zoneRule(puzzle, board) {
  if (!puzzle.zones) return [];
  return countRuleFor(puzzle, board, derived(puzzle).zoneGroups, 'zone');
}

// Line analysis: try every legal way to finish one row or column on its own.
// If a cell has the same rod in all of them, that rod is forced.
export function lineCompletions(puzzle, board, line) {
  const d = derived(puzzle);
  const cells = line.cells;
  const inLine = new Set(cells);
  const links = puzzle.links.filter((l) => inLine.has(l.a) && inLine.has(l.b));
  const empties = cells.filter((idx) => board[idx] === EMPTY);
  const results = [];
  const values = new Map();
  for (let mask = 0; mask < 1 << empties.length; mask++) {
    values.clear();
    empties.forEach((idx, k) => values.set(idx, mask & (1 << k) ? COOLANT : FUEL));
    const at = (idx) => (values.has(idx) ? values.get(idx) : board[idx]);
    let fuel = 0;
    for (const idx of cells) if (at(idx) === FUEL) fuel++;
    if (fuel !== d.half) continue;
    let ok = true;
    for (let i = 0; ok && i + 2 < cells.length; i++) {
      const v = at(cells[i]);
      if (v === at(cells[i + 1]) && v === at(cells[i + 2])) ok = false;
    }
    for (const l of links) {
      if (!ok) break;
      const same = at(l.a) === at(l.b);
      if (l.type === 'same' ? !same : same) ok = false;
    }
    if (ok) results.push(empties.map((idx) => [idx, values.get(idx)]));
  }
  return { empties, results };
}

function lineRule(puzzle, board) {
  const out = [];
  const half = derived(puzzle).half;
  for (const line of derived(puzzle).lines) {
    const { empties, results } = lineCompletions(puzzle, board, line);
    if (empties.length === 0 || results.length === 0) continue;
    empties.forEach((idx, k) => {
      const first = results[0][k][1];
      if (results.every((r) => r[k][1] === first)) {
        const bad = opposite(first);
        out.push({
          rule: 'line',
          cell: idx,
          value: first,
          cells: line.cells.filter((c) => c !== idx),
          message:
            `Every legal way to finish ${lineName(line)} puts a ${rod(first)} at ${cellLabel(puzzle, idx)}. ` +
            `A ${rod(bad)} there would break the ${half} and ${half} balance, cause three in a row or break a link.`,
        });
      }
    });
  }
  return out;
}

const RULES = { pair: pairRule, gap: gapRule, link: linkRule, count: countRule, zone: zoneRule, line: lineRule };

function ruleList(advanced) {
  return advanced ? BASIC_RULES.concat(ADVANCED_RULES) : BASIC_RULES;
}

// The simplest next step, in rule priority order.
export function nextStep(puzzle, board, { advanced = true } = {}) {
  for (const name of ruleList(advanced)) {
    const steps = RULES[name](puzzle, board);
    if (steps.length > 0) return steps[0];
  }
  return null;
}

export function allSteps(puzzle, board, { advanced = true } = {}) {
  const out = [];
  for (const name of ruleList(advanced)) out.push(...RULES[name](puzzle, board));
  return out;
}

// Apply deductions until stuck. Returns whether the rules alone finish the core.
export function logicSolve(puzzle, start, { advanced = true } = {}) {
  const board = start.slice();
  const used = new Set();
  let rounds = 0;
  for (;;) {
    let steps = [];
    for (const name of BASIC_RULES) steps.push(...RULES[name](puzzle, board));
    if (steps.length === 0 && advanced) steps = lineRule(puzzle, board);
    if (steps.length === 0) break;
    rounds++;
    for (const s of steps) {
      if (board[s.cell] === EMPTY) {
        board[s.cell] = s.value;
        used.add(s.rule);
      } else if (board[s.cell] !== s.value) {
        return { solved: false, board, used, rounds, contradiction: true };
      }
    }
    if (findConflicts(puzzle, board).length > 0) return { solved: false, board, used, rounds, contradiction: true };
  }
  return { solved: isFull(board) && findConflicts(puzzle, board).length === 0, board, used, rounds, contradiction: false };
}
