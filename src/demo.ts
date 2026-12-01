import { scheduleArrivalOrder } from "./arrival-order.js";
import { scheduleDeadlineAware } from "./deadline-aware.js";
import type { Scenario } from "./scenario.js";
import { simulateCharging } from "./simulator.js";
import { validateChargingPlan } from "./validator.js";

const standardDepot: Scenario = {
  depotPowerLimitWatts: 10_000,
  vans: [
    { id: "van-1", arrivalSlot: 0, departureSlot: 2, requiredEnergyWattMinutes: 180_000 },
    { id: "van-2", arrivalSlot: 1, departureSlot: 3, requiredEnergyWattMinutes: 120_000 },
  ],
  chargers: [
    { id: "charger-1", powerWatts: 6_000 },
    { id: "charger-2", powerWatts: 4_000 },
  ],
};

const tightDeparture: Scenario = {
  depotPowerLimitWatts: 6_000,
  vans: [
    { id: "early", arrivalSlot: 0, departureSlot: 3, requiredEnergyWattMinutes: 180_000 },
    { id: "urgent", arrivalSlot: 1, departureSlot: 2, requiredEnergyWattMinutes: 90_000 },
  ],
  chargers: [{ id: "charger-1", powerWatts: 6_000 }],
};

const scenarios = [
  { name: "Standard depot", scenario: standardDepot },
  { name: "Tight departure", scenario: tightDeparture },
];
const policies = [
  { name: "Arrival order", schedule: scheduleArrivalOrder },
  { name: "Deadline aware", schedule: scheduleDeadlineAware },
];

for (const { name: scenarioName, scenario } of scenarios) {
  console.log(scenarioName);
  for (const { name: policyName, schedule } of policies) {
    const plan = schedule(scenario);
    const violations = validateChargingPlan(scenario, plan);
    if (violations.length > 0) {
      const details = violations.map(({ slot, message }) => `Slot ${slot}: ${message}`).join("\n");
      throw new Error(`${scenarioName}, ${policyName}\n${details}`);
    }

    console.log(`  ${policyName}`);
    const results = simulateCharging(scenario, plan);
    let targetsMet = 0;
    let shortfallWattMinutes = 0;
    for (const [index, result] of results.entries()) {
      const requiredWattMinutes = scenario.vans[index].requiredEnergyWattMinutes;
      shortfallWattMinutes += Math.max(0, requiredWattMinutes - result.deliveredEnergyWattMinutes);
      targetsMet += Number(result.metDepartureTarget);
      const target = result.metDepartureTarget ? "met" : "missed";
      console.log(`    ${result.vanId} received ${result.deliveredEnergyWattMinutes} W-min and ${target} its target.`);
    }
    console.log(`    ${targetsMet}/${results.length} targets met, ${shortfallWattMinutes} W-min total shortfall.`);
  }
}
