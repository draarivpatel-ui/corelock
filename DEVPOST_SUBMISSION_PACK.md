# CoreLock Devpost Submission Pack

## Project name

CoreLock

## Elevator pitch

A daily reactor logic puzzle. Balance Fuel and Coolant rods, follow the link clues and keep the core from melting down, with a hint engine that explains every step.

## Inspiration

The theme asked for a fun, replayable daily puzzle or challenge game, and the word meltdown pointed straight at a reactor core. Binary grid puzzles already have the right feel, a small board with strict rules where one good deduction unlocks the next. CoreLock turns that into a reactor story where every rule is a safety rule. Too many hot rods in a row is thermal runaway, and an unbalanced row overheats.

## What it does

CoreLock gives every player the same new reactor core each day at midnight UTC. Players fill each empty cell with a Fuel Rod or a Coolant Rod so that

1. every row and column holds equal numbers of each rod,
2. no three identical rods sit side by side,
3. cells joined by an equals link match and cells joined by an x link are opposite, and
4. in Reactor Hard, each of six shaded thermal zones is balanced too.

There are three core types (Standard 6x6, Compact 4x4 and Reactor Hard 6x6), an archive of earlier days and a practice mode with fresh cores on demand.

The Smart Deduction Hint Engine reads the current board and explains the next logical step in plain language. It first flags any rule conflict, then any rod that breaks no rule yet but cannot be part of the only solution, and otherwise names the simplest deduction available, such as completing a balanced row, avoiding three in a row, or applying a link.

A live thermal stability meter, a move counter, a timer, unlimited undo and redo and clear conflict highlighting make each run easy to read. Streaks, win rate and solve times are kept in the browser, and a spoiler free emoji share grid shows how a core was solved without giving away a single rod.

## How it was built

CoreLock is plain HTML, CSS and JavaScript modules with zero dependencies, zero build steps and zero network requests after the page loads. Icons are inline SVG and fonts are the system fonts.

The daily generator is deterministic. A string hash of the UTC date and the core type seeds a small random number generator, which builds a random full solution, picks link clues, and then removes rods one by one. A removal is kept only if the same deduction rules the hint engine explains can still finish the core, so no daily core ever needs a guess. A separate exact backtracking solver then confirms that each core has exactly one solution. Reactor Hard cores must also need line analysis, which means checking every legal way to finish one row or column.

The automated suite runs on Node's built in test runner with 235 tests, all passing with none skipped on the final run. It checks uniqueness and logic only solvability for 35 daily seeds in each core type, compares the exact solver with an independent reference count, follows hints alone to solve 36 daily cores, tests every rule and every deduction on hand built boards, and confirms 7 to 1 contrast for every text colour pair in both the dark and light themes. Static checks also confirm there are no external URLs in the shipped files.

## Challenges

The hardest part was making sure a daily core is never ambiguous and never needs a guess. A puzzle with one solution can still demand trial and error, so uniqueness alone was not enough. The fix was to use the hint engine's own rules as the generator's acceptance test and keep the exact solver as an independent second check.

Hints were the second challenge. A hint built from a board that already holds a wrong rod could lead a player further into a meltdown, so the engine checks for wrong rods before it suggests anything.

## Accomplishments

1. Every daily core is proven unique by an exact solver and solvable by explained logic alone.
2. A hint engine that teaches the rules instead of just revealing answers.
3. Full keyboard play, conflict marks that do not rely on colour, and AAA contrast in both themes.
4. A fully offline game in a handful of small files.

## What was learned

Writing the deduction rules as small pure functions made them easy to test one by one, and reusing them for both hints and generation kept the two in step. Deterministic seeding also needs care, since any stray call to a non seeded random source would give different players different puzzles.

## What is next

1. More rule variants for harder weekly cores.
2. A short animated tutorial for first time players.
3. Export and import of stats so a streak can move between devices.

## Built with

HTML, CSS, JavaScript (ES modules), inline SVG, Node test runner, Python http.server for local serving

## Try it out

Run `python3 -m http.server 8000` in the project folder, then open localhost port 8000 in a browser. Opening index.html directly from the file system does not work in Chrome because browsers block JavaScript modules there. Run `node --test` in the same folder to run the automated suite.

Add the public repository link and a demo video link here before submitting.

## AI assistance disclosure

CoreLock was built with AI assistance. Claude, an AI model made by Anthropic, wrote the code, the automated tests and the documentation from a written project brief. The puzzles and hints come from ordinary deterministic code running in the browser, and no AI model runs while anyone plays.
