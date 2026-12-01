import assert from "node:assert/strict";
import { test } from "node:test";
import { BENCHMARK_SEED, createBenchmarkDepot, measurePlan, runBenchmark } from "../src/benchmark.js";
import type { ChargingPlan, Scenario } from "../src/scenario.js";

test("generates the same 80-van workload and outage for a repeated seed", () => {
  const depot = createBenchmarkDepot();
  assert.deepEqual(createBenchmarkDepot(BENCHMARK_SEED), depot);
  assert.notDeepEqual(createBenchmarkDepot(BENCHMARK_SEED + 1).scenario, depot.scenario);
  assert.equal(depot.scenario.vans.length, 80);
  assert.equal(depot.scenario.chargers.length, 20);
  assert.deepEqual(depot.disruptedScenario.vans, depot.scenario.vans);
  assert.equal(depot.disruptedScenario.depotPowerLimitWatts, depot.scenario.depotPowerLimitWatts);
  for (const [index, charger] of depot.disruptedScenario.chargers.entries()) {
    const original = depot.scenario.chargers[index];
    if (index < 10) {
      assert.deepEqual(charger, { ...original, unavailableSlots: [16, 17, 18, 19, 20, 21, 22, 23] });
    } else {
      assert.deepEqual(charger, original);
    }
  }
  assert.throws(() => createBenchmarkDepot(-1), RangeError);
});

test("counts each van's shortfall separately and uses simultaneous power for the peak", () => {
  const scenario: Scenario = {
    depotPowerLimitWatts: 10_000,
    vans: [
      { id: "a", arrivalSlot: 0, departureSlot: 2, requiredEnergyWattMinutes: 50_000 },
      { id: "b", arrivalSlot: 0, departureSlot: 2, requiredEnergyWattMinutes: 150_000 },
    ],
    chargers: [{ id: "fast", powerWatts: 6_000 }, { id: "slow", powerWatts: 4_000 }],
  };
  const plan: ChargingPlan = [
    { slot: 1, vanId: "b", chargerId: "slow" },
    { slot: 0, vanId: "a", chargerId: "fast" },
    { slot: 0, vanId: "b", chargerId: "slow" },
  ];

  assert.deepEqual(measurePlan(scenario, plan), {
    onTimeDepartures: 1,
    energyShortfallWattMinutes: 30_000,
    peakPowerWatts: 10_000,
  });
  assert.throws(() => measurePlan({ ...scenario, depotPowerLimitWatts: 9_999 }, plan), /Invalid benchmark plan/);
});

test("benchmarks both policies with reproducible outcomes and measured durations", () => {
  const { results } = runBenchmark();
  assert.deepEqual(results.map(({ name, undisturbed, afterOutage }) => ({ name, undisturbed, afterOutage })), [
    {
      name: "Arrival order",
      undisturbed: { onTimeDepartures: 42, energyShortfallWattMinutes: 37_029_000, peakPowerWatts: 146_000 },
      afterOutage: { onTimeDepartures: 41, energyShortfallWattMinutes: 38_991_000, peakPowerWatts: 146_000 },
    },
    {
      name: "Deadline aware",
      undisturbed: { onTimeDepartures: 38, energyShortfallWattMinutes: 29_997_000, peakPowerWatts: 146_000 },
      afterOutage: { onTimeDepartures: 38, energyShortfallWattMinutes: 32_322_000, peakPowerWatts: 146_000 },
    },
  ]);
  assert.ok(results.every(({ medianReplanMs }) => Number.isFinite(medianReplanMs) && medianReplanMs >= 0));
});
