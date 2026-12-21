import "./shim.js";
import { mountPanel } from "../../extension/panel.js";

const setup = document.getElementById("setup"), panel = document.getElementById("panel");
document.getElementById("info").onclick = () => Native.openAppInfo();
document.getElementById("turnOn").onclick = () => Native.openAccessibility();

let apps, wasOn;
window.refresh = () => {
  const on = Native.isOn();
  setup.hidden = on; panel.hidden = !on;
  if (!on) { wasOn = false; return; }
  if (!wasOn) apps = JSON.parse(Native.apps());
  const tab = panel.querySelector("[data-tab][aria-pressed=true]")?.dataset.tab;
  wasOn = true;
  mountPanel(panel, { apps, tab });
};
refresh();
setInterval(() => { if (setup.hidden !== Native.isOn()) refresh(); }, 1000); // notices the switch being flipped
