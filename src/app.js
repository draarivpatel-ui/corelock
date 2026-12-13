// Browser wiring for CoreLock. All game logic lives in the other modules.

import { dailyPuzzle, practicePuzzle, MODES, MODE_KEYS } from './generator.js';
import { utcDateString, addDays, clampArchiveDate, ARCHIVE_START, daysBetween } from './dates.js';
import { EMPTY, FUEL, COOLANT, ROD_NAME, findConflicts, conflictCells, stability, cellLabel, capitalize } from './rules.js';
import { GameState } from './game.js';
import { getHint, RULE_TITLES } from './hints.js';
import { buildShareText, formatClock, formatDuration } from './share.js';
import { loadStats, saveStats, recordStart, recordWin, summary } from './stats.js';

const PREFS_KEY = 'corelock.prefs.v1';
const PROGRESS_KEY = 'corelock.progress.v1';
const THEME_KEY = 'corelock.theme';
const MAX_PROGRESS = 40;
const VIEWS = ['daily', 'archive', 'practice'];

export const GLYPHS = {
  [FUEL]:
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12.6 2.2c.4 3.1 2.3 4.9 3.9 6.7 1.5 1.7 2.6 3.5 2.6 6a7.1 7.1 0 0 1-14.2 0c0-2.6 1.3-4.5 3-5.9-.1 1.6.4 3 1.6 3.8-.2-4.1 1.2-7.4 3.1-10.6z"/></svg>',
  [COOLANT]:
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 2.5v19M3.8 7.25l16.4 9.5M3.8 16.75l16.4-9.5"/><path d="M9.3 4.2 12 6.4l2.7-2.2M9.3 19.8 12 17.6l2.7 2.2"/></g></svg>',
};

function getStorage() {
  try {
    const s = window.localStorage;
    s.setItem('corelock.probe', '1');
    s.removeItem('corelock.probe');
    return s;
  } catch {
    return null;
  }
}

const storage = getStorage();

function readJSON(key, fallback) {
  try {
    const raw = storage && storage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    if (storage) storage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the game still works for this visit */
  }
}

const $ = (id) => document.getElementById(id);

const ui = {
  board: $('board'),
  frame: $('board-frame'),
  vessel: $('vessel'),
  zones: $('zone-layer'),
  links: $('link-layer'),
  name: $('puzzle-name'),
  meter: $('stability-meter'),
  meterFill: $('stability-fill'),
  meterValue: $('stability-value'),
  moves: $('count-moves'),
  time: $('count-time'),
  hints: $('count-hints'),
  hintText: $('hint-text'),
  conflicts: $('conflict-list'),
  win: $('win-panel'),
  undo: $('btn-undo'),
  redo: $('btn-redo'),
  hint: $('btn-hint'),
  reset: $('btn-reset'),
  archiveRow: $('archive-row'),
  archiveDate: $('archive-date'),
  practiceRow: $('practice-row'),
  shareText: $('share-text'),
  shareStatus: $('share-status'),
  backdrop: $('backdrop'),
};

const prefs = readJSON(PREFS_KEY, {});

const app = {
  view: VIEWS.includes(prefs.view) ? prefs.view : 'daily',
  mode: MODE_KEYS.includes(prefs.mode) ? prefs.mode : 'standard',
  archiveDate: typeof prefs.archiveDate === 'string' ? prefs.archiveDate : null,
  practiceSeed: typeof prefs.practiceSeed === 'string' ? prefs.practiceSeed : null,
  today: utcDateString(),
  puzzle: null,
  game: null,
  cursor: 0,
  hint: null,
  elapsed: 0,
  runningSince: null,
  started: false,
  stats: loadStats(storage),
  cells: [],
  openDrawer: null,
  lastFocus: null,
};

function newSeed() {
  const bytes = new Uint32Array(2);
  window.crypto.getRandomValues(bytes);
  return bytes[0].toString(36) + bytes[1].toString(36);
}

