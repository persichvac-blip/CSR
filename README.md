# Cadence — Persic Heating & Air

Local-only, rule-based website chat for Persic Heating & Air LLC (Madison, SD). No LLM. No paid APIs. No deploy until Kevin gives an explicit go-ahead.

Schedule Now runs an in-chat booking flow (`src/booking.js`) with a pluggable adapter (local `data/bookings.jsonl` by default; optional `CADENCE_BOOKING_URL`).

## Run

```bash
bun start   # http://127.0.0.1:8795
bun test
bun scripts/test-chat.mjs   # also writes reports/local-test-results.md
```

See `AGENTS.md` and `.cursor/rules/cadence.mdc` for Cadence rules.
