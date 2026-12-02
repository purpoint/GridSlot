# GridSlot

What happens when half the chargers at a van depot go offline four hours into a shift? GridSlot keeps track of the energy each van has already received, reschedules the remaining charging time, and shows which vans can still leave on time.

**[Explore the live depot](https://gridslot-workspace.onrender.com/share/f629d44a-8316-473a-875e-cd1dce9fac34)** · [Try the charger outage walkthrough](https://purpoint.github.io/GridSlot/)

The live depot opens without sign-in. Select a charging bay to see its power rating, or move the timeline to see which of the 80 vans are in the yard.

In the outage walkthrough, select **Start walkthrough** or move the timeline from slot **15** to **16**. Ten of the twenty bays go offline. Click a bay to inspect its assignment, then jump to slot **24** to see the chargers return. The public demo runs entirely in the browser. Select **Sign in** to open the hosted workspace, create an account, and save a private copy of the benchmark depot.

## What the benchmark showed

Both policies ran on the same simulated depot with **80 vans, 20 chargers, and a 150 kW shared limit**. Each policy replanned from its own confirmed charging history when the two-hour outage began.

| Policy after the outage | Vans ready by departure | Energy shortfall | Peak draw | Median replan |
| --- | ---: | ---: | ---: | ---: |
| Arrival order | 41 / 80 | 649.85 kWh | 146 kW | 0.063 ms |
| Earliest departure first | 38 / 80 | 538.70 kWh | 146 kW | 0.084 ms |

On this run, arrival order got **three more vans** ready by departure. Giving earlier deadlines priority reduced total unmet demand by **111.15 kWh**. A van that leaves just below its target counts as one missed departure, so the departure count and the energy shortfall measure different outcomes.

These figures use synthetic seed 42. Replanning times are local medians from 101 measurements per policy after 20 warmups, on macOS arm64 with Node.js 25.2.1. They cover checking completed assignments, calculating delivered energy, and scheduling the remaining demand.

## How a plan works

1. **Schedule.** Every 15 minutes, each eligible van gets the first available charger in scenario order that fits the remaining depot power. Arrival order prioritizes the earliest arrival. Deadline-aware scheduling prioritizes the earliest departure, then arrival time. Remaining ties use scenario order.
2. **Validate.** An independent validator checks charger availability, arrival and departure windows, double-bookings, and total depot power. A van may charge in its arrival slot. Its departure slot is the first slot in which it is absent.
3. **Simulate.** Each assignment delivers the charger's rated watts multiplied by 15 minutes. The simulator sums integer watt-minutes per van and checks its departure target. One kWh equals 60,000 watt-minutes.
4. **Replan.** At a slot boundary, the replanner credits only confirmed assignments from earlier slots. A late van gets no credit for a session it missed. PostgreSQL stores each revision with its scenario snapshot, completed history, validated plan, and results.

## Run it locally

With Node.js 22 or later, run these commands from the repository root. The simulator, benchmark, and dashboard build work without a database.

```sh
npm ci
npm run demo
npm run benchmark
npm test
npm run typecheck
```

Use `npm run benchmark -- 43` to try another seed. To present offline, run `npm run dashboard` and open `dist/gridslot-dashboard.html`. It includes the blueprint, controls, and benchmark data in one file.

## Accounts and API

Create a PostgreSQL database and set `DATABASE_URL` to its connection string. Apply the migrations and start Fastify.

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/001_initial.sql -f db/002_accounts.sql -f db/003_depot_sharing.sql
npm run build
npm start
```

Open [the local workspace](http://127.0.0.1:3000/account) to create an account and save a depot. Open a saved depot to inspect charger availability and the van manifest at any 15-minute slot. The view opens at peak yard occupancy. Select **Share read-only link** to let anyone with the link explore that depot without an account. Repeating this action returns the same link. Scenario and revision endpoints require a session and restrict access to the owning account. Passwords use salted scrypt hashes. Signing out revokes the session, and sessions expire after seven days.

To host the workspace, create a dedicated Neon PostgreSQL project and [deploy the GridSlot web service on Render](https://render.com/deploy?repo=https://github.com/purpoint/GridSlot). Supply the database's TLS connection string as the service's secret `DATABASE_URL`. The service applies the SQL migrations at startup and serves the dashboard and account workspace on the same origin.

<details>
<summary>API routes, revision requests, and deployment</summary>

| Method and route | Purpose |
| --- | --- |
| `POST /auth/register`, `POST /auth/login` | Send a JSON username and password to create an account or start a session. |
| `GET /auth/me`, `POST /auth/logout` | Check the current session or revoke it. |
| `POST /scenarios`, `GET /scenarios` | Save a scenario or list your saved depots. |
| `GET /scenarios/:id` | Read the original scenario. |
| `POST /scenarios/:id/revisions` | Generate the initial plan or append a replan. |
| `GET /scenarios/:id/revisions` | List revisions in order. |
| `GET /scenarios/:id/revisions/:revision` | Retrieve one saved revision. |

Send JSON with `Content-Type: application/json`. Scenario fields are defined in [the TypeScript model](src/scenario.ts). The API accepts slots through 35,136, a 366-day horizon. Choose `arrival-order` or `deadline-aware` as the policy for the initial revision.

For a replan, supply the latest revision number, the current slot, all confirmed earlier assignments, and one disruption. For example, this request takes charger `fast` offline in slot 1 after it charged `van-1` in slot 0.

```json
{
  "parentRevision": 1,
  "currentSlot": 1,
  "completedPlan": [{ "slot": 0, "vanId": "van-1", "chargerId": "fast" }],
  "disruption": { "type": "charger-outage", "chargerId": "fast", "unavailableSlots": [1] }
}
```

A late arrival uses `{"type":"late-arrival","vanId":"van-2","arrivalSlot":2}`. A stale parent returns HTTP 409. Incompatible history or disruption data returns HTTP 422.

GitHub Pages serves the public dashboard. Public account access requires an HTTPS deployment of Fastify with PostgreSQL. Set `NODE_ENV=production`, preserve the public Host header, and configure `HOST` and `PORT` for the deployment. The local defaults are `127.0.0.1` and `3000`. Scenarios created before migration 002 retain their history and need an administrator to assign a verified owner.

</details>

## Tests

Run `TEST_DATABASE_URL="$DATABASE_URL" npm test` to include the PostgreSQL integration test. It creates and removes an isolated schema, reloads saved revisions, checks that only one concurrent revision succeeds, and verifies account isolation and session revocation. Without a test database, the remaining tests cover request validation, scheduling, energy accounting, disruptions, and reproducible benchmark outcomes.