function savePrefs() {
  writeJSON(PREFS_KEY, { view: app.view, mode: app.mode, archiveDate: app.archiveDate, practiceSeed: app.practiceSeed });
}

function elapsedNow() {
  return app.elapsed + (app.runningSince === null ? 0 : performance.now() - app.runningSince);
}

function pauseTimer() {
  if (app.runningSince !== null) {
    app.elapsed += performance.now() - app.runningSince;
    app.runningSince = null;
  }
}

function ensureRunning() {
  if (app.game.solved) return;
  if (!app.started) {
    app.started = true;
    if (app.view !== 'practice') {
      recordStart(app.stats, app.mode, app.puzzle.id);
      saveStats(storage, app.stats);
    }
  }
  if (app.runningSince === null && document.visibilityState !== 'hidden') app.runningSince = performance.now();
}

function saveProgress() {
  if (!app.puzzle) return;
  const all = readJSON(PROGRESS_KEY, {});
  all[app.puzzle.id] = { ...app.game.toJSON(), elapsed: Math.round(elapsedNow()), started: app.started, updated: Date.now() };
  const ids = Object.keys(all).sort((a, b) => (all[b].updated || 0) - (all[a].updated || 0));
  for (const id of ids.slice(MAX_PROGRESS)) delete all[id];
  writeJSON(PROGRESS_KEY, all);
}

function kindLabel() {
  if (app.view === 'practice') return 'Practice';
  return app.view === 'archive' ? `Archive ${app.puzzle.date}` : `Daily ${app.puzzle.date}`;
}

function loadPuzzle() {
  pauseTimer();
  if (app.puzzle) saveProgress();
  app.today = utcDateString();
  let puzzle;
  if (app.view === 'daily') {
    puzzle = dailyPuzzle(app.mode, app.today);
  } else if (app.view === 'archive') {
    app.archiveDate = clampArchiveDate(app.archiveDate || addDays(app.today, -1), app.today);
    puzzle = dailyPuzzle(app.mode, app.archiveDate);
  } else {
    if (!app.practiceSeed) app.practiceSeed = newSeed();
    puzzle = practicePuzzle(app.mode, app.practiceSeed);
  }
  const saved = readJSON(PROGRESS_KEY, {})[puzzle.id] || null;
  app.puzzle = puzzle;
  app.game = new GameState(puzzle, saved);
  app.elapsed = saved && Number.isFinite(saved.elapsed) ? saved.elapsed : 0;
  app.runningSince = null;
  app.started = Boolean(saved && saved.started);
  app.hint = null;
  app.cursor = Math.max(0, puzzle.givens.findIndex((v) => v === EMPTY));
  savePrefs();
  buildBoard();
  renderSelector();
  render();
}

/* Board construction */

