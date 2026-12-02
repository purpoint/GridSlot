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

  const anonymous = await app.inject({ method: "POST", url: "/scenarios", payload: depot });
  assert.equal(anonymous.statusCode, 401);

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

  await pool.query(await readFile(new URL("../../db/002_accounts.sql", import.meta.url), "utf8"));
  await pool.query(await readFile(new URL("../../db/003_depot_sharing.sql", import.meta.url), "utf8"));
  const credentials = { username: "operator", password: randomUUID() };
  const registered = await app.inject({ method: "POST", url: "/auth/register", payload: credentials });
  assert.equal(registered.statusCode, 201, registered.body);
  const login = await app.inject({ method: "POST", url: "/auth/login", payload: credentials });
  assert.equal(login.statusCode, 200, login.body);
  const cookies = { gridslot: login.cookies[0].value };
  const rejected = await app.inject({ method: "POST", url: "/auth/login", payload: { ...credentials, password: randomUUID() } });
  assert.equal(rejected.statusCode, 401);
  const duplicateIds = await app.inject({ cookies,
    method: "POST",
    url: "/scenarios",
    payload: { ...depot, vans: [depot.vans[0], depot.vans[0]] },
  });
  assert.equal(duplicateIds.statusCode, 422);

  const created = await app.inject({ cookies, method: "POST", url: "/scenarios", payload: depot });
  assert.equal(created.statusCode, 201, created.body);
  const stored = created.json<StoredScenario>();
  assert.deepEqual(stored.scenario, depot);
  const scenarioUrl = `/scenarios/${stored.id}`;
  const browserRequest = await app.inject({ cookies, url: scenarioUrl, headers: { accept: "text/html,application/xhtml+xml" } });
  assert.equal(browserRequest.statusCode, 302);
  assert.equal(browserRequest.headers.location, `/depots/${stored.id}`);
  const dashboard = await app.inject({ url: browserRequest.headers.location });
  assert.match(dashboard.body, /Van manifest/);
  assert.match(dashboard.headers["content-type"] as string, /text\/html/);
  const jsonRequest = await app.inject({ cookies, url: scenarioUrl, headers: { accept: "application/json" } });
  assert.deepEqual(jsonRequest.json(), stored);
  const shareUrl = scenarioUrl + "/share";
  assert.equal((await app.inject({ url: `/share/${stored.id}/data` })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: shareUrl })).statusCode, 401);
  const shareResults = await Promise.all([1, 2].map(() => app.inject({ method: "POST", url: shareUrl, cookies })));
  for (const share of shareResults) assert.equal(share.statusCode, 200, share.body);
  const sharePath = shareResults[0].json().path;
  assert.equal(shareResults[1].json().path, sharePath);
  assert.notEqual(sharePath, `/share/${stored.id}`);
  assert.deepEqual((await app.inject({ url: sharePath + "/data" })).json(), stored);
  assert.equal((await app.inject({ method: "POST", url: sharePath + "/data" })).statusCode, 404);
  const revisionsUrl = `${scenarioUrl}/revisions`;
  assert.equal(created.headers.location, scenarioUrl);
  assert.deepEqual((await app.inject({ cookies, url: revisionsUrl })).json(), []);
  assert.equal((await app.inject({ cookies, url: `${revisionsUrl}/1` })).statusCode, 404);
  assert.equal((await app.inject({ cookies, url: `/scenarios/${randomUUID()}` })).statusCode, 404);

  const initial = await app.inject({ cookies,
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
  const late = await app.inject({ cookies, method: "POST", url: revisionsUrl, payload: lateRequest });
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
  const stale = await app.inject({ cookies, method: "POST", url: revisionsUrl, payload: lateRequest });
  assert.equal(stale.statusCode, 409);
  const droppedHistory = await app.inject({ cookies,
    method: "POST", url: revisionsUrl, payload: { ...outage, completedPlan: [] },
  });
  assert.equal(droppedHistory.statusCode, 422);
  const invalidHistory = await app.inject({ cookies,
    method: "POST",
    url: revisionsUrl,
    payload: { ...outage, completedPlan: [...outage.completedPlan, { slot: 3, vanId: "second", chargerId: "backup" }] },
  });
  assert.equal(invalidHistory.statusCode, 422);
  const retroactiveOutage = await app.inject({ cookies,
    method: "POST", url: revisionsUrl, payload: {
      ...outage, disruption: { ...outage.disruption, unavailableSlots: [2] },
    },
  });
  assert.equal(retroactiveOutage.statusCode, 422);

  const attempts = await Promise.all([
    app.inject({ cookies, method: "POST", url: revisionsUrl, payload: outage }),
    app.inject({ cookies, method: "POST", url: revisionsUrl, payload: outage }),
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

  assert.deepEqual((await app.inject({ cookies, url: scenarioUrl })).json(), stored);
  assert.deepEqual((await app.inject({ cookies, url: revisionsUrl })).json(), [first, second, third]);
  for (const revision of [first, second, third]) {
    const loaded = (await app.inject({ cookies, url: `${revisionsUrl}/${revision.revision}` })).json<PlanRevision>();
    assert.deepEqual(loaded, revision);
    assert.deepEqual(validateChargingPlan(loaded.scenario, loaded.plan), []);
    assert.deepEqual(simulateCharging(loaded.scenario, loaded.plan), loaded.results);
  }

  const other = await app.inject({ method: "POST", url: "/auth/register", payload: { username: "another", password: randomUUID() } });
  assert.equal(other.statusCode, 201, other.body);
  const otherCookies = { gridslot: other.cookies[0].value };
  assert.equal((await app.inject({ method: "POST", url: shareUrl, cookies: otherCookies })).statusCode, 404);
  assert.equal(login.cookies[0].httpOnly, true);
  assert.equal(login.cookies[0].sameSite, "Strict");
  assert.equal((await app.inject({ cookies, url: "/auth/me" })).json().username, "operator");
  const crossOrigin = await app.inject({
    cookies, method: "POST", url: "/auth/logout", headers: { origin: "https://unrelated.example" },
  });
  assert.equal(crossOrigin.statusCode, 403);
  for (const url of [scenarioUrl, revisionsUrl, revisionsUrl + "/1"]) {
    assert.equal((await app.inject({ cookies: otherCookies, url })).statusCode, 404);
  }
  assert.equal((await app.inject({ method: "POST", url: revisionsUrl, cookies: otherCookies, payload: lateRequest })).statusCode, 404);
  assert.deepEqual((await app.inject({ cookies: otherCookies, url: "/scenarios" })).json(), []);
  assert.equal((await app.inject({ cookies, method: "POST", url: "/auth/logout" })).statusCode, 204);
  assert.equal((await app.inject({ cookies, url: scenarioUrl })).statusCode, 401);
  await pool.query("UPDATE account_sessions SET expires_at = now() - interval '1 second'");
  assert.equal((await app.inject({ cookies: otherCookies, url: "/scenarios" })).statusCode, 401);
});
