# Cadence local test results

Generated: 2026-12-06T21:46:16.499Z

## Summary

- Command: `bun test` (via `bun scripts/test-chat.mjs`)
- Result: **PASS**
- Pass: 77
- Fail: 0
- expect() calls: 793
- Exit code: 0

## Coverage notes

Suite covers Cadence greetings, forbidden-term scans, NAP/hours, service area
(never “outside”), membership published fees only, Essentials pitch, price
refusals, in-chat Schedule Now booking handoff (field order, zip/phone
validation, optional email, emergency interrupt, forbidden-term scan, handoff
format, mock adapter options→confirm, Grok Bot POST stub: exact body + auth,
success/non-2xx/timeout/not-configured → leads fallback, key never in output),
review non-solicitation, FAQ vs service-call matching, no-heat/no-AC + urgent
comfort, gas/CO/fire/water emergency regressions (phone-only life-safety),
lead cancel + emergency interrupt, `validateLead` / `POST /api/lead`,
`POST /api/booking`, and demo/embed/widget UI strings.

Fake contact data only (e.g. Jane Test, 605-555-0199). Never reads
`data/leads.jsonl` contents. No real network calls.

## Raw output

```
bun test v1.4.5 (a7733435c)


scripts/test-chat.test.mjs:
(pass) greeting > empty message introduces Cadence with Persic Heating & Air [2.78ms]
(pass) greeting > hi greeting introduces Cadence [0.79ms]
(pass) NAP and hours > location uses public Madison address only [0.90ms]
(pass) NAP and hours > phone is the public number only [0.24ms]
(pass) NAP and hours > hours are Central Time [0.25ms]
(pass) forbidden terms > config lists required forbidden terms [0.09ms]
(pass) forbidden terms > sanitize and assertNoForbidden work [0.39ms]
(pass) forbidden terms > no reply from common intents contains forbidden terms [1.95ms]
(pass) pricing hard rule > never quotes repair/diagnostic/install dollar amounts [0.28ms]
(pass) memberships > published fees use current names only [0.15ms]
(pass) memberships > Essentials pitch is word for word [0.09ms]
(pass) memberships > retired names are recognized then answered with current names [0.14ms]
(pass) emergency priority > detects gas, CO, fire/smoke, water near electrical [0.07ms]
(pass) emergency priority > emergency reply is safety-first with public phone [0.13ms]
(pass) emergency priority > emergency interrupts in-progress lead form [0.15ms]
(pass) emergency priority > typo and phrasing coverage for gas/CO/fire/water [0.58ms]
(pass) emergency priority > CO wording gets people outside first [0.14ms]
(pass) emergency priority > false positives are not emergencies [0.30ms]
(pass) service area > lists lake-country coverage and never says outside [0.16ms]
(pass) service area > unknown-sounding town still not refused [0.12ms]
(pass) scheduling > starts booking flow and never invents a confirmed time [0.18ms]
(pass) scheduling > scheduleNowUrl is no longer an external placeholder [0.01ms]
(pass) reviews > no solicitation, links, or counts by default [0.12ms]
(pass) reviews > 5.0 rating only when asked [0.13ms]
(pass) callback / lead capture > customer only hears that someone from Persic Heating & Air will follow up [0.91ms]
(pass) callback / lead capture > cancel mid-form ends politely without completing a lead [0.27ms]
(pass) callback / lead capture > emergency aborts lead form without asking for a name [0.15ms]
(pass) validateLead /api helpers > validateLead accepts fake complete payload and rejects empties [0.20ms]
(pass) validateLead /api helpers > POST /api/lead validation and no public GET list [1.30ms]
(pass) install facts > states allowed install facts without inventing prices [0.30ms]
(pass) displayName > company displayName is Cadence [0.02ms]
(pass) hours location phone actions > hours offer Schedule Now and phone [0.14ms]
(pass) hours location phone actions > where are you / what's your number use official NAP only [0.14ms]
(pass) simple FAQ > filter change is FAQ not a service call [0.22ms]
(pass) simple FAQ > MERV, duct cleaning, freon, winter prep match FAQ intents [0.21ms]
(pass) no heat and no AC > plain no heat / AC offer Schedule Now without diagnosing [0.46ms]
(pass) no heat and no AC > urgent no heat in freezing weather is phone-first with safety note [0.16ms]
(pass) no heat and no AC > urgent no AC in extreme heat is phone-first [0.11ms]
(pass) memberships links > membership reply links memberships page and Schedule Now [0.11ms]
(pass) memberships links > Comfort/Elite perk questions do not invent details [0.14ms]
(pass) scheduling cannot hold time > Schedule Now starts collection without inventing a time [0.14ms]
(pass) live FAQ articles > filter change frequency matches verified public guidance [0.11ms]
(pass) live FAQ articles > MERV guidance is mid-range 8 to 11 per Kevin (not highest) [0.10ms]
(pass) live FAQ articles > duct cleaning frequency from live FAQ [0.12ms]
(pass) live FAQ articles > do not just add Freon [0.12ms]
(pass) live FAQ articles > do not cover outdoor AC unit [0.15ms]
(pass) live FAQ articles > do not heat the house with the oven [0.13ms]
(pass) live FAQ articles > furnace blowing cold air tips [0.12ms]
(pass) live FAQ articles > pilot light / ignition FAQ [0.11ms]
(pass) live FAQ articles > fall furnace prep from public tip [0.11ms]
(pass) live FAQ articles > services overview [0.14ms]
(pass) live FAQ articles > matchFaqArticle returns verified ids [0.05ms]
(pass) live FAQ articles > emergency still wins over FAQ gas wording [0.07ms]
(pass) booking handoff flow > collects fields in order across multi-turn state [1.80ms]
(pass) booking handoff flow > rejects bad phone and zip during booking [0.22ms]
(pass) booking handoff flow > optional email can be provided [0.29ms]
(pass) booking handoff flow > emergency interrupts mid-booking with phone-only life-safety [0.19ms]
(pass) booking handoff flow > forbidden-term scan on all booking replies [0.49ms]
(pass) booking handoff flow > handoff format exact match [0.07ms]
(pass) booking handoff flow > adapter options then confirmation; pending has no invented time [0.66ms]
(pass) booking handoff flow > validateBooking and POST /api/booking [0.58ms]
(pass) booking handoff flow > demo/embed Schedule Now action starts in-chat flow [0.58ms]
(pass) Grok Bot booking transport > company stores Chief of Staff agent id [0.02ms]
(pass) Grok Bot booking transport > exact BOOKING REQUEST body and Bearer auth on success [0.59ms]
(pass) Grok Bot booking transport > auth header name and scheme are overridable [0.14ms]
(pass) Grok Bot booking transport > non-2xx retries once then falls back to leads without failure wording [0.83ms]
(pass) Grok Bot booking transport > timeout retries once then falls back to leads [100.70ms]
(pass) Grok Bot booking transport > not configured falls back to leads and never posts [0.25ms]
(pass) Grok Bot booking transport > structured confirmedTime only; receipt alone is pending [0.04ms]
(pass) Grok Bot booking transport > API key never appears in output or auth helper dump without env [0.06ms]
(pass) Grok Bot booking transport > {agentId} placeholder in URL is substituted [0.17ms]
(pass) Cadence suite scan > sampled replies mention Cadence on greetings and never forbidden terms [1.39ms]
(pass) Cadence suite scan > membership replies only allow published dollar amounts [0.38ms]
(pass) Cadence suite scan > hours/location include NAP and never Colman or other phones [0.22ms]
(pass) Cadence suite scan > service-area unknown town is never refused as outside [0.20ms]
(pass) Cadence suite scan > life-safety emergencies have phone and no Schedule Now action [0.35ms]
(pass) Cadence suite scan > UI strings stay free of bot/AI/chatbot labels [0.65ms]

 77 pass
 0 fail
 793 expect() calls
Ran 77 tests across 1 file. [144.00ms]
```