function buildBoard() {
  const p = app.puzzle;
  const n = p.size;
  ui.frame.style.setProperty('--n', String(n));
  ui.frame.dataset.size = String(n);
  ui.board.textContent = '';
  ui.board.setAttribute('aria-rowcount', String(n));
  ui.board.setAttribute('aria-colcount', String(n));
  app.cells = [];
  for (let r = 0; r < n; r++) {
    const row = document.createElement('div');
    row.className = 'board-row';
    row.setAttribute('role', 'row');
    for (let c = 0; c < n; c++) {
      const idx = r * n + c;
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.setAttribute('role', 'gridcell');
      cell.dataset.idx = String(idx);
      cell.dataset.v = '';
      cell.tabIndex = -1;
      row.appendChild(cell);
      app.cells.push(cell);
    }
    ui.board.appendChild(row);
  }

  const pos = (k) => `calc(${k} * (var(--cell) + var(--gap)))`;
  ui.links.textContent = '';
  for (const link of p.links) {
    const ra = Math.floor(link.a / n);
    const ca = link.a % n;
    const horizontal = link.b === link.a + 1;
    const el = document.createElement('div');
    el.className = `link ${link.type}`;
    el.textContent = link.type === 'same' ? '=' : 'x';
    if (horizontal) {
      el.style.left = `calc(${pos(ca + 1)} - var(--gap) / 2)`;
      el.style.top = `calc(${pos(ra)} + var(--cell) / 2)`;
    } else {
      el.style.left = `calc(${pos(ca)} + var(--cell) / 2)`;
      el.style.top = `calc(${pos(ra + 1)} - var(--gap) / 2)`;
    }
    ui.links.appendChild(el);
  }

  ui.zones.textContent = '';
  if (p.zones) {
    for (let zr = 0; zr < 3; zr++) {
      for (let zc = 0; zc < 2; zc++) {
        const el = document.createElement('div');
        el.className = `zone${(zr + zc) % 2 === 0 ? ' shade' : ''}`;
        el.style.left = `calc(${pos(zc * 3)} - var(--gap) / 2)`;
        el.style.top = `calc(${pos(zr * 2)} - var(--gap) / 2)`;
        el.style.width = `calc(${pos(3)})`;
        el.style.height = `calc(${pos(2)})`;
        ui.zones.appendChild(el);
      }
    }
  }
}

/* Rendering */

function stateName(v) {
  return v === EMPTY ? 'empty' : `${ROD_NAME[v]} Rod`;
}

function render() {
  const { puzzle, game } = app;
  const conflicts = findConflicts(puzzle, game.board);
  const bad = conflictCells(conflicts);
  const target = app.hint && Number.isInteger(app.hint.cell) ? app.hint.cell : null;
  const reasons = new Set(app.hint ? app.hint.cells : []);

  app.cells.forEach((cell, idx) => {
    const v = game.board[idx];
    if (cell.dataset.v !== String(v)) {
      cell.innerHTML = v === EMPTY ? '' : GLYPHS[v];
      cell.dataset.v = String(v);
    }
    cell.classList.toggle('fuel', v === FUEL);
    cell.classList.toggle('coolant', v === COOLANT);
    cell.classList.toggle('given', game.isGiven(idx));
    cell.classList.toggle('conflict', bad.has(idx));
    cell.classList.toggle('hint-target', target === idx);
    cell.classList.toggle('hint-reason', reasons.has(idx) && target !== idx);
    cell.tabIndex = idx === app.cursor ? 0 : -1;
    const parts = [capitalize(cellLabel(puzzle, idx)), stateName(v)];
    if (game.isGiven(idx)) parts.push('fixed');
    if (bad.has(idx)) parts.push('in conflict');
    if (target === idx) parts.push('hint target');
    cell.setAttribute('aria-label', parts.join(', '));
    cell.setAttribute('aria-readonly', game.isGiven(idx) ? 'true' : 'false');
  });

  const pct = stability(puzzle, game.board);
  const state = game.solved ? 'stable' : conflicts.length > 0 ? 'critical' : 'normal';
  ui.vessel.dataset.state = state;
  ui.meter.dataset.state = state;
  ui.meter.setAttribute('aria-valuenow', String(pct));
  ui.meter.setAttribute('aria-valuetext', `${pct} percent${conflicts.length ? `, ${conflicts.length} conflict${conflicts.length === 1 ? '' : 's'}` : ''}`);
  ui.meterFill.style.width = `${pct}%`;
  ui.meterValue.textContent = `${pct}%`;

  ui.name.textContent = `${kindLabel()} · ${puzzle.label}`;
  ui.moves.textContent = String(game.moves);
  ui.hints.textContent = String(game.hintsUsed);
  ui.time.textContent = formatClock(elapsedNow());

  ui.undo.disabled = game.solved || game.history.length === 0;
  ui.redo.disabled = game.solved || game.future.length === 0;
  ui.reset.disabled = game.solved;
  ui.hint.disabled = game.solved;

  ui.conflicts.textContent = '';
  for (const c of conflicts.slice(0, 3)) {
    const li = document.createElement('li');
    li.textContent = c.message;
    ui.conflicts.appendChild(li);
  }

  renderHint();
  renderWin();
}

