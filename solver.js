/* KenKen: the rules and the solver. Works as a plain <script> (window.KenKenSolver) and in Node.

   An n × n board: every row and every column holds 1 to n once each. The board is
   split into cages, groups of squares joined side to side. A cage's digits must
   make its target with its operation: added (+), multiplied (×), or, for a cage of
   two, the bigger less the smaller (−) or the bigger divided by the smaller (÷).
   A cage of one square just holds its target. A cage with a target but no
   operation may use whichever works; a cage with no target has no rule of its own.

   cage:   n * n cage numbers, row by row; squares with the same number share a cage.
   target: n * n numbers; target[k] is the target of cage k (0 for none).
   op:     n * n strings; op[k] is "+", "-", "*", "/" or "" for cage k. */
(function (root) {
  "use strict";

  const SIZES = [3, 4, 5, 6, 7, 8, 9];
  const OPS = ["+", "-", "*", "/"];

  const bitCount = (m) => { let k = 0; while (m) { m &= m - 1; k++; } return k; };
  const low = (m) => 31 - Math.clz32(m & -m);

  /** The cages as lists of squares, by cage number. Numbers with no squares are left out. */
  function cagesOf(n, cage) {
    const out = new Map();
    for (let i = 0; i < n * n; i++) {
      if (!out.has(cage[i])) out.set(cage[i], []);
      out.get(cage[i]).push(i);
    }
    return out;
  }

  /** Are these squares joined side to side? */
  function joined(n, cells) {
    const set = new Set(cells), seen = new Set([cells[0]]), todo = [cells[0]];
    while (todo.length) {
      const i = todo.pop(), r = Math.floor(i / n), c = i % n;
      for (const [rr, cc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
        const j = rr * n + cc;
        if (rr >= 0 && cc >= 0 && rr < n && cc < n && set.has(j) && !seen.has(j)) { seen.add(j); todo.push(j); }
      }
    }
    return seen.size === cells.length;
  }

  /** Do these digits make the target with this operation ("" for any that works)? */
  function makes(digits, target, op) {
    if (!target) return true;
    if (digits.length === 1) return digits[0] === target;
    const ops = op ? [op] : OPS;
    return ops.some((o) => {
      if (o === "+") return digits.reduce((a, b) => a + b, 0) === target;
      if (o === "*") return digits.reduce((a, b) => a * b, 1) === target;
      if (digits.length !== 2) return false;
      const [a, b] = digits[0] > digits[1] ? digits : [digits[1], digits[0]];
      return o === "-" ? a - b === target : a === b * target;
    });
  }

  /** Does a filled board keep every rule? */
  function check(n, cage, target, op, grid) {
    if (!grid || grid.length !== n * n || grid.some((v) => !(v >= 1 && v <= n))) return false;
    for (let k = 0; k < n; k++) {
      const row = new Set(), col = new Set();
      for (let j = 0; j < n; j++) { row.add(grid[k * n + j]); col.add(grid[j * n + k]); }
      if (row.size !== n || col.size !== n) return false;
    }
    for (const [k, cells] of cagesOf(n, cage)) {
      if (!makes(cells.map((i) => grid[i]), target[k] || 0, op[k] || "")) return false;
    }
    return true;
  }

  /** Could some digits from 1 to n fill a cage of `len` squares and make this target? (Going by its size, not its shape.) */
  function reachable(n, len, target, op) {
    if (len === 1) return target <= n;
    if (len === 2) {
      // Two squares side by side are never the same digit.
      for (let a = 1; a < n; a++) for (let b = a + 1; b <= n; b++) if (makes([a, b], target, op)) return true;
      return false;
    }
    const sum = target >= len && target <= len * n;
    // Can `left` more digits, none bigger than `most`, multiply to t? (Any to spare are 1s.)
    const product = (t, left, most) => {
      if (t === 1) return true;
      if (!left) return false;
      for (let d = most; d > 1; d--) if (t % d === 0 && product(t / d, left - 1, d)) return true;
      return false;
    };
    return ((!op || op === "+") && sum) || ((!op || op === "*") && product(target, len, n));
  }

  /** Cages whose clue can't work on sight: split cages, or a target no cage of that size can make with its operation. */
  function clashes(n, cage, target, op) {
    const bad = [];
    for (const [k, cells] of cagesOf(n, cage)) {
      if (!joined(n, cells) || (target[k] && !reachable(n, cells.length, target[k], op[k] || ""))) bad.push(k);
    }
    return bad;
  }

  /**
   * The digits each square of a cage can take in some full filling of the
   * cage, or null if there's none. Fills square by square, cutting off a
   * sum that can't be reached or a product the next digit doesn't divide.
   */
  function cageSupports(n, c, d) {
    const rowOf = (i) => Math.floor(i / n), colOf = (i) => i % n;
    const cells = c.cells, len = cells.length;
    if (!c.target) return cells.map((i) => d[i]);
    const ops = len === 1 ? ["="] : c.op ? [c.op] : OPS.filter((o) => len === 2 || o === "+" || o === "*");
    const got = new Int32Array(len);
    const pick = new Int32Array(len);
    for (const o of ops) {
      (function go(j, acc) {
        if (j === len) {
          const ds = Array.from(pick);
          if (makes(ds, c.target, o === "=" ? "" : o)) for (let k = 0; k < len; k++) got[k] |= 1 << ds[k];
          return;
        }
        for (let m = d[cells[j]]; m; m &= m - 1) {
          const v = low(m);
          // No digit twice in a row or column, within the cage.
          let clash = false;
          for (let k = 0; k < j; k++) {
            if (pick[k] === v && (rowOf(cells[k]) === rowOf(cells[j]) || colOf(cells[k]) === colOf(cells[j]))) { clash = true; break; }
          }
          if (clash) continue;
          let next = acc;
          if (o === "+") { next = acc + v; if (next + (len - j - 1) > c.target || next + (len - j - 1) * n < c.target) continue; }
          else if (o === "*") { next = acc * v; if (c.target % next) continue; }
          pick[j] = v;
          go(j + 1, next);
        }
      })(0, o === "*" ? 1 : 0);
    }
    return got.some((m) => !m) ? null : Array.from(got);
  }

  /**
   * Up to `limit` answers, as a list with a `gaveUp` flag (true if it stopped
   * after `maxMs` without finishing). Each square keeps the digits it could
   * still be. Each cage keeps only the digits a square can take in some way of
   * filling the whole cage that makes its target (no digit twice in a row or
   * column of the cage); rows and columns lose settled digits, and a digit with
   * one place left in a row or column goes there. Then the search guesses in
   * the square with the fewest digits left.
   */
  function solveAll(n, cage, target, op, limit = 2, maxMs = Infinity) {
    const N = n * n, full = ((1 << n) - 1) << 1;
    const answers = Object.assign([], { gaveUp: false });
    const cages = [...cagesOf(n, cage)].map(([k, cells]) => ({ cells, target: target[k] || 0, op: op[k] || "" }));
    if (cages.some((c) => !joined(n, c.cells))) return answers;
    const units = [];
    for (let k = 0; k < n; k++) {
      units.push(Array.from({ length: n }, (_, j) => k * n + j));
      units.push(Array.from({ length: n }, (_, j) => j * n + k));
    }
    const cageOf = new Int32Array(N);
    cages.forEach((c, x) => c.cells.forEach((i) => (cageOf[i] = x)));
    const supports = (d, x) => cageSupports(n, cages[x], d);

    function settle(d, todo) {
      for (;;) {
        const before = d.slice();
        // Rows and columns.
        for (let again = true; again;) {
          again = false;
          for (const unit of units) {
            let seen = 0, any = 0;
            for (const i of unit) {
              any |= d[i];
              if (bitCount(d[i]) === 1) { if (seen & d[i]) return false; seen |= d[i]; }
            }
            if (any !== full) return false;
            for (const i of unit) {
              if (bitCount(d[i]) === 1) continue;
              const m = d[i] & ~seen;
              if (!m) return false;
              if (m !== d[i]) { d[i] = m; again = true; }
            }
            for (let v = 1; v <= n; v++) {
              const bit = 1 << v;
              let at = -1, count = 0;
              for (const i of unit) if (d[i] & bit) { at = i; if (++count > 1) break; }
              if (count === 1 && d[at] !== bit) { d[at] = bit; again = true; }
            }
          }
        }
        for (let i = 0; i < N; i++) if (d[i] !== before[i]) todo.add(cageOf[i]);
        if (!todo.size) return true;
        // Cages that have changed.
        const now = [...todo];
        todo.clear();
        let changed = false;
        for (const x of now) {
          const s = supports(d, x);
          if (!s) return false;
          cages[x].cells.forEach((i, k) => {
            const m = d[i] & s[k];
            if (m !== d[i]) { d[i] = m; changed = true; }
          });
          if (cages[x].cells.some((i) => !d[i])) return false;
        }
        if (!changed) return true;
      }
    }

    const until = Date.now() + maxMs;
    let nodes = 0;
    (function go(d, todo) {
      if (answers.gaveUp || answers.length >= limit) return;
      if ((++nodes & 63) === 0 && Date.now() > until) { answers.gaveUp = true; return; }
      if (!settle(d, todo)) return;
      let pick = -1, best = 99;
      for (let i = 0; i < N; i++) {
        const k = bitCount(d[i]);
        if (k > 1 && k < best) { best = k; pick = i; if (k === 2) break; }
      }
      if (pick < 0) {
        const grid = Array.from(d, low);
        if (check(n, cage, target, op, grid)) answers.push(grid);
        return;
      }
      for (let m = d[pick]; m && answers.length < limit && !answers.gaveUp; m &= m - 1) {
        const next = d.slice();
        next[pick] = m & -m;
        go(next, new Set([cageOf[pick]]));
      }
    })(new Int32Array(N).fill(full), new Set(cages.keys()));
    return answers;
  }

  function solve(n, cage, target, op) {
    return solveAll(n, cage, target, op, 1)[0] || null;
  }

  /**
   * A blank square that's settled, given the numbers each could still be (`d`):
   * one with a single number left, or the only place for a number in its row or
   * column. `known` has the numbers on the board, 0 where there's none yet.
   */
  function single(n, d, known) {
    for (let i = 0; i < n * n; i++) if (!known[i] && bitCount(d[i]) === 1) return { i, v: low(d[i]), why: "Nothing else fits there." };
    for (let k = 0; k < 2 * n; k++) {
      const line = Array.from({ length: n }, (_, j) => (k < n ? k * n + j : j * n + k - n));
      for (let v = 1; v <= n; v++) {
        if (line.some((i) => known[i] === v)) continue;
        const places = line.filter((i) => !known[i] && d[i] & (1 << v));
        if (places.length === 1) return { i: places[0], v, why: `It's the only place for ${v} in ${k < n ? `row ${k + 1}` : `column ${k - n + 1}`}.` };
      }
    }
    return null;
  }

  /** Take the numbers on the board away from the other squares in their rows and columns. True if anything changed. */
  function strike(n, d, known) {
    let changed = false;
    for (let i = 0; i < n * n; i++) {
      if (known[i]) continue;
      const r = Math.floor(i / n), c = i % n;
      let m = d[i];
      for (let j = 0; j < n; j++) m &= ~((known[r * n + j] ? 1 << known[r * n + j] : 0) | (known[j * n + c] ? 1 << known[j * n + c] : 0));
      if (m !== d[i]) { d[i] = m; changed = true; }
    }
    return changed;
  }

  /** The blank square with the fewest numbers left, for when none is settled by the plain rules. */
  function fewest(d, known, answer) {
    let best = -1;
    for (let i = 0; i < d.length; i++) if (!known[i] && (best < 0 || bitCount(d[i]) < bitCount(d[best]))) best = i;
    return best < 0 ? null : { i: best, v: answer[best], why: "" };
  }

  /**
   * The next number to show someone solving a step at a time: { i, v, why }, or
   * null if the board is full. `known` has the numbers on the board (0 for
   * blank) and `answer` the filled grid. It picks a square the plain rules
   * settle from there, the soonest found first, and `why` says how. If there's
   * none, it's the square with the fewest numbers left, and `why` is empty.
   */
  function next(n, cage, target, op, known, answer) {
    const full = ((1 << n) - 1) << 1;
    const d = Array.from(known, (v) => (v ? 1 << v : full));
    const cages = [...cagesOf(n, cage)].map(([k, cells]) => ({ cells, target: target[k] || 0, op: op[k] || "" }));
    for (let changed = true; changed;) {
      changed = strike(n, d, known);
      const found = single(n, d, known);
      if (found) return found;
      for (const c of cages) {
        const got = cageSupports(n, c, d);
        if (got) c.cells.forEach((i, k) => { if (d[i] & ~got[k]) { d[i] &= got[k]; changed = true; } });
      }
      const after = single(n, d, known);
      if (after) return after;
    }
    return fewest(d, known, answer);
  }

  /**
   * Read a puzzle written as "cages|clues": a letter for each square naming its
   * cage (row by row), then each cage's clue in order of the letters, separated by
   * spaces: a target and an operation ("12+", "2-", "6x", "3/"), a target alone,
   * or "." for none.
   */
  const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  function parse(text) {
    const [c, clues] = text.split("|");
    const n = Math.round(Math.sqrt(c.length));
    const cage = [...c].map((ch) => LETTERS.indexOf(ch));
    const target = new Array(n * n).fill(0), op = new Array(n * n).fill("");
    (clues || "").trim().split(/\s+/).forEach((clue, k) => {
      const m = /^(\d+)([-+x/]?)$/.exec(clue);
      if (!m) return;
      target[k] = +m[1];
      op[k] = m[2] === "x" ? "*" : m[2];
    });
    return { size: n, cage, target, op };
  }

  /** The other way. Cages are renumbered in the order they first appear. */
  function write(p) {
    const order = new Map();
    for (const k of p.cage) if (!order.has(k)) order.set(k, order.size);
    const cages = p.cage.map((k) => LETTERS[order.get(k)]).join("");
    const clues = [...order.keys()].map((k) => (p.target[k] ? p.target[k] + (p.op[k] === "*" ? "x" : p.op[k] || "") : ".")).join(" ");
    return `${cages}|${clues}`;
  }

  const api = { SIZES, OPS, cagesOf, joined, makes, check, clashes, solveAll, solve, next, parse, write };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KenKenSolver = api;
})(typeof window !== "undefined" ? window : this);
