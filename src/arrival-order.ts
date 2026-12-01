import type { ChargingPlan, Scenario } from "./scenario.js";
import { scheduleByPriority } from "./schedule-by-priority.js";

/** Gives earlier arrivals first choice of charger in each slot. */
export function scheduleArrivalOrder(scenario: Scenario): ChargingPlan {
  return scheduleByPriority(scenario);
}
