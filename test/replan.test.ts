import assert from "node:assert/strict";
import { test } from "node:test";
import { scheduleArrivalOrder } from "../src/arrival-order.js";
import { scheduleDeadlineAware } from "../src/deadline-aware.js";
import { replanCharging } from "../src/replan.js";
import type { Scenario } from "../src/scenario.js";
import { simulateCharging } from "../src/simulator.js";
import { validateChargingPlan } from "../src/validator.js";

const depot: Scenario = {
  depotPowerLimitWatts: 10_000,
  vans: [
    { id: "first", arrivalSlot: 0, departureSlot: 2, requiredEnergyWattMinutes: 180_000 },
    { id: "second", arrivalSlot: 1, departureSlot: 3, requiredEnergyWattMinutes: 120_000 },
  ],
  chargers: [
    { id: "fast", powerWatts: 6_000 },
    { id: "backup", powerWatts: 4_000 },
  ],
};

test("uses a backup during an outage and counts completed charging exactly once", () => {
  const currentSlot = 2;
  const previousPlan = scheduleDeadlineAware(depot);
  const completed = previousPlan.filter(({ slot }) => slot < currentSlot);
  const updated: Scenario = {
    ...depot,
    chargers: [{ ...depot.chargers[0], unavailableSlots: [currentSlot] }, depot.chargers[1]],
  };

  const revised = replanCharging(updated, completed, currentSlot);

  assert.deepEqual(revised, [...completed, { slot: 2, vanId: "second", chargerId: "backup" }]);
  assert.deepEqual(validateChargingPlan(updated, revised), []);
  assert.deepEqual(simulateCharging(updated, revised), [
    { vanId: "first", deliveredEnergyWattMinutes: 180_000, metDepartureTarget: true },
    { vanId: "second", deliveredEnergyWattMinutes: 120_000, metDepartureTarget: true },
  ]);
});

test("replans for a late van from its actual arrival without crediting its missed session", () => {
  const currentSlot = 2;
  const previousPlan = scheduleDeadlineAware(depot);
  assert.ok(previousPlan.some(({ slot, vanId }) => slot === 1 && vanId === "second"));
  const completed = previousPlan.filter(({ slot, vanId }) => slot < currentSlot && vanId === "first");
  const updated: Scenario = {
    ...depot,
    vans: [depot.vans[0], { ...depot.vans[1], arrivalSlot: currentSlot }],
  };

  const revised = replanCharging(updated, completed, currentSlot);

  assert.deepEqual(revised, [...completed, { slot: 2, vanId: "second", chargerId: "fast" }]);
  assert.deepEqual(validateChargingPlan(updated, revised), []);
  assert.deepEqual(simulateCharging(updated, revised), [
    { vanId: "first", deliveredEnergyWattMinutes: 180_000, metDepartureTarget: true },
    { vanId: "second", deliveredEnergyWattMinutes: 90_000, metDepartureTarget: false },
  ]);
});

test("keeps actual arrival order and accumulated energy across successive replans", () => {
  const scenario: Scenario = {
    depotPowerLimitWatts: 6_000,
    vans: [
      { id: "later", arrivalSlot: 1, departureSlot: 5, requiredEnergyWattMinutes: 90_000 },
      { id: "earlier", arrivalSlot: 0, departureSlot: 5, requiredEnergyWattMinutes: 180_000 },
    ],
    chargers: [{ id: "fast", powerWatts: 6_000, unavailableSlots: [1] }],
  };
  const completed = [{ slot: 0, vanId: "earlier", chargerId: "fast" }];
  const firstRevision = replanCharging(scenario, completed, 1);
  assert.deepEqual(firstRevision, [
    ...completed,
    { slot: 2, vanId: "earlier", chargerId: "fast" },
    { slot: 3, vanId: "later", chargerId: "fast" },
  ]);
  assert.deepEqual(validateChargingPlan(scenario, firstRevision), []);

  const updated: Scenario = {
    ...scenario,
    chargers: [{ ...scenario.chargers[0], unavailableSlots: [1, 3] }],
  };
  const confirmed = firstRevision.filter(({ slot }) => slot < 3);
  const secondRevision = replanCharging(updated, confirmed, 3);

  assert.deepEqual(secondRevision, [...confirmed, { slot: 4, vanId: "later", chargerId: "fast" }]);
  assert.deepEqual(validateChargingPlan(updated, secondRevision), []);
  assert.deepEqual(simulateCharging(updated, secondRevision), [
    { vanId: "later", deliveredEnergyWattMinutes: 90_000, metDepartureTarget: true },
    { vanId: "earlier", deliveredEnergyWattMinutes: 180_000, metDepartureTarget: true },
  ]);
});

test("rejects invalid cutoffs and assignments that cannot count as completed charging", () => {
  assert.throws(() => replanCharging(depot, [], 1.5), /Current slot must be a nonnegative integer/);
  assert.throws(
    () => replanCharging(depot, [{ slot: 1, vanId: "first", chargerId: "fast" }], 1),
    /Completed charging must precede the current slot/,
  );
  assert.throws(
    () => replanCharging(depot, [{ slot: 0, vanId: "second", chargerId: "fast" }], 1),
    /Invalid completed charging/,
  );
});

test("can replan with either policy from the same confirmed history", () => {
  const scenario: Scenario = {
    depotPowerLimitWatts: 6_000,
    vans: [
      { id: "early", arrivalSlot: 0, departureSlot: 3, requiredEnergyWattMinutes: 180_000 },
      { id: "urgent", arrivalSlot: 1, departureSlot: 2, requiredEnergyWattMinutes: 90_000 },
    ],
    chargers: [{ id: "fast", powerWatts: 6_000 }],
  };
  const completed = [{ slot: 0, vanId: "early", chargerId: "fast" }];

  const arrivalRevision = replanCharging(scenario, completed, 1, scheduleArrivalOrder);
  const deadlineRevision = replanCharging(scenario, completed, 1);

  assert.deepEqual(arrivalRevision, [...completed, { slot: 1, vanId: "early", chargerId: "fast" }]);
  assert.deepEqual(deadlineRevision, [
    ...completed,
    { slot: 1, vanId: "urgent", chargerId: "fast" },
    { slot: 2, vanId: "early", chargerId: "fast" },
  ]);
  assert.deepEqual(validateChargingPlan(scenario, arrivalRevision), []);
  assert.deepEqual(validateChargingPlan(scenario, deadlineRevision), []);
});
