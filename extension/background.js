import { load, matchSite, stateOf, today } from "./rules.js";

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

chrome.alarms.onAlarm.addListener((a) => { if (a.name !== "beat") checkAllTabs(); }); // time is up
chrome.runtime.onStartup.addListener(checkAllTabs);
chrome.storage.onChanged.addListener((c) => { if (c.sites || c.brk) checkAllTabs(); });

// Time spent today: counts while a listed site is the tab you're looking at.
// `seg` is the stretch being counted. The "beat" alarm saves it every 30 seconds,
// so sleeping the computer or closing Chrome can't add or lose more than a minute.
let queue = Promise.resolve();
const track = () => (queue = queue.then(trackNow).catch(console.error));

async function trackNow() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const focused = tab && (await chrome.windows.get(tab.windowId)).focused;
  const s = await load();
  const site = focused ? matchSite(tab.url, s.sites) : null;
  const { seg } = await chrome.storage.local.get({ seg: null });
  const now = Date.now(), save = { seg: site ? { site, start: now } : null };
  if (seg) {
    s.spent.ms[seg.site] = (s.spent.ms[seg.site] || 0) + Math.min(60000, Math.max(0, now - seg.start));
    save.spent = { day: today(), ms: s.spent.ms };
  }
  await chrome.storage.local.set(save);
  if (site) {
    if (!(await chrome.alarms.get("beat"))) await chrome.alarms.create("beat", { periodInMinutes: 0.5 });
  } else await chrome.alarms.clear("beat");
}

chrome.tabs.onActivated.addListener(track);
chrome.tabs.onRemoved.addListener(track);
chrome.tabs.onUpdated.addListener((id, c) => { if (c.url || c.status === "complete") track(); });
chrome.windows.onFocusChanged.addListener(track);
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "beat") track(); });
// Chrome was closed: don't count the gap
chrome.runtime.onStartup.addListener(() => { queue = queue.then(() => chrome.storage.local.set({ seg: null })); track(); });
