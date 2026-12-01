import type { ChargingPlan, Scenario } from "./scenario.js";
import { scheduleByPriority } from "./schedule-by-priority.js";

/** Gives the vans with the earliest departure deadlines first choice of charger. */
export function scheduleDeadlineAware(scenario: Scenario, startSlot = 0): ChargingPlan {
  return scheduleByPriority(
    scenario,
    (first, second) => first.departureSlot - second.departureSlot || first.arrivalSlot - second.arrivalSlot,
    startSlot,
  );
}
