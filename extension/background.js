import { load, matchSite, stateOf } from "./rules.js";

async function check(tabId, url) {
  const s = await load();
  const site = matchSite(url, s.sites);
  if (!site || stateOf(site, s).state === "open") return;
  const page = chrome.runtime.getURL("pause.html") + "?u=" + encodeURIComponent(url);
  chrome.tabs.update(tabId, { url: page }).catch(() => {}); // tab may be gone
}

async function checkAllTabs() {
  for (const t of await chrome.tabs.query({})) check(t.id, t.url);
}

const onNav = (d) => { if (d.frameId === 0) check(d.tabId, d.url); };
chrome.webNavigation.onBeforeNavigate.addListener(onNav);
chrome.webNavigation.onCommitted.addListener(onNav);           // redirects, back button
chrome.webNavigation.onHistoryStateUpdated.addListener(onNav); // in-page navigation

chrome.alarms.onAlarm.addListener(checkAllTabs); // time is up
chrome.runtime.onStartup.addListener(checkAllTabs);
chrome.storage.onChanged.addListener((c) => { if (c.sites || c.brk) checkAllTabs(); });
