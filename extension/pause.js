import { load, matchSite } from "./rules.js";
import { mountPause } from "./pauseview.js";

const url = new URLSearchParams(location.search).get("u") || "";
const root = document.getElementById("root");
const site = matchSite(url, (await load()).sites);

chrome.storage.onChanged.addListener((c) => { if (c.brk) location.reload(); });

if (site) {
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
