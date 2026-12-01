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

## Checks run

- `npm test` passed all 18 tests, including outage recovery, late arrival, successive replans, and invalid history or cutoffs.
- `npm run typecheck` passed.
- `npm run demo` reproduced the policy comparison and validated and simulated both disruption plans.
- `git diff --check` passed.

## Open issues

No known milestone 4 defects. Replanning operates at slot boundaries and takes confirmed full-slot assignments as input.

## Next step

Add the Fastify API and PostgreSQL persistence for scenarios and plan revisions. Preserve enough completed-assignment history with each revision to replan and reproduce its simulated results.
