import { load, matchSite, stateOf, today, askFor } from "./rules.js";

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
chrome.storage.onChanged.addListener((c) => {
  if (c.sites || c.brk || c.settings) checkAllTabs();
  if (c.settings) setDowntime();
});

// Wake up when downtime starts, to lock tabs that are already open
async function setDowntime() {
  const { settings: { down, downFrom } } = await load();
  if (!down) return chrome.alarms.clear("down");
  const next = new Date();
  next.setHours(+downFrom.slice(0, 2), +downFrom.slice(3), 0, 250);
  if (next <= Date.now()) next.setDate(next.getDate() + 1);
  await chrome.alarms.create("down", { when: +next });
}
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "down") setDowntime(); }); // and again tomorrow
chrome.runtime.onStartup.addListener(setDowntime);
chrome.runtime.onInstalled.addListener(setDowntime);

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

// The small timer on the site itself (timer.js). It can only run on sites Chrome has your OK for.
let timers = Promise.resolve();
const setTimers = () => (timers = timers.then(setTimersNow).catch(console.error));

async function setTimersNow() {
  const { sites } = await load(), matches = [];
  for (const site of sites) {
    const origins = askFor(site);
    if (origins.length && (await chrome.permissions.contains({ origins }))) matches.push(...origins);
  }
  // Give back access to sites you took off the list
  const { origins = [] } = await chrome.permissions.getAll();
  const extra = origins.filter((o) => !matches.includes(o) && !chrome.runtime.getManifest().content_scripts.some((c) => c.matches.includes(o)));
  if (extra.length) await chrome.permissions.remove({ origins: extra }).catch(() => {});

  await chrome.scripting.unregisterContentScripts({ ids: ["timer"] }).catch(() => {}); // not there the first time
  if (!matches.length) return;
  await chrome.scripting.registerContentScripts([{ id: "timer", matches, js: ["timer.js"], runAt: "document_idle" }]);
  for (const t of await chrome.tabs.query({ url: matches }))
    chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["timer.js"] }).catch(() => {}); // error pages
}
chrome.runtime.onInstalled.addListener(setTimers);
chrome.runtime.onStartup.addListener(setTimers);
chrome.permissions.onAdded.addListener(setTimers);
chrome.permissions.onRemoved.addListener(setTimers);
chrome.storage.onChanged.addListener((c) => { if (c.sites) setTimers(); });
