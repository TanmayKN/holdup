// Draws the pause page for one site, whatever state it is in.
import { clock, clockTime, timeText, load, stateOf, openSite, oneMoreMinute, lockNow } from "./rules.js";
import { pickScreen } from "./screens.js";

const HTML = `
  <div class="stage"></div>
  <h1></h1>
  <label class="pick" hidden><b></b><input type="range" min="1"></label>
  <div class="actions"><button class="leave solid"></button><button class="go"></button></div>
  <p class="note"></p>
  <p class="spent"></p>`;

// preview = settings to show the wait screen with, without changing anything
export async function mountPause(root, { site, name = site, noun = "site", onGo, onLeave, preview }) {
  let stop = () => {}, gone = false;
  root.innerHTML = HTML;
  const [stage, title, note, pick, go, leave] =
    [".stage", "h1", ".note", ".pick", ".go", ".leave"].map((q) => root.querySelector(q));

  function reset() {
    stop(); stop = () => {};
    stage.replaceChildren(); stage.hidden = false;
    pick.hidden = true; note.textContent = "";
    go.hidden = go.disabled = false; go.onclick = null;
    leave.textContent = "Never mind"; leave.onclick = onLeave;
  }

  // Show the slider. use(minutes) runs now and on every move
  function slider(start, max, use) {
    const range = pick.querySelector("input");
    pick.hidden = false;
    range.max = max; range.value = Math.min(Math.max(1, start), max);
    range.oninput = () => {
      const n = +range.value;
      range.style.setProperty("--at", ((n - 1) / Math.max(1, max - 1)) * 100 + "%");
      range.setAttribute("aria-valuetext", `${n} minutes`);
      pick.querySelector("b").textContent = `${n} min`;
      use(n);
    };
    range.oninput();
  }

  // Count down to `until`, then draw again
  function countTo(until, show) {
    const tick = () => {
      if (Date.now() >= until) { stop(); draw(); } else show(clock(until - Date.now()));
    };
    const id = setInterval(tick, 250);
    stop = () => clearInterval(id);
    tick();
  }

  async function draw() {
    const s = await load();
    if (gone) return;
    reset();
    const set = preview ? { ...s.settings, ...preview } : s.settings;
    root.closest(".pause")?.setAttribute("data-theme", set.theme);
    const now = preview ? { state: "wait", used: 0 } : stateOf(site, s);

    if (now.state === "open") return onGo();

    if (now.state === "ended") {
      let minutes = set.lock;
      stage.hidden = true;
      title.textContent = now.canPick ? "Time's up. Lock it for how long?" : "Time's up.";
      go.hidden = !now.canExtra;
      go.textContent = "1 more minute";
      go.onclick = async () => { go.disabled = true; (await oneMoreMinute(site)) ? onGo() : draw(); };
      leave.textContent = set.lock ? `Lock for ${set.lock} min` : "I'm done";
      leave.onclick = async () => { await lockNow(site, minutes); draw(); };
      if (now.canPick) slider(set.lock, set.maxLock, (n) => { minutes = n; leave.textContent = `Lock for ${n} min`; });
      return countTo(now.until, (c) => {
        note.textContent = set.lock ? `Locks for ${set.lock} min by itself in ${c}` : `Closes in ${c}`;
      });
    }
    go.hidden = now.state !== "wait";
    if (now.state === "locked") {
      title.textContent = now.onBreak ? "You're on a break" : now.downtime ? "It's downtime" : `${name} is locked`;
      note.textContent = now.onBreak ? `All your ${noun}s are locked until it ends` : now.downtime ? `Your ${noun}s open again at ${clockTime(now.until)}` : "";
      const big = Object.assign(document.createElement("div"), { className: "clock" });
      big.classList.toggle("long", now.until - Date.now() >= 3600000);
      stage.append(big);
      leave.textContent = "Do something else";
      return countTo(now.until, (c) => { big.textContent = c; });
    }
    if (now.state === "done") {
      stage.hidden = true;
      title.textContent = `That's all for ${name} today`;
      note.textContent = "Your opens reset at midnight";
      leave.textContent = "Do something else";
      return;
    }

    title.textContent = `Do you need ${name} right now?`;
    note.textContent = `Open ${now.used + 1} of ${set.opens} today`;
    go.disabled = true;
    let minutes = set.minutes;
    stop = pickScreen(set.screen).start(stage, {
      seconds: set.wait, phrase: set.phrase,
      tell: (t) => { if (go.textContent !== t) go.textContent = t; },
      done() {
        go.textContent = `Open for ${minutes} min`;
        if (set.mode === "slider")
          slider(set.minutes, set.maxMinutes, (n) => { minutes = n; go.textContent = `Open for ${n} min`; });
        go.disabled = false;
        go.onclick = async () => {
          if (preview) return draw();
          go.disabled = true;
          (await openSite(site, minutes)) ? onGo() : draw();
        };
      },
    });
  }
  // Today's time, at the bottom. Refreshed because the last few seconds are saved a moment later
  const showSpent = async () => {
    const { spent, settings } = await load();
    if (!gone) root.querySelector(".spent").textContent = settings.showTime ? `${timeText(spent.ms[site])} on ${name} today` : "";
  };
  const spentTimer = setInterval(showSpent, 2000);

  await Promise.all([draw(), showSpent()]);
  return () => { gone = true; stop(); clearInterval(spentTimer); };
}
