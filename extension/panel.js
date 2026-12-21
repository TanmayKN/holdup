// The panel behind the toolbar icon: your sites and all the settings.
// Every change is saved straight away.
import { load, cleanSite, matchSite } from "./rules.js";
import { SCREENS } from "./screens.js";

const number = (key, text, min, max, step, unit) => `
  <div class="row" data-row="${key}"><label for="n-${key}">${text}</label><span class="step">
  <button type="button" data-step="-${step}" aria-label="Less">−</button>
  <input type="number" id="n-${key}" data-key="${key}" min="${min}" max="${max}"><small>${unit}</small>
  <button type="button" data-step="${step}" aria-label="More">+</button></span></div>`;
const choice = (key, text) => `
  <div class="row" role="radiogroup" aria-label="${text}"><span>${text}</span><span class="seg">
  <label><input type="radio" name="${key}" value="fixed">Fixed</label>
  <label><input type="radio" name="${key}" value="slider">Slider</label></span></div>`;
const chip = (id, name) => `<label><input type="radio" name="screen" value="${id}">${name}</label>`;

const HTML = `
  <nav><button data-tab="sites">Sites</button><button data-tab="settings">Settings</button></nav>
  <div data-page="sites">
    <button id="addThis" class="solid" hidden></button>
    <form id="add"><input id="site" aria-label="Site to pause" placeholder="Add a site, like youtube.com" autocomplete="off" spellcheck="false"><button>Add</button></form>
    <p id="error" role="alert"></p>
    <ul id="list"></ul><p class="empty">No sites yet.</p>
  </div>
  <div data-page="settings">
    <h2>Wait screen</h2>
    <div class="chips">${Object.entries(SCREENS).map(([id, s]) => chip(id, s.name)).join("")}${chip("random", "Surprise me")}</div>
    ${number("wait", "Wait", 3, 300, 5, "sec")}
    <div class="row" data-row="phrase"><label for="phrase">Sentence</label><input id="phrase" data-key="phrase" maxlength="120"></div>
    <h2>Time on the site</h2>
    ${choice("mode", "Choose time with")}
    ${number("minutes", "", 1, 180, 1, "min")}
    ${number("maxMinutes", "Slider goes up to", 2, 180, 5, "min")}
    ${number("opens", "Opens per day", 0, 50, 1, "")}
    <h2>When time is up</h2>
    <div class="row"><label for="extra">Offer 1 more minute</label><input type="checkbox" class="switch" id="extra" data-key="extra"></div>
    ${choice("lockMode", "Choose lock with")}
    ${number("lock", "", 0, 720, 5, "min")}
    ${number("maxLock", "Slider goes up to", 2, 720, 10, "min")}
  </div>`;

export async function mountPanel(root, { tabUrl, tab = "sites", onChange = () => {} } = {}) {
  root.classList.add("panel");
  root.innerHTML = HTML;
  const $ = (q) => root.querySelector(q);
  let settings;

  function open(name) {
    root.querySelectorAll("[data-page]").forEach((p) => (p.hidden = p.dataset.page !== name));
    root.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === name));
  }

  async function draw() {
    const s = await load();
    settings = s.settings;
    const here = /^https?:/.test(tabUrl || "") ? cleanSite(tabUrl) : null;
    $("#addThis").hidden = !here || !!matchSite(tabUrl, s.sites);
    $("#addThis").textContent = `Pause ${here}`;
    $("#addThis").onclick = () => add(here);
    $(".empty").hidden = s.sites.length > 0;
    $("#list").replaceChildren(...s.sites.map((site) => {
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
      return li;
    }));

    root.querySelectorAll("[data-key]").forEach((i) => {
      if (i.type === "checkbox") i.checked = settings[i.dataset.key];
      else i.value = settings[i.dataset.key];
    });
    root.querySelectorAll("[type=radio]").forEach((r) => (r.checked = settings[r.name] === r.value));
    const row = (k) => $(`[data-row=${k}]`);
    row("phrase").hidden = !["type", "random"].includes(settings.screen);
    row("maxMinutes").hidden = settings.mode !== "slider";
    row("maxLock").hidden = settings.lockMode !== "slider";
    row("minutes").firstChild.textContent = settings.mode === "slider" ? "Slider starts at" : "Time per open";
    row("lock").firstChild.textContent = settings.lockMode === "slider" ? "Slider starts at" : "Lock for (0 is off)";
  }

  async function add(text) {
    const site = cleanSite(text);
    $("#error").textContent = site ? "" : "Type a site like youtube.com";
    if (!site) return;
    const { sites } = await load();
    if (!sites.includes(site)) await chrome.storage.local.set({ sites: [...sites, site].sort() });
    $("#site").value = "";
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
    if (!key) return;
    const s = (await load()).settings;
    if (i.type === "checkbox") s[key] = i.checked;
    else if (i.type === "number") {
      if (i.value !== "") s[key] = Math.min(+i.max, Math.max(+i.min, Math.round(+i.value)));
    } else if (i.value.trim()) s[key] = i.value.trim();
    await chrome.storage.local.set({ settings: s });
    await draw(); onChange(settings);
  };
  $("#add").onsubmit = (e) => { e.preventDefault(); add($("#site").value); };

  open(tab);
  await draw();
}
