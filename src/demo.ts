import type { ChargingPlan, Scenario } from "./scenario.js";
import { simulateCharging } from "./simulator.js";
import { validateChargingPlan } from "./validator.js";

const scenario: Scenario = {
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

const plan: ChargingPlan = [
  { slot: 0, vanId: "van-1", chargerId: "charger-1" },
  { slot: 1, vanId: "van-1", chargerId: "charger-1" },
  { slot: 1, vanId: "van-2", chargerId: "charger-2" },
];

const violations = validateChargingPlan(scenario, plan);
if (violations.length > 0) {
  throw new Error(violations.map(({ slot, message }) => `Slot ${slot}: ${message}`).join("\n"));
}

for (const result of simulateCharging(scenario, plan)) {
  const target = result.metDepartureTarget ? "met" : "missed";
  console.log(`${result.vanId} delivered ${result.deliveredEnergyWattMinutes} W-min and ${target} its departure target.`);
}
