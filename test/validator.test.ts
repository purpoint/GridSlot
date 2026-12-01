import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChargingPlan, Scenario } from "../src/scenario.js";
import { validateChargingPlan } from "../src/validator.js";

const scenario: Scenario = {
  depotPowerLimitWatts: 11_999,
  vans: [
    { id: "a", arrivalSlot: 1, departureSlot: 3, requiredEnergyWattMinutes: 90_000 },
    { id: "b", arrivalSlot: 0, departureSlot: 4, requiredEnergyWattMinutes: 90_000 },
  ],
  chargers: [
    { id: "one", powerWatts: 5_999 },
    { id: "two", powerWatts: 6_000, unavailableSlots: [2] },
  ],
};

const validPlan: ChargingPlan = [
  { slot: 1, vanId: "a", chargerId: "one" },
  { slot: 1, vanId: "b", chargerId: "two" },
  { slot: 2, vanId: "a", chargerId: "one" },
];

test("accepts a valid plan at the depot cap and within the van window", () => {
  assert.deepEqual(validateChargingPlan(scenario, validPlan), []);
});

test("rejects a depot power breach even when each charger is under the cap", () => {
  const violations = validateChargingPlan({ ...scenario, depotPowerLimitWatts: 11_998 }, validPlan);

  assert.deepEqual(violations.map(({ code, slot }) => ({ code, slot })), [
    { code: "depot-power-exceeded", slot: 1 },
  ]);
});

test("rejects a charger assigned to two vans in one slot", () => {
  const violations = validateChargingPlan(scenario, [
    { slot: 1, vanId: "a", chargerId: "one" },
    { slot: 1, vanId: "b", chargerId: "one" },
  ]);

  assert.deepEqual(violations.map(({ code }) => code), ["charger-double-booked"]);
});

test("rejects a van assigned to two chargers in one slot", () => {
  const violations = validateChargingPlan(scenario, [
    { slot: 1, vanId: "a", chargerId: "one" },
    { slot: 1, vanId: "a", chargerId: "two" },
  ]);

  assert.deepEqual(violations.map(({ code }) => code), ["van-double-booked"]);
});

test("rejects charging before arrival and at departure", () => {
  const violations = validateChargingPlan(scenario, [
    { slot: 0, vanId: "a", chargerId: "one" },
    { slot: 3, vanId: "a", chargerId: "one" },
  ]);

  assert.deepEqual(violations.map(({ code, slot }) => ({ code, slot })), [
    { code: "outside-van-window", slot: 0 },
    { code: "outside-van-window", slot: 3 },
  ]);
});

test("rejects an assignment during a charger outage", () => {
  const violations = validateChargingPlan(scenario, [{ slot: 2, vanId: "b", chargerId: "two" }]);

  assert.deepEqual(violations.map(({ code }) => code), ["charger-unavailable"]);
});

test("rejects invalid slots and unknown plan references", () => {
  const violations = validateChargingPlan(scenario, [
    { slot: -1, vanId: "a", chargerId: "one" },
    { slot: 1.5, vanId: "a", chargerId: "one" },
    { slot: 1, vanId: "unknown", chargerId: "unknown" },
  ]);

  assert.deepEqual(violations.map(({ code }) => code), [
    "invalid-slot", "invalid-slot", "unknown-charger", "unknown-van",
  ]);
});
