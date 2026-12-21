// Draws the pause page for one site, whatever state it is in.
import { load, stateOf, openSite, oneMoreMinute, finish } from "./rules.js";
import { pickScreen } from "./screens.js";

const HTML = `
  <div class="stage"></div>
  <h1></h1><p class="question"></p><p class="note"></p>
  <label class="pick" hidden><span></span><input type="range" min="1"></label>
  <div class="actions"><button class="leave solid">Never mind</button><button class="go"></button></div>`;

const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// preview = { screen, settings }: just show that screen, change nothing
export async function mountPause(root, { site, onGo, onLeave, preview }) {
  let stop = () => {}, gone = false;
  root.innerHTML = HTML;
  const $ = (q) => root.querySelector(q);
  const [stage, title, question, note, pick, go, leave] =
    [".stage", "h1", ".question", ".note", ".pick", ".go", ".leave"].map($);
  const range = pick.querySelector("input");
  leave.onclick = onLeave;

  function reset() {
    stop(); stop = () => {};
    stage.replaceChildren();
    pick.hidden = true; go.hidden = false; go.disabled = false;
    go.onclick = null; leave.onclick = onLeave;
    leave.textContent = "Never mind"; note.textContent = "";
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
    const now = preview ? { state: "wait", used: 0 } : stateOf(site, s);

    if (now.state === "open") return onGo();

    if (now.state === "ended") {
      title.textContent = "Time's up.";
      question.textContent = `You can have 1 more minute on ${site}, just once.`;
      go.textContent = "1 more minute";
      go.onclick = async () => { go.disabled = true; (await oneMoreMinute(site)) ? onGo() : draw(); };
      leave.textContent = "I'm done";
      leave.onclick = async () => { await finish(site); draw(); };
      return countTo(now.until, (c) => {
        note.textContent = set.lock ? `Locks for ${set.lock} min after. Offer ends in ${c}` : `Offer ends in ${c}`;
      });
    }
    go.hidden = now.state !== "wait";
    if (now.state === "locked") {
      title.textContent = "Locked.";
      question.textContent = `${site} opens up again in`;
      const big = Object.assign(document.createElement("div"), { className: "clock" });
      stage.append(big);
      leave.textContent = "Do something else";
      return countTo(now.until, (c) => { big.textContent = c; });
    }
    if (now.state === "done") {
      title.textContent = "Done for today.";
      question.textContent = `No opens left for ${site}. They reset at midnight.`;
      leave.textContent = "Do something else";
      return;
    }

    title.textContent = "Hold up.";
    question.textContent = `Do you really need ${site} right now?`;
    note.textContent = `Open ${now.used + 1} of ${set.opens} today`;
    go.disabled = true;
    let minutes = set.minutes;
    stop = pickScreen(set.screen).start(stage, {
      seconds: set.wait, phrase: set.phrase,
      tell: (t) => { if (go.textContent !== t) go.textContent = t; },
      done() {
        if (set.mode === "slider") {
          pick.hidden = false;
          range.max = set.maxMinutes;
          range.value = minutes = Math.min(set.minutes, set.maxMinutes);
          range.oninput = () => {
            minutes = +range.value;
            pick.querySelector("span").textContent = `How long? ${minutes} min`;
            go.textContent = `Open for ${minutes} min`;
          };
          range.oninput();
        } else go.textContent = `Open for ${minutes} min`;
        go.disabled = false;
        go.onclick = async () => {
          if (preview) return draw();
          go.disabled = true;
          (await openSite(site, minutes)) ? onGo() : draw();
        };
      },
    });
  }
  await draw();
  return () => { gone = true; stop(); };
}
