import { load, cleanSite, matchSite } from "./rules.js";

const $ = (id) => document.getElementById(id);
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

async function add(text) {
  const site = cleanSite(text);
  $("error").textContent = site ? "" : "Type a site like youtube.com";
  if (!site) return;
  const { sites } = await load();
  if (!sites.includes(site)) await chrome.storage.local.set({ sites: [...sites, site].sort() });
  $("site").value = "";
  draw();
}

async function draw() {
  const { sites, settings, usage } = await load();
  const here = /^https?:/.test(tab?.url || "") ? cleanSite(tab.url) : null;
  $("addThis").hidden = !here || !!matchSite(tab.url, sites);
  $("addThis").textContent = `Pause ${here}`;
  $("addThis").onclick = () => add(here);
  $("list").replaceChildren(...sites.map((site) => {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = site;
    const used = document.createElement("small");
    used.textContent = `${usage.counts[site] || 0} of ${settings.opens}`;
    const x = document.createElement("button");
    x.textContent = "Remove";
    x.setAttribute("aria-label", `Remove ${site}`);
    x.onclick = async () => {
      const s = await load();
      await chrome.storage.local.set({ sites: s.sites.filter((v) => v !== site) });
      draw();
    };
    li.append(name, used, x);
    return li;
  }));
}

$("add").onsubmit = (e) => { e.preventDefault(); add($("site").value); };

$("settings").onclick = () => chrome.runtime.openOptionsPage();
draw();
