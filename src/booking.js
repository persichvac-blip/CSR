/**
 * Booking handoff builder + pluggable scheduling adapters.
 * Handoff text is INTERNAL ONLY — never show it to customers.
 * Fake data in tests only; never print data/bookings.jsonl contents.
 */

import { appendFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  validateName,
  validatePhone,
  validateAddress,
  validateIssue,
  formatPhoneDisplay,
  normalizePhone,
  NAME_MAX,
  ADDRESS_MAX,
  ISSUE_MAX,
  MAX_JSON_BYTES,
} from "./leads.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
export const BOOKINGS_PATH = join(ROOT, "data", "bookings.jsonl");

export const BOOKING_SOURCE = "Cadence AI CSR";
export const WINDOWS_MAX = 200;
export const EMAIL_MAX = 120;

/** @typedef {{ status: 'options'|'confirmed'|'pending'|'error', options?: string[], confirmedTime?: string|null, error?: string }} BookingAdapterResult */
/** @typedef {{ submit: (handoff: object, context?: object) => Promise<BookingAdapterResult> }} BookingAdapter */

let overrideAdapter = null;

/**
 * Tests inject a mock adapter so no real bookings file is written.
 * @param {BookingAdapter | null} adapter
 */
export function setBookingAdapter(adapter) {
  overrideAdapter = adapter;
}

export function resetBookingAdapter() {
  overrideAdapter = null;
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
      windows: fields.windows,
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

function appendBookingQuietly(bookingsPath, record) {
  const dir = dirname(bookingsPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  appendFileSync(bookingsPath, JSON.stringify(record) + "\n", "utf8");
}

/**
 * Local default: append internal handoff to gitignored bookings.jsonl.
 * No live calendar — returns pending so Cadence does not invent a time.
 * @param {string} [bookingsPath]
 * @returns {BookingAdapter}
 */
export function createLocalFileAdapter(bookingsPath = BOOKINGS_PATH) {
  return {
    async submit(handoff, context = {}) {
      appendBookingQuietly(bookingsPath, {
        ...handoff,
        selectedOption: context.selectedOption || handoff.selectedOption || null,
        adapter: "local",
      });
      if (context.selectedOption || handoff.selectedOption) {
        return {
          status: "confirmed",
          confirmedTime: String(
            context.selectedOption || handoff.selectedOption,
          ),
        };
      }
      return { status: "pending", confirmedTime: null };
    },
  };
}

/**
 * Mock adapter for tests: first submit → options; second (with pick) → confirmed.
 * Never writes files.
 * @returns {BookingAdapter}
 */
export function createMockAdapter() {
  let submitted = false;
  return {
    async submit(handoff, context = {}) {
      if (context.selectedOption || (submitted && context.confirm)) {
        return {
          status: "confirmed",
          confirmedTime: String(
            context.selectedOption ||
              "Tuesday 9:00 AM Central Time",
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
 * Optional HTTP connector. Default off unless CADENCE_BOOKING_URL is set.
 * Does not invent auth — sends JSON handoff; Kevin decides auth format later.
 * @param {string} url
 * @returns {BookingAdapter}
 */
export function createHttpAdapter(url) {
  return {
    async submit(handoff, context = {}) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          handoff,
          text: handoff.text,
          selectedOption: context.selectedOption || null,
        }),
      });
      if (!res.ok) {
        return { status: "error", error: `connector_${res.status}` };
      }
      const data = await res.json().catch(() => ({}));
      if (data.status === "options" && Array.isArray(data.options)) {
        return { status: "options", options: data.options.slice(0, 3) };
      }
      if (data.status === "confirmed" && data.confirmedTime) {
        return {
          status: "confirmed",
          confirmedTime: String(data.confirmedTime),
        };
      }
      if (data.confirmedTime) {
        return {
          status: "confirmed",
          confirmedTime: String(data.confirmedTime),
        };
      }
      return { status: "pending", confirmedTime: null };
    },
  };
}

/**
 * Resolve adapter: test override → CADENCE_BOOKING_URL → local file.
 */
export function getBookingAdapter() {
  if (overrideAdapter) return overrideAdapter;
  const url = (process.env.CADENCE_BOOKING_URL || "").trim();
  if (url) return createHttpAdapter(url);
  return createLocalFileAdapter();
}

/**
 * Submit a built handoff through the active adapter.
 * @param {object} fields
 * @param {{ selectedOption?: string }} [context]
 */
export async function submitBooking(fields, context = {}) {
  const handoff = buildHandoff({
    ...fields,
    selectedOption: context.selectedOption || null,
  });
  const adapter = getBookingAdapter();
  const result = await adapter.submit(handoff, context);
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
