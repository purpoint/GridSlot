# Handoff

The local repository is cloned from purpoint/GridSlot.

## Milestone 1 complete

The deterministic TypeScript simulator applies a supplied plan in 15-minute slots and reports delivered energy and departure target outcomes per van. The independent validator checks the depot cap, resource conflicts, charger availability, and van windows.

## Milestone 2 complete

`scheduleArrivalOrder` generates a plan by giving earlier arrivals first choice of charger each slot. Equal arrivals use scenario order, and each van takes the first available charger in scenario order that fits the remaining depot power. The demo validates the generated plan before simulating it.

Both demo vans met their departure targets. `van-1` received 180,000 watt-minutes against a target of 180,000, and `van-2` received 150,000 against a target of 120,000. In a test with one charger, an earlier arrival used the only slot available to a later arrival with a tighter deadline, which departed with zero energy.

## Checks run

- `npm test` passed all 12 tests, including three arrival-order scheduler tests.
- `npm run typecheck` passed.
- `npm run demo` generated and validated the plan and printed the departure results above.
- `git diff --check` passed.

## Open issues

No known milestone 2 defects.

## Next step

Implement the deadline-aware scheduler and compare it with arrival order on identical scenarios. Validate and simulate both plans and report the observed departure outcomes.
