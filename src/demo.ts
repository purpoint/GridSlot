import { scheduleArrivalOrder } from "./arrival-order.js";
import { scheduleDeadlineAware } from "./deadline-aware.js";
import { replanCharging } from "./replan.js";
import type { ChargingPlan, Scenario } from "./scenario.js";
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

function reportPlan(scenario: Scenario, plan: ChargingPlan): void {
  const violations = validateChargingPlan(scenario, plan);
  if (violations.length > 0) {
    const details = violations.map(({ slot, message }) => `Slot ${slot}: ${message}`).join("\n");
    throw new Error(details);
  }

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

for (const { name: scenarioName, scenario } of scenarios) {
  console.log(scenarioName);
  for (const { name: policyName, schedule } of policies) {
    console.log(`  ${policyName}`);
    reportPlan(scenario, schedule(scenario));
  }
}

const currentSlot = 2;
const originalPlan = scheduleDeadlineAware(standardDepot);
const completed = originalPlan.filter(({ slot }) => slot < currentSlot);
const outageScenario: Scenario = {
  ...standardDepot,
  chargers: standardDepot.chargers.map((charger) => (
    charger.id === "charger-1" ? { ...charger, unavailableSlots: [currentSlot] } : charger
  )),
};
console.log(`Standard depot with charger outage in slot ${currentSlot}`);
reportPlan(outageScenario, replanCharging(outageScenario, completed, currentSlot));

const lateArrivalScenario: Scenario = {
  ...standardDepot,
  vans: standardDepot.vans.map((van) => (
    van.id === "van-2" ? { ...van, arrivalSlot: currentSlot } : van
  )),
};
// Van 2's planned session in slot 1 did not take place.
const confirmedBeforeLateArrival = completed.filter(({ vanId }) => vanId !== "van-2");
console.log(`Standard depot with van-2 arriving late in slot ${currentSlot}`);
reportPlan(lateArrivalScenario, replanCharging(lateArrivalScenario, confirmedBeforeLateArrival, currentSlot));
