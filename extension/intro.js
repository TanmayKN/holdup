// The explainer you see once, the first time you open a paused site. It uses your own settings.
import { load, stateOf } from "./rules.js";

function steps(site, s) {
  const then = s.lockMode === "slider" ? "Then it locks for as long as you pick."
    : s.lock ? `Then it locks for ${s.lock} minutes.` : "Then you decide if you really need more.";
  return [
    ["Wait", `Think for ${s.wait} seconds before ${site} opens.`],
    ["Use it", s.mode === "slider" ? `Pick how long you want, up to ${s.maxMinutes} minutes.` : `You get ${s.minutes} minutes each time.`],
    ["Time's up", then],
  ];
}

export async function showIntro(root, site) {
  const s = await load();
  const { introSeen } = await chrome.storage.local.get({ introSeen: false });
  if (introSeen || stateOf(site, s).state !== "wait") return;
  root.closest(".pause").dataset.theme = s.settings.theme;
  root.innerHTML = `<div class="intro"><h1>Here's how HoldUp works</h1><ol></ol>
    <button class="solid">Got it</button><p class="note">Change any of this from the HoldUp icon in your toolbar</p></div>`;
  for (const [name, text] of steps(site, s.settings)) {
    const li = document.createElement("li"), b = document.createElement("b"), p = document.createElement("p");
    b.textContent = name; p.textContent = text;
    li.append(b, p); root.querySelector("ol").append(li);
  }
  const button = root.querySelector("button");
  button.focus({ focusVisible: false });
  await new Promise((done) => { button.onclick = done; });
  await chrome.storage.local.set({ introSeen: true });
}
