import { load } from "./rules.js";
import { mountSettings } from "./settingsview.js";
import { mountPause } from "./pauseview.js";

let stop = () => {};
async function preview(settings) {
  stop();
  stop = await mountPause(document.getElementById("root"), {
    site: "example.com", preview: settings, onGo() {}, onLeave: () => preview(settings),
  });
}
await mountSettings(document.getElementById("form"), preview);
preview((await load()).settings);
