import type { ChargingPlan, Scenario } from "./scenario.js";
import { scheduleByPriority } from "./schedule-by-priority.js";

/** Gives earlier arrivals first choice of charger in each slot. */
export function scheduleArrivalOrder(scenario: Scenario, startSlot = 0): ChargingPlan {
  return scheduleByPriority(scenario, undefined, startSlot);
}
