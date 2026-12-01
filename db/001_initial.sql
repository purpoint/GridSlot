BEGIN;

CREATE TABLE IF NOT EXISTS scenarios (
  id uuid PRIMARY KEY,
  scenario jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS plan_revisions (
  scenario_id uuid NOT NULL REFERENCES scenarios (id),
  revision integer NOT NULL CHECK (revision > 0),
  snapshot jsonb NOT NULL,
  PRIMARY KEY (scenario_id, revision)
);

COMMIT;
