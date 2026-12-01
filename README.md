# GridSlot

A simulator for charging delivery vans before their departure deadlines while respecting the depot's power limit. It compares arrival-order and deadline-aware scheduling and replans after disruptions.

## Interview dashboard

Open the [live charging yard](https://purpoint.github.io/GridSlot/) or `docs/index.html` locally and select **Start walkthrough**. Inspect a bay or scrub the shift timeline to explore the seed 42 benchmark. Run `npm run dashboard` to refresh the assignments from the simulator and produce a single offline presentation file at `dist/gridslot-dashboard.html`. The timing cards show the recorded milestone 6 medians.

## Run the demo

With Node.js 22 or later, run the following commands from the repository root.

```sh
npm ci
npm run demo
npm test
npm run typecheck
```

The demo in `src/demo.ts` runs both policies on the same two scenarios and shows replanning after a charger outage and a late arrival. It validates each generated plan before simulating it, then prints energy delivered per van, departure targets met, and total energy shortfall. Edit the scenarios in that file to try different inputs.

Arrival order gives earlier arrivals first choice of charger in each slot, with ties decided by van order in the scenario. Deadline-aware scheduling gives vans with the earliest departure deadline first choice, breaking ties by arrival time and then scenario order. Both policies give each eligible van the first available charger in scenario order that fits the depot's remaining power for the slot.

- Slots are zero-based and 15 minutes long. A van can charge in its arrival slot and every slot up to its departure slot, which is excluded. A charger can declare unavailable slots.
- Each assignment runs one charger at its rated power for the entire slot. The depot limit applies to the combined assigned power in each slot. Power is measured in integer watts and energy in integer watt-minutes. One kWh equals 60,000 watt-minutes.
- The scenario uses unique IDs within each resource type, nonnegative integer slots, energy requirements and depot limits, and positive integer charger ratings. Scenario values and their power and energy totals must fit in JavaScript's safe integer range.
- Call `validateChargingPlan` before passing a plan to `simulateCharging`. The validator checks whether assignments are feasible. The simulator credits all assigned energy and considers a target met when the delivered energy is at least the requirement.

## Replan after a disruption

Call `replanCharging(updatedScenario, completedPlan, currentSlot)` at the start of a slot. Add outage slots to the affected charger's `unavailableSlots` or update the late van's `arrivalSlot`. Keep the scenario consistent with completed charging, including the original charger ratings. Supply only assignments that actually ran before `currentSlot`, since a late van may have missed an earlier assignment. The returned plan keeps those assignments and uses deadline-aware scheduling for the remaining energy from `currentSlot` onward. Validate and simulate the full returned plan against the updated scenario and its original energy targets.

## Run the API

Create a PostgreSQL database and set `DATABASE_URL` to its connection string. The server listens on `127.0.0.1:3000` by default. Set `PORT` to use a different port.

```sh
npm ci
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/001_initial.sql
npm run build
npm start
```

| Method and path | Behavior |
| --- | --- |
| `POST /scenarios` | Store a scenario and return `{ id, scenario }`. |
| `GET /scenarios/:id` | Read the original scenario. |
| `POST /scenarios/:id/revisions` | Generate the initial plan or replan from the latest revision. |
| `GET /scenarios/:id/revisions` | List saved revisions in order. |
| `GET /scenarios/:id/revisions/:revision` | Read a specific revision. |

Send JSON using `Content-Type: application/json`. A scenario uses the `Scenario` fields from `src/scenario.ts`. The API accepts slot indices through 35,136, a 366-day horizon, and bounds charger ratings so energy delivered across that horizon fits in a safe integer.

To create the initial plan, post `{"policy":"deadline-aware"}` or choose `arrival-order`. To replan, send the latest revision number, the current slot, the full list of confirmed assignments before that slot, and one disruption. For example, the following request takes `fast` out of service in slot 1.

```json
{
  "parentRevision": 1,
  "currentSlot": 1,
  "completedPlan": [{ "slot": 0, "vanId": "van-1", "chargerId": "fast" }],
  "disruption": { "type": "charger-outage", "chargerId": "fast", "unavailableSlots": [1] }
}
```

For a late arrival, use `{"type":"late-arrival","vanId":"van-2","arrivalSlot":2}` as the disruption. Confirmations from before the parent revision's current slot carry forward exactly. Each revision stores its scenario snapshot, policy, cutoff, completed charging, validated plan, and simulation results. A stale parent returns HTTP 409, and incompatible history or disruption data returns HTTP 422.

Run the PostgreSQL integration test with `TEST_DATABASE_URL="$DATABASE_URL" npm test`. The database user needs permission to create a temporary schema, which the test removes afterward. Without that variable, the database integration test is skipped.

## Run the benchmark

```sh
npm run benchmark
npm run benchmark -- 43
```

The default seed is 42. Both policies run on the same depot with 80 vans, 20 chargers, and a 150 kW cap. The benchmark measures the undisturbed plans, then takes chargers 1–10 offline for slots 16–23. Each policy replans from slot 16 using its own completed assignments.

Every reported plan is validated before simulation. An on-time departure means the van reached its energy target by its departure slot. Total shortfall adds each van's unmet energy, and peak power is the highest combined charger draw in any slot of the full plan. Replanning time is the median of 101 local measurements per policy after 20 warmups. It includes checking and simulating the completed history and building the revised plan. The benchmark validates and simulates the full plan outside the timed call and runs without the API or database.

## Milestones

1. Build a deterministic TypeScript simulator and an independent schedule validator. Add a runnable example and tests for a valid plan, depot power breaches, double bookings, and charging outside a van's availability window.
2. Add an arrival-order scheduling baseline.
3. Add a deadline-aware scheduler and compare both policies on the same scenarios.
4. Replan from the current slot after a disruption while preserving previously delivered energy.
5. Add a Fastify API and PostgreSQL persistence for scenarios and plan revisions.
6. Benchmark a seeded depot with 80 vans and 20 chargers. Compare on-time departures, energy shortfall, peak power, and replanning time.
