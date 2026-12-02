import { installAuth } from "./auth.js";
import { registerWorkspace } from "./workspace.js";
import Fastify from "fastify";
import type { Pool } from "pg";
import { isDeepStrictEqual } from "node:util";
import { revisionBody, revisionParams, scenarioBody, scenarioParams, shareParams } from "./api-schema.js";
import { scheduleArrivalOrder } from "./arrival-order.js";
import { scheduleDeadlineAware } from "./deadline-aware.js";
import { PostgresStore, type ChargingPolicy, type PlanRevision } from "./postgres.js";
import { InvalidCompletedPlanError, replanCharging } from "./replan.js";
import type { ChargingPlan, Scenario } from "./scenario.js";
import { simulateCharging } from "./simulator.js";
import { validateChargingPlan } from "./validator.js";

interface ScenarioParams {
  scenarioId: string;
}

type Disruption =
  | { type: "charger-outage"; chargerId: string; unavailableSlots: number[] }
  | { type: "late-arrival"; vanId: string; arrivalSlot: number };

type RevisionRequest =
  | { policy: ChargingPolicy }
  | { parentRevision: number; currentSlot: number; completedPlan: ChargingPlan; disruption: Disruption };

class RevisionInputError extends Error {
  readonly statusCode = 422;
}

const policies = { "arrival-order": scheduleArrivalOrder, "deadline-aware": scheduleDeadlineAware };

function applyDisruption(scenario: Scenario, disruption: Disruption, currentSlot: number): Scenario {
  if (disruption.type === "charger-outage") {
    const affected = scenario.chargers.find(({ id }) => id === disruption.chargerId);
    if (affected === undefined || disruption.unavailableSlots.some((slot) => slot < currentSlot)) {
      throw new RevisionInputError("An outage requires an existing charger and slots at or after the current slot");
    }
    return {
      ...scenario,
      chargers: scenario.chargers.map((charger) => charger === affected ? {
        ...charger,
        unavailableSlots: [...new Set([...(charger.unavailableSlots ?? []), ...disruption.unavailableSlots])].sort((a, b) => a - b),
      } : charger),
    };
  }

  const affected = scenario.vans.find(({ id }) => id === disruption.vanId);
  if (affected === undefined || disruption.arrivalSlot <= affected.arrivalSlot || disruption.arrivalSlot < currentSlot) {
    throw new RevisionInputError("A late arrival requires an existing van and a later arrival at or after the current slot");
  }
  return {
    ...scenario,
    vans: scenario.vans.map((van) => van === affected ? { ...van, arrivalSlot: disruption.arrivalSlot } : van),
  };
}

function assignmentKeys(plan: ChargingPlan): string[] {
  return plan.map(({ slot, chargerId, vanId }) => JSON.stringify([slot, chargerId, vanId])).sort();
}

function buildRevision(
  scenarioId: string,
  originalScenario: Scenario,
  previous: PlanRevision | undefined,
  request: RevisionRequest,
): PlanRevision {
  let scenario = originalScenario;
  let currentSlot = 0;
  let completedPlan: ChargingPlan = [];
  let policy: ChargingPolicy;
  let plan: ChargingPlan;
  if ("policy" in request) {
    policy = request.policy;
    plan = policies[policy](scenario);
  } else {
    // The route checks that the requested parent is the stored head.
    if (previous === undefined) {
      throw new Error("Missing parent revision");
    }
    ({ currentSlot, completedPlan } = request);
    if (currentSlot < previous.currentSlot) {
      throw new RevisionInputError("The current slot cannot move backward");
    }
    const earlier = completedPlan.filter(({ slot }) => slot < previous.currentSlot);
    if (!isDeepStrictEqual(assignmentKeys(earlier), assignmentKeys(previous.completedPlan))) {
      throw new RevisionInputError("Completed charging before the parent revision's current slot must be preserved");
    }
    scenario = applyDisruption(previous.scenario, request.disruption, currentSlot);
    policy = "deadline-aware";
    try {
      plan = replanCharging(scenario, completedPlan, currentSlot);
    } catch (error) {
      if (error instanceof InvalidCompletedPlanError || error instanceof RangeError) {
        throw new RevisionInputError(error.message);
      }
      throw error;
    }
  }

  if (validateChargingPlan(scenario, plan).length > 0) {
    throw new Error("Generated charging plan failed validation");
  }
  return {
    scenarioId,
    revision: (previous?.revision ?? 0) + 1,
    parentRevision: previous?.revision ?? null,
    currentSlot,
    policy,
    scenario,
    completedPlan,
    plan,
    results: simulateCharging(scenario, plan),
  };
}

