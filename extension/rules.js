// The rules: which sites are paused, and what state each one is in right now.
export const DEFAULTS = {
  screen: "bars",      // which wait screen, see screens.js ("random" = surprise me)
  wait: 10,            // seconds to wait before a site can open
  mode: "fixed",       // "fixed" = always `minutes`, "slider" = pick up to `maxMinutes`
  minutes: 5,
  maxMinutes: 30,
  extra: true,         // offer 1 more minute when time is up
  lock: 10,            // minutes locked after each use, 0 = off
  opens: 10,           // opens per day, per site
  phrase: "I am choosing to open this",
};
const GRACE = 60000; // how long the "1 more minute" offer stays up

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

// open -> ended ("1 more minute?") -> locked -> wait, or done for the day
export function stateOf(site, s, now = Date.now()) {
  const last = s.sessions[site]; // { until, extraUsed }
  if (last) {
    if (now < last.until) return { state: "open", until: last.until };
    if (s.settings.extra && !last.extraUsed && now < last.until + GRACE)
      return { state: "ended", until: last.until + GRACE };
    const lockEnd = last.until + s.settings.lock * 60000;
    if (now < lockEnd) return { state: "locked", until: lockEnd };
  }
  const used = s.usage.counts[site] || 0;
  return { state: used >= s.settings.opens ? "done" : "wait", used };
}

async function saveSession(site, s, until, extraUsed) {
  s.sessions[site] = { until, extraUsed };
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
  if (stateOf(site, s).state !== "ended") return false;
  await saveSession(site, s, Date.now() + 60000, true);
  return true;
}

// Turned the extra minute down, so the lock starts now
export async function finish(site) {
  const s = await load();
  if (stateOf(site, s).state === "ended") await saveSession(site, s, Date.now(), true);
}
