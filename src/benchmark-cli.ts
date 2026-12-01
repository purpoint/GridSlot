import { REPLAN_SAMPLES, REPLAN_WARMUPS, runBenchmark } from "./benchmark.js";

const { seed, depot, results } = runBenchmark(process.argv[2] === undefined ? undefined : Number(process.argv[2]));
const { scenario, currentSlot, outageEndSlot, outageChargerCount } = depot;
const vanCount = scenario.vans.length;
console.log(`Seed ${seed}, ${vanCount} vans, ${scenario.chargers.length} chargers, ${scenario.depotPowerLimitWatts / 1_000} kW cap`);
console.log(`Outage on chargers 1–${outageChargerCount} in slots ${currentSlot}–${outageEndSlot - 1}`);
console.log(`Median replanning time from ${REPLAN_SAMPLES} measurements per policy after ${REPLAN_WARMUPS} warmups\n`);

console.table(results.flatMap(({ name, undisturbed, afterOutage, medianReplanMs }) => (
  [
    { phase: "Undisturbed", metrics: undisturbed, time: "—" },
    { phase: "After replan", metrics: afterOutage, time: medianReplanMs.toFixed(3) },
  ].map(({ phase, metrics, time }) => ({
    Policy: name,
    Plan: phase,
    "On-time departures": `${metrics.onTimeDepartures}/${vanCount}`,
    "Shortfall (W-min)": metrics.energyShortfallWattMinutes,
    "Peak (W)": metrics.peakPowerWatts,
    "Median replan (ms)": time,
  }))
)));
