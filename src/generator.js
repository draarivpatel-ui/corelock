// Deterministic puzzle generator. Same mode and seed text in, same puzzle out.
// Every puzzle it returns has exactly one solution (checked by the exact
// solver) and can be finished by the deduction rules alone (no guessing).

import { createRng } from './rng.js';
import { EMPTY, buildZones } from './rules.js';
import { countSolutions, randomSolution } from './solver.js';
import { logicSolve } from './deduce.js';

export const MODES = {
  standard: { key: 'standard', label: 'Standard 6x6', size: 6, zones: false, links: 8, advanced: false, requireAdvanced: false },
  compact: { key: 'compact', label: 'Compact 4x4', size: 4, zones: false, links: 3, advanced: false, requireAdvanced: false },
  hard: { key: 'hard', label: 'Reactor Hard 6x6', size: 6, zones: true, links: 6, advanced: true, requireAdvanced: true },
};

export const MODE_KEYS = Object.keys(MODES);
const MAX_ATTEMPTS = 12;

function adjacentPairs(size) {
  const pairs = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const idx = r * size + c;
      if (c + 1 < size) pairs.push([idx, idx + 1]);
      if (r + 1 < size) pairs.push([idx, idx + size]);
    }
  }
  return pairs;
}

function buildCandidate(mode, seedText, attempt) {
  const rng = createRng(`corelock|${mode.key}|${seedText}|${attempt}`);
  const zones = mode.zones ? buildZones(mode.size) : null;
  const solution = randomSolution(mode.size, zones, rng);
  const links = rng
    .shuffle(adjacentPairs(mode.size))
    .slice(0, mode.links)
    .map(([a, b]) => ({ a, b, type: solution[a] === solution[b] ? 'same' : 'diff' }))
    .sort((x, y) => x.a - y.a || x.b - y.b);
  const puzzle = { size: mode.size, zones, links, givens: solution.slice(), solution };
  const order = rng.shuffle(solution.map((_, i) => i));
  for (const idx of order) {
    const keep = puzzle.givens[idx];
    puzzle.givens[idx] = EMPTY;
    if (!logicSolve(puzzle, puzzle.givens, { advanced: mode.advanced }).solved) puzzle.givens[idx] = keep;
  }
  return puzzle;
}

export function generatePuzzle(modeKey, seedText) {
  const mode = MODES[modeKey];
  if (!mode) throw new Error(`Unknown mode ${modeKey}`);
  let fallback = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const p = buildCandidate(mode, String(seedText), attempt);
    if (countSolutions(p, 2) !== 1) continue;
    const puzzle = {
      mode: mode.key,
      label: mode.label,
      seed: String(seedText),
      attempt,
      size: p.size,
      zones: p.zones,
      links: p.links,
      givens: p.givens,
      solution: p.solution,
    };
    if (mode.requireAdvanced && logicSolve(puzzle, puzzle.givens, { advanced: false }).solved) {
      if (!fallback) fallback = puzzle;
      continue;
    }
    return puzzle;
  }
  if (fallback) return fallback;
  throw new Error(`Could not build a unique ${mode.label} core for seed ${seedText}`);
}

export function dailyPuzzle(modeKey, dateText) {
  const puzzle = generatePuzzle(modeKey, dateText);
  puzzle.id = `daily-${modeKey}-${dateText}`;
  puzzle.date = dateText;
  return puzzle;
}

export function practicePuzzle(modeKey, seedText) {
  const puzzle = generatePuzzle(modeKey, `practice-${seedText}`);
  puzzle.id = `practice-${modeKey}-${seedText}`;
  puzzle.date = null;
  return puzzle;
}

export function givenCount(puzzle) {
  return puzzle.givens.filter((v) => v !== EMPTY).length;
}
