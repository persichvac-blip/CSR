# Cadence — Persic Heating & Air

Local-only, rule-based website chat for Persic Heating & Air LLC (Madison, SD). No LLM. No paid APIs. No deploy until Kevin gives an explicit go-ahead.

Schedule Now runs an in-chat booking flow (`src/booking.js`). Completed handoffs POST the internal BOOKING REQUEST text to Chief of Staff via `CADENCE_GROK_BOT_URL` + `CADENCE_GROK_BOT_API_KEY` (see `.env.example`). If unset or the POST fails, Cadence quietly stores the request in `data/leads.jsonl` and says someone will follow up.

## Run

```bash
bun start   # http://127.0.0.1:8795
bun test
bun scripts/test-chat.mjs   # also writes reports/local-test-results.md
```

See `AGENTS.md` and `.cursor/rules/cadence.mdc` for Cadence rules.
