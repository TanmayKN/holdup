import { load, matchSite } from "./rules.js";
import { mountPause } from "./pauseview.js";
import { showIntro } from "./intro.js";

const page = document.querySelector(".pause");
page.dataset.theme = localStorage.theme || "mist"; // straight away, so the wrong colours never flash

const url = new URLSearchParams(location.search).get("u") || "";
const root = document.getElementById("root");
const { sites, settings } = await load();
const site = matchSite(url, sites);
page.dataset.theme = localStorage.theme = settings.theme;

const down = (s = {}) => [s.down, s.downFrom, s.downTo].join();
chrome.storage.onChanged.addListener((c) => {
  if (c.brk || (c.settings && down(c.settings.oldValue) !== down(c.settings.newValue))) location.reload();
});

if (site) {
  await showIntro(root, site); // only the first time
  mountPause(root, {
    site,
    onGo: () => location.replace(url),
    async onLeave() {
      const tab = await chrome.tabs.getCurrent();
      await chrome.tabs.create({});
      chrome.tabs.remove(tab.id);
    },
  });
} else if (/^https?:/.test(url)) {
  location.replace(url); // it was taken off the list
}
