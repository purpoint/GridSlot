# GridSlot

A simulator for charging delivery vans before their departure deadlines while respecting the depot's power limit. It compares charging policies and replans when chargers fail or vans arrive late.

## Milestones

1. Build a deterministic TypeScript simulator and an independent schedule validator. Add a runnable example and tests for a valid plan, depot power breaches, double bookings, and charging outside a van's availability window.
2. Add an arrival-order scheduling baseline.
3. Add a deadline-aware scheduler and compare both policies on the same scenarios.
4. Replan from the current slot after a disruption while preserving previously delivered energy.
5. Add a Fastify API and PostgreSQL persistence for scenarios and plan revisions.
6. Benchmark a seeded depot with 80 vans and 20 chargers. Compare on-time departures, energy shortfall, peak power, and replanning time.