/** The caller owns the pool. */
export function buildApi(pool: Pool) {
  const store = new PostgresStore(pool);
  const app = Fastify({ ajv: { customOptions: { coerceTypes: false, removeAdditional: false } } });

  const requireAccount = installAuth(app, pool);
  registerWorkspace(app);
  app.get<{ Params: { shareId: string } }>("/share/:shareId/data", {
    schema: { params: shareParams },
  }, async ({ params }, reply) => {
    reply.header("Cache-Control", "no-store");
    return await store.getSharedScenario(params.shareId) ?? reply.code(404).send({ message: "Shared depot not found" });
  });
  app.register(async (app) => {
    app.addHook("preHandler", requireAccount);
    app.post<{ Params: ScenarioParams }>("/scenarios/:scenarioId/share", {
      schema: { params: scenarioParams },
    }, async ({ params, accountId }, reply) => {
      const shareId = await store.shareScenario(params.scenarioId, accountId);
      if (!shareId) return reply.code(404).send({ message: "Scenario not found" });
      return { path: `/share/${shareId}` };
    });

    app.get("/scenarios", async ({ accountId }) => store.listScenarios(accountId));
    app.post<{ Body: Scenario }>("/scenarios", { schema: { body: scenarioBody } }, async ({ body, accountId }, reply) => {
      const vanIds = new Set(body.vans.map(({ id }) => id));
      const chargerIds = new Set(body.chargers.map(({ id }) => id));
      if (vanIds.size !== body.vans.length || chargerIds.size !== body.chargers.length) {
        return reply.code(422).send({ message: "Van and charger IDs must be unique within their resource type" });
      }
      const stored = await store.createScenario(body, accountId);
      return reply.code(201).header("location", `/scenarios/${stored.id}`).send(stored);
    });

    app.get<{ Params: ScenarioParams }>("/scenarios/:scenarioId", { schema: { params: scenarioParams } }, async ({ params, accountId, headers }, reply) => {
      const stored = await store.getScenario(params.scenarioId, accountId);
      if (!stored) return reply.code(404).send({ message: "Scenario not found" });
      reply.header("Vary", "Accept");
      if (headers.accept?.split(",")[0]?.trim() === "text/html") {
        return reply.redirect(`/depots/${stored.id}`);
      }
      return stored;
    });

    app.get<{ Params: ScenarioParams }>("/scenarios/:scenarioId/revisions", {
      schema: { params: scenarioParams },
    }, async ({ params, accountId }, reply) => {
      if (await store.getScenario(params.scenarioId, accountId) === undefined) {
        return reply.code(404).send({ message: "Scenario not found" });
      }
      return store.listRevisions(params.scenarioId);
    });

    app.get<{ Params: ScenarioParams & { revision: string } }>("/scenarios/:scenarioId/revisions/:revision", {
      schema: { params: revisionParams },
    }, async ({ params, accountId }, reply) => {
      return await store.getRevision(params.scenarioId, Number(params.revision), accountId) ??
        reply.code(404).send({ message: "Plan revision not found" });
    });

    app.post<{ Params: ScenarioParams; Body: RevisionRequest }>("/scenarios/:scenarioId/revisions", {
      schema: { params: scenarioParams, body: revisionBody },
    }, async ({ params, body, accountId }, reply) => {
      const stored = await store.getScenario(params.scenarioId, accountId);
      if (stored === undefined) {
        return reply.code(404).send({ message: "Scenario not found" });
      }
      const previous = await store.latestRevision(stored.id);
      const parent = "parentRevision" in body ? body.parentRevision : undefined;
      if (parent !== previous?.revision) {
        return reply.code(409).send({ message: "A revision must build on the current head, or initialize an empty plan history" });
      }

      const revision = buildRevision(stored.id, stored.scenario, previous, body);
      if (!await store.appendRevision(revision)) {
        return reply.code(409).send({ message: "The plan was revised concurrently" });
      }
      return reply.code(201).header("location", `/scenarios/${stored.id}/revisions/${revision.revision}`).send(revision);
    });
  });

  return app;
}
