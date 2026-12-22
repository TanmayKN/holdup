// The wait screens. To add your own, copy one and change it.
// start(stage, o) draws into `stage` and calls o.done() when the wait is over.
//   o.seconds  how long to wait     o.phrase  the sentence for "Type it"
//   o.tell(t)  set the text on the waiting button
// It returns a function that stops the screen.

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Calls step(secondsPassed, delta) every frame, only while the tab is visible
function loop(step) {
  let last = performance.now(), t = 0, id = requestAnimationFrame(frame);
  function frame(now) {
    const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    t += dt;
    id = requestAnimationFrame(frame);
    if (step(t, dt) === false) cancelAnimationFrame(id);
  }
  return () => cancelAnimationFrame(id);
}

// Plain countdown that also lets a screen animate
function countdown(o, draw) {
  return loop((t) => {
    draw?.(t, Math.min(1, t / o.seconds));
    if (t >= o.seconds) { o.done(); return false; }
    o.tell(`Wait ${Math.ceil(o.seconds - t)}`);
  });
}

const bars = {
  name: "Pause bars", about: "Two bars drain while you wait",
  start(stage, o) {
    const box = el("div", "bars");
    const fills = [0, 1].map(() => {
      const i = el("i"), b = el("b");
      i.append(b); box.append(i);
      return b;
    });
    stage.append(box);
    return countdown(o, (t, p) => fills.forEach((b) => (b.style.height = (1 - p) * 100 + "%")));
  },
};

// How full your lungs are, 0 to 1, t seconds in: in for 4, hold for 2, out for 4
function lungs(t) {
  const c = Math.max(0, t) % 10;
  const full = c < 4 ? c / 4 : c < 6 ? 1 : 1 - (c - 6) / 4;
  return (1 - Math.cos(full * Math.PI)) / 2;
}
const breathe = {
  name: "Breathing", about: "In for 4, hold for 2, out for 4",
  start(stage, o) {
    const box = el("div", "breathe"), ball = el("i", "ball"), word = el("strong");
    const halos = [3, 2, 1].map((n) => { const h = el("i", "halo"); h.n = n; return h; });
    box.append(...halos, ball, word); stage.append(box);
    const page = stage.closest(".pause"), still = calm();
    return countdown(o, (t) => {
      const c = t % 10, now = still ? 0.7 : lungs(t);
      ball.style.transform = `scale(${0.64 + 0.36 * now})`; // never smaller than the words on it
      for (const h of halos) { // each halo is bigger, and a little behind the one inside it
        const l = still ? 0.7 : lungs(t - h.n * 0.22);
        h.style.transform = `scale(${0.64 + 0.36 * l + h.n * (0.04 + 0.2 * l)})`;
      }
      page?.style.setProperty("--breath", now); // the light behind the page breathes too
      const text = c < 4 ? "Breathe in" : c < 6 ? "Hold" : "Breathe out";
      if (word.textContent !== text) word.textContent = text;
      const edge = c < 4 ? Math.min(c, 4 - c) : c < 6 ? Math.min(c - 4, 6 - c) : Math.min(c - 6, 10 - c);
      word.style.opacity = still ? 1 : Math.min(1, edge / 0.35); // words melt into each other
    });
  },
};

const LINES = [
  "What were you about to do?", "Is this the plan, or a habit?", "How will you feel after?",
  "Is there something better to do first?", "Would five minutes outside be nicer?",
  "What are you hoping to find?", "Will you remember this tomorrow?",
];
const fade = {
  name: "Fading", about: "Questions fade in, then fade away",
  start(stage, o) {
    const line = el("p", "fade"); stage.append(line);
    const first = Math.floor(Math.random() * LINES.length);
    const each = Math.min(4, o.seconds), still = calm();
    return countdown(o, (t) => {
      const text = LINES[(first + Math.floor(t / each)) % LINES.length];
      if (line.title !== text) {
        line.title = text;
        line.replaceChildren(...text.split(" ").map((w) => el("span", "", w + " ")));
      }
      // Words come into focus one after the other, then drift away together
      const at = t % each, gone = still ? 0 : Math.max(0, 1 - (each - at) / 0.7);
      [...line.children].forEach((w, i) => {
        const k = still ? 1 : 1 - (1 - Math.min(1, Math.max(0, (at - i * 0.1) / 0.8))) ** 3;
        w.style.opacity = k * (1 - gone);
        w.style.filter = k < 1 || gone ? `blur(${(1 - k + gone) * 8}px)` : "none";
        w.style.transform = `translateY(${(1 - k) * 16 - gone * 12}px)`;
      });
    });
  },
};

