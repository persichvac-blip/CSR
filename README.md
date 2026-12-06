# Cadence — Persic Heating & Air

Local-only, rule-based website chat for Persic Heating & Air LLC (Madison, SD). No LLM. No paid APIs. No deploy until Kevin gives an explicit go-ahead.

Schedule Now runs an in-chat booking flow (`src/booking.js`). Completed handoffs email the internal BOOKING REQUEST text to `persichvac@mail.grokbot.com` via free SMTP (`CADENCE_SMTP_*` — see `.env.example`). If unset or send fails, Cadence quietly stores the request in `data/leads.jsonl` and says someone will follow up.

## Run

```bash
bun start   # http://127.0.0.1:8795
bun test
bun scripts/test-chat.mjs   # also writes reports/local-test-results.md
```

See `AGENTS.md` and `.cursor/rules/cadence.mdc` for Cadence rules.