function renderHint() {
  const box = ui.hintText;
  box.textContent = '';
  if (app.game.solved) {
    box.textContent = 'Every rule holds. The core is locked and stable.';
    return;
  }
  if (!app.hint) {
    box.textContent = 'Press Hint or the H key for the next logical step.';
    return;
  }
  const strong = document.createElement('strong');
  strong.textContent = `${RULE_TITLES[app.hint.rule] || 'Hint'}. `;
  box.appendChild(strong);
  box.appendChild(document.createTextNode(app.hint.message));
}

function renderWin() {
  const { game, puzzle } = app;
  ui.win.hidden = !game.solved;
  if (!game.solved) return;
  const ms = elapsedNow();
  $('win-time').textContent = formatClock(ms);
  $('win-moves').textContent = String(game.moves);
  $('win-hints').textContent = String(game.hintsUsed);
  const tile = $('win-streak-tile');
  if (app.view === 'practice') {
    tile.hidden = true;
  } else {
    tile.hidden = false;
    $('win-streak').textContent = String(summary(app.stats, app.mode, app.today).currentStreak);
  }
  ui.shareText.value = buildShareText({
    puzzle,
    kind: app.view,
    timeMs: ms,
    moves: game.moves,
    hintsUsed: game.hintsUsed,
    hintedCells: [...game.hintedCells],
  });
}

function renderSelector() {
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === app.view)));
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === app.mode)));
  ui.archiveRow.hidden = app.view !== 'archive';
  ui.practiceRow.hidden = app.view !== 'practice';
  if (app.view === 'archive') {
    const min = daysBetween(ARCHIVE_START, app.today) < 0 ? app.today : ARCHIVE_START;
    ui.archiveDate.min = min;
    ui.archiveDate.max = app.today;
    ui.archiveDate.value = app.archiveDate;
    $('btn-prev-day').disabled = app.archiveDate <= min;
    $('btn-next-day').disabled = app.archiveDate >= app.today;
  }
}

function renderStats() {
  const s = summary(app.stats, app.mode, app.today);
  $('stats-title').textContent = `${MODES[app.mode].label} stats`;
  const tiles = [
    ['Played', String(s.played)],
    ['Win rate', `${s.winRate}%`],
    ['Current streak', String(s.currentStreak)],
    ['Best streak', String(s.maxStreak)],
    ['Best time', s.bestMs === null ? 'None yet' : formatDuration(s.bestMs)],
    ['Average time', s.averageMs === null ? 'None yet' : formatDuration(s.averageMs)],
  ];
  const dl = $('stat-tiles');
  dl.textContent = '';
  for (const [label, value] of tiles) {
    const wrap = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.className = 'mono';
    dd.textContent = value;
    wrap.append(dt, dd);
    dl.appendChild(wrap);
  }
}

/* Actions */

function afterChange() {
  app.hint = null;
  if (app.game.solved) {
    pauseTimer();
    if (app.view !== 'practice') {
      recordWin(app.stats, app.mode, {
        puzzleId: app.puzzle.id,
        date: app.puzzle.date,
        isTodayDaily: app.puzzle.date === utcDateString(),
        timeMs: app.elapsed,
      });
      saveStats(storage, app.stats);
    }
  }
  saveProgress();
  render();
}

function place(idx, value) {
  if (!app.game || app.game.solved) return;
  if (app.game.set(idx, value)) {
    ensureRunning();
    afterChange();
  }
}

function cycle(idx, backwards = false) {
  const order = [EMPTY, FUEL, COOLANT];
  const cur = order.indexOf(app.game.board[idx]);
  place(idx, order[(cur + (backwards ? 2 : 1)) % 3]);
}

