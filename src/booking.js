/**
 * Booking handoff builder + free SMTP transport.
 * Handoff text is INTERNAL ONLY — never show it to customers.
 * Never log SMTP passwords. Fake data in tests only; never print data/leads.jsonl.
 */

import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";
import {
  validateName,
  validatePhone,
  validateAddress,
  validateIssue,
  formatPhoneDisplay,
  normalizePhone,
  appendLead,
  NAME_MAX,
  ADDRESS_MAX,
  ISSUE_MAX,
  MAX_JSON_BYTES,
} from "./leads.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
export const LEADS_FALLBACK_PATH = join(ROOT, "data", "leads.jsonl");

export const BOOKING_SOURCE = "Cadence AI CSR";
export const BOOKING_EMAIL_SUBJECT = "BOOKING REQUEST";
export const DEFAULT_BOOKING_TO = "persichvac@mail.grokbot.com";
export const WINDOWS_MAX = 200;
export const EMAIL_MAX = 120;
export const SMTP_TIMEOUT_MS = 4_000;
export const DEFAULT_SMTP_HOST = "smtp.gmail.com";
export const DEFAULT_SMTP_PORT = 587;

/** @typedef {{ status: 'options'|'confirmed'|'pending'|'fallback'|'error', options?: string[], confirmedTime?: string|null, error?: string }} BookingAdapterResult */
/** @typedef {{ submit: (handoff: object, context?: object) => Promise<BookingAdapterResult> }} BookingAdapter */

let overrideAdapter = null;
/** @type {null | ((mail: object, config: object) => Promise<unknown>)} */
let overrideMailSender = null;

/**
 * Tests inject a mock adapter (no network).
 * @param {BookingAdapter | null} adapter
 */
export function setBookingAdapter(adapter) {
  overrideAdapter = adapter;
}

export function resetBookingAdapter() {
  overrideAdapter = null;
}

/**
 * Tests inject a mock SMTP send function (no real network).
 * @param {null | ((mail: object, config: object) => Promise<unknown>)} fn
 */
export function setBookingMailSender(fn) {
  overrideMailSender = fn;
}

export function resetBookingMailSender() {
  overrideMailSender = null;
}

export function validateZip(raw) {
  const t = String(raw || "");
  const m = t.match(/\b(\d{5})(-\d{4})?\b/);
  if (!m) return { ok: false, field: "zip" };
  return { ok: true, value: m[1] + (m[2] || "") };
}

/**
 * Booking address requires street/city text plus a ZIP.
 * Reuses lead address length/sanitization rules.
 */
export function validateBookingAddress(address) {
  const base = validateAddress(address);
  if (!base.ok) return { ok: false, field: "address" };
  const zip = validateZip(base.value);
  if (!zip.ok) return { ok: false, field: "zip" };
  return { ok: true, value: base.value };
}

export function validateWindows(raw) {
  const t = String(raw || "").trim();
  if (t.length < 2) return { ok: false, field: "windows" };
  if (t.length > WINDOWS_MAX) return { ok: false, field: "windows" };
  if (/^(cancel|never\s*mind|stop)$/i.test(t)) {
    return { ok: false, field: "windows" };
  }
  return { ok: true, value: t };
}

/**
 * Optional email. "skip" / "no" / "none" clears it.
 */
export function validateEmail(raw, { optional = true } = {}) {
  const t = String(raw || "").trim();
  if (!t || /^(skip|no|none|n\/?a|pass|nah)$/i.test(t)) {
    if (optional) return { ok: true, value: null };
    return { ok: false, field: "email" };
  }
  if (t.length > EMAIL_MAX) return { ok: false, field: "email" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) {
    return { ok: false, field: "email" };
  }
  return { ok: true, value: t };
}

/**
 * @param {object} fields
 * @returns {string} Internal handoff block — never customer-facing.
 */
export function buildHandoffText(fields) {
  const phone =
    formatPhoneDisplay(fields.phone) || String(fields.phone || "");
  const lines = [
    "BOOKING REQUEST",
    `Customer: ${fields.name}`,
    `Phone: ${phone}`,
    `Address: ${fields.address}`,
    `Issue: ${fields.issue}`,
    `Preferred windows: ${fields.windows}`,
  ];
  if (fields.email) {
    lines.push(`Email: ${fields.email}`);
  }
  lines.push(`Source: ${BOOKING_SOURCE}`);
  return lines.join("\n");
}

