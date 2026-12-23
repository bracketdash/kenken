// KenKen Solver checks. Run with: npm test, or node tests/solver.test.js
// The solver is checked against a plain search written here from scratch: list
// every Latin square of the size, and keep the ones every cage agrees with.
const { check, eq, section, done } = require("./check.js").suite();
const S = require("../solver.js");
const P = require("../puzzles.js");
const Random = require("playset/utils").random;

/** Every n × n grid with 1 to n once in each row and column (n up to 5). */
function latinSquares(n) {
  const out = [], g = new Array(n * n).fill(0);
  (function fill(i) {
    if (i === n * n) { out.push(g.slice()); return; }
    const r = Math.floor(i / n), c = i % n;
    for (let v = 1; v <= n; v++) {
      let ok = true;
      for (let j = 0; j < c && ok; j++) if (g[r * n + j] === v) ok = false;
      for (let j = 0; j < r && ok; j++) if (g[j * n + c] === v) ok = false;
      if (!ok) continue;
      g[i] = v;
      fill(i + 1);
    }
    g[i] = 0;
  })(0);
  return out;
}

/** Does grid g meet cage k's clue? Written plainly. */
function meets(digits, target, op) {
  if (!target) return true;
  if (digits.length === 1) return digits[0] === target;
  const sum = digits.reduce((a, b) => a + b, 0), product = digits.reduce((a, b) => a * b, 1);
  const two = digits.length === 2, hi = Math.max(...digits), lo = Math.min(...digits);
  const ways = { "+": sum === target, "*": product === target, "-": two && hi - lo === target, "/": two && hi === lo * target };
  return op ? ways[op] : Object.values(ways).some(Boolean);
}

function plainAll(n, p, all) {
  const cages = {};
  p.cage.forEach((k, i) => (cages[k] = cages[k] || []).push(i));
  return all.filter((g) => Object.entries(cages).every(([k, cells]) => meets(cells.map((i) => g[i]), p.target[k], p.op[k])));
}

/** Random cages of 1 to 4 squares, joined side to side. */
function randomCages(n, rng) {
  const cage = new Array(n * n).fill(-1);
  let k = 0;
  for (const start of Random.shuffle([...Array(n * n).keys()], rng)) {
    if (cage[start] >= 0) continue;
    const size = 1 + Math.floor(rng() * 4), cells = [start];
    cage[start] = k;
    while (cells.length < size) {
      const edge = [];
      for (const i of cells) for (const j of [i - n, i + n, i % n ? i - 1 : -1, (i + 1) % n ? i + 1 : -1]) {
        if (j >= 0 && j < n * n && cage[j] < 0) edge.push(j);
      }
      if (!edge.length) break;
      const j = edge[Math.floor(rng() * edge.length)];
      cage[j] = k;
      cells.push(j);
    }
    k++;
  }
  return cage;
}

