import { scheduleDeadlineAware } from "./deadline-aware.js";
import type { ChargingPlan, Scenario } from "./scenario.js";
import { simulateCharging } from "./simulator.js";
import { validateChargingPlan } from "./validator.js";

export class InvalidCompletedPlanError extends Error {}

/** Keeps confirmed charging before currentSlot and schedules remaining demand in the updated scenario. */
export function replanCharging(
  scenario: Scenario,
  completedPlan: ChargingPlan,
  currentSlot: number,
  schedule: (scenario: Scenario, startSlot: number) => ChargingPlan = scheduleDeadlineAware,
): ChargingPlan {
  if (!Number.isSafeInteger(currentSlot) || currentSlot < 0) {
    throw new RangeError("Current slot must be a nonnegative integer");
  }
  if (completedPlan.some(({ slot }) => slot >= currentSlot)) {
    throw new RangeError("Completed charging must precede the current slot");
  }

  const violations = validateChargingPlan(scenario, completedPlan);
  if (violations.length > 0) {
    const details = violations.map(({ slot, message }) => `Slot ${slot}: ${message}`).join("\n");
    throw new InvalidCompletedPlanError(`Invalid completed charging:\n${details}`);
  }

  const delivered = simulateCharging(scenario, completedPlan);
  const remainingScenario: Scenario = {
    ...scenario,
    vans: scenario.vans.map((van, index) => ({
      ...van,
      requiredEnergyWattMinutes: Math.max(0, van.requiredEnergyWattMinutes - delivered[index].deliveredEnergyWattMinutes),
    })),
  };

  return [...completedPlan, ...schedule(remainingScenario, currentSlot)];
}
