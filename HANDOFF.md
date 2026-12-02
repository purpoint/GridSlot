# Handoff

The local repository is cloned from purpoint/GridSlot.

## Milestone 1 complete

The deterministic TypeScript simulator applies a supplied plan in 15-minute slots and reports delivered energy and departure target outcomes per van. The independent validator checks the depot cap, resource conflicts, charger availability, and van windows.

## Milestone 2 complete

`scheduleArrivalOrder` generates a plan by giving earlier arrivals first choice of charger each slot. Equal arrivals use scenario order, and each van takes the first available charger in scenario order that fits the remaining depot power. The demo validates the generated plan before simulating it.

Both demo vans met their departure targets. `van-1` received 180,000 watt-minutes against a target of 180,000, and `van-2` received 150,000 against a target of 120,000. In a test with one charger, an earlier arrival used the only slot available to a later arrival with a tighter deadline, which departed with zero energy.

## Milestone 3 complete

`scheduleDeadlineAware` prioritizes the earliest departure in each slot, with ties broken by arrival time and then scenario order. Both policies use the same charger selection and slot accounting. The demo ran both policies on each identical scenario, and the independent validator accepted all four plans before simulation.

| Scenario | Arrival-order targets met | Deadline-aware targets met | Arrival-order shortfall (W-min) | Deadline-aware shortfall (W-min) |
| --- | ---: | ---: | ---: | ---: |
| Standard depot | 2/2 | 2/2 | 0 | 0 |
| Tight departure | 1/2 | 2/2 | 90,000 | 0 |

In the tight-departure scenario, deadline-aware scheduling gave the urgent van its only available slot and moved the early van's second session one slot later. The urgent van received 90,000 watt-minutes and the early van still received its full 180,000 watt-minutes.

## Milestone 4 complete

`replanCharging` takes an updated scenario, confirmed completed assignments, and the current slot. It carries forward the energy from completed assignments and uses deadline-aware scheduling for remaining demand. The current slot is the first slot that can change. A late van's missed session is excluded from the completed assignments.

Both revised demo plans passed validation before simulation. In the slot 2 outage, `van-2` kept its 60,000 watt-minutes from slot 1 and received another 60,000 on the backup charger. Both vans met their targets. When `van-2` arrived in slot 2, it received 90,000 watt-minutes and missed its target by 30,000. In both cases `van-1` retained its full 180,000 watt-minutes.

## Milestone 5 complete

The Fastify API stores scenarios in PostgreSQL, generates an initial plan with either policy, and appends deadline-aware revisions after a charger outage or late arrival. Each revision keeps the scenario snapshot, completed assignments, plan, and simulation results. Replans require the current parent revision and preserve confirmed history. A PostgreSQL primary key allows only one concurrent append from the same parent.

The integration test recorded an initial plan, a late-arrival replan, and an outage replan. The outage moved the remaining session to the backup charger and the affected van finished with 150,000 watt-minutes. Reopening the API recovered all three revisions, and validating and simulating the saved plans reproduced their stored outcomes.

## Milestone 6 complete

`npm run benchmark` compared both policies on the same seed 42 depot with 80 vans, 20 chargers, and a 150 kW cap. Chargers 1–10 went offline for slots 16–23. Each policy preserved its own completed charging before slot 16 and replanned the remaining work. All four reported plans passed validation before simulation.

