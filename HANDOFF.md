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

## Checks run

- `npm test` passed all 14 tests, including the new policy comparison and deadline tie-break tests.
- `npm run typecheck` passed.
- `npm run demo` generated, validated, and simulated both plans for each scenario and printed the results above.
- `git diff --check` passed.

## Open issues

No known milestone 3 defects.

## Next step

Implement replanning from the current slot after a disruption. Carry forward energy delivered before that slot and schedule only the remaining work under the updated charger availability and van windows.