export function buildHandoff(fields) {
  const phone = normalizePhone(fields.phone) || String(fields.phone || "");
  const windows = fields.selectedOption
    ? String(fields.selectedOption)
    : fields.windows;
  return {
    name: fields.name,
    phone,
    phoneDisplay: formatPhoneDisplay(phone) || phone,
    address: fields.address,
    issue: fields.issue,
    windows: fields.windows,
    email: fields.email || null,
    source: BOOKING_SOURCE,
    text: buildHandoffText({
      name: fields.name,
      phone,
      address: fields.address,
      issue: fields.issue,
      windows: windows || fields.windows,
      email: fields.email || null,
    }),
    at: new Date().toISOString(),
    selectedOption: fields.selectedOption || null,
  };
}

/**
 * Validate a full booking payload (for POST /api/booking).
 * @param {unknown} body
 */
export function validateBooking(body) {
  if (body == null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, fields: ["body"] };
  }
  const missing = [];
  const name = validateName(body.name);
  if (!name.ok) missing.push("name");
  const phone = validatePhone(body.phone);
  if (!phone.ok) missing.push("phone");
  const address = validateBookingAddress(body.address);
  if (!address.ok) missing.push(address.field || "address");
  const issue = validateIssue(body.issue);
  if (!issue.ok) missing.push("issue");
  const windows = validateWindows(body.windows ?? body.preferredWindows);
  if (!windows.ok) missing.push("windows");
  const email = validateEmail(body.email, { optional: true });
  if (!email.ok) missing.push("email");
  if (missing.length) {
    return { ok: false, status: 400, fields: missing };
  }
  return {
    ok: true,
    booking: {
      name: name.value,
      phone: phone.value,
      address: address.value,
      issue: issue.value,
      windows: windows.value,
      email: email.value,
    },
  };
}

/**
 * Quietly persist a booking as a lead so a failed/unconfigured transport
 * never loses the request. Never print file contents.
 */
export function storeBookingAsLead(fields, leadsPath = LEADS_FALLBACK_PATH) {
  const phone = normalizePhone(fields.phone) || String(fields.phone || "");
  let issue = String(fields.issue || "").trim();
  if (fields.windows) issue += ` | Preferred: ${fields.windows}`;
  if (fields.selectedOption) issue += ` | Selected: ${fields.selectedOption}`;
  if (fields.email) issue += ` | Written contact: ${fields.email}`;
  appendLead(leadsPath, {
    name: fields.name || "Unknown",
    phone,
    address: fields.address || "",
    issue: issue.slice(0, ISSUE_MAX),
    at: new Date().toISOString(),
    source: "booking",
  });
}

/**
 * Resolve secure/STARTTLS from port (and optional CADENCE_SMTP_SECURE override).
 * 465 → implicit TLS (secure: true). 587 → STARTTLS (secure: false, requireTLS).
 */
export function resolveSmtpTls(port, secureOverride) {
  if (secureOverride !== undefined && secureOverride !== null && String(secureOverride).trim() !== "") {
    const raw = String(secureOverride).trim().toLowerCase();
    const secure = raw === "1" || raw === "true" || raw === "yes";
    return { secure, requireTLS: !secure };
  }
  if (port === 465) return { secure: true, requireTLS: false };
  // 587 and other submission ports: STARTTLS
  return { secure: false, requireTLS: true };
}

/**
 * SMTP config from env. Credentials never logged.
 * A Gmail app password works for SMTP when host is smtp.gmail.com.
 */
