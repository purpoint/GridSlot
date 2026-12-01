# GridSlot

A simulator for charging delivery vans before their departure deadlines while respecting the depot's power limit. The current baseline schedules vans in arrival order.

## Run the demo

With Node.js 22 or later, run the following commands from the repository root.

```sh
npm ci
npm run demo
npm test
npm run typecheck
```

The demo in `src/demo.ts` generates a charging plan with `scheduleArrivalOrder`, validates it, and simulates it. It prints the delivered energy and departure target outcome for each van. Edit the scenario in that file to try a different input.

In each slot, the scheduler gives earlier arrivals first choice of charger until they meet their targets or depart. Ties follow the order of vans in the scenario. Each van takes the first available charger in scenario order that fits the depot's remaining power for the slot. A later arrival can miss its target even when it has an earlier departure.

- Slots are zero-based and 15 minutes long. A van can charge in its arrival slot and every slot up to its departure slot, which is excluded. A charger can declare unavailable slots.
- Each assignment runs one charger at its rated power for the entire slot. The depot limit applies to the combined assigned power in each slot. Power is measured in integer watts and energy in integer watt-minutes. One kWh equals 60,000 watt-minutes.
- The scenario uses unique IDs within each resource type, nonnegative integer slots, energy requirements and depot limits, and positive integer charger ratings. Scenario values and their power and energy totals must fit in JavaScript's safe integer range.
- Call `validateChargingPlan` before passing a plan to `simulateCharging`. The validator checks whether assignments are feasible. The simulator credits all assigned energy and considers a target met when the delivered energy is at least the requirement.

## Milestones

1. Build a deterministic TypeScript simulator and an independent schedule validator. Add a runnable example and tests for a valid plan, depot power breaches, double bookings, and charging outside a van's availability window.
2. Add an arrival-order scheduling baseline.
3. Add a deadline-aware scheduler and compare both policies on the same scenarios.
4. Replan from the current slot after a disruption while preserving previously delivered energy.
5. Add a Fastify API and PostgreSQL persistence for scenarios and plan revisions.
6. Benchmark a seeded depot with 80 vans and 20 chargers. Compare on-time departures, energy shortfall, peak power, and replanning time.