const slide = {
  name: "Slow slider", about: "Drag it across slowly. Let go and it slips back",
  start(stage, o) {
    const label = el("label", "slide", "Drag slowly to the end");
    const range = el("input");
    Object.assign(range, { type: "range", min: 0, max: 1000, value: 0 });
    label.append(range); stage.append(label);
    let want = 0, at = 0;
    const letGo = () => { want = 0; };
    range.oninput = () => { want = +range.value; };
    range.onpointerup = range.onpointercancel = range.onblur = letGo;
    o.tell("Slide to unlock");
    return loop((t, dt) => {
      const step = (dt / o.seconds) * 1000;
      at = want > at ? Math.min(want, at + step) : Math.max(want, at - step * 4);
      range.value = at;
      range.style.setProperty("--at", at / 10 + "%");
      if (at >= 999) { range.disabled = true; o.done(); return false; }
    });
  },
};

const hold = {
  name: "Press and hold", about: "Hold the button down the whole time",
  start(stage, o) {
    const b = el("button", "hold"), text = el("span", "", "Hold me");
    b.type = "button"; b.append(text); stage.append(b);
    let down = false, t = 0;
    const set = (v) => (e) => { if (e.key && e.key !== " " && e.key !== "Enter") return; e.preventDefault(); down = v; if (v) b.focus(); };
    b.onpointerdown = b.onkeydown = set(true);
    b.onpointerup = b.onpointerleave = b.onpointercancel = b.onkeyup = set(false);
    b.onblur = () => { down = false; };
    b.oncontextmenu = (e) => e.preventDefault();
    o.tell("Keep holding");
    return loop((_, dt) => {
      t = Math.max(0, t + (down ? dt : -dt * 3));
      b.style.setProperty("--p", Math.min(1, t / o.seconds) * 100 + "%");
      const now = t > 0 ? String(Math.max(0, Math.ceil(o.seconds - t))) : "Hold me";
      if (text.textContent !== now) text.textContent = now;
      if (t >= o.seconds) { b.disabled = true; text.textContent = "Done"; o.done(); return false; }
    });
  },
};

// Screens where you have to do something and also wait out the timer
function taskAndTimer(o, isDone, doing) {
  return loop((t) => {
    const left = Math.ceil(o.seconds - t);
    if (isDone() && left <= 0) { o.done(); return false; }
    o.tell(isDone() ? `Wait ${left}` : doing);
  });
}

const type = {
  name: "Type it", about: "Type your own sentence, no pasting",
  start(stage, o) {
    const label = el("label", "task", "Type this:"), want = el("strong", "", o.phrase), box = el("input");
    box.autocomplete = "off"; box.spellcheck = false;
    box.onpaste = box.ondrop = (e) => e.preventDefault();
    label.append(want, box); stage.append(label);
    const tidy = (s) => s.trim().toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ");
    return taskAndTimer(o, () => tidy(box.value) === tidy(o.phrase), "Type to unlock");
  },
};

const maths = {
  name: "Quick maths", about: "Get three sums right",
  start(stage, o) {
    const label = el("label", "task"), sum = el("strong"), box = el("input");
    box.inputMode = "numeric"; box.autocomplete = "off";
    label.append("", sum, box); stage.append(label);
    const pick = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
    let right = 0, answer;
    const next = () => {
      const a = pick(12, 19), b = pick(3, 9), c = pick(5, 40);
      answer = a * b + c;
      sum.textContent = `${a} × ${b} + ${c}`;
      label.firstChild.textContent = `Sum ${right + 1} of 3`;
      box.value = "";
    };
    box.oninput = () => {
      if (Number(box.value) !== answer || box.value === "") return;
      if (++right < 3) return next();
      label.firstChild.textContent = "All three right";
      box.disabled = true;
    };
    next();
    return taskAndTimer(o, () => right >= 3, "Solve to unlock");
  },
};

const dots = {
  name: "Catch the dots", about: "Tap each dot as it appears",
  start(stage, o) {
    const field = el("div", "dots"); stage.append(field);
    const total = Math.max(3, Math.round(o.seconds / 2));
    let hit = 0, dot = null, gap = 0;
    o.tell(`0 of ${total} dots`);
    return loop((t, dt) => {
      if (hit >= total) { o.done(); return false; }
      gap -= dt;
      if (dot || gap > 0) return;
      dot = el("button"); dot.type = "button"; dot.setAttribute("aria-label", "Dot");
      dot.style.left = Math.random() * 86 + "%"; dot.style.top = Math.random() * 74 + "%";
      dot.onclick = () => {
        dot.remove(); dot = null; hit++;
        gap = o.seconds / total - 0.4;
        o.tell(`${hit} of ${total} dots`);
      };
      field.append(dot);
    });
  },
};

export const SCREENS = { bars, breathe, fade, slide, hold, type, maths, dots };

export function pickScreen(id) {
  const ids = Object.keys(SCREENS);
  return SCREENS[id] || SCREENS[ids[Math.floor(Math.random() * ids.length)]];
}
