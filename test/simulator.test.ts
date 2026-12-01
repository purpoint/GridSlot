import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChargingPlan, Scenario } from "../src/scenario.js";
import { simulateCharging } from "../src/simulator.js";

const scenario: Scenario = {
  depotPowerLimitWatts: 10_001,
  vans: [
    { id: "a", arrivalSlot: 0, departureSlot: 3, requiredEnergyWattMinutes: 150_015 },
    { id: "b", arrivalSlot: 0, departureSlot: 2, requiredEnergyWattMinutes: 60_001 },
    { id: "c", arrivalSlot: 0, departureSlot: 3, requiredEnergyWattMinutes: 1 },
    { id: "d", arrivalSlot: 0, departureSlot: 3, requiredEnergyWattMinutes: 0 },
  ],
  chargers: [
    { id: "fast", powerWatts: 6_001 },
    { id: "slow", powerWatts: 4_000 },
  ],
};

test("adds integer watt-minutes across slots and checks each departure target", () => {
  const plan: ChargingPlan = [
    { slot: 2, vanId: "a", chargerId: "slow" },
    { slot: 0, vanId: "b", chargerId: "slow" },
    { slot: 0, vanId: "a", chargerId: "fast" },
  ];
  const originalOrder = [...plan];
  const expected = [
    { vanId: "a", deliveredEnergyWattMinutes: 150_015, metDepartureTarget: true },
    { vanId: "b", deliveredEnergyWattMinutes: 60_000, metDepartureTarget: false },
    { vanId: "c", deliveredEnergyWattMinutes: 0, metDepartureTarget: false },
    { vanId: "d", deliveredEnergyWattMinutes: 0, metDepartureTarget: true },
  ];

  assert.deepEqual(simulateCharging(scenario, plan), expected);
  assert.deepEqual(simulateCharging(scenario, [...plan].reverse()), expected);
  assert.deepEqual(plan, originalOrder);
});

test("counts all scheduled energy when delivery exceeds the minimum target", () => {
  const result = simulateCharging(scenario, [{ slot: 2, vanId: "c", chargerId: "fast" }]);

  assert.deepEqual(result[2], {
    vanId: "c",
    deliveredEnergyWattMinutes: 90_015,
    metDepartureTarget: true,
  });
});
