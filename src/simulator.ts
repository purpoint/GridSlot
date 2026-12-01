import { SLOT_MINUTES, type ChargingPlan, type Scenario } from "./scenario.js";

export interface VanChargingResult {
  readonly vanId: string;
  readonly deliveredEnergyWattMinutes: number;
  readonly metDepartureTarget: boolean;
}

/** Applies a valid charging plan and returns results in scenario van order. */
export function simulateCharging(
  scenario: Scenario,
  plan: ChargingPlan,
): VanChargingResult[] {
  const chargers = new Map(scenario.chargers.map((charger) => [charger.id, charger]));
  const energyByVan = new Map(scenario.vans.map((van) => [van.id, 0]));
  const assignments = [...plan].sort((first, second) => first.slot - second.slot);

  for (const { chargerId, vanId } of assignments) {
    const charger = chargers.get(chargerId);
    const deliveredEnergy = energyByVan.get(vanId);
    if (charger === undefined || deliveredEnergy === undefined) {
      throw new Error(`Unknown charger or van in assignment: ${chargerId}, ${vanId}`);
    }

    energyByVan.set(vanId, deliveredEnergy + charger.powerWatts * SLOT_MINUTES);
  }

  return scenario.vans.map((van) => {
    const deliveredEnergyWattMinutes = energyByVan.get(van.id) ?? 0;
    return {
      vanId: van.id,
      deliveredEnergyWattMinutes,
      metDepartureTarget: deliveredEnergyWattMinutes >= van.requiredEnergyWattMinutes,
    };
  });
}
