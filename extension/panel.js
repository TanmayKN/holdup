// The panel behind the toolbar icon: your sites and all the settings.
// Every change is saved straight away.
// The Android app uses it too, with apps = [{ id, name, icon }].
import { load, cleanSite, typedSite, askFor, matchSite, clock, clockTime, downtimeEnd, onBreak, canUndo, startBreak, endBreak } from "./rules.js";
import { SCREENS } from "./screens.js";

const number = (key, text, min, max, step, unit) => `
  <div class="row" data-row="${key}"><label for="n-${key}">${text}</label><span class="step">
  <button type="button" data-step="-${step}" aria-label="Less">−</button>
  <input type="number" id="n-${key}" data-key="${key}" min="${min}" max="${max}"><small>${unit}</small>
  <button type="button" data-step="${step}" aria-label="More">+</button></span></div>`;
const onOff = (key, text, about) => `
  <div class="row"><label for="${key}">${text}${about ? `<small>${about}</small>` : ""}</label><input type="checkbox" class="switch" id="${key}" data-key="${key}"></div>`;
const choice = (key, text) => `
  <div class="row" role="radiogroup" aria-label="${text}"><span>${text}</span><span class="seg">
  <label><input type="radio" name="${key}" value="fixed">Fixed</label>
  <label><input type="radio" name="${key}" value="slider">Slider</label></span></div>`;
const THEMES = { mist: "Mist", sunny: "Sunny", sunset: "Sunset", forest: "Forest", night: "Night" };
const swatch = ([id, name]) => `<label><input type="radio" name="theme" value="${id}"><i data-swatch="${id}"></i>${name}</label>`;
const chip = (id, name) => `<label><input type="radio" name="screen" value="${id}">${name}</label>`;

// Stops on the break slider, in minutes
const STOPS = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1440];
const long = (m) => m < 60 ? `${m} min` : m === 1440 ? "1 day" : m === 60 ? "1 hour" : `${m / 60} hours`;

