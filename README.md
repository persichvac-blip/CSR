# Cadence — Persic Heating & Air

Local-only, rule-based website chat for Persic Heating & Air LLC (Madison, SD). No LLM. No paid APIs. No deploy until Kevin gives an explicit go-ahead.

Schedule Now runs an in-chat booking flow (`src/booking.js`). Completed handoffs email the internal BOOKING REQUEST text to `persichvac@mail.grokbot.com` via free SMTP (`CADENCE_SMTP_*` — see `.env.example`). If unset or send fails, Cadence quietly stores the request in `data/leads.jsonl` and says someone will follow up.

## SMTP (booking handoff)

Copy `.env.example` to `.env`. Suggested Gmail defaults (non-secret):

- `CADENCE_SMTP_HOST=smtp.gmail.com`
- `CADENCE_SMTP_PORT=465` (implicit TLS) or `587` (STARTTLS)

Leave `CADENCE_SMTP_USER`, `CADENCE_SMTP_PASS`, and `CADENCE_MAIL_FROM` blank in example files — set them locally (Gmail app password works). Never commit credentials.

## Run

```bash
bun start   # http://127.0.0.1:8795
bun test
bun scripts/test-chat.mjs   # also writes reports/local-test-results.md
```

See `AGENTS.md` and `.cursor/rules/cadence.mdc` for Cadence rules.
