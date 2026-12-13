# CoreLock

CoreLock is a daily logic puzzle about keeping a reactor core stable. You fill a grid with Fuel Rods and Coolant Rods so that the core never melts down. A new core appears every day at midnight UTC, the same for every player, and every core has exactly one solution that can be reached by logic alone.

## Run it

CoreLock is plain HTML, CSS and JavaScript modules with no build step and no dependencies.

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000/` in a browser. Any static file server works the same way. Opening `index.html` straight from the file system (a `file://` address) does not work in Chrome, because browsers block JavaScript modules there.

## Rules

1. Every row and every column holds the same number of Fuel and Coolant rods (3 and 3 on a 6x6 core, 2 and 2 on a 4x4 core).
2. Never three identical rods side by side in a row or column. That is thermal runaway.
3. Two cells joined by `=` hold the same kind of rod. Two cells joined by `x` hold opposite rods.
4. Reactor Hard adds six shaded thermal zones of 2 by 3 cells, and each zone must also hold 3 Fuel and 3 Coolant.

Rods with a ring are fixed and cannot be changed.

## Features

- **Daily, Archive and Practice.** The daily core is seeded by the UTC date (`YYYY-MM-DD`) and the core type. The archive replays any earlier day from 2026-12-01 onward. Practice makes a fresh random core on demand.
- **Three core types.** Standard 6x6, Compact 4x4 and Reactor Hard 6x6 (thermal zones plus a core that needs line analysis).
- **Smart Deduction Hint Engine.** The Hint button explains the next logical step in plain language and highlights the cells it is based on. It checks, in order, for rule conflicts, for a rod that breaks no rule yet but does not fit the only solution, and then for the simplest deduction: no three in a row (pairs and gaps), `=` and `x` links, row and column balance, thermal zone balance, and line analysis.
- **Thermal stability meter** from 0 to 100 percent. Filled cells that break no rule raise it, cells in conflict lower it, and it reaches 100 only when the core is solved.
- Move counter, timer, unlimited undo and redo, one step reset (also undoable), conflict highlighting with stripes and an exclamation mark (so it never relies on colour alone).
- **Stats** per core type in local storage: games played, win rate, current and best daily streak, best and average solve time. Archive solves count as wins but only today's daily core extends a streak.
- **Spoiler free share grid.** A Wordle style emoji grid that shows which cells were fixed, placed by you, or placed after a hint, never which rod a cell holds.
- **Dark and light themes.** Every text and glyph colour pair in both themes reaches at least 7:1 contrast (WCAG AAA), checked by an automated test that reads the shipped stylesheet.
- **Full keyboard play.** Arrows move, `1` or `F` places Fuel, `2` or `C` places Coolant, Space or Enter cycles, `0` or Backspace clears, `U` or `Z` undoes, `Y` or Shift Z redoes, `H` asks for a hint, Escape closes a panel.
- **Self contained.** No CDN, no web fonts, no remote images, no analytics and no network requests after the page loads. Icons are inline SVG.

## How puzzles are made

1. A seeded random number generator (a string hash feeding mulberry32) is created from `corelock|<mode>|<date>|<attempt>`. The generator never calls `Math.random`, so a given date always produces the same core on every device.
2. A random full solution is built by backtracking under all rules for that core type.
3. A set of adjacent cell pairs is chosen and labelled `=` or `x` from the solution.
4. Rods are removed one at a time in a seeded order. A removal is kept only if the deduction rules (the same ones the hint engine explains) can still finish the core from the remaining clues. Standard and Compact use only the basic rules. Reactor Hard also allows line analysis and must need it at least once.
5. An exact backtracking solver, written separately from the deduction rules, confirms the core has exactly one solution (`countSolutions === 1`). If any check fails, the next attempt number is tried.

## Tests

```sh
node --test
```

The suite uses only Node's built in test runner and was run on Node 26. On the final run it reported 235 tests, 235 passing, 0 failing, 0 skipped. It covers:

- uniqueness (`countSolutions === 1`) and logic only solvability for 35 daily seeds in each of the three core types (105 puzzles)
- the exact solver against an independent row by row reference count on empty 4x4, 6x6 and zoned 6x6 cores
- determinism, including golden SHA-256 fingerprints of the 2026-12-13 cores
- each rule validator and each deduction rule on hand built boards
- hint accuracy: solving 36 daily cores by following only hints, and hints on random partial boards, always matching the unique solution
- undo, redo, reset, saved progress, stats and streak logic, and storage that throws
- share grid formatting and a spoiler check
- 7:1 contrast for every text colour pair in both themes, including rod glyphs over the striped conflict cells
- static checks: no external URLs in runtime files, no network APIs, no `Math.random` in the generator, no long dashes in the UI or docs, and the AI disclosure present in the app, this README and the Devpost pack

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | Page structure, panels and the AI disclosure |
| `styles.css` | Layout and the two colour themes |
| `src/rng.js` | Seeded random numbers |
| `src/dates.js` | UTC date helpers and archive range |
| `src/rules.js` | Rule checks, conflicts and the stability meter |
| `src/solver.js` | Exact backtracking solver and solution builder |
| `src/deduce.js` | Human style deduction rules |
| `src/generator.js` | Deterministic daily and practice generator |
| `src/hints.js` | Smart Deduction Hint Engine |
| `src/game.js` | Game state with undo and redo |
| `src/share.js` | Share grid text |
| `src/stats.js` | Streaks, win rate and solve times |
| `src/app.js` | Browser wiring |
| `test/` | `node --test` suites |

## Known limits

- Stats and progress live in one browser's local storage. Clearing site data resets them, and they do not sync between devices.
- The daily core changes at midnight UTC, which is during the evening or afternoon in the Americas.
- No measured performance or user testing numbers are claimed here.

## AI assistance disclosure

CoreLock was built with AI assistance. Claude, an AI model made by Anthropic, wrote the code, the automated tests and the documentation from a written project brief. The puzzles and hints come from ordinary deterministic code running in the browser, and no AI model runs while anyone plays.

## License

MIT, see `LICENSE`.