// Extra switches for some sites, behind the settings icon next to them
const EXTRAS = {
  "youtube.com": onOff("ytShorts", "Hide Shorts", "Shorts links open as normal videos")
    + onOff("ytThumbs", "Hide thumbnails", "Titles stay, pictures go")
    + onOff("ytAutoplay", "Stop autoplay", "The next video won't start by itself"),
  "instagram.com": onOff("igReels", "Hide Reels", "Feed, Explore and profiles"),
};
const extrasFor = (site) => EXTRAS[Object.keys(EXTRAS).find((k) => site === k || site.endsWith("." + k))];
const GEAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="12" r="6.6"/><path d="M12 2.4v3M12 18.600v3M2.400 12h3M18.600 12h3M5.200 5.200l2.100 2.100M16.700 16.700l2.100 2.100M18.800 5.200l-2.100 2.100M7.300 16.700l-2.100 2.100"/></svg>`;

// The first tab: a list of sites you type, or a list of installed apps
const SITES = `
    <button id="addThis" class="solid" hidden></button>
    <form id="add"><input id="site" aria-label="Site to pause" placeholder="Add a site, like insta" autocomplete="off" spellcheck="false"><button>Add</button></form>
    <p id="error" role="alert"></p>
    <ul id="list"></ul><p class="empty">No sites yet.</p>
    <button id="allow" hidden></button>`;
const APPS = `
    <input id="search" type="search" aria-label="Search apps" placeholder="Search apps" autocomplete="off">
    <ul id="list"></ul><p class="empty">No apps found.</p>`;

const html = (noun) => `
  <header><button class="power"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v9M6.5 6.8a8 8 0 1 0 11 0"/></svg></button>
  <nav><button data-tab="sites">${noun === "app" ? "Apps" : "Sites"}</button><button data-tab="break">Break</button><button data-tab="settings">Settings</button></nav></header>
  <div data-page="sites">
    ${noun === "app" ? APPS : SITES}
  </div>
  <div data-page="break" class="break">
    <div class="idle">
      <div class="seg" role="radiogroup" aria-label="Kind of break">
        <label><input type="radio" name="kind" value="block" checked>Lock all my ${noun}s</label>
        <label><input type="radio" name="kind" value="off">Turn HoldUp off</label></div>
      <label><b class="big"></b><input type="range" min="0" max="${STOPS.length - 1}" value="3"></label>
      <button class="solid start">Start break</button><p class="hint"></p>
    </div>
    <div class="busy"><b class="big"></b><p class="what"></p><button class="end"></button></div>
    <div class="down">
      ${onOff("down", "Downtime", " ")}
      <div class="row" data-row="downFrom"><label for="downFrom">Downtime starts</label><input type="time" id="downFrom" data-key="downFrom"></div>
      <div class="row" data-row="downTo"><label for="downTo">Uptime starts</label><input type="time" id="downTo" data-key="downTo"></div>
    </div>
  </div>
  <div data-page="settings">
    <h2>Theme</h2>
    <div class="themes" role="radiogroup" aria-label="Theme">${Object.entries(THEMES).map(swatch).join("")}</div>
    <h2>Wait screen</h2>
    <div class="chips">${Object.entries(SCREENS).map(([id, s]) => chip(id, s.name)).join("")}${chip("random", "Surprise me")}</div>
    ${number("wait", "Wait", 3, 300, 5, "sec")}
    <div class="row" data-row="phrase"><label for="phrase">Sentence</label><input id="phrase" data-key="phrase" maxlength="120"></div>
    <h2>Time on the ${noun}</h2>
    ${choice("mode", "Choose time with")}
    ${number("minutes", "", 1, 180, 1, "min")}
    ${number("maxMinutes", "Slider goes up to", 2, 180, 5, "min")}
    ${number("opens", "Opens per day", 0, 50, 1, "")}
    ${noun === "site" ? onOff("showTime", "Show time spent", "Small timer at the bottom of the site") : ""}
    <h2>When time is up</h2>
    ${onOff("extra", "Offer 1 more minute")}
    ${choice("lockMode", "Choose lock with")}
    ${number("lock", "", 0, 720, 5, "min")}
    ${number("maxLock", "Slider goes up to", 2, 720, 10, "min")}
    ${noun === "app" ? `<h2>When you leave the app</h2>
    ${onOff("island", "Block its island too", "Stops it playing and hides its pill")}` : ""}
  </div>
  <footer class="ask"><b>Got an idea or found a bug?</b>
    <p>Please tell us, even if it's small or seems unrelated.</p>
    <a class="go" target="_blank" rel="noopener">Tell us</a></footer>`;

// The feedback form. The last part fills in its "HoldUp version" box
const FEEDBACK = "https://docs.google.com/forms/d/e/1FAIpQLSfhs661G2vmAGARlziRlhI8xnceNUgkcRWOkyaFgnkiKMXyfw/viewform?usp=pp_url&entry.360952559=";

export async function mountPanel(root, { tabUrl, apps, version = "", tab = "sites", onChange = () => {} } = {}) {
  const noun = apps ? "app" : "site";
  root.classList.add("panel");
  root.innerHTML = html(noun);
  const $ = (q) => root.querySelector(q);
  let settings, timer;
  const range = $(".break [type=range]");
  const kind = () => $("[name=kind]:checked").value;

  function drawIdle() {
    const m = STOPS[range.value];
    $(".idle .big").textContent = long(m);
    range.style.setProperty("--at", (range.value / range.max) * 100 + "%");
    range.setAttribute("aria-valuetext", long(m));
    $(".hint").textContent = kind() === "block"
      ? "No opens at all until it ends. You can undo it in the first minute."
      : `Your ${noun}s open normally. You can switch HoldUp back on any time.`;
  }
  function drawBreak(b) {
    $(".idle").hidden = !!b; $(".busy").hidden = !b;
    root.querySelectorAll("#list button, #list input").forEach((x) => (x.disabled = b?.kind === "block")); // no dodging it
    const off = b?.kind === "off";
    $(".power").setAttribute("aria-pressed", !off);
    $(".power").title = off ? "Turn HoldUp back on" : "Turn HoldUp off for a while";
    $(".power").setAttribute("aria-label", $(".power").title);
    clearInterval(timer);
    if (!b) return drawIdle();
    const tick = () => {
      if (!root.contains(range)) return clearInterval(timer); // panel was redrawn
      if (Date.now() >= b.until) return drawBreak(null);
      $(".busy .big").textContent = clock(b.until - Date.now());
      $(".end").hidden = !canUndo(b);
    };
    $(".what").textContent = `${b.kind === "block" ? `All your ${noun}s are locked` : "HoldUp is off"} until ${clockTime(b.until)}`;
    $(".end").textContent = b.kind === "block" ? "Undo" : "Turn HoldUp back on";
    timer = setInterval(tick, 250); tick();
  }
  range.oninput = drawIdle;
  $(".start").onclick = async () => { await startBreak(kind(), STOPS[range.value]); await draw(); onChange(settings); };
  // Off: switch straight back on. On: go to the slider and ask for how long
  $(".power").onclick = async () => {
    if (onBreak(await load())?.kind === "off") return $(".end").click();
    open("break");
    $("[name=kind][value=off]").checked = true;
    drawIdle();
  };
  $(".end").onclick = async () => { await endBreak(); await draw(); onChange(settings); };

  function open(name) {
    root.querySelectorAll("[data-page]").forEach((p) => (p.hidden = p.dataset.page !== name));
    root.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === name));
  }

  async function draw() {
    const s = await load();
    settings = s.settings;
    root.dataset.theme = settings.theme;
    if (apps) drawApps(s); else drawSites(s);
    drawSettings(s);
  }

  // Apps you already picked come first, in the order from when the panel opened
  let order;
  function drawApps(s) {
    order ??= [...apps].sort((a, b) => s.sites.includes(b.id) - s.sites.includes(a.id) || a.name.localeCompare(b.name));
    const find = $("#search").value.trim().toLowerCase();
    const shown = order.filter((a) => a.name.toLowerCase().includes(find));
    $(".empty").hidden = shown.length > 0;
    $("#list").replaceChildren(...shown.map((a) => {
      const li = document.createElement("li"), row = document.createElement("label");
      const img = document.createElement("img"), name = document.createElement("span");
      const used = document.createElement("small"), box = document.createElement("input");
      img.src = a.icon; img.alt = ""; img.loading = "lazy"; name.textContent = a.name;
      box.type = "checkbox"; box.className = "switch"; box.checked = s.sites.includes(a.id);
      if (box.checked) used.textContent = `${s.usage.counts[a.id] || 0} of ${s.settings.opens}`;
      box.onchange = async () => {
        const { sites } = await load();
        await chrome.storage.local.set({ sites: box.checked ? [...sites, a.id] : sites.filter((v) => v !== a.id) });
        await draw(); onChange(settings);
      };
      row.append(img, name, used, box); li.append(row);
      return li;
    }));
  }

  // Sites where Chrome still needs your OK before the timer can show
  const askChrome = (sites) => {
    const origins = sites.flatMap(askFor);
    if (origins.length) chrome.permissions?.request({ origins }).then(draw, () => {});
  };
  async function drawAllow(s) {
    const need = [];
    if (s.settings.showTime && chrome.permissions)
      for (const site of s.sites) if (askFor(site).length && !(await chrome.permissions.contains({ origins: askFor(site) }))) need.push(site);
    const b = $("#allow");
    b.hidden = !need.length;
    b.textContent = need.length === 1 ? `Show the timer on ${need[0]}` : `Show the timer on ${need.length} more sites`;
    b.onclick = () => askChrome(need);
  }

  let extrasOpen = null; // the site whose extra switches are showing
  function drawSites(s) {
    drawAllow(s);
    const here = /^https?:/.test(tabUrl || "") ? cleanSite(tabUrl) : null;
    $("#addThis").hidden = !here || !!matchSite(tabUrl, s.sites);
    $("#addThis").textContent = `Pause ${here}`;
    $("#addThis").onclick = () => add(here);
    $(".empty").hidden = s.sites.length > 0;
    const had = document.activeElement?.id;
    $("#list").replaceChildren(...s.sites.flatMap((site) => {
      const li = document.createElement("li"), name = document.createElement("span");
      const used = document.createElement("small"), x = document.createElement("button");
      name.textContent = site;
      used.textContent = `${s.usage.counts[site] || 0} of ${settings.opens}`;
      x.textContent = "×";
      x.setAttribute("aria-label", `Remove ${site}`);
      x.onclick = async () => {
        await chrome.storage.local.set({ sites: (await load()).sites.filter((v) => v !== site) });
        draw(); onChange(settings);
      };
      li.append(name, used, x);
      if (!extrasFor(site)) return li;

      const more = document.createElement("li"), gear = document.createElement("button");
      more.className = "more"; more.innerHTML = extrasFor(site); more.hidden = extrasOpen !== site;
      gear.className = "gear"; gear.id = "gear-" + site; gear.innerHTML = GEAR;
      gear.title = `Settings for ${site}`;
      gear.setAttribute("aria-label", gear.title);
      gear.setAttribute("aria-expanded", !more.hidden);
      gear.onclick = () => { extrasOpen = more.hidden ? site : null; draw(); };
      x.before(gear);
      return [li, more];
    }));
    if (had) document.getElementById(had)?.focus(); // the list was just redrawn
  }

  function drawSettings(s) {
    root.querySelectorAll("[data-key]").forEach((i) => {
      if (i.type === "checkbox") i.checked = settings[i.dataset.key];
      else i.value = settings[i.dataset.key];
    });
    root.querySelectorAll("[type=radio]").forEach((r) => { if (r.name !== "kind") r.checked = settings[r.name] === r.value; });
    drawBreak(onBreak(s));
    const row = (k) => $(`[data-row=${k}]`);
    const down = downtimeEnd(settings);
    row("downFrom").hidden = row("downTo").hidden = !settings.down;
    $("[for=down] small").textContent = down ? `On now, until ${clockTime(down)}` : `Locks all your ${noun}s every day`;
    row("phrase").hidden = !["type", "random"].includes(settings.screen);
    row("maxMinutes").hidden = settings.mode !== "slider";
    row("maxLock").hidden = settings.lockMode !== "slider";
    row("minutes").firstChild.textContent = settings.mode === "slider" ? "Slider starts at" : "Time per open";
    row("lock").firstChild.textContent = settings.lockMode === "slider" ? "Slider starts at" : "Lock for (0 is off)";
  }

  async function add(text) {
    const site = typedSite(text);
    $("#error").textContent = site ? "" : "Type a site like youtube.com";
    if (!site) return;
    const { sites } = await load();
    if (!sites.includes(site)) await chrome.storage.local.set({ sites: [...sites, site].sort() });
    $("#site").value = "";
    if (extrasFor(site)) extrasOpen = site;
    if (settings.showTime) askChrome([site]);
    await draw(); onChange(settings);
  }

  root.onclick = ({ target: b }) => {
    if (b.dataset.tab) open(b.dataset.tab);
    if (!b.dataset.step) return;
    const box = b.parentElement.querySelector("input"), by = +b.dataset.step, size = Math.abs(by);
    const n = +box.value; // land on round numbers: 3 -> 5 -> 10
    box.value = by > 0 ? Math.floor(n / size) * size + size : Math.ceil(n / size) * size - size;
    box.dispatchEvent(new Event("change", { bubbles: true }));
  };
  root.onchange = async ({ target: i }) => {
    const key = i.dataset.key || i.name;
    if (key === "kind") return drawIdle();
    if (!key) return;
    const s = (await load()).settings;
    if (i.type === "checkbox") s[key] = i.checked;
    else if (i.type === "number") {
      if (i.value !== "") s[key] = Math.min(+i.max, Math.max(+i.min, Math.round(+i.value)));
    } else if (i.value.trim()) s[key] = i.value.trim();
    await chrome.storage.local.set({ settings: s });
    await draw(); onChange(settings);
  };
  $(".ask .go").href = FEEDBACK + encodeURIComponent(version);
  if (apps) $("#search").oninput = draw;
  else $("#add").onsubmit = (e) => { e.preventDefault(); add($("#site").value); };

  open(tab);
  await draw();
}
