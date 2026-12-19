# Cadence local test results

Generated: 2026-12-19T03:34:33.811Z

## Summary

- Command: `bun test` (via `bun scripts/test-chat.mjs`)
- Result: **PASS**
- Pass: 93
- Fail: 0
- expect() calls: 944
- Exit code: 0

## Coverage notes

Suite covers Cadence greetings, forbidden-term scans, NAP/hours (ZIP 57042,
public email, BBB), service area (never “outside”), membership published fees
only, Essentials pitch, price refusals, Dec 18 specials/spray-foam/Lake Cabin
Care/edge-service/appointment-lookup rules, in-chat Schedule Now booking
handoff (field order, zip/phone validation, optional email, emergency
interrupt, forbidden-term scan, handoff format, mock adapter options→confirm,
SMTP stub: exact subject/body/recipient, success/failure/timeout/not-configured
→ leads fallback, credentials never in output),
review non-solicitation, FAQ vs service-call matching, no-heat/no-AC + urgent
comfort, gas/CO/fire/water emergency regressions (phone-only life-safety),
lead cancel + emergency interrupt, `validateLead` / `POST /api/lead`,
`POST /api/booking`, and demo/embed/widget UI strings.

Fake contact data only (e.g. Jane Test, 605-555-0199). Never reads
`data/leads.jsonl` contents. No real network calls.

## Raw output

