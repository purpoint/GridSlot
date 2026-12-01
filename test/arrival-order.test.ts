import assert from "node:assert/strict";
import { test } from "node:test";
import { scheduleArrivalOrder } from "../src/arrival-order.js";
import type { Scenario } from "../src/scenario.js";
import { simulateCharging } from "../src/simulator.js";
import { validateChargingPlan } from "../src/validator.js";

test("prioritizes arrival time over an earlier departure and stops at the target or deadline", () => {
  const scenario: Scenario = {
    depotPowerLimitWatts: 6_001,
    vans: [
      { id: "urgent", arrivalSlot: 1, departureSlot: 2, requiredEnergyWattMinutes: 90_015 },
      { id: "first", arrivalSlot: 0, departureSlot: 4, requiredEnergyWattMinutes: 180_030 },
      { id: "last", arrivalSlot: 2, departureSlot: 4, requiredEnergyWattMinutes: 90_000 },
    ],
    chargers: [{ id: "charger", powerWatts: 6_001 }],
  };

  const plan = scheduleArrivalOrder(scenario);

  assert.deepEqual(plan, [
    { slot: 0, vanId: "first", chargerId: "charger" },
    { slot: 1, vanId: "first", chargerId: "charger" },
    { slot: 2, vanId: "last", chargerId: "charger" },
  ]);
  assert.deepEqual(validateChargingPlan(scenario, plan), []);
  assert.deepEqual(simulateCharging(scenario, plan), [
    { vanId: "urgent", deliveredEnergyWattMinutes: 0, metDepartureTarget: false },
    { vanId: "first", deliveredEnergyWattMinutes: 180_030, metDepartureTarget: true },
    { vanId: "last", deliveredEnergyWattMinutes: 90_015, metDepartureTarget: true },
  ]);
});

test("breaks arrival ties by scenario order and skips chargers that are unavailable or exceed the remaining cap", () => {
  const scenario: Scenario = {
    depotPowerLimitWatts: 10_000,
    vans: [
      { id: "z", arrivalSlot: 0, departureSlot: 3, requiredEnergyWattMinutes: 105_001 },
      { id: "a", arrivalSlot: 0, departureSlot: 3, requiredEnergyWattMinutes: 90_000 },
      { id: "m", arrivalSlot: 0, departureSlot: 3, requiredEnergyWattMinutes: 105_000 },
    ],
    chargers: [
      { id: "oversized", powerWatts: 10_001 },
      { id: "fast", powerWatts: 7_000, unavailableSlots: [1] },
      { id: "medium", powerWatts: 4_000 },
      { id: "small", powerWatts: 3_000 },
    ],
  };

  const plan = scheduleArrivalOrder(scenario);

  assert.deepEqual(plan, [
    { slot: 0, vanId: "z", chargerId: "fast" },
    { slot: 0, vanId: "a", chargerId: "small" },
    { slot: 1, vanId: "z", chargerId: "medium" },
    { slot: 1, vanId: "a", chargerId: "small" },
    { slot: 2, vanId: "m", chargerId: "fast" },
  ]);
  assert.deepEqual(scheduleArrivalOrder(scenario), plan);
  assert.deepEqual(validateChargingPlan(scenario, plan), []);
  assert.ok(simulateCharging(scenario, plan).every((result) => result.metDepartureTarget));
});

test("skips empty windows, zero targets, and idle gaps between arrivals", () => {
  const lateSlot = Number.MAX_SAFE_INTEGER - 1;
  const scenario: Scenario = {
    depotPowerLimitWatts: 1_000,
    vans: [
      { id: "zero-target", arrivalSlot: 0, departureSlot: 1, requiredEnergyWattMinutes: 0 },
      { id: "empty-window", arrivalSlot: 0, departureSlot: 0, requiredEnergyWattMinutes: 1 },
      { id: "first", arrivalSlot: 0, departureSlot: 1, requiredEnergyWattMinutes: 15_000 },
      { id: "late", arrivalSlot: lateSlot, departureSlot: lateSlot + 1, requiredEnergyWattMinutes: 15_000 },
    ],
    chargers: [{ id: "charger", powerWatts: 1_000 }],
  };

  const plan = scheduleArrivalOrder(scenario);

  assert.deepEqual(plan, [
    { slot: 0, vanId: "first", chargerId: "charger" },
    { slot: lateSlot, vanId: "late", chargerId: "charger" },
  ]);
  assert.deepEqual(validateChargingPlan(scenario, plan), []);
  assert.deepEqual(scheduleArrivalOrder({ ...scenario, vans: [] }), []);
  assert.deepEqual(scheduleArrivalOrder({ ...scenario, depotPowerLimitWatts: 0 }), []);
});