export function getSmtpConfig(env = process.env) {
  const host =
    String(env.CADENCE_SMTP_HOST ?? "").trim() || DEFAULT_SMTP_HOST;
  const portRaw = String(env.CADENCE_SMTP_PORT ?? "").trim();
  const port = portRaw ? Number(portRaw) : DEFAULT_SMTP_PORT;
  const resolvedPort =
    Number.isFinite(port) && port > 0 ? port : DEFAULT_SMTP_PORT;
  const user = (env.CADENCE_SMTP_USER || "").trim();
  const pass = (env.CADENCE_SMTP_PASS || "").trim();
  const from = (env.CADENCE_MAIL_FROM || "").trim();
  const to = (env.CADENCE_BOOKING_TO || DEFAULT_BOOKING_TO).trim() || DEFAULT_BOOKING_TO;
  const timeoutMs = Number(env.CADENCE_SMTP_TIMEOUT_MS || SMTP_TIMEOUT_MS);
  const { secure, requireTLS } = resolveSmtpTls(
    resolvedPort,
    env.CADENCE_SMTP_SECURE,
  );
  const configured = Boolean(host && user && pass && from);
  return {
    configured,
    host,
    port: resolvedPort,
    secure,
    requireTLS,
    user: configured ? user : null,
    pass: configured ? pass : null,
    from: from || null,
    to,
    timeoutMs:
      Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : SMTP_TIMEOUT_MS,
  };
}

function withTimeout(promiseFactory, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("smtp_timeout"));
    }, timeoutMs);
    Promise.resolve()
      .then(promiseFactory)
      .then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        },
      );
  });
}

/**
 * Parse a structured adapter/mailer response.
 * A successful send alone is NOT confirmation — only explicit confirmedTime.
 */
export function parseStructuredBookingResponse(data) {
  if (!data || typeof data !== "object") {
    return { status: "pending", confirmedTime: null };
  }
  if (data.status === "options" && Array.isArray(data.options) && data.options.length) {
    return { status: "options", options: data.options.slice(0, 3).map(String) };
  }
  if (data.status === "confirmed" && data.confirmedTime) {
    return { status: "confirmed", confirmedTime: String(data.confirmedTime) };
  }
  if (
    data.confirmedTime &&
    (data.status === "confirmed" || data.confirmed === true)
  ) {
    return { status: "confirmed", confirmedTime: String(data.confirmedTime) };
  }
  return { status: "pending", confirmedTime: null };
}

/**
 * Build the outbound mail object (exact BOOKING REQUEST body).
 */
export function buildBookingMail(handoff, config) {
  return {
    from: config.from,
    to: config.to,
    subject: BOOKING_EMAIL_SUBJECT,
    text: handoff.text,
  };
}

/** Build nodemailer transport options (exported for port/TLS tests). */
export function buildNodemailerTransportOptions(config) {
  const tls =
    typeof config.secure === "boolean"
      ? {
          secure: config.secure,
          requireTLS:
            typeof config.requireTLS === "boolean"
              ? config.requireTLS
              : !config.secure,
        }
      : resolveSmtpTls(config.port, config.secure);
  return {
    host: config.host,
    port: config.port,
    secure: tls.secure,
    requireTLS: tls.requireTLS,
    auth: {
      user: config.user,
      pass: config.pass,
    },
    connectionTimeout: config.timeoutMs,
    greetingTimeout: config.timeoutMs,
    socketTimeout: config.timeoutMs,
  };
}

function redactExact(text, secrets) {
  let out = String(text ?? "");
  const list = secrets
    .filter((secret) => typeof secret === "string" && secret.length > 0)
    .sort((a, b) => b.length - a.length);
  for (const secret of list) {
    out = out.split(secret).join("[REDACTED]");
  }
  return out.replace(/\s+/g, " ").trim();
}

function smtpLogSecrets(config, handoff) {
  const secrets = [
    config?.user,
    config?.pass,
    config?.from,
  ];
  if (handoff && typeof handoff === "object") {
    for (const key of [
      "name",
      "phone",
      "phoneDisplay",
      "address",
      "issue",
      "windows",
      "email",
      "text",
      "selectedOption",
    ]) {
      if (handoff[key] != null) secrets.push(String(handoff[key]));
    }
  }
  return secrets;
}

/**
 * One stdout line: code, responseCode, command, message.
 * SMTP user, password, from address, and booking fields are removed.
 */
