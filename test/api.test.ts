import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import pg from "pg";
import { buildApi } from "../src/api.js";
import type { PlanRevision, StoredScenario } from "../src/postgres.js";
import type { Scenario } from "../src/scenario.js";
import { simulateCharging } from "../src/simulator.js";
import { validateChargingPlan } from "../src/validator.js";

const depot: Scenario = {
  depotPowerLimitWatts: 10_000,
  vans: [
    { id: "first", arrivalSlot: 0, departureSlot: 2, requiredEnergyWattMinutes: 180_000 },
    { id: "second", arrivalSlot: 1, departureSlot: 4, requiredEnergyWattMinutes: 120_000 },
  ],
  chargers: [
    { id: "fast", powerWatts: 6_000 },
    { id: "backup", powerWatts: 4_000 },
  ],
};

test("rejects malformed API requests before connecting to PostgreSQL", async (context) => {
  const pool = new pg.Pool();
  const app = buildApi(pool);
  context.after(async () => {
    await app.close();
    await pool.end();
  });

  const invalidNumber = await app.inject({
    method: "POST",
    url: "/scenarios",
    payload: { ...depot, depotPowerLimitWatts: "10000" },
  });
  assert.equal(invalidNumber.statusCode, 400);

  const duplicateIds = await app.inject({
    method: "POST",
    url: "/scenarios",
    payload: { ...depot, vans: [depot.vans[0], depot.vans[0]] },
  });
  assert.equal(duplicateIds.statusCode, 422);

  const invalidId = await app.inject({ method: "GET", url: "/scenarios/invalid-id" });
  assert.equal(invalidId.statusCode, 400);

  const invalidPolicy = await app.inject({
    method: "POST",
    url: `/scenarios/${randomUUID()}/revisions`,
    payload: { policy: "unknown" },
  });
  assert.equal(invalidPolicy.statusCode, 400);
});

const connectionString = process.env.TEST_DATABASE_URL;

test("persists scenario snapshots, charging history, and one winning revision per parent", {
  skip: !connectionString && "Set TEST_DATABASE_URL to run PostgreSQL integration tests",
}, async (context) => {
  const schema = `gridslot_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Pool({ connectionString });
  const options = { connectionString, options: `-c search_path=${schema}` };
  let pool = new pg.Pool(options);
  let app = buildApi(pool);
  context.after(async () => {
    await app.close();
    await pool.end();
    try {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await admin.end();
    }
  });

  await admin.query(`CREATE SCHEMA "${schema}"`);
  const migration = await readFile(new URL("../../db/001_initial.sql", import.meta.url), "utf8");
  await pool.query(migration);

  const created = await app.inject({ method: "POST", url: "/scenarios", payload: depot });
  assert.equal(created.statusCode, 201, created.body);
  const stored = created.json<StoredScenario>();
  assert.deepEqual(stored.scenario, depot);
  const scenarioUrl = `/scenarios/${stored.id}`;
  const revisionsUrl = `${scenarioUrl}/revisions`;
  assert.equal(created.headers.location, scenarioUrl);
  assert.deepEqual((await app.inject({ url: revisionsUrl })).json(), []);
  assert.equal((await app.inject({ url: `${revisionsUrl}/1` })).statusCode, 404);
  assert.equal((await app.inject({ url: `/scenarios/${randomUUID()}` })).statusCode, 404);

  const initial = await app.inject({
    method: "POST", url: revisionsUrl, payload: { policy: "arrival-order" },
  });
  assert.equal(initial.statusCode, 201, initial.body);
  const first = initial.json<PlanRevision>();
  assert.equal(first.revision, 1);
  assert.equal(first.parentRevision, null);
  assert.equal(initial.headers.location, `${revisionsUrl}/1`);

  const confirmed = first.plan.filter(({ vanId, slot }) => vanId === "first" && slot < 2);
  const lateRequest = {
    parentRevision: 1,
    currentSlot: 2,
    completedPlan: confirmed,
    disruption: { type: "late-arrival", vanId: "second", arrivalSlot: 2 },
  };
  const late = await app.inject({ method: "POST", url: revisionsUrl, payload: lateRequest });
  assert.equal(late.statusCode, 201, late.body);
  const second = late.json<PlanRevision>();
  assert.equal(second.parentRevision, 1);
  assert.equal(second.scenario.vans[1].arrivalSlot, 2);
  assert.equal(second.policy, "deadline-aware");
  assert.deepEqual(second.completedPlan, confirmed);

  const outage = {
    parentRevision: 2,
    currentSlot: 3,
    completedPlan: second.plan.filter(({ slot }) => slot < 3),
    disruption: { type: "charger-outage", chargerId: "fast", unavailableSlots: [3] },
  };
  const stale = await app.inject({ method: "POST", url: revisionsUrl, payload: lateRequest });
  assert.equal(stale.statusCode, 409);
  const droppedHistory = await app.inject({
    method: "POST", url: revisionsUrl, payload: { ...outage, completedPlan: [] },
  });
  assert.equal(droppedHistory.statusCode, 422);
  const invalidHistory = await app.inject({
    method: "POST",
    url: revisionsUrl,
    payload: { ...outage, completedPlan: [...outage.completedPlan, { slot: 3, vanId: "second", chargerId: "backup" }] },
  });
  assert.equal(invalidHistory.statusCode, 422);
  const retroactiveOutage = await app.inject({
    method: "POST", url: revisionsUrl, payload: {
      ...outage, disruption: { ...outage.disruption, unavailableSlots: [2] },
    },
  });
  assert.equal(retroactiveOutage.statusCode, 422);

  const attempts = await Promise.all([
    app.inject({ method: "POST", url: revisionsUrl, payload: outage }),
    app.inject({ method: "POST", url: revisionsUrl, payload: outage }),
  ]);
  assert.deepEqual(attempts.map(({ statusCode }) => statusCode).sort(), [201, 409]);
  const third = attempts.find(({ statusCode }) => statusCode === 201)!.json<PlanRevision>();
  assert.equal(third.parentRevision, 2);
  assert.deepEqual(third.completedPlan, outage.completedPlan);
  assert.deepEqual(third.plan.at(-1), { slot: 3, vanId: "second", chargerId: "backup" });
  assert.equal(third.results[1].deliveredEnergyWattMinutes, 150_000);

  await app.close();
  await pool.end();
  pool = new pg.Pool(options);
  app = buildApi(pool);

  assert.deepEqual((await app.inject({ url: scenarioUrl })).json(), stored);
  assert.deepEqual((await app.inject({ url: revisionsUrl })).json(), [first, second, third]);
  for (const revision of [first, second, third]) {
    const loaded = (await app.inject({ url: `${revisionsUrl}/${revision.revision}` })).json<PlanRevision>();
    assert.deepEqual(loaded, revision);
    assert.deepEqual(validateChargingPlan(loaded.scenario, loaded.plan), []);
    assert.deepEqual(simulateCharging(loaded.scenario, loaded.plan), loaded.results);
  }
});
