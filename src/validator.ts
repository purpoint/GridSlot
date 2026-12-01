import type { ChargingPlan, Scenario } from "./scenario.js";

export interface PlanViolation {
  readonly code:
    | "invalid-slot"
    | "unknown-charger"
    | "unknown-van"
    | "charger-unavailable"
    | "outside-van-window"
    | "charger-double-booked"
    | "van-double-booked"
    | "depot-power-exceeded";
  readonly slot: number;
  readonly message: string;
}

interface SlotUsage {
  powerWatts: number;
  chargerIds: Set<string>;
  vanIds: Set<string>;
}

/** Returns an empty array when the plan satisfies all scheduling constraints. */
export function validateChargingPlan(scenario: Scenario, plan: ChargingPlan): PlanViolation[] {
  const chargers = new Map(scenario.chargers.map((charger) => [charger.id, charger]));
  const vans = new Map(scenario.vans.map((van) => [van.id, van]));
  const usageBySlot = new Map<number, SlotUsage>();
  const violations: PlanViolation[] = [];

  for (const { slot, chargerId, vanId } of plan) {
    if (!Number.isSafeInteger(slot) || slot < 0) {
      violations.push({ code: "invalid-slot", slot, message: "Expected a nonnegative integer slot" });
      continue;
    }

    const charger = chargers.get(chargerId);
    const van = vans.get(vanId);
    if (charger === undefined) {
      violations.push({ code: "unknown-charger", slot, message: `Unknown charger ${chargerId}` });
    }
    if (van === undefined) {
      violations.push({ code: "unknown-van", slot, message: `Unknown van ${vanId}` });
    }
    if (charger === undefined || van === undefined) {
      continue;
    }

    if (charger.unavailableSlots?.includes(slot)) {
      violations.push({
        code: "charger-unavailable",
        slot,
        message: `Charger ${chargerId} is unavailable`,
      });
    }
    if (slot < van.arrivalSlot || slot >= van.departureSlot) {
      violations.push({
        code: "outside-van-window",
        slot,
        message: `Van ${vanId} is outside its charging window`,
      });
    }

    const usage = usageBySlot.get(slot) ?? {
      powerWatts: 0,
      chargerIds: new Set<string>(),
      vanIds: new Set<string>(),
    };
    if (usage.chargerIds.has(chargerId)) {
      violations.push({
        code: "charger-double-booked",
        slot,
        message: `Charger ${chargerId} is assigned more than once`,
      });
    }
    if (usage.vanIds.has(vanId)) {
      violations.push({
        code: "van-double-booked",
        slot,
        message: `Van ${vanId} is assigned more than once`,
      });
    }

    usage.chargerIds.add(chargerId);
    usage.vanIds.add(vanId);
    usage.powerWatts += charger.powerWatts;
    usageBySlot.set(slot, usage);
  }

  for (const [slot, { powerWatts }] of usageBySlot) {
    if (powerWatts > scenario.depotPowerLimitWatts) {
      violations.push({
        code: "depot-power-exceeded",
        slot,
        message: `Scheduled ${powerWatts} W exceeds the depot limit of ${scenario.depotPowerLimitWatts} W`,
      });
    }
  }

  return violations;
}
