/**
 * Manual SMTP smoke check for Cadence booking handoff.
 *
 * Usage: bun run test-mail
 *
 * - Never runs as part of `bun test`
 * - Never reads data/leads.jsonl
 * - Never prints credential values
 * - Sends ONE clearly labelled fake test email when SMTP env is complete
 */

import {
  getSmtpConfig,
  buildNodemailerTransportOptions,
  DEFAULT_BOOKING_TO,
  BOOKING_EMAIL_SUBJECT,
} from "../src/booking.js";
import nodemailer from "nodemailer";

const ENV_KEYS = [
  "CADENCE_SMTP_HOST",
  "CADENCE_SMTP_PORT",
  "CADENCE_SMTP_USER",
  "CADENCE_SMTP_PASS",
  "CADENCE_MAIL_FROM",
  "CADENCE_BOOKING_TO",
];

const REQUIRED_FOR_SEND = [
  "CADENCE_SMTP_USER",
  "CADENCE_SMTP_PASS",
  "CADENCE_MAIL_FROM",
];

function isSet(name) {
  const v = process.env[name];
  return typeof v === "string" && v.trim().length > 0;
}

function redactSecrets(text, config) {
  let out = String(text || "");
  const secrets = [config.pass, config.user, process.env.CADENCE_SMTP_PASS, process.env.CADENCE_SMTP_USER]
    .filter((s) => typeof s === "string" && s.length > 0);
  for (const secret of secrets) {
    out = out.split(secret).join("[REDACTED]");
  }
  return out;
}

function reportEnv() {
  console.log("Cadence SMTP env check (names only — values never printed):\n");
  for (const key of ENV_KEYS) {
    const status = isSet(key) ? "set" : "missing";
    const note =
      key === "CADENCE_SMTP_HOST" && !isSet(key)
        ? " (optional; defaults to smtp.gmail.com)"
        : key === "CADENCE_SMTP_PORT" && !isSet(key)
          ? " (optional; defaults to 587, STARTTLS)"
          : key === "CADENCE_BOOKING_TO" && !isSet(key)
            ? ` (optional; defaults to ${DEFAULT_BOOKING_TO})`
            : "";
    console.log(`  ${key}: ${status}${note}`);
  }
  console.log("");
}

function buildTestBody() {
  return [
    "BOOKING REQUEST (TEST)",
    "",
    "This is a Cadence SMTP connectivity test. It is NOT a real customer booking.",
    "Ignore for scheduling. Delete if unwanted.",
    "",
    "Customer: Jane Test (FAKE)",
    "Phone: (605) 555-0199 (FAKE)",
    "Address: 123 Example St, Madison SD 57042 (FAKE)",
    "Issue: Fake furnace noise for mail test only",
    "Preferred windows: next available (TEST)",
    "Source: Cadence AI CSR (TEST)",
  ].join("\n");
}

async function main() {
  reportEnv();

  const missing = REQUIRED_FOR_SEND.filter((k) => !isSet(k));
  if (missing.length) {
    console.log(
      `Not sending: missing required env: ${missing.join(", ")}`,
    );
    console.log(
      "Copy .env.example to .env and set CADENCE_SMTP_USER, CADENCE_SMTP_PASS, and CADENCE_MAIL_FROM locally.",
    );
    process.exit(1);
  }

  const config = getSmtpConfig();
  if (!config.configured) {
    console.log("Not sending: SMTP config incomplete after parse.");
    process.exit(1);
  }

  const to = config.to || DEFAULT_BOOKING_TO;
  const subject = `${BOOKING_EMAIL_SUBJECT} (TEST)`;
  const text = buildTestBody();

  console.log(`Sending ONE test message to ${to} …`);
  console.log(`Subject: ${subject}`);

  const transporter = nodemailer.createTransport(
    buildNodemailerTransportOptions(config),
  );

  try {
    await transporter.sendMail({
      from: config.from,
      to,
      subject,
      text,
    });
    console.log("Success: test BOOKING REQUEST email accepted by SMTP.");
  } catch (err) {
    const raw = err?.message || String(err);
    console.error("SMTP error:", redactSecrets(raw, config));
    process.exitCode = 1;
  } finally {
    transporter.close?.();
  }
}

main();
