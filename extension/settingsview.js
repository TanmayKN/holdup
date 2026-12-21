// The settings form. Every change is saved straight away.
import { load } from "./rules.js";
import { SCREENS } from "./screens.js";

const num = (key, text, min, max, unit) =>
  `<label class="row" data-row="${key}">${text}<span><input type="number" data-key="${key}" min="${min}" max="${max}"> ${unit}</span></label>`;

const HTML = `
  <fieldset><legend>Wait screen</legend><div class="cards">${
    [...Object.entries(SCREENS), ["random", { name: "Surprise me", about: "A different one each time" }]]
      .map(([id, s]) => `<label class="card"><input type="radio" name="screen" value="${id}"><b>${s.name}</b><small>${s.about}</small></label>`).join("")
  }</div>
  ${num("wait", "How long to wait", 3, 300, "sec")}
  <label class="row" data-row="phrase">Sentence to type<input data-key="phrase" maxlength="120"></label></fieldset>
  <fieldset><legend>Time on the site</legend><div class="cards two">
    <label class="card"><input type="radio" name="mode" value="fixed"><b>Fixed time</b><small>The same every time</small></label>
    <label class="card"><input type="radio" name="mode" value="slider"><b>Slider</b><small>You choose each time you open it</small></label></div>
  ${num("minutes", "Minutes per open", 1, 180, "min")}
  ${num("maxMinutes", "Most you can pick", 2, 180, "min")}
  ${num("opens", "Opens per day, per site", 0, 50, "opens")}</fieldset>
  <fieldset><legend>When time is up</legend>
  <label class="row">Offer 1 more minute<input type="checkbox" data-key="extra"></label>
  ${num("lock", "Then lock the site for", 0, 720, "min")}
  <p class="hint">Set the lock to 0 to turn it off.</p></fieldset>`;

export async function mountSettings(root, onChange = () => {}) {
  root.innerHTML = HTML;
  let { settings } = await load();

  function show() {
    root.querySelectorAll("[data-key]").forEach((i) => {
      if (i.type === "checkbox") i.checked = settings[i.dataset.key];
      else i.value = settings[i.dataset.key];
    });
    root.querySelectorAll("[type=radio]").forEach((r) => (r.checked = settings[r.name] === r.value));
    const row = (k) => root.querySelector(`[data-row=${k}]`);
    row("phrase").hidden = !["type", "random"].includes(settings.screen);
    row("maxMinutes").hidden = settings.mode !== "slider";
    row("minutes").firstChild.textContent = settings.mode === "slider" ? "Slider starts at" : "Minutes per open";
  }
  root.onchange = async ({ target: i }) => {
    const key = i.dataset.key || i.name;
    settings = (await load()).settings;
    if (i.type === "checkbox") settings[key] = i.checked;
    else if (i.type === "number") {
      if (i.value !== "") settings[key] = Math.min(+i.max, Math.max(+i.min, Math.round(+i.value)));
    } else if (i.value.trim()) settings[key] = i.value.trim();
    await chrome.storage.local.set({ settings });
    show();
    onChange(settings, key);
  };
  show();
}