```
o credentials in the repo > tracked files do not match common secret patterns [13.31ms]
(pass) no credentials in the repo > detector rejects a synthetic app password and a real-looking assignment [0.22ms]

scripts/test-chat.test.mjs:
(pass) greeting > empty message introduces Cadence with Persic Heating & Air [2.23ms]
(pass) greeting > hi greeting introduces Cadence [0.94ms]
(pass) NAP and hours > location uses public Madison address only [1.64ms]
(pass) NAP and hours > phone is the public number only [0.47ms]
(pass) NAP and hours > hours are Central Time [0.31ms]
(pass) forbidden terms > config lists required forbidden terms [0.14ms]
(pass) forbidden terms > sanitize and assertNoForbidden work [0.44ms]
(pass) forbidden terms > no reply from common intents contains forbidden terms [3.17ms]
(pass) pricing hard rule > never quotes repair/diagnostic/install dollar amounts [0.53ms]
(pass) memberships > published fees use current names only [0.31ms]
(pass) memberships > Essentials pitch is word for word [0.20ms]
(pass) memberships > retired names are recognized then answered with current names [0.29ms]
(pass) emergency priority > detects gas, CO, fire/smoke, water near electrical [0.15ms]
(pass) emergency priority > emergency reply is safety-first with public phone [0.26ms]
(pass) emergency priority > emergency interrupts in-progress lead form [0.24ms]
(pass) emergency priority > typo and phrasing coverage for gas/CO/fire/water [1.01ms]
(pass) emergency priority > CO wording gets people outside first [0.23ms]
(pass) emergency priority > false positives are not emergencies [0.54ms]
(pass) service area > lists lake-country coverage and never says outside [0.33ms]
(pass) service area > unknown-sounding town still not refused [0.23ms]
(pass) scheduling > starts booking flow and never invents a confirmed time [0.35ms]
(pass) scheduling > scheduleNowUrl is no longer an external placeholder [0.06ms]
(pass) reviews > no solicitation, links, or counts by default [0.27ms]
(pass) reviews > 5.0 rating only when asked [0.26ms]
(pass) callback / lead capture > customer only hears that someone from Persic Heating & Air will follow up [1.24ms]
(pass) callback / lead capture > cancel mid-form ends politely without completing a lead [0.35ms]
(pass) callback / lead capture > emergency aborts lead form without asking for a name [0.29ms]
(pass) validateLead /api helpers > validateLead accepts fake complete payload and rejects empties [0.33ms]
(pass) validateLead /api helpers > POST /api/lead validation and no public GET list [1.56ms]
(pass) install facts > states allowed install facts without inventing prices [0.37ms]
(pass) Dec 18 2026 finalized rules > company knowledge has ZIP, public email, BBB, and policy fields [0.08ms]
(pass) Dec 18 2026 finalized rules > location reply includes ZIP 57042 and never Colman [0.19ms]
(pass) Dec 18 2026 finalized rules > public email is shared when asked [0.24ms]
(pass) Dec 18 2026 finalized rules > BBB accredited since Oct 7, 2026 when asked [0.27ms]
(pass) Dec 18 2026 finalized rules > specials wording is exact and never quotes expired offers [0.44ms]
(pass) Dec 18 2026 finalized rules > spray foam is no longer offered [0.23ms]
(pass) Dec 18 2026 finalized rules > Lake Cabin Care is message-only for Kevin [0.23ms]
(pass) Dec 18 2026 finalized rules > edge services are not promised; take a message for Kevin [0.41ms]
(pass) Dec 18 2026 finalized rules > appointment lookup verifies own details and never shares other customers [0.38ms]
(pass) Dec 18 2026 finalized rules > gas and CO replies say leave immediately and call 911 or gas utility from outside [0.30ms]
(pass) Dec 18 2026 finalized rules > existing membership, install, and safety rules stay intact [0.49ms]
(pass) displayName > company displayName is Cadence [0.03ms]
(pass) hours location phone actions > hours offer Schedule Now and phone [0.22ms]
(pass) hours location phone actions > where are you / what's your number use official NAP only [0.24ms]
(pass) simple FAQ > filter change is FAQ not a service call [0.31ms]
(pass) simple FAQ > MERV, duct cleaning, freon, winter prep match FAQ intents [0.42ms]
(pass) no heat and no AC > plain no heat / AC offer Schedule Now without diagnosing [0.81ms]
(pass) no heat and no AC > urgent no heat in freezing weather is phone-first with safety note [0.35ms]
(pass) no heat and no AC > urgent no AC in extreme heat is phone-first [0.21ms]
(pass) memberships links > membership reply links memberships page and Schedule Now [0.22ms]
(pass) memberships links > Comfort/Elite perk questions do not invent details [0.34ms]
(pass) scheduling cannot hold time > Schedule Now starts collection without inventing a time [0.22ms]
(pass) live FAQ articles > filter change frequency matches verified public guidance [0.26ms]
(pass) live FAQ articles > MERV guidance is mid-range 8 to 11 per Kevin (not highest) [0.23ms]
(pass) live FAQ articles > duct cleaning frequency from live FAQ [0.25ms]
(pass) live FAQ articles > do not just add Freon [0.25ms]
(pass) live FAQ articles > do not cover outdoor AC unit [0.27ms]
(pass) live FAQ articles > do not heat the house with the oven [0.30ms]
(pass) live FAQ articles > furnace blowing cold air tips [0.29ms]
(pass) live FAQ articles > pilot light / ignition FAQ [0.22ms]
(pass) live FAQ articles > fall furnace prep from public tip [0.31ms]
(pass) live FAQ articles > services overview [0.24ms]
(pass) live FAQ articles > matchFaqArticle returns verified ids [0.12ms]
(pass) live FAQ articles > emergency still wins over FAQ gas wording [0.13ms]
(pass) booking handoff flow > collects fields in order across multi-turn state [1.91ms]
(pass) booking handoff flow > rejects bad phone and zip during booking [0.42ms]
(pass) booking handoff flow > optional email can be provided [0.56ms]
(pass) booking handoff flow > emergency interrupts mid-booking with phone-only life-safety [0.40ms]
(pass) booking handoff flow > forbidden-term scan on all booking replies [0.92ms]
(pass) booking handoff flow > handoff format exact match [0.15ms]
(pass) booking handoff flow > adapter options then confirmation; pending has no invented time [1.07ms]
(pass) booking handoff flow > validateBooking and POST /api/booking [0.86ms]
(pass) booking handoff flow > demo/embed Schedule Now action starts in-chat flow [0.91ms]
(pass) SMTP booking transport > defaults recipient and subject constants [0.05ms]
(pass) SMTP booking transport > port 465 uses implicit TLS; 587 uses STARTTLS [0.31ms]
(pass) SMTP booking transport > unset host and port use Gmail STARTTLS on 587 [0.08ms]
(pass) SMTP booking transport > CADENCE_SMTP_HOST and CADENCE_SMTP_PORT override the defaults [0.05ms]
(pass) SMTP booking transport > exact subject, body, and recipient on success [0.94ms]
(pass) SMTP booking transport > failure retries once then falls back to leads without failure wording [1.61ms]
(pass) SMTP booking transport > timeout retries once then falls back to leads [80.92ms]
(pass) SMTP booking transport > not configured falls back to leads and never sends [0.43ms]
(pass) SMTP booking transport > structured confirmedTime only; successful send alone is pending [0.07ms]
(pass) SMTP booking transport > send failure logs redacted code, response, command, and message [0.67ms]
(pass) SMTP booking transport > SMTP password never appears in public output [0.16ms]
(pass) Cadence suite scan > sampled replies mention Cadence on greetings and never forbidden terms [2.63ms]
(pass) Cadence suite scan > membership replies only allow published dollar amounts [0.73ms]
(pass) Cadence suite scan > hours/location include NAP and never Colman or other phones [0.38ms]
(pass) Cadence suite scan > service-area unknown town is never refused as outside [0.18ms]
(pass) Cadence suite scan > life-safety emergencies have phone and no Schedule Now action [0.48ms]
(pass) Cadence suite scan > UI strings stay free of bot/AI/chatbot labels [0.78ms]

 93 pass
 0 fail
 944 expect() calls
Ran 93 tests across 2 files. [183.00ms]
```
