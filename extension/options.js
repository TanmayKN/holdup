import { load } from "./rules.js";
import { mountPanel } from "./panel.js";
import { mountPause } from "./pauseview.js";

let stop = () => {};
async function preview(settings) {
  stop();
  stop = await mountPause(document.getElementById("root"), {
    site: "example.com", preview: settings, onGo() {}, onLeave: () => preview(settings),
  });
}
await mountPanel(document.getElementById("panel"), { tab: "settings", onChange: preview });
preview((await load()).settings);
