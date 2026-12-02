import { SLOT_MINUTES } from "./scenario.js";

const maxSlot = 366 * 24 * (60 / SLOT_MINUTES);
const slot = { type: "integer", minimum: 0, maximum: maxSlot };
const energy = { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
const id = { type: "string", minLength: 1, pattern: "^[^\\u0000\\ud800-\\udfff]+$" };
const uuid = { type: "string", pattern: "^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$" };

function object(properties: Record<string, object>, required = Object.keys(properties)) {
  return { type: "object", properties, required, additionalProperties: false };
}

function array(items: object) {
  return { type: "array", items };
}

const van = object({ id, arrivalSlot: slot, departureSlot: slot, requiredEnergyWattMinutes: energy });
const charger = object({
  id,
  powerWatts: { type: "integer", minimum: 1, maximum: Math.floor(Number.MAX_SAFE_INTEGER / (maxSlot * SLOT_MINUTES)) },
  unavailableSlots: array(slot),
}, ["id", "powerWatts"]);
const assignment = object({ slot, chargerId: id, vanId: id });

export const scenarioBody = object({ depotPowerLimitWatts: energy, vans: array(van), chargers: array(charger) });
export const shareParams = object({ shareId: uuid });
export const scenarioParams = object({ scenarioId: uuid });
export const revisionParams = object({ scenarioId: uuid, revision: { type: "string", pattern: "^[1-9][0-9]{0,9}$" } });

export const revisionBody = {
  oneOf: [
    object({ policy: { enum: ["arrival-order", "deadline-aware"] } }),
    object({
      parentRevision: { type: "integer", minimum: 1, maximum: 2_147_483_647 },
      currentSlot: slot,
      completedPlan: array(assignment),
      disruption: {
        oneOf: [
          object({ type: { const: "charger-outage" }, chargerId: id, unavailableSlots: { ...array(slot), minItems: 1 } }),
          object({ type: { const: "late-arrival" }, vanId: id, arrivalSlot: slot }),
        ],
      },
    }),
  ],
};
