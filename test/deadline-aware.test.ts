import assert from "node:assert/strict";
import { test } from "node:test";
import { scheduleArrivalOrder } from "../src/arrival-order.js";
import { scheduleDeadlineAware } from "../src/deadline-aware.js";
import type { Scenario } from "../src/scenario.js";
import { simulateCharging } from "../src/simulator.js";
import { validateChargingPlan } from "../src/validator.js";

test("an earlier deadline takes priority when a new van arrives", () => {
  const scenario: Scenario = {
    depotPowerLimitWatts: 6_000,
    vans: [
      { id: "early", arrivalSlot: 0, departureSlot: 3, requiredEnergyWattMinutes: 180_000 },
      { id: "urgent", arrivalSlot: 1, departureSlot: 2, requiredEnergyWattMinutes: 90_000 },
    ],
    chargers: [{ id: "charger", powerWatts: 6_000 }],
  };

  const arrivalPlan = scheduleArrivalOrder(scenario);
  const deadlinePlan = scheduleDeadlineAware(scenario);

  assert.deepEqual(deadlinePlan, [
    { slot: 0, vanId: "early", chargerId: "charger" },
    { slot: 1, vanId: "urgent", chargerId: "charger" },
    { slot: 2, vanId: "early", chargerId: "charger" },
  ]);
  assert.deepEqual(validateChargingPlan(scenario, arrivalPlan), []);
  assert.deepEqual(validateChargingPlan(scenario, deadlinePlan), []);

  const earlyResult = { vanId: "early", deliveredEnergyWattMinutes: 180_000, metDepartureTarget: true };
  assert.deepEqual(simulateCharging(scenario, arrivalPlan), [
    earlyResult,
    { vanId: "urgent", deliveredEnergyWattMinutes: 0, metDepartureTarget: false },
  ]);
  assert.deepEqual(simulateCharging(scenario, deadlinePlan), [
    earlyResult,
    { vanId: "urgent", deliveredEnergyWattMinutes: 90_000, metDepartureTarget: true },
  ]);
});

test("equal deadlines preserve arrival and scenario order under outages and the power cap", () => {
  const scenario: Scenario = {
    depotPowerLimitWatts: 10_000,
    vans: [
      { id: "late", arrivalSlot: 1, departureSlot: 4, requiredEnergyWattMinutes: 90_000 },
      { id: "z", arrivalSlot: 0, departureSlot: 4, requiredEnergyWattMinutes: 90_000 },
      { id: "a", arrivalSlot: 0, departureSlot: 4, requiredEnergyWattMinutes: 60_000 },
    ],
    chargers: [
      { id: "fast", powerWatts: 6_000, unavailableSlots: [0] },
      { id: "medium", powerWatts: 4_500, unavailableSlots: [0] },
      { id: "small", powerWatts: 4_000, unavailableSlots: [0] },
    ],
  };

  const expectedPlan = [
    { slot: 1, vanId: "z", chargerId: "fast" },
    { slot: 1, vanId: "a", chargerId: "small" },
    { slot: 2, vanId: "late", chargerId: "fast" },
  ];

  for (const schedule of [scheduleArrivalOrder, scheduleDeadlineAware]) {
    const plan = schedule(scenario);
    assert.deepEqual(plan, expectedPlan);
    assert.deepEqual(validateChargingPlan(scenario, plan), []);
    assert.ok(simulateCharging(scenario, plan).every((result) => result.metDepartureTarget));
  }
});
