# KenKen Solver

KenKen (also called Calcudoku) is a Latin square with arithmetic: every row and column of an n × n board holds 1 to n once each, and the board is split into cages whose digits must make the cage's target with its operation.

1. Go here: https://bracketdash.github.io/kenken/
2. Pick the board size, from 3 × 3 to 9 × 9.
3. With *Draw cages* picked, tap a square to start a cage, then the squares next to it to add them; tap one of its squares again to take it out. *New cage* makes the next tap start a fresh cage, even right beside the last one. A cage split in two by taking a square out becomes two cages.
4. Switch to *Enter clues*, tap a cage, and fill in its target and operation (+, −, ×, ÷). − and ÷ are only for cages of two, and a cage of one square only needs its number. Pick *Any* if your puzzle doesn't show the operation. A target no cage of that size could make turns red.
5. Tap Solve. If no answer fits, the bar turns red. If some cages have no clue, or the puzzle has more than one answer, it shows one answer and says so.
6. Or tap *Show one number* for just the next one: a number that can be worked out from what's on the board, and how.
7. Or fill in a random puzzle, one with exactly one answer.
8. **Auto** keeps showing numbers until it's solved. With no puzzle in, it starts on a random one. Turn on *Auto goes on to another puzzle* to keep it going, and use the arrow at the top right to speed it up.

Undo goes back a step, whether that was Solve, one more number shown or a change to the puzzle, Clear starts the size over, and the puzzle is saved in your browser.

## How it works

Each square keeps the digits it could still be. For each cage, the solver goes through the ways of filling it (square by square, cutting off a sum that can't be reached or a product the next digit doesn't divide, and never putting a digit twice in one row or column of the cage), and each square keeps only the digits that turn up in a way that makes the target. Rows and columns lose digits already settled in them, and a digit with only one place left in a row or column goes there. When nothing more changes, the search guesses in the square with the fewest digits left, and narrows again. Looking for a second answer is how it knows there's more than one.

Real puzzles take milliseconds. A cage of many squares with a hidden operation can have more ways to fill than a search could finish, so the solver stops after four seconds and says so rather than freeze the page.

The random puzzles (12 of each size, in `puzzles.js`) were made by filling a board at random, drawing random cages of one to four squares, and giving each cage a clue from its digits; any that had more than one answer were thrown away.

Showing one step at a time uses plainer rules than the solver, the kind you'd use by hand, and picks the first step they settle. When they settle nothing, it takes the likeliest place to look from the full answer and says that one is harder to see.

## Built with

[Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the Auto button, the status bar, the help window and the light / dark / system switch. Its utils plugin saves the board with its Undo steps, finds the squares beside each one (to grow and split cages), moves between squares with the arrow keys and picks a random puzzle different from the last. All of it loads from jsDelivr, and the switch for how fast Auto goes comes from [Hatchlings](https://github.com/bracketdash/hatchlings), so the folder is just the page, `app.js` (the page's code), `solver.js` (the rules and the solver), `puzzles.js` (the random puzzles) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/solver.test.js` checks the operations, the clues flagged on sight, the solver against a plain search through every 3 × 3 and 4 × 4 Latin square (every answer and only those, on 450 puzzles, some with hidden operations, missing clues or wrong ones), that each puzzle in `puzzles.js` has exactly one answer, and that the time limit holds. It also shows every puzzle a step at a time to the end, and checks that a step which gives a reason holds in every answer that fits what's shown, on puzzles with several answers. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
