import "./shim.js";
import { mountPanel } from "../../extension/panel.js";

const setup = document.getElementById("setup"), panel = document.getElementById("panel");
document.getElementById("info").onclick = () => Native.openAppInfo();
document.getElementById("turnOn").onclick = () => Native.openAccessibility();

const access = document.getElementById("access");
document.getElementById("allow").onclick = () => Native.openNotificationAccess();
const checkAccess = (settings) => { access.hidden = !settings?.island || Native.islandOn(); };

let apps, wasOn;
window.refresh = () => {
  const on = Native.isOn();
  setup.hidden = on; panel.hidden = !on;
  checkAccess(on && JSON.parse(Native.load()).settings);
  if (!on) { wasOn = false; return; }
  if (!wasOn) apps = JSON.parse(Native.apps());
  const tab = panel.querySelector("[data-tab][aria-pressed=true]")?.dataset.tab;
  wasOn = true;
  mountPanel(panel, { apps, tab, version: `Android ${Native.version()}`, onChange: checkAccess });
};
refresh();
setInterval(() => { if (setup.hidden !== Native.isOn()) refresh(); else if (!access.hidden && Native.islandOn()) access.hidden = true; }, 1000); // notices the switch being flipped
