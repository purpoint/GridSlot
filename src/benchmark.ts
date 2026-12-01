import { performance } from "node:perf_hooks";
import { scheduleArrivalOrder } from "./arrival-order.js";
import { scheduleDeadlineAware } from "./deadline-aware.js";
import { replanCharging } from "./replan.js";
import type { ChargingPlan, Scenario } from "./scenario.js";
import { simulateCharging } from "./simulator.js";
import { validateChargingPlan } from "./validator.js";

export const BENCHMARK_SEED = 42;
export const REPLAN_WARMUPS = 20;
export const REPLAN_SAMPLES = 101;
const WATT_MINUTES_PER_KWH = 60_000;

export function createBenchmarkDepot(seed = BENCHMARK_SEED) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError("Benchmark seed must be an unsigned 32-bit integer");
  }

  let state = seed;
  function drawInt(min: number, max: number): number {
    state = (Math.imul(1_664_525, state) + 1_013_904_223) >>> 0;
    return min + Math.floor((state / 2 ** 32) * (max - min + 1));
  }

  const chargerRatingsWatts = [7_200, 11_000, 22_000];
  const scenario: Scenario = {
    depotPowerLimitWatts: 150_000,
    chargers: Array.from({ length: 20 }, (_, index) => ({
      id: `charger-${index + 1}`,
      powerWatts: chargerRatingsWatts[drawInt(0, chargerRatingsWatts.length - 1)],
    })),
    vans: Array.from({ length: 80 }, (_, index) => {
      const lateShift = index >= 60;
      const arrivalSlot = lateShift ? drawInt(12, 20) : drawInt(0, 16);
      return {
        id: `van-${index + 1}`,
        arrivalSlot,
        departureSlot: lateShift ? arrivalSlot + drawInt(7, 12) : drawInt(30, 44),
        requiredEnergyWattMinutes: (lateShift ? drawInt(12, 24) : drawInt(15, 36)) * WATT_MINUTES_PER_KWH,
      };
    }),
  };

  const currentSlot = 16;
  const outageEndSlot = 24;
  const outageChargerCount = 10;
  const unavailableSlots = Array.from({ length: outageEndSlot - currentSlot }, (_, index) => currentSlot + index);
  const disruptedScenario: Scenario = {
    ...scenario,
    chargers: scenario.chargers.map((charger, index) => (
      index < outageChargerCount ? { ...charger, unavailableSlots } : charger
    )),
  };
  return { scenario, disruptedScenario, currentSlot, outageEndSlot, outageChargerCount };
}

export function measurePlan(scenario: Scenario, plan: ChargingPlan) {
  const violations = validateChargingPlan(scenario, plan);
  if (violations.length > 0) {
    const { slot, message } = violations[0];
    throw new Error(`Invalid benchmark plan in slot ${slot}: ${message}`);
  }

  const results = simulateCharging(scenario, plan);
  let onTimeDepartures = 0;
  let energyShortfallWattMinutes = 0;
  for (const [index, result] of results.entries()) {
    onTimeDepartures += Number(result.metDepartureTarget);
    energyShortfallWattMinutes += Math.max(
      0, scenario.vans[index].requiredEnergyWattMinutes - result.deliveredEnergyWattMinutes,
    );
  }

  const powerByCharger = new Map(scenario.chargers.map(({ id, powerWatts }) => [id, powerWatts]));
  const powerBySlot = new Map<number, number>();
  let peakPowerWatts = 0;
  for (const { slot, chargerId } of plan) {
    const slotPower = (powerBySlot.get(slot) ?? 0) + powerByCharger.get(chargerId)!;
    powerBySlot.set(slot, slotPower);
    peakPowerWatts = Math.max(peakPowerWatts, slotPower);
  }
  return { onTimeDepartures, energyShortfallWattMinutes, peakPowerWatts };
}

export function runBenchmark(seed = BENCHMARK_SEED) {
  const depot = createBenchmarkDepot(seed);
  const { scenario, disruptedScenario, currentSlot } = depot;
  const policies = [
    { name: "Arrival order", schedule: scheduleArrivalOrder },
    { name: "Deadline aware", schedule: scheduleDeadlineAware },
  ];
  const runs = policies.map(({ name, schedule }) => {
    const initialPlan = schedule(scenario);
    const undisturbed = measurePlan(scenario, initialPlan);
    const completedPlan = initialPlan.filter(({ slot }) => slot < currentSlot);
    const replan = () => replanCharging(disruptedScenario, completedPlan, currentSlot, schedule);
    const afterOutage = measurePlan(disruptedScenario, replan());
    const samples: number[] = [];
    return { name, undisturbed, afterOutage, replan, samples };
  });

  for (let iteration = -REPLAN_WARMUPS; iteration < REPLAN_SAMPLES; iteration++) {
    for (const { replan, samples } of runs) {
      const startedAt = performance.now();
      replan();
      const elapsed = performance.now() - startedAt;
      if (iteration >= 0) {
        samples.push(elapsed);
      }
    }
  }

  const results = runs.map(({ name, undisturbed, afterOutage, samples }) => ({
    name,
    undisturbed,
    afterOutage,
    medianReplanMs: samples.sort((first, second) => first - second)[Math.floor(REPLAN_SAMPLES / 2)],
  }));
  return { seed, depot, results };
}
