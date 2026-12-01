import { readFile, writeFile } from "node:fs/promises";
import { createBenchmarkDepot, measurePlan } from "../dist/src/benchmark.js";
import { scheduleArrivalOrder } from "../dist/src/arrival-order.js";
import { scheduleDeadlineAware } from "../dist/src/deadline-aware.js";
import { replanCharging } from "../dist/src/replan.js";

const { scenario, disruptedScenario, currentSlot, outageEndSlot } = createBenchmarkDepot(42);
const plans = {};
for (const [policy, schedule] of Object.entries({ arrival: scheduleArrivalOrder, deadline: scheduleDeadlineAware })) {
  const initial = schedule(scenario);
  const revised = replanCharging(disruptedScenario, initial.filter(a => a.slot < currentSlot), currentSlot, schedule);
  plans[policy] = {};
  for (const [phase, plan] of Object.entries({ initial, revised })) {
    const metrics = measurePlan(phase === "initial" ? scenario : disruptedScenario, plan);
    const grid = scenario.chargers.map(() => Array(Math.max(...scenario.vans.map(v => v.departureSlot))).fill(null));
    const rows = new Map(scenario.chargers.map((c, i) => [c.id, i]));
    for (const assignment of plan) grid[rows.get(assignment.chargerId)][assignment.slot] = assignment.vanId;
    plans[policy][phase] = { metrics, grid };
  }
}
const data = { scenario, currentSlot, outageEndSlot, plans, outages: disruptedScenario.chargers.map(c => c.unavailableSlots ?? []) };
await writeFile(new URL("../docs/data.js", import.meta.url), "const depot = " + JSON.stringify(data) + ";\n");

const readAsset = name => readFile(new URL("../docs/" + name, import.meta.url), "utf8");
const [html, css, snapshot, app] = await Promise.all(["index.html", "style.css", "data.js", "app.js"].map(readAsset));
const standalone = html
  .replace('<link rel="stylesheet" href="style.css">', () => "<style>" + css + "</style>")
  .replace('<script defer src="data.js"></script><script defer src="app.js"></script>', "")
  .replace("</body>", () => "<script>" + snapshot + "\n" + app + "</script></body>");
await writeFile(new URL("../dist/gridslot-dashboard.html", import.meta.url), standalone);
