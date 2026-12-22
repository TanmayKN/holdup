// The small timer at the bottom of a site on your list: how long you've spent there today.
// Clicks go straight through it. Turn it off with "Show time spent" in Settings.
if (!globalThis.holdupTimer) {
  globalThis.holdupTimer = true;
  const host = location.hostname.replace(/^www\./, "");
  const box = document.createElement("div");
  box.id = "holdup-timer";
  box.style.cssText = "all:initial;position:fixed;left:0;right:0;bottom:14px;z-index:2147483647;pointer-events:none;text-align:center";
  const root = box.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    span { display: inline-flex; align-items: center; gap: 9px; padding: 7px 15px 7px 8px; border-radius: 99px;
      background: #1d2340; color: #fff; font: 600 14px/1.3 system-ui, sans-serif; font-variant-numeric: tabular-nums;
      box-shadow: 0 0 0 1.5px #ffffff59, 0 4px 18px #0006; }
    i { width: 22px; height: 22px; border-radius: 7px; background: #ffc845; display: flex; justify-content: center; align-items: center; gap: 3px; }
    i::before, i::after { content: ""; width: 3.5px; height: 11px; border-radius: 1.5px; background: #1f1d1a; }
    @media print { span { display: none; } }</style><span><i></i><b style="font-weight:600"></b></span>`;
  const words = root.querySelector("b");
  let s = {}, timer;

  const text = (ms) => {
    const m = Math.floor(ms / 60000), h = Math.floor(m / 60);
    return !m ? "Less than 1 min" : !h ? `${m} min` : m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  };

  function show() {
    const site = s.sites.find((x) => host === x || host.endsWith("." + x));
    if (!site || s.settings.showTime === false) return box.remove();
    const d = new Date(), day = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    // saved time, plus the stretch background.js is still counting
    const saved = s.spent.day === day ? s.spent.ms[site] || 0 : 0;
    const now = s.seg?.site === site ? Math.min(60000, Math.max(0, Date.now() - s.seg.start)) : 0;
    const t = `${text(saved + now)} on ${site} today`;
    if (words.textContent !== t) words.textContent = t;
    if (!box.isConnected) document.documentElement.append(box);
  }

  async function read() {
    try {
      s = await chrome.storage.local.get({ settings: {}, sites: [], spent: { day: "", ms: {} }, seg: null });
      show();
    } catch { clearInterval(timer); box.remove(); } // HoldUp was updated or removed
  }
  read();
  chrome.storage.onChanged.addListener(read);
  timer = setInterval(() => (chrome.runtime?.id ? s.sites && show() : read()), 1000);
}
