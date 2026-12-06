/**
 * Booking handoff builder + Grok Bot prompt transport.
 * Handoff text is INTERNAL ONLY — never show it to customers.
 * Never log API keys. Fake data in tests only; never print data/leads.jsonl.
 */

import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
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

/** Official Chief of Staff agent id (prompt routing target). */
export const CHIEF_OF_STAFF_AGENT_ID = "9a52896a-6182-4459-b4cd-9152a9d5c401";

export const BOOKING_SOURCE = "Cadence AI CSR";
export const WINDOWS_MAX = 200;
export const EMAIL_MAX = 120;
export const GROK_BOT_TIMEOUT_MS = 4_000;

/** @typedef {{ status: 'options'|'confirmed'|'pending'|'fallback'|'error', options?: string[], confirmedTime?: string|null, error?: string }} BookingAdapterResult */
/** @typedef {{ submit: (handoff: object, context?: object) => Promise<BookingAdapterResult> }} BookingAdapter */

let overrideAdapter = null;
/** Optional fetch inject for tests. */
let overrideFetch = null;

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

/** @param {typeof fetch | null} fn */
export function setBookingFetch(fn) {
  overrideFetch = fn;
}

export function resetBookingFetch() {
  overrideFetch = null;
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
  const windows =
    fields.selectedOption || fields.windows
      ? fields.selectedOption
        ? String(fields.selectedOption)
        : fields.windows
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
 * Resolve Grok Bot prompt transport from env. Never invent a live URL.
 * CADENCE_GROK_BOT_URL must be the full prompt endpoint (Kevin supplies),
 * or may include `{agentId}` which we substitute from config.
 *
 * Auth default: Authorization: Bearer <key>
 * Override header name with CADENCE_GROK_BOT_AUTH_HEADER
 * Override scheme with CADENCE_GROK_BOT_AUTH_SCHEME (empty = raw key value)
 */
export function getGrokBotConfig(env = process.env) {
  const agentId = (
    env.CADENCE_GROK_BOT_AGENT_ID ||
    CHIEF_OF_STAFF_AGENT_ID
  ).trim();
  let url = (env.CADENCE_GROK_BOT_URL || "").trim();
  if (url) {
    url = url.replaceAll("{agentId}", agentId);
  }
  const apiKey = (env.CADENCE_GROK_BOT_API_KEY || "").trim();
  const authHeader = (env.CADENCE_GROK_BOT_AUTH_HEADER || "Authorization").trim();
  const authSchemeRaw = env.CADENCE_GROK_BOT_AUTH_SCHEME;
  const authScheme =
    authSchemeRaw === undefined || authSchemeRaw === null
      ? "Bearer"
      : String(authSchemeRaw).trim();
  const timeoutMs = Number(env.CADENCE_GROK_BOT_TIMEOUT_MS || GROK_BOT_TIMEOUT_MS);
  const configured = Boolean(url && apiKey);
  return {
    configured,
    url: url || null,
    agentId,
    apiKey: configured ? apiKey : null,
    authHeader: authHeader || "Authorization",
    authScheme,
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : GROK_BOT_TIMEOUT_MS,
  };
}

/**
 * Build auth header value without logging the key.
 */
export function buildAuthHeaderValue(config) {
  const key = config.apiKey || "";
  if (!config.authScheme) return key;
  return `${config.authScheme} ${key}`.trim();
}

function doFetch(url, init) {
  const fn = overrideFetch || globalThis.fetch;
  return fn(url, init);
}

async function fetchOnce(url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await doFetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parse a structured connector response. POST receipt alone is NOT confirmation.
 * Only status/confirmedTime/options fields count.
 */
export function parseGrokBotResponse(data) {
  if (!data || typeof data !== "object") {
    return { status: "pending", confirmedTime: null };
  }
  if (data.status === "options" && Array.isArray(data.options) && data.options.length) {
    return { status: "options", options: data.options.slice(0, 3).map(String) };
  }
  if (data.status === "confirmed" && data.confirmedTime) {
    return { status: "confirmed", confirmedTime: String(data.confirmedTime) };
  }
  if (data.confirmedTime && data.status !== "pending") {
    // Explicit confirmedTime field without contradicting pending
    if (data.status === "confirmed" || data.confirmed === true) {
      return { status: "confirmed", confirmedTime: String(data.confirmedTime) };
    }
  }
  if (Array.isArray(data.options) && data.options.length && data.status === "options") {
    return { status: "options", options: data.options.slice(0, 3).map(String) };
  }
  return { status: "pending", confirmedTime: null };
}

/**
 * POST exact BOOKING REQUEST text to the configured Grok Bot prompt endpoint.
 * Retries once on failure/timeout. Never logs the API key.
 */
export async function postHandoffToGrokBot(handoff, config) {
  const bodyText = handoff.text;
  const headers = {
    "content-type": "text/plain; charset=utf-8",
    [config.authHeader]: buildAuthHeaderValue(config),
  };
  const init = {
    method: "POST",
    headers,
    body: bodyText,
  };

  let lastError = "transport_error";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchOnce(config.url, init, config.timeoutMs);
      if (!res.ok) {
        lastError = `http_${res.status}`;
        continue;
      }
      const raw = await res.text();
      let data = null;
      if (raw && raw.trim()) {
        try {
          data = JSON.parse(raw);
        } catch {
          data = null;
        }
      }
      return parseGrokBotResponse(data);
    } catch {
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
 * Adapter that POSTs handoff text to Grok Bot when env is configured.
 */
export function createGrokBotAdapter(config = getGrokBotConfig()) {
  return {
    async submit(handoff) {
      if (!config.configured) {
        return { status: "error", error: "not_configured" };
      }
      return postHandoffToGrokBot(handoff, config);
    },
  };
}

export function getBookingAdapter() {
  if (overrideAdapter) return overrideAdapter;
  return createGrokBotAdapter(getGrokBotConfig());
}

/**
 * Submit a built handoff. On missing config / POST failure / timeout:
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

  const config = getGrokBotConfig();
  if (!config.configured) {
    storeBookingAsLead(fields);
    return { handoff, result: { status: "fallback" } };
  }

  const result = await postHandoffToGrokBot(handoff, config);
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
