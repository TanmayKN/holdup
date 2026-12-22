// The YouTube switches: hide Shorts, hide thumbnails, no autoplay.
// Runs only on youtube.com and does nothing while all three are off, or YouTube is not on your list.
{
  let set = {};
  const page = document.documentElement;

  async function apply() {
    const { settings, sites } = await chrome.storage.local.get({ settings: {}, sites: [] });
    set = sites.some((s) => /(^|\.)youtube\.com$/.test(s)) ? settings : {};
    page.classList.toggle("holdup-shorts", !!set.ytShorts);
    page.classList.toggle("holdup-thumbs", !!set.ytThumbs);
    tidy();
  }

  function tidy() {
    // A Short opened from a link plays as a normal video, without the endless feed
    const short = set.ytShorts && location.pathname.match(/^\/shorts\/([\w-]+)/);
    if (short) return location.replace("/watch?v=" + short[1]);
    if (set.ytShorts && location.pathname === "/shorts") return location.replace("/");
    // Switch off the player's own autoplay button, which YouTube likes to turn back on
    if (set.ytAutoplay) document.querySelector('.ytp-autonav-toggle-button[aria-checked="true"]')?.click();
  }

  apply();
  chrome.storage.onChanged.addListener((c) => { if (c.settings || c.sites) apply(); });
  document.addEventListener("yt-navigate-finish", tidy); // YouTube changes page without reloading
  setInterval(tidy, 1000);
}
