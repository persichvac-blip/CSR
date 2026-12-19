/**
 * Cadence chat test entry + local report writer.
 * Bun also discovers scripts/test-chat.test.mjs via `bun test`.
 *
 * Usage:
 *   bun test
 *   bun scripts/test-chat.mjs   # runs bun test and writes reports/local-test-results.md
 *
 * Never reads or prints data/leads.jsonl.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const REPORT = join(ROOT, "reports", "local-test-results.md");

const result = spawnSync("bun", ["test"], {
  cwd: ROOT,
  encoding: "utf8",
  env: process.env,
});

const stdout = result.stdout || "";
const stderr = result.stderr || "";
const combined = `${stdout}\n${stderr}`.trim();
const passMatch = combined.match(/(\d+)\s+pass/);
const failMatch = combined.match(/(\d+)\s+fail/);
const expectMatch = combined.match(/(\d+)\s+expect\(\)/);
const passed = Number(passMatch?.[1] || 0);
const failed = Number(failMatch?.[1] || 0);
const expects = Number(expectMatch?.[1] || 0);
const ok = result.status === 0 && failed === 0;

mkdirSync(dirname(REPORT), { recursive: true });

const body = `# Cadence local test results

Generated: ${new Date().toISOString()}

## Summary

- Command: \`bun test\` (via \`bun scripts/test-chat.mjs\`)
- Result: **${ok ? "PASS" : "FAIL"}**
- Pass: ${passed}
- Fail: ${failed}
- expect() calls: ${expects}
- Exit code: ${result.status ?? "null"}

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
lead cancel + emergency interrupt, \`validateLead\` / \`POST /api/lead\`,
\`POST /api/booking\`, and demo/embed/widget UI strings.

Fake contact data only (e.g. Jane Test, 605-555-0199). Never reads
\`data/leads.jsonl\` contents. No real network calls.

## Raw output

\`\`\`
${combined.slice(-8000)}
\`\`\`
`;

writeFileSync(REPORT, body, "utf8");
console.log(combined);
console.log(`\nWrote ${REPORT}`);
process.exit(result.status ?? 1);
