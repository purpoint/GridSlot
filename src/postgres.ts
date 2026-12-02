import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { ChargingPlan, Scenario } from "./scenario.js";
import type { VanChargingResult } from "./simulator.js";

export interface StoredScenario {
  readonly id: string;
  readonly scenario: Scenario;
}

export type ChargingPolicy = "arrival-order" | "deadline-aware";

export interface PlanRevision {
  readonly scenarioId: string;
  readonly revision: number;
  readonly parentRevision: number | null;
  readonly currentSlot: number;
  readonly policy: ChargingPolicy;
  readonly scenario: Scenario;
  readonly completedPlan: ChargingPlan;
  readonly plan: ChargingPlan;
  readonly results: readonly VanChargingResult[];
}

export class PostgresStore {
  constructor(private readonly pool: Pool) {}

  async createScenario(scenario: Scenario, ownerId: string): Promise<StoredScenario> {
    const { rows } = await this.pool.query<StoredScenario>(
      "INSERT INTO scenarios (id, scenario, owner_id) VALUES ($1, $2, $3) RETURNING id, scenario",
      [randomUUID(), scenario, ownerId],
    );
    return rows[0];
  }

  async listScenarios(ownerId: string): Promise<StoredScenario[]> {
    const { rows } = await this.pool.query<StoredScenario>("SELECT id, scenario FROM scenarios WHERE owner_id = $1 ORDER BY id", [ownerId]);
    return rows;
  }

  async getScenario(id: string, ownerId: string): Promise<StoredScenario | undefined> {
    const { rows } = await this.pool.query<StoredScenario>("SELECT id, scenario FROM scenarios WHERE id = $1 AND owner_id = $2", [id, ownerId]);
    return rows[0];
  }

  async shareScenario(id: string, ownerId: string): Promise<string | undefined> {
    const { rows } = await this.pool.query<{ share_id: string }>(
      `UPDATE scenarios SET share_id = COALESCE(share_id, $3)
       WHERE id = $1 AND owner_id = $2 RETURNING share_id`,
      [id, ownerId, randomUUID()],
    );
    return rows[0]?.share_id;
  }

  async getSharedScenario(shareId: string): Promise<StoredScenario | undefined> {
    const { rows } = await this.pool.query<StoredScenario>(
      "SELECT id, scenario FROM scenarios WHERE share_id = $1", [shareId],
    );
    return rows[0];
  }

  async getRevision(id: string, revision: number, ownerId: string): Promise<PlanRevision | undefined> {
    const { rows } = await this.pool.query<{ snapshot: PlanRevision }>(
      "SELECT snapshot FROM plan_revisions JOIN scenarios ON id = scenario_id WHERE scenario_id = $1 AND revision = $2::bigint AND owner_id = $3",
      [id, revision, ownerId],
    );
    return rows[0]?.snapshot;
  }

  async listRevisions(id: string): Promise<PlanRevision[]> {
    const { rows } = await this.pool.query<{ snapshot: PlanRevision }>(
      "SELECT snapshot FROM plan_revisions WHERE scenario_id = $1 ORDER BY revision",
      [id],
    );
    return rows.map(({ snapshot }) => snapshot);
  }

  async latestRevision(id: string): Promise<PlanRevision | undefined> {
    const { rows } = await this.pool.query<{ snapshot: PlanRevision }>(
      "SELECT snapshot FROM plan_revisions WHERE scenario_id = $1 ORDER BY revision DESC LIMIT 1",
      [id],
    );
    return rows[0]?.snapshot;
  }

  async appendRevision(revision: PlanRevision): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `INSERT INTO plan_revisions (scenario_id, revision, snapshot) VALUES ($1, $2, $3)
       ON CONFLICT (scenario_id, revision) DO NOTHING`,
      [revision.scenarioId, revision.revision, revision],
    );
    return rowCount === 1;
  }
}
