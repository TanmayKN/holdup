import { mountPanel } from "./panel.js";

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
mountPanel(document.getElementById("panel"), { tabUrl: tab?.url, version: `Chrome ${chrome.runtime.getManifest().version}` });