section("The rules", () => {
  check("3 + 1 makes 4+", S.makes([3, 1], 4, "+"));
  check("3 − 1 makes 2−, either way round", S.makes([3, 1], 2, "-") && S.makes([1, 3], 2, "-"));
  check("6 ÷ 2 makes 3÷", S.makes([2, 6], 3, "/"));
  check("2 × 3 × 4 makes 24×", S.makes([2, 3, 4], 24, "*"));
  check("− takes only two squares", !S.makes([5, 1, 1], 3, "-"));
  check("with no operation, any that works", S.makes([4, 2], 2, "") && S.makes([4, 2], 8, "") && !S.makes([4, 2], 5, ""));
  check("a cage of one holds its target", S.makes([3], 3, "") && !S.makes([3], 4, "+"));
  check("no target, no rule", S.makes([9, 9, 9], 0, ""));
  const p = S.parse("aabc|3+ 2 1");
  eq("reading a 2 × 2 puzzle", [p.size, p.cage, p.target.slice(0, 3), p.op.slice(0, 3)], [2, [0, 0, 1, 2], [3, 2, 1], ["+", "", ""]]);
  const q = "aabbcdeefghhiijj|3/ 4x 1 2 7+ 3 2- 4+ 1- 3x";
  eq("puzzle text goes back and forth unchanged", S.write(S.parse(q)), q);
  const r = S.parse(q);
  check("cages are joined side to side", S.joined(4, [0, 1]) && !S.joined(4, [0, 2]));
  check("a split cage is flagged", S.clashes(4, [0, 1, 0, 2, ...new Array(12).fill(3)], new Array(16).fill(0), new Array(16).fill("")).includes(0));
  eq("a clean puzzle has none", S.clashes(4, r.cage, r.target, r.op), []);
  eq("targets out of reach are flagged", S.clashes(4, [0, 0, 1, 1, 2, 2, 2, 3, ...new Array(8).fill(4)], [9, 9, 20, 0, 99], ["+", "-", "/", "", "*"]).sort(), [0, 1, 2, 4]);
  // One cage of 2 or 3 squares on a 6 × 6, the rest on their own.
  const flagged = (len, target, op) =>
    S.clashes(6, Array.from({ length: 36 }, (_, i) => (i < len ? 0 : i)), [target], [op]).includes(0);
  check("a product no digits make is flagged", flagged(2, 11, "*") && flagged(3, 7, "*") && !flagged(2, 30, "*") && !flagged(3, 90, "*"));
  check("two squares side by side can't be equal: 1÷, 2+ and 9×", flagged(2, 1, "/") && flagged(2, 2, "+") && flagged(2, 9, "*"));
  check("with no operation, a target none can make is flagged", flagged(2, 999999, "") && flagged(3, 19, "") && !flagged(3, 18, "") && !flagged(3, 20, ""));
});

section("Against a plain search", () => {
  for (const [n, trials] of [[3, 150], [4, 300]]) {
    const all = latinSquares(n);
    const rng = Random.seeded(n * 7);
    let same = true, none = 0, one = 0, many = 0;
    for (let t = 0; t < trials && same; t++) {
      const answer = all[Math.floor(rng() * all.length)];
      const cage = randomCages(n, rng);
      const target = new Array(n * n).fill(0), op = new Array(n * n).fill("");
      for (const [k, cells] of S.cagesOf(n, cage)) {
        if (rng() < 0.1) continue; // now and then no clue
        const ds = cells.map((i) => answer[i]);
        const choices = ds.length === 2 ? ["+", "*", "-", "/"] : ["+", "*"];
        const o = choices[Math.floor(rng() * choices.length)];
        const hi = Math.max(...ds), lo = Math.min(...ds);
        let v = o === "+" ? ds.reduce((a, b) => a + b, 0) : o === "*" ? ds.reduce((a, b) => a * b, 1) : o === "-" ? hi - lo : hi / lo;
        if (!Number.isInteger(v) || v < 1) { v = ds.reduce((a, b) => a + b, 0); op[k] = "+"; } else op[k] = ds.length === 1 ? "" : o;
        if (rng() < 0.15) op[k] = ""; // now and then the operation is hidden
        if (rng() < 0.05) v += 1; // and now and then a clue that's wrong
        target[k] = v;
      }
      const p = { cage, target, op };
      const plain = plainAll(n, p, all).map((g) => g.join()).sort();
      const mine = S.solveAll(n, cage, target, op, 1e9).map((g) => g.join()).sort();
      if (plain.join("|") !== mine.join("|")) {
        same = false;
        check(`${n} × ${n}: ${S.write({ size: n, ...p })}`, false, `${plain.length} answers, solver found ${mine.length}`);
      }
      if (!plain.length) none++; else if (plain.length === 1) one++; else many++;
    }
    check(`${n} × ${n}: every answer, and only those, on ${trials} puzzles`, same);
    check(`${n} × ${n}: some with no answer, one, and many (${none}, ${one}, ${many})`, none > 3 && one > 10 && many > 3);
  }
});

