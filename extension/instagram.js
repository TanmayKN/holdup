// The Instagram switch: hide Reels. Runs only on instagram.com and does nothing while it is off.
{
  let on = false;

  async function apply() {
    const { settings, sites } = await chrome.storage.local.get({ settings: {}, sites: [] });
    on = !!settings.igReels && sites.some((s) => /(^|\.)instagram\.com$/.test(s));
    document.documentElement.classList.toggle("holdup-reels", on);
    tidy();
  }

  function tidy() {
    if (!on) return;
    // A Reel opened from a link shows as one post, without the endless feed
    const one = location.pathname.match(/^\/(?:[\w.]+\/)?reels?\/([\w-]{6,})\/?$/);
    if (one) return location.replace(`/p/${one[1]}/`);
    if (/^\/reels\/?$/.test(location.pathname)) location.replace("/");
  }

  apply();
  chrome.storage.onChanged.addListener((c) => { if (c.settings || c.sites) apply(); });
  setInterval(tidy, 500); // Instagram changes page without reloading
}