export function formatSmtpErrorLog(err, config, handoff) {
  const secrets = smtpLogSecrets(config, handoff);
  const code = err && err.code != null ? String(err.code) : "";
  const responseCode =
    err && err.responseCode != null ? String(err.responseCode) : "";
  const command = err && err.command != null ? String(err.command) : "";
  const message =
    err && err.message != null ? String(err.message) : err ? String(err) : "";
  return [
    "smtp_error",
    `code=${redactExact(code, secrets)}`,
    `responseCode=${redactExact(responseCode, secrets)}`,
    `command=${redactExact(command, secrets)}`,
    `message=${redactExact(message, secrets)}`,
  ].join(" ");
}

function logSmtpFailure(err, config, handoff) {
  process.stdout.write(`${formatSmtpErrorLog(err, config, handoff)}\n`);
}

async function sendViaNodemailer(mail, config) {
  const transporter = nodemailer.createTransport(
    buildNodemailerTransportOptions(config),
  );
  try {
    await transporter.sendMail(mail);
  } finally {
    transporter.close?.();
  }
}

/**
 * Email exact BOOKING REQUEST text. Retries once on failure/timeout.
 * Never logs the SMTP password.
 */
export async function sendHandoffEmail(handoff, config) {
  const mail = buildBookingMail(handoff, config);
  let lastError = "transport_error";

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await withTimeout(async () => {
        if (overrideMailSender) {
          return overrideMailSender(mail, config);
        }
        await sendViaNodemailer(mail, config);
        return { ok: true };
      }, config.timeoutMs);

      return parseStructuredBookingResponse(result);
    } catch (err) {
      logSmtpFailure(err, config, handoff);
      lastError = "timeout_or_network";
    }
  }
  return { status: "error", error: lastError };
}

/**
 * Mock adapter for multi-turn chat tests: options then confirmation.
 * Never writes files or calls the network.
 */
export function createMockAdapter() {
  let submitted = false;
  return {
    async submit(handoff, context = {}) {
      if (context.selectedOption || (submitted && context.confirm)) {
        return {
          status: "confirmed",
          confirmedTime: String(
            context.selectedOption || "Tuesday 9:00 AM Central Time",
          ),
        };
      }
      if (submitted && !context.selectedOption) {
        return {
          status: "confirmed",
          confirmedTime: "Tuesday 9:00 AM Central Time",
        };
      }
      submitted = true;
      return {
        status: "options",
        options: [
          "Tuesday 9:00 AM Central Time",
          "Wednesday 1:00 PM Central Time",
          "Thursday 10:00 AM Central Time",
        ],
      };
    },
  };
}

/**
 * Adapter that emails the handoff when SMTP env is configured.
 */
export function createSmtpAdapter(config = getSmtpConfig()) {
  return {
    async submit(handoff) {
      if (!config.configured) {
        return { status: "error", error: "not_configured" };
      }
      return sendHandoffEmail(handoff, config);
    },
  };
}

export function getBookingAdapter() {
  if (overrideAdapter) return overrideAdapter;
  return createSmtpAdapter(getSmtpConfig());
}

/**
 * Submit a built handoff. On missing config / send failure / timeout:
 * quietly store via data/leads.jsonl and return status "fallback"
 * (customer hears follow-up language — never a failure message).
 *
 * @param {object} fields
 * @param {{ selectedOption?: string }} [context]
 */
export async function submitBooking(fields, context = {}) {
  const handoff = buildHandoff({
    ...fields,
    selectedOption: context.selectedOption || null,
  });

  if (overrideAdapter) {
    const result = await overrideAdapter.submit(handoff, context);
    return { handoff, result };
  }

  const config = getSmtpConfig();
  if (!config.configured) {
    storeBookingAsLead(fields);
    return { handoff, result: { status: "fallback" } };
  }

  const result = await sendHandoffEmail(handoff, config);
  if (result.status === "error") {
    storeBookingAsLead({
      ...fields,
      selectedOption: context.selectedOption || null,
    });
    return { handoff, result: { status: "fallback" } };
  }
  return { handoff, result };
}

export {
  validateName,
  validatePhone,
  validateIssue,
  formatPhoneDisplay,
  NAME_MAX,
  ADDRESS_MAX,
  ISSUE_MAX,
  MAX_JSON_BYTES,
};
