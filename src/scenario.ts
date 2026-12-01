export const SLOT_MINUTES = 15;

export interface Van {
  readonly id: string;
  readonly arrivalSlot: number;
  /** First slot in which the van is no longer present. */
  readonly departureSlot: number;
  readonly requiredEnergyWattMinutes: number;
}

export interface Charger {
  readonly id: string;
  readonly powerWatts: number;
  readonly unavailableSlots?: readonly number[];
}

export interface Scenario {
  readonly depotPowerLimitWatts: number;
  readonly vans: readonly Van[];
  readonly chargers: readonly Charger[];
}

/** Reserves one charger at its rated power for the entire slot. */
export interface ChargingAssignment {
  readonly slot: number;
  readonly chargerId: string;
  readonly vanId: string;
}

export type ChargingPlan = readonly ChargingAssignment[];
