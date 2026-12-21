import "./shim.js";
import { mountPause } from "../../extension/pauseview.js";

mountPause(document.getElementById("root"), {
  site: Native.app(), name: Native.name(), noun: "app",
  onGo: () => Native.go(), onLeave: () => Native.leave(),
});