function undo() {
  if (app.game.undo()) afterChange();
}

function redo() {
  if (app.game.redo()) afterChange();
}

function reset() {
  if (app.game.reset()) afterChange();
}

function askHint() {
  if (app.game.solved) return;
  const hint = getHint(app.puzzle, app.game.board);
  app.hint = hint;
  app.game.noteHint(hint.type === 'deduction' || hint.type === 'reveal' ? hint : null);
  ensureRunning();
  const focusInBoard = ui.board.contains(document.activeElement);
  if (Number.isInteger(hint.cell) && hint.cell >= 0) app.cursor = hint.cell;
  saveProgress();
  render();
  if (focusInBoard) focusCursor();
}

function focusCursor() {
  const cell = app.cells[app.cursor];
  if (cell) cell.focus();
}

function moveCursor(dr, dc) {
  const n = app.puzzle.size;
  const r = Math.min(n - 1, Math.max(0, Math.floor(app.cursor / n) + dr));
  const c = Math.min(n - 1, Math.max(0, (app.cursor % n) + dc));
  app.cursor = r * n + c;
  render();
  focusCursor();
}

/* Drawers */

function openDrawer(id) {
  closeDrawer(false);
  const el = $(id);
  if (id === 'drawer-stats') renderStats();
  app.lastFocus = document.activeElement;
  app.openDrawer = el;
  el.hidden = false;
  ui.backdrop.hidden = false;
  el.querySelector('.drawer-close').focus();
}

function closeDrawer(restore = true) {
  if (!app.openDrawer) return;
  app.openDrawer.hidden = true;
  ui.backdrop.hidden = true;
  app.openDrawer = null;
  if (restore && app.lastFocus && typeof app.lastFocus.focus === 'function') app.lastFocus.focus();
}

function trapFocus(e) {
  const focusable = [...app.openDrawer.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
    (el) => !el.disabled && !el.hidden,
  );
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

/* Theme */

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const other = theme === 'dark' ? 'light' : 'dark';
  $('theme-text').textContent = other === 'light' ? 'Light' : 'Dark';
  $('btn-theme').setAttribute('aria-label', `Switch to ${other} theme`);
  $('btn-theme').setAttribute('aria-pressed', String(theme === 'light'));
}

function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  applyTheme(next);
  try {
    if (storage) storage.setItem(THEME_KEY, next);
  } catch {
    /* theme still applies for this visit */
  }
}

/* Share */

async function copyShare() {
  const text = ui.shareText.value;
  let ok = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (!ok) {
    ui.shareText.focus();
    ui.shareText.select();
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
  }
  ui.shareStatus.textContent = ok ? 'Copied to clipboard.' : 'Text selected. Copy it with your keyboard.';
}

/* Events */

function isTyping(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function onKeyDown(e) {
  if (app.openDrawer) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDrawer();
    } else if (e.key === 'Tab') {
      trapFocus(e);
    }
    return;
  }
  if (isTyping(e.target)) return;
  const key = e.key;
  const lower = key.length === 1 ? key.toLowerCase() : key;
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    if (lower === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (lower === 'y') {
      e.preventDefault();
      redo();
    }
    return;
  }
  if (e.altKey) return;
  const active = document.activeElement;
  const inBoard = ui.board.contains(active);
  const idle = !active || active === document.body;
  const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  if (arrows[key]) {
    if (!inBoard && !idle) return;
    e.preventDefault();
    if (!inBoard) {
      render();
      focusCursor();
      return;
    }
    moveCursor(...arrows[key]);
    return;
  }
  if (inBoard) {
    if (key === ' ' || key === 'Enter') {
      e.preventDefault();
      cycle(app.cursor);
      return;
    }
    if (key === '1' || lower === 'f') {
      e.preventDefault();
      place(app.cursor, FUEL);
      return;
    }
    if (key === '2' || lower === 'c') {
      e.preventDefault();
      place(app.cursor, COOLANT);
      return;
    }
    if (key === '0' || key === 'Backspace' || key === 'Delete') {
      e.preventDefault();
      place(app.cursor, EMPTY);
      return;
    }
  }
  if (lower === 'u' || (lower === 'z' && !e.shiftKey)) {
    e.preventDefault();
    undo();
  } else if (lower === 'y' || (lower === 'z' && e.shiftKey)) {
    e.preventDefault();
    redo();
  } else if (lower === 'h') {
    e.preventDefault();
    askHint();
  }
}

