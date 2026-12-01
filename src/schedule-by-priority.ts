import { SLOT_MINUTES, type ChargingAssignment, type ChargingPlan, type Scenario, type Van } from "./scenario.js";

export function scheduleByPriority(
  scenario: Scenario,
  comparePriority?: (first: Van, second: Van) => number,
  startSlot = 0,
): ChargingPlan {
  const chargers = scenario.chargers.filter(({ powerWatts }) => powerWatts <= scenario.depotPowerLimitWatts);
  if (chargers.length === 0) {
    return [];
  }

  const vans = scenario.vans
    .filter((van) => van.requiredEnergyWattMinutes > 0 && Math.max(van.arrivalSlot, startSlot) < van.departureSlot)
    .sort((first, second) => first.arrivalSlot - second.arrivalSlot)
    .map((van) => ({ van, remainingWattMinutes: van.requiredEnergyWattMinutes }));

  const plan: ChargingAssignment[] = [];
  let active: typeof vans = [];
  let nextVan = 0;
  let slot = vans.length > 0 ? Math.max(startSlot, vans[0].van.arrivalSlot) : undefined;

  while (slot !== undefined) {
    const currentSlot = slot;
    while (nextVan < vans.length && vans[nextVan].van.arrivalSlot <= currentSlot) {
      active.push(vans[nextVan]);
      nextVan++;
    }

    if (comparePriority !== undefined) {
      active.sort((first, second) => comparePriority(first.van, second.van));
    }

    let remainingWatts = scenario.depotPowerLimitWatts;
    const availableChargers = chargers.filter((charger) => !charger.unavailableSlots?.includes(currentSlot));

    for (const entry of active) {
      const index = availableChargers.findIndex((charger) => charger.powerWatts <= remainingWatts);
      if (index === -1) {
        break;
      }

      const [charger] = availableChargers.splice(index, 1);
      plan.push({ slot: currentSlot, vanId: entry.van.id, chargerId: charger.id });
      remainingWatts -= charger.powerWatts;
      entry.remainingWattMinutes -= charger.powerWatts * SLOT_MINUTES;
    }

    const nextSlot = currentSlot + 1;
    active = active.filter(({ van, remainingWattMinutes }) => (
      remainingWattMinutes > 0 && nextSlot < van.departureSlot
    ));
    slot = active.length > 0 ? nextSlot : vans[nextVan]?.van.arrivalSlot;
  }

  return plan;
}
