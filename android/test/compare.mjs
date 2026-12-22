// Checks that Rules.java and rules.js agree on thousands of random situations.
// node compare.mjs make cases.json   then   node compare.mjs check cases.json answers.txt
import fs from "node:fs";
import { stateOf, today, DEFAULTS } from "../../extension/rules.js";
const [, , mode, file, answers] = process.argv;
if (mode === "make") {
  const r = (n) => Math.floor(Math.random() * n), pick = (...x) => x[r(x.length)];
  const base = Date.now(), near = () => pick(0, 1, -1, 59999, 60000, 60001, r(4e6)) * pick(1, -1);
  fs.writeFileSync(file, JSON.stringify(Array.from({ length: 20000 }, () => {
    const d = { settings: {}, sites: ["app"], sessions: {}, usage: { day: pick(today(new Date(base)), "2020-1-1", ""), counts: pick({}, { app: r(12) }) } };
    if (r(2)) d.settings = { extra: pick(true, false), lockMode: pick("fixed", "slider"), lock: pick(0, 1, 10, 60), opens: pick(0, 1, 5, 10) };
    if (!r(3)) { // downtime around now, sometimes over midnight, sometimes ending or starting this very minute
      const t = (off) => { const x = new Date(base + off * 60000); return [x.getHours(), x.getMinutes()].map((n) => String(n).padStart(2, "0")).join(":"); };
      Object.assign(d.settings, { down: !!r(5), downFrom: t(pick(0, -1, 1, r(1440))), downTo: t(pick(0, 1, -1, r(1440))) });
    }
    if (r(4)) { d.sessions.app = { until: base + near(), extraUsed: pick(true, false) }; if (r(2)) d.sessions.app.lock = pick(0, 1, 25); }
    if (!r(4)) d.brk = pick(null, { kind: pick("block", "off"), started: base - 9, until: base + near() });
    return { d, now: base };
  })));
} else {
  const cases = JSON.parse(fs.readFileSync(file)), java = fs.readFileSync(answers, "utf8").trim().split("\n");
  const seen = {}; let bad = 0;
  cases.forEach(({ d, now }, i) => {
    const usage = d.usage.day === today(new Date(now)) ? d.usage : { counts: {} };
    const js = stateOf("app", { ...d, usage, settings: { ...DEFAULTS, ...d.settings } }, now).state;
    seen[js] = (seen[js] || 0) + 1;
    if (js !== java[i]) { bad++; if (bad < 4) console.log("differ", js, java[i], JSON.stringify(d)); }
  });
  console.log(`${cases.length} cases, ${bad} differences`, seen);
  process.exit(bad ? 1 : 0);
}
