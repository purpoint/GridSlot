# GridSlot

GridSlot simulates how an electric van depot schedules charging under a shared power cap and departure deadlines.

- Read README.md and HANDOFF.md and check Git status at the start of each session.
- Begin with a deterministic TypeScript simulator. Use 15-minute slots and keep units explicit. Use integer watts and watt-minutes internally for energy accounting.
- Keep schedule validation independent from scheduling. Check depot power, charger and van double-booking, charger availability, and van arrival and departure windows.
- Keep previously delivered energy when replanning. Compare policies on identical scenarios and report observed results.
- Work on one milestone at a time. Run relevant checks and record results and the next concrete step in HANDOFF.md before handing off the work.