| Policy | Plan | On-time departures | Shortfall (W-min) | Peak power (W) | Median replan (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| Arrival order | Undisturbed | 42/80 | 37,029,000 | 146,000 | — |
| Arrival order | After replan | 41/80 | 38,991,000 | 146,000 | 0.063 |
| Deadline aware | Undisturbed | 38/80 | 29,997,000 | 146,000 | — |
| Deadline aware | After replan | 38/80 | 32,322,000 | 146,000 | 0.084 |

After the outage, arrival order met three more departure targets, and deadline-aware scheduling reduced the total shortfall by 111.15 kWh. The peak covers the full plan, including completed slots. Times are local medians from 101 measured replans per policy after 20 warmups on macOS arm64 with Node.js v25.2.1. They include validation and simulation of completed slots and generation of the revised plan. Validation and simulation of the full revised plan run outside the timer.

## Checks run

- `TEST_DATABASE_URL=… npm test` passed all 24 tests against an isolated PostgreSQL 15.18 instance, including four new benchmark and replanning tests.
- `npm run typecheck` passed.
- `npm run benchmark` produced the results above. `npm run benchmark -- 43` verified the optional seed.
- `npm run demo` reproduced the existing scheduling and replanning results.
- `git diff --check` passed.

## Open issues

No known milestone 6 defects. Timing varies with the machine and runtime load.

## Next step

All six milestones in the README are complete.

## Interview dashboard

The dashboard visualizes the seed 42 benchmark and its recorded timings. Chrome checks covered scenario and policy changes, the walkthrough, slot inspection, and a 390-pixel viewport. Run `npm run dashboard` to regenerate the offline presentation after changing the benchmark.

The selected depot blueprint now shows the 20 charging bays, slot-level draw, outage and recovery, full-shift policy comparison, and a guided walkthrough. The standalone build, type check, and offline Chrome interaction checks passed, including the mobile layout. Open `dist/gridslot-dashboard.html` to present it.

The GitHub Pages source is the static dashboard in `main:/docs`. After benchmark changes, run `npm run dashboard` and commit the regenerated snapshot with the source.

## Account workspace

Fastify serves the blueprint and account workspace on the same origin. Migration 002 adds accounts, expiring sessions, and scenario ownership. Unowned historical scenarios require explicit administrator assignment. The public benchmark remains accessible for recruiter walkthroughs.

All 24 tests passed with PostgreSQL, including owner isolation, sign-in, logout, session expiration, and cross-origin rejection. The dashboard build and type check passed. The registration form was checked in the local browser. Public sign-in requires a deployed HTTPS backend and PostgreSQL database, then a link from the Pages dashboard to the account workspace.

## Release verification

A fresh copy of the candidate files passed `npm ci`, the type check, the demo, benchmarks with seeds 42 and 43, and all 24 tests with PostgreSQL. The dashboard build reproduced the committed assignments byte for byte. A real browser check on a new database schema exercised registration, saving, logout, sign-in and reload, plus policy switching, bay inspection, the outage timeline, walkthrough and mobile layout. The next deployment step for public accounts is an HTTPS host for Fastify and PostgreSQL.

## Hosted workspace preparation

`render.yaml` configures a free Fastify service and private PostgreSQL database. Both startup migrations ran twice against an isolated PostgreSQL instance. All 24 tests and the TypeScript check passed. The existing GitHub Pages dashboard was reachable. The next release check is to provision the blueprint in the owner's Render workspace, verify registration, saving and repeat sign-in over HTTPS, then link the verified workspace from Pages. The free database expires 30 days after provisioning.

## Live account workspace

Render's free PostgreSQL slot was occupied, so GridSlot uses a dedicated Neon project in Singapore. The Render web service connects over TLS using its secret `DATABASE_URL`. GitHub Pages serves the public walkthrough and links to the hosted account workspace.

The live browser check registered a test account, saved the 80-van benchmark depot, and signed out. Starting at the published Pages dashboard, the Sign in link opened the HTTPS workspace. Signing back in restored the same saved scenario ID. The test ended signed out. All 24 local tests passed with PostgreSQL, along with the type check and dashboard build.

The free web service can take about a minute to wake after inactivity. For future releases that change authentication or persistence, repeat the sign-in and saved-scenario check from the recruiter link.

## Saved depot dashboard

The workspace now opens a private blueprint for each saved scenario. It reads the owner's stored vans, energy targets, charger ratings, outages, and shared power limit. The timeline starts at the earliest slot with peak fleet occupancy. Selecting a bay inspects its availability and filtering the manifest shows which vans are present. API clients can still retrieve the scenario as JSON.

All 24 tests passed against isolated PostgreSQL, including the saved scenario's browser redirect and JSON response. The TypeScript, dashboard script syntax, and diff checks passed. The deployed workspace reopened an existing 80-van, 20-charger depot at slot 20. Moving to slot 21 and enabling In yard only displayed 78 matching rows. Selecting bay 09 showed its 22 kW rating and available status. Repeat this browser check after changes to saved-scenario navigation or slot handling.

## Read-only sharing

The owner can create a stable share link from a saved depot. A separate public GET route loads that single scenario into the same interactive blueprint. Existing depots start private. Migration 003 adds a unique share ID, and concurrent share requests for a depot return the same link.

All 24 tests passed with PostgreSQL. Coverage includes anonymous blueprint reads, owner-only link creation, concurrent requests, and the absence of a write route on the shared data endpoint. The type check, browser script syntax check, and diff check passed. On Render, the owner created a link for the existing recruiter depot. Requests without cookies loaded the HTML and the correct 80-van, 20-charger scenario. The public blueprint showed Read only and moving the timeline to slot 21 showed 78 vans in the yard. Repeat these checks when changing share permissions.

## GitHub project listing

The repository About section links to the shared depot and describes the scheduling comparison. The README links to both the saved depot and the outage walkthrough. GitHub returned the configured homepage and description, and the shared data endpoint returned the expected 80 vans and 20 chargers without sign-in. If the featured depot changes, update both the About website and the README link.
