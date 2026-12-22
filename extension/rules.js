// The rules: which sites are paused, and what state each one is in right now.
export const DEFAULTS = {
  screen: "bars",      // which wait screen, see screens.js ("random" = surprise me)
  theme: "mist",       // mist, sunny, sunset, forest or night. The colours are in pause.css
  wait: 10,            // seconds to wait before a site can open
  mode: "fixed",       // "fixed" = always `minutes`, "slider" = pick up to `maxMinutes`
  minutes: 5,
  maxMinutes: 30,
  extra: true,         // offer 1 more minute when time is up
  lockMode: "fixed",   // "fixed" = always `lock`, "slider" = pick up to `maxLock` when time is up
  lock: 10,            // minutes locked after each use, 0 = off
  maxLock: 60,
  showTime: true,      // show today's time at the bottom of the site and the wait screen
  opens: 10,           // opens per day, per site
  down: false,         // downtime: lock everything every day between these two times
  downFrom: "22:00",
  downTo: "07:00",
  island: false,       // Android only: also block the app's island once you leave it
  ytShorts: false,     // the YouTube switches, Chrome only. See youtube.js
  ytThumbs: false,
  ytAutoplay: false,
  igReels: false,      // the Instagram switch, Chrome only. See instagram.js
  phrase: "I am choosing to open this",
};
const GRACE = 60000; // how long the "Time's up" choices stay up

export function today(d = new Date()) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// "https://www.YouTube.com/feed" -> "youtube.com", or null if it isn't a site
export function cleanSite(text) {
  try {
    const t = text.trim();
    const url = new URL(/^[a-z-]+:\/\//i.test(t) ? t : "https://" + t);
    if (!/^https?:$/.test(url.protocol)) return null;
    const host = url.hostname.replace(/^www\./, "");
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

// Which paused site does this URL belong to? Subdomains count.
export function matchSite(url, sites) {
  const host = cleanSite(url || "");
  if (!host) return null;
  return sites.find((s) => host === s || host.endsWith("." + s)) || null;
}

// 65000 -> "1:05", 3665000 -> "1:01:05"
export function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), two = (n) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

// Chrome asks you before the timer can show on a site. YouTube and Instagram are allowed from the start
export const askFor = (site) => /^(www\.|m\.)?(youtube|instagram)\.com$/.test(site) ? [] : [`*://${site}/*`, `*://*.${site}/*`];

// What you type in the box: "insta" -> "instagram.com", "reddit" -> "reddit.com"
const SHORT = { insta: "instagram", ig: "instagram", yt: "youtube", fb: "facebook", snap: "snapchat" };
export function typedSite(text) {
  const t = text.trim().toLowerCase();
  return cleanSite(/^[a-z0-9-]+$/.test(t) ? (SHORT[t] || t) + ".com" : text);
}

export async function load() {
  const s = await chrome.storage.local.get({
    settings: {}, sites: [], usage: { day: "", counts: {} }, sessions: {}, brk: null, spent: { day: "", ms: {} },
  });
  s.settings = { ...DEFAULTS, ...s.settings };
  if (s.usage.day !== today()) s.usage = { day: today(), counts: {} };
  if (s.spent.day !== today()) s.spent = { day: today(), ms: {} };
  return s;
}

// 0 -> "Less than 1 min", 125000 -> "2 min", 3900000 -> "1 h 5 min"
export function timeText(ms) {
  const m = Math.floor((ms || 0) / 60000), h = Math.floor(m / 60);
  return !m ? "Less than 1 min" : !h ? `${m} min` : m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

// A break is { kind, started, until }.
// kind "block" locks every site on the list, "off" switches HoldUp off.
export function onBreak(s, now = Date.now()) {
  return s.brk && now < s.brk.until ? s.brk : null;
}
export const canUndo = (b, now = Date.now()) => b.kind === "off" || now < b.started + 60000;

export async function startBreak(kind, minutes) {
  const started = Date.now(), until = started + minutes * 60000;
  await chrome.storage.local.set({ brk: { kind, started, until } });
  await chrome.alarms.create("break", { when: until + 250 });
}
// Blocking breaks can only be undone in the first minute
export async function endBreak() {
  const b = onBreak(await load());
  if (b && canUndo(b)) await chrome.storage.local.set({ brk: null });
}

// Is it downtime? Then this is when it ends, otherwise 0. It can run past midnight
export function downtimeEnd(set, now = Date.now()) {
  const [from, to] = [set.downFrom, set.downTo].map((t) => +t.slice(0, 2) * 60 + +t.slice(3));
  const d = new Date(now), m = d.getHours() * 60 + d.getMinutes();
  if (!set.down || !(from < to ? m >= from && m < to : from > to && (m >= from || m < to))) return 0;
  if (m >= to) d.setDate(d.getDate() + 1);
  return d.setHours(Math.floor(to / 60), to % 60, 0, 0);
}
export const clockTime = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// open -> ended (1 more minute? how long to lock?) -> locked -> wait, or done for the day
export function stateOf(site, s, now = Date.now()) {
  if (onBreak(s, now)) // a break beats everything else
    return { state: s.brk.kind === "off" ? "open" : "locked", until: s.brk.until, onBreak: true };
  const down = downtimeEnd(s.settings, now);
  if (down) return { state: "locked", until: down, downtime: true };
  const last = s.sessions[site]; // { until, extraUsed, lock }, lock is set once it is decided
  if (last) {
    if (now < last.until) return { state: "open", until: last.until };
    const canExtra = s.settings.extra && !last.extraUsed;
    const canPick = s.settings.lockMode === "slider";
    if (last.lock == null && (canExtra || canPick) && now < last.until + GRACE)
      return { state: "ended", until: last.until + GRACE, canExtra, canPick };
    const lockEnd = last.until + (last.lock ?? s.settings.lock) * 60000;
    if (now < lockEnd) return { state: "locked", until: lockEnd };
  }
  const used = s.usage.counts[site] || 0;
  return { state: used >= s.settings.opens ? "done" : "wait", used };
}

async function saveSession(site, s, until, extraUsed, lock) {
  s.sessions[site] = { until, extraUsed, lock };
  await chrome.storage.local.set({ usage: s.usage, sessions: s.sessions });
  if (until > Date.now()) await chrome.alarms.create("end:" + site, { when: until + 250 });
}

// Spend one of today's opens
export async function openSite(site, minutes) {
  const s = await load();
  if (stateOf(site, s).state !== "wait") return false;
  const most = s.settings.mode === "slider" ? s.settings.maxMinutes : s.settings.minutes;
  minutes = Math.min(most, Math.max(1, minutes));
  s.usage.counts[site] = (s.usage.counts[site] || 0) + 1;
  await saveSession(site, s, Date.now() + minutes * 60000, false);
  return true;
}

// One extra minute, once per use
export async function oneMoreMinute(site) {
  const s = await load();
  if (!stateOf(site, s).canExtra) return false;
  await saveSession(site, s, Date.now() + 60000, true);
  return true;
}

// Lock now, for the time picked on the slider or the time in settings
export async function lockNow(site, minutes) {
  const s = await load();
  const now = stateOf(site, s);
  if (now.state !== "ended") return;
  const lock = now.canPick ? Math.min(s.settings.maxLock, Math.max(1, minutes)) : s.settings.lock;
  await saveSession(site, s, Date.now(), true, lock);
}