section("The puzzles", () => {
  for (const n of S.SIZES) {
    const list = P[n] || [];
    let ok = true;
    for (const text of list) {
      const p = S.parse(text);
      const answers = S.solveAll(n, p.cage, p.target, p.op, 2);
      const cages = [...S.cagesOf(n, p.cage).values()];
      if (p.size !== n || answers.length !== 1 || !S.check(n, p.cage, p.target, p.op, answers[0]) ||
          cages.some((c) => !S.joined(n, c)) || S.clashes(n, p.cage, p.target, p.op).length) {
        ok = false;
        check(`${n} × ${n}: ${text}`, false, `${answers.length} answers`);
      }
    }
    check(`${n} × ${n}: ${list.length} puzzles, each with exactly one answer`, ok && list.length >= 10);
    check(`${n} × ${n}: all different`, new Set(list).size === list.length);
  }
});

section("Hard cases", () => {
  // A 9 × 9 with every cage a single row of three and only + clues of 15: many answers, found quickly.
  const n = 9, cage = Array.from({ length: 81 }, (_, i) => Math.floor(i / 3));
  const target = new Array(81).fill(0).map((_, k) => (k < 27 ? 15 : 0)), op = new Array(81).fill("+");
  const t0 = Date.now();
  const got = S.solveAll(n, cage, target, op, 2, 4000);
  check("a loose 9 × 9 finds two answers fast", got.length === 2 && !got.gaveUp && Date.now() - t0 < 2000, `${Date.now() - t0} ms`);
  // One huge cage with a hidden operation: the time limit stops it.
  const big = new Array(81).fill(1);
  for (let i = 0; i < 9; i++) big[i] = 0;
  const slow = S.solveAll(n, big, [45, 4 * 9 * 45 + 1], ["", ""], 2, 300);
  check("the time limit is kept", slow.gaveUp || slow.length === 0);
});

section("A step at a time", () => {
  // Every puzzle can be shown whole, one step at a time. Then with clues taken out, so there
  // are several answers: a step that says why must be right in every one that fits what's shown.
  const holds = (shown, a) => shown.every((v, i) => !v || v === a[i]);
  const fresh = (shown, s) => !shown[s.i];
  const agrees = (s, a) => a[s.i] === s.v;
  const add = (shown, s) => shown.map((v, i) => (i === s.i ? s.v : v));
  const complete = (shown, a) => shown.join() === a.join();
  const read = (n, text) => S.parse(text);
  const start = (p) => p.cage.map(() => 0);
  const answers = (p, limit, ms) => S.solveAll(p.size, p.cage, p.target, p.op, limit, ms);
  const step = (p, shown, answer) => S.next(p.size, p.cage, p.target, p.op, shown, answer);
  const thin = (p, rng) => ({ ...p, target: p.target.map((v) => (rng() < 0.4 ? 0 : v)) });
  let steps = 0, reasoned = 0, ok = true;
  const walk = (p, all) => {
    const answer = all[0];
    let shown = start(p), left = 2000;
    for (let s; ok && (s = step(p, shown, answer)) && left--;) {
      steps++;
      if (s.why) reasoned++;
      const fits = all.filter((a) => holds(shown, a));
      const wrong = !fresh(shown, s) || !agrees(s, answer) || (s.why && !fits.every((a) => agrees(s, a)));
      if (wrong) { ok = false; check("a good step", false, `${S.write ? S.write(p) : p.cells} ${JSON.stringify(s)}`); }
      shown = add(shown, s);
    }
    if (ok && !complete(shown, answer)) { ok = false; check("it ends with the whole answer", false, S.write ? S.write(p) : p.cells); }
  };
  for (const n of S.SIZES) for (const text of P[n]) walk(read(n, text), answers(read(n, text), 1, Infinity));
  check(`every puzzle, to the end: ${steps} steps, ${reasoned} with a reason`, ok && reasoned / steps > 0.6, `${reasoned} of ${steps}`);
  const rng = Random.seeded(12);
  let several = 0;
  for (let t = 0; t < 80; t++) {
    const n = S.SIZES[t % 5], list = P[n];
    const p = thin(read(n, list[Math.floor(rng() * list.length)]), rng);
    const all = answers(p, 60, 1000);
    if (all.gaveUp || all.length < 2 || all.length >= 60) continue;
    several++;
    walk(p, all);
  }
  check(`and ${several} with several answers: no step claims too much`, ok && several >= 10, several);
});

done();
