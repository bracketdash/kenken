/* KenKen Solver: the page. The rules and the solver live in solver.js. */
(() => {
  "use strict";
  const S = window.KenKenSolver;
  const STORAGE_KEY = "kenken";
  const HISTORY_LIMIT = 200;
  const MAX_MS = 4000; // past this, the solver gives up rather than freeze the page
  const SHOW_OP = { "+": "+", "-": "−", "*": "×", "/": "÷", "": "" };

  const $ = (id) => document.getElementById(id);
  const boardEl = $("board");
  const bar = $("bar");
  const said = $("said");
  const note = $("note");
  const sizesEl = $("sizes");
  const modesEl = $("modes");
  const opsEl = $("ops");
  const targetIn = $("target");

  /** A fresh board: every square its own cage, with no clues. */
  const fresh = (n) => ({
    size: n,
    cage: [...Array(n * n).keys()],
    target: new Array(n * n).fill(0),
    op: new Array(n * n).fill(""),
  });

  /**
   * Cages kept joined: a cage split in two keeps its number (and clue) for the
   * part holding its first square, and each other part becomes a new cage.
   */
  function tidy(s) {
    const n = s.size, N = n * n;
    const cage = s.cage.slice(), target = s.target.slice(), op = s.op.slice();
    const used = new Set(cage);
    let next = 0;
    const freshId = () => { while (used.has(next)) next++; used.add(next); return next; };
    for (const [k, cells] of S.cagesOf(n, cage)) {
      const left = new Set(cells);
      let first = true;
      while (left.size) {
        const start = Math.min(...left), part = [start], todo = [start];
        left.delete(start);
        while (todo.length) {
          const i = todo.pop();
          for (const j of Playset.grid.neighbors(n, n).orth[i]) if (left.has(j)) { left.delete(j); part.push(j); todo.push(j); }
        }
        if (first) { first = false; continue; }
        const id = freshId();
        part.forEach((i) => (cage[i] = id));
        target[id] = 0; op[id] = "";
      }
    }
    // Clues of cage numbers no square uses any more are forgotten.
    for (let k = 0; k < N; k++) if (!used.has(k) || !cage.includes(k)) { target[k] = 0; op[k] = ""; }
    return { ...s, cage, target, op };
  }

  // `shown` holds the digits of the answer shown a step at a time so far (0 for the rest), or null when it's not being shown that way.
  /** A saved puzzle, or a fresh 6 × 6: whatever comes in, a good state comes out. */
  function normalize(s) {
    const n = s && S.SIZES.includes(s.size) ? s.size : 6;
    const N = n * n;
    const list = (x, ok) => Array.isArray(x) && x.length === N && x.every(ok);
    if (!s || !list(s.cage, (k) => Number.isInteger(k) && k >= 0 && k < N)) return { ...fresh(n), solved: false, shown: null };
    const target = list(s.target, (v) => Number.isInteger(v) && v >= 0 && v <= 1e7) ? s.target.slice() : new Array(N).fill(0);
    const op = list(s.op, (o) => o === "" || S.OPS.includes(o)) ? s.op.slice() : new Array(N).fill("");
    return { ...tidy({ size: n, cage: s.cage.slice(), target, op }), solved: !!s.solved, shown: list(s.shown, (v) => Number.isInteger(v) && v >= 0 && v <= n) ? s.shown.slice() : null };
  }

  let state = normalize(null);
  let history = Playset.store.history(HISTORY_LIMIT);
  let again = false;   // Auto goes on to another puzzle
  let noteHeight = 0;   // the most the words have needed while Auto works
  let mode = "draw";
  let selected = 0;      // the square last tapped
  let current = null;    // in draw mode, the cage being drawn
  let answer = null;
  let pending = 0;

  function load() {
    const saved = Playset.store.read(STORAGE_KEY);
    if (!saved || typeof saved !== "object") return;
    state = normalize(saved.state);
    again = saved.again === true;
    history = Playset.store.history(HISTORY_LIMIT, saved.history, normalize);
    if (saved.mode === "clues") mode = "clues";
  }

  function save() {
    Playset.store.write(STORAGE_KEY, { state, again, mode, history: history.list }, { shrink: () => history.halve() });
  }

  function change(next) {
    auto.stop();
    replace(next);
  }

  /** The same, for Auto's own new puzzles. */
  function replace(next) {
    history.push(state);
    state = normalize({ ...next, solved: false, shown: null });
    if (selected >= state.cage.length) selected = 0;
    forget();
    update();
  }

  function forget() {
    answer = null;
    latest = null;
    pending++;
    show("");
  }

  /* ---------- the board ---------- */

  let squares = [];
  let builtFor = 0;

  function build() {
    if (builtFor === state.size) return;
    builtFor = state.size;
    const n = state.size;
    boardEl.dataset.size = n;
    boardEl.style.setProperty("--n", n);
    boardEl.textContent = "";
    squares = [];
    for (let i = 0; i < n * n; i++) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "ps-plain sq";
      el.dataset.i = i;
      el.innerHTML = '<span class="clue-text"></span><span class="digit"></span>';
      boardEl.appendChild(el);
      squares.push(el);
    }
    sizesEl.querySelectorAll("[data-size]").forEach((b) => b.setAttribute("aria-checked", String(+b.dataset.size === n)));
  }

  /** A cage's clue as printed. A cage of one square shows just its number, even if it kept an operation from when it was bigger. */
  const clueText = (k, size) => (state.target[k] ? `${state.target[k]}${size > 1 ? SHOW_OP[state.op[k]] : ""}` : "");

  function draw() {
    build();
    const { size: n, cage } = state;
    const cages = S.cagesOf(n, cage);
    const bad = new Set(S.clashes(n, cage, state.target, state.op));
    const lit = mode === "draw" ? current : cage[selected];
    const digits = answer && (state.shown || answer);
    squares.forEach((el, i) => {
      const k = cage[i], r = Math.floor(i / n), c = i % n;
      const first = cages.get(k)[0] === i, size = cages.get(k).length;
      const clue = clueText(k, size);
      el.classList.toggle("e-top", r === 0 || cage[i - n] !== k);
      el.classList.toggle("e-bottom", r === n - 1 || cage[i + n] !== k);
      el.classList.toggle("e-left", c === 0 || cage[i - 1] !== k);
      el.classList.toggle("e-right", c === n - 1 || cage[i + 1] !== k);
      el.classList.toggle("is-lit", lit !== null && k === lit);
      el.classList.toggle("is-selected", mode === "clues" && i === selected);
      el.classList.toggle("is-new", i === latest);
      el.classList.toggle("is-error", bad.has(k));
      el.querySelector(".clue-text").textContent = first ? clue : "";
      el.querySelector(".digit").textContent = (digits && digits[i]) || "";
      el.tabIndex = i === selected ? 0 : -1;
      el.setAttribute("aria-label", `Row ${r + 1}, column ${c + 1}: in a cage of ${size}${clue ? `, ${clue}` : ""}${digits && digits[i] ? `, ${digits[i]}` : ""}`);
    });
    modesEl.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === mode)));
    $("draw").hidden = mode !== "draw";
    $("clue").hidden = mode !== "clues";
    $("new-cage").disabled = current === null;
    if (mode === "clues") drawClue(cages);
    $("undo").disabled = !history.canUndo();
    const f = fresh(n);
    $("clear").disabled = cage.every((k, i) => k === f.cage[i]) && !state.target.some(Boolean);
    $("solve").disabled = $("clear").disabled;
    $("step").disabled = $("solve").disabled || (!!answer && !state.shown); // all of it is up already
  }

  /** The clue fields, for the selected square's cage. */
  function drawClue(cages) {
    const k = state.cage[selected], size = cages.get(k).length;
    if (document.activeElement !== targetIn) targetIn.value = state.target[k] || "";
    const one = size === 1;
    opsEl.hidden = one;
    opsEl.querySelectorAll("[data-op]").forEach((b) => {
      b.setAttribute("aria-checked", String(state.op[k] === b.dataset.op));
      // − and ÷ are only for cages of two.
      b.disabled = size !== 2 && (b.dataset.op === "-" || b.dataset.op === "/");
    });
    targetIn.classList.toggle("is-invalid", S.clashes(state.size, state.cage, state.target, state.op).includes(k));
    $("clue-hint").textContent = one ? "A cage of one square: its target is the number it holds."
      : `A cage of ${size} squares. Pick Any if no operation is shown.`;
  }

  function update() {
    draw();
    save();
  }

  function show(how, words) {
    bar.className = "ps-status-bar" + (how ? " " + how : "");
    note.hidden = !words && !auto.on; // (it keeps its place while Auto works, so the buttons below stay put)
    note.textContent = words || "";
    note.style.minHeight = "";
    if (auto.on) note.style.minHeight = `${(noteHeight = Math.max(noteHeight, note.offsetHeight))}px`;
    else noteHeight = 0;
    said.textContent = auto.on && !how ? "" : how === "is-done" ? `Solved. ${words || ""}`.trim() : how === "is-error" ? words || "No answer fits these cages." : words || "";
  }

  let several = false; // whether the answer found is one of several
  let latest = null;   // what the last step showed, to point it out

  /** Show the next step of the answer and how it's known, or after a reload, just the steps shown before. */
  function takeStep(resume) {
    const n = state.size;
    state.shown = state.shown || new Array(state.size * state.size).fill(0);
    latest = null;
    let words = "";
    const s = resume ? null : S.next(n, state.cage, state.target, state.op, state.shown, answer);
    if (s) {
      state.shown[s.i] = s.v;
      latest = s.i;
      words = `Row ${Math.floor(s.i / n) + 1}, column ${(s.i % n) + 1} is ${s.v}. ${s.why || "This one is harder to see."}`;
      if (several) words += " (This puzzle has more than one answer. These steps lead to one of them.)";
    }
    if (state.shown.every(Boolean)) {
      state.shown = null;
      state.solved = true;
      show("is-done", words);
    } else show("", words);
    update();
  }

  /**
   * Find the answer and show it all, or with `step`, only its next step ("resume" shows the steps
   * shown before). Undo goes back to what was shown, unless this only brings back what was up (`again`).
   */
  function solve(step = false, again = false) {
    if (step && answer && state.shown) {
      history.push(normalize(state));
      takeStep();
      return;
    }
    const mine = ++pending;
    show("is-busy");
    setTimeout(() => {
      if (mine !== pending) return;
      const before = answer && !state.shown ? null : normalize(state); // null: all of the answer is up already
      if (!step) state.shown = null;
      latest = null;
      const { size, cage, target, op } = state;
      const found = S.solveAll(size, cage, target, op, 2, MAX_MS);
      const missing = [...S.cagesOf(size, cage).keys()].filter((k) => !target[k]).length;
      answer = found[0] || null;
      state.solved = !!answer && !found.gaveUp;
      if (!answer && found.gaveUp) show("is-error", "This one was taking too long, so it stopped. Check the clues, and give any operations you know.");
      else if (!answer) show("is-error", "No answer fits these cages.");
      else if (found.length > 1) {
        show("is-done", missing ? `${missing === 1 ? "A cage has" : `${missing} cages have`} no clue, so there's more than one answer. Here's one.`
          : "This puzzle has more than one answer. Here's one.");
      } else if (found.gaveUp) show("is-done", "Here's one answer. It ran out of time to check for a second.");
      else show("is-done");
      if (answer && before && !again) history.push(before);
      if (step && answer) {
        several = found.length > 1;
        state.solved = false;
        takeStep(step === "resume");
        return;
      }
      update();
    }, 30);
  }

  /* ---------- drawing cages ---------- */

  function tapToDraw(i) {
    const { size: n } = state;
    const cage = state.cage.slice();
    if (current !== null && cage[i] === current) {
      // Take it out: it becomes a cage of its own.
      if (cage.filter((k) => k === current).length === 1) return;
      const ids = new Set(cage);
      let id = 0;
      while (ids.has(id)) id++;
      cage[i] = id;
      const target = state.target.slice(), op = state.op.slice();
      target[id] = 0; op[id] = "";
      change({ ...state, cage, target, op });
      return;
    }
    const near = current !== null && Playset.grid.neighbors(n, n).orth[i].some((j) => cage[j] === current);
    if (near) {
      cage[i] = current;
      change({ ...state, cage });
      return;
    }
    // Start a cage here: a square on its own already is one; otherwise it leaves its cage.
    if (cage.filter((k) => k === cage[i]).length === 1) {
      current = cage[i];
      update();
      return;
    }
    const ids = new Set(cage);
    let id = 0;
    while (ids.has(id)) id++;
    cage[i] = id;
    current = id;
    const target = state.target.slice(), op = state.op.slice();
    target[id] = 0; op[id] = "";
    change({ ...state, cage, target, op });
  }

  /* ---------- playing by itself ---------- */

  const auto = Playset.autoplay($("auto"), {
    rate: () => window.AnimationSpeed?.rate() ?? 1,
    step() {
      if (bar.classList.contains("is-busy")) return 60;
      if (bar.classList.contains("is-error")) return undefined; // the words say what's wrong
      if (answer && !state.shown) return undefined;
      solve(true);
      if (bar.classList.contains("is-busy")) return 60;
      return state.solved ? undefined : 420;
    },
    again: () => again && state.solved,
    restart: random,
    pause: 3000,
    onChange(on) {
      // With nothing to solve, or with it solved already, start on a new one.
      if (on && ($("solve").disabled || (answer && !state.shown))) random();
      if (!on) update();
    },
  });

  /** Change to another puzzle; Auto, if it's on, carries on with it. */
  function renew(change) {
    const on = auto.on;
    auto.stop();
    change();
    if (on) auto.start();
  }

  /* ---------- events ---------- */

  boardEl.addEventListener("click", (e) => {
    const sq = e.target.closest(".sq");
    if (!sq) return;
    const i = +sq.dataset.i;
    selected = i;
    if (mode === "draw") tapToDraw(i);
    else {
      draw();
      if (e.detail !== 0) targetIn.focus({ preventScroll: true });
    }
  });

  $("new-cage").addEventListener("click", () => { current = null; draw(); });

  targetIn.addEventListener("input", () => {
    const k = state.cage[selected];
    const v = Math.max(0, Math.min(1e7, Math.floor(Number(targetIn.value)) || 0));
    if (state.target[k] === v) return;
    const target = state.target.slice();
    target[k] = v;
    change({ ...state, target });
  });

  opsEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-op]");
    if (!b || b.disabled) return;
    const k = state.cage[selected];
    if (state.op[k] === b.dataset.op) return;
    const op = state.op.slice();
    op[k] = b.dataset.op;
    change({ ...state, op });
  });

  modesEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mode]");
    if (!b || b.dataset.mode === mode) return;
    mode = b.dataset.mode;
    current = null;
    update();
  });

  $("solve").addEventListener("click", () => { auto.stop(); solve(); });
  $("step").addEventListener("click", () => { auto.stop(); solve(true); });

  sizesEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-size]");
    const n = b && +b.dataset.size;
    if (!n || n === state.size) return;
    const on = auto.on;
    current = null;
    change(fresh(n));
    if (on) { random(); auto.start(); }
  });

  /** Is this the same puzzle, whatever is shown of its answer? */
  const samePuzzle = (a, b) => JSON.stringify({ ...a, solved: 0, shown: 0 }) === JSON.stringify({ ...b, solved: 0, shown: 0 });

  /** After a reload or an Undo: show as much of the answer as was up then. */
  function showAgain() {
    if (state.solved) solve(false, true);
    else if (state.shown) solve("resume", true);
  }

  $("undo").addEventListener("click", () => {
    if (!history.canUndo()) return;
    auto.stop();
    const was = state;
    state = normalize(history.undo());
    if (selected >= state.cage.length) selected = 0;
    current = null;
    if (answer && state.shown && samePuzzle(state, was)) { // a step or two back, or the steps from before Solve
      pending++;
      takeStep("resume");
      return;
    }
    forget();
    update();
    showAgain();
  });

  $("clear").addEventListener("click", () => { current = null; change(fresh(state.size)); });

  let lastPuzzle = null;
  function random() {
    const text = Playset.random.another(KenKenPuzzles[state.size], lastPuzzle);
    lastPuzzle = text;
    mode = "clues";
    current = null;
    replace(S.parse(text));
  }
  $("random").addEventListener("click", () => renew(random));
  $("again").addEventListener("change", (e) => { again = e.target.checked; save(); });

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input")) return;
    const to = Playset.grid.arrow(selected, e.key, state.size);
    if (to >= 0) {
      e.preventDefault();
      selected = to;
      draw();
      if (boardEl.contains(document.activeElement)) squares[selected].focus();
    }
  });

  load();
  $("again").checked = again;
  draw();
  showAgain();
})();
