# Cadence — Persic Heating & Air

Local-only, rule-based website chat for Persic Heating & Air LLC (Madison, SD). No LLM. No paid APIs. No deploy until Kevin gives an explicit go-ahead.

Schedule Now runs an in-chat booking flow (`src/booking.js`). Completed handoffs email the internal BOOKING REQUEST text to `persichvac@mail.grokbot.com` via free SMTP (`CADENCE_SMTP_*` — see `.env.example`). If unset or send fails, Cadence quietly stores the request in `data/leads.jsonl` and says someone will follow up.

## SMTP (booking handoff)

Cadence runs locally — put secrets in a local `.env` (not GitHub secrets). Copy `.env.example` to `.env`. Suggested Gmail defaults (non-secret):

- `CADENCE_SMTP_HOST=smtp.gmail.com`
- `CADENCE_SMTP_PORT=465` (implicit TLS) or `587` (STARTTLS)

Set `CADENCE_SMTP_USER`, `CADENCE_SMTP_PASS`, and `CADENCE_MAIL_FROM` in your local `.env` only (Gmail app password works). Never commit credentials. `.env` and `.env.*` are gitignored (`.env.example` is kept).

To verify SMTP without going through chat:

```bash
bun run test-mail   # reports which env names are set; sends ONE labelled fake test email if complete
```

`bun test` does not send mail.

## Run

```bash
bun start   # http://127.0.0.1:8795
bun test
bun scripts/test-chat.mjs   # also writes reports/local-test-results.md
bun run test-mail           # manual SMTP smoke check (needs local .env)
```

See `AGENTS.md` and `.cursor/rules/cadence.mdc` for Cadence rules.
