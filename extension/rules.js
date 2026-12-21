// The rules: which sites are paused, and what state each one is in right now.
export const DEFAULTS = {
  screen: "bars",      // which wait screen, see screens.js ("random" = surprise me)
  wait: 10,            // seconds to wait before a site can open
  mode: "fixed",       // "fixed" = always `minutes`, "slider" = pick up to `maxMinutes`
  minutes: 5,
  maxMinutes: 30,
  extra: true,         // offer 1 more minute when time is up
  lockMode: "fixed",   // "fixed" = always `lock`, "slider" = pick up to `maxLock` when time is up
  lock: 10,            // minutes locked after each use, 0 = off
  maxLock: 60,
  opens: 10,           // opens per day, per site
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

export async function load() {
  const s = await chrome.storage.local.get({
    settings: {}, sites: [], usage: { day: "", counts: {} }, sessions: {},
  });
  s.settings = { ...DEFAULTS, ...s.settings };
  if (s.usage.day !== today()) s.usage = { day: today(), counts: {} };
  return s;
}

// open -> ended (1 more minute? how long to lock?) -> locked -> wait, or done for the day
export function stateOf(site, s, now = Date.now()) {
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