function bind() {
  ui.board.addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    app.cursor = Number(cell.dataset.idx);
    cycle(app.cursor);
    cell.focus();
  });
  ui.board.addEventListener('contextmenu', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    e.preventDefault();
    app.cursor = Number(cell.dataset.idx);
    cycle(app.cursor, true);
    cell.focus();
  });
  ui.board.addEventListener('focusin', (e) => {
    const cell = e.target.closest('.cell');
    if (cell && Number(cell.dataset.idx) !== app.cursor) {
      app.cursor = Number(cell.dataset.idx);
      app.cells.forEach((c, i) => (c.tabIndex = i === app.cursor ? 0 : -1));
    }
  });
  document.querySelectorAll('[data-view]').forEach((b) =>
    b.addEventListener('click', () => {
      if (app.view === b.dataset.view) return;
      app.view = b.dataset.view;
      loadPuzzle();
    }),
  );
  document.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      if (app.mode === b.dataset.mode) return;
      app.mode = b.dataset.mode;
      loadPuzzle();
    }),
  );
  ui.archiveDate.addEventListener('change', () => {
    if (!ui.archiveDate.value) return;
    app.archiveDate = clampArchiveDate(ui.archiveDate.value, utcDateString());
    loadPuzzle();
  });
  $('btn-prev-day').addEventListener('click', () => {
    app.archiveDate = clampArchiveDate(addDays(app.archiveDate, -1), utcDateString());
    loadPuzzle();
  });
  $('btn-next-day').addEventListener('click', () => {
    app.archiveDate = clampArchiveDate(addDays(app.archiveDate, 1), utcDateString());
    loadPuzzle();
  });
  $('btn-new-practice').addEventListener('click', () => {
    app.practiceSeed = newSeed();
    loadPuzzle();
  });
  ui.undo.addEventListener('click', undo);
  ui.redo.addEventListener('click', redo);
  ui.hint.addEventListener('click', askHint);
  ui.reset.addEventListener('click', reset);
  $('btn-share').addEventListener('click', copyShare);
  $('btn-theme').addEventListener('click', toggleTheme);
  $('btn-help').addEventListener('click', () => openDrawer('drawer-help'));
  $('btn-stats').addEventListener('click', () => openDrawer('drawer-stats'));
  $('btn-about').addEventListener('click', () => openDrawer('drawer-about'));
  document.querySelectorAll('.drawer-close').forEach((b) => b.addEventListener('click', () => closeDrawer()));
  ui.backdrop.addEventListener('click', () => closeDrawer());
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      pauseTimer();
      saveProgress();
    } else if (utcDateString() !== app.today && app.view === 'daily' && (!app.started || app.game.solved)) {
      loadPuzzle();
    }
  });
  window.addEventListener('pagehide', () => {
    pauseTimer();
    saveProgress();
  });
  setInterval(() => {
    if (app.runningSince !== null) ui.time.textContent = formatClock(elapsedNow());
  }, 250);
}

function fillRuleGlyphs() {
  document.querySelectorAll('[data-glyph]').forEach((el) => {
    el.innerHTML = el.dataset.glyph === 'fuel' ? GLYPHS[FUEL] : GLYPHS[COOLANT];
  });
}

applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
fillRuleGlyphs();
bind();
loadPuzzle();
