/**
 * Lead validation and quiet append helpers for Cadence.
 * Never expose file paths, CRM language, or other people's leads.
 */

import { appendFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";

export const MAX_JSON_BYTES = 8_000;
export const NAME_MAX = 80;
export const ADDRESS_MAX = 160;
export const ISSUE_MAX = 500;

/**
 * Normalize a US-ish phone to digits, keeping optional leading country 1.
 * @param {string} raw
 * @returns {string | null} digits-only E.164-ish without +, or null if invalid
 */
export function normalizePhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) {
    return digits.slice(1);
  }
  if (digits.length === 10) return digits;
  return null;
}

export function formatPhoneDisplay(digits) {
  if (!digits || digits.length !== 10) return digits || "";
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

/**
 * @param {string} name
 * @returns {{ ok: true, value: string } | { ok: false, field: string }}
 */
export function validateName(name) {
  const t = String(name || "").trim();
  if (t.length < 2) return { ok: false, field: "name" };
  if (t.length > NAME_MAX) return { ok: false, field: "name" };
  const letters = (t.match(/[A-Za-z]/g) || []).length;
  if (letters < 2) return { ok: false, field: "name" };
  if (
    /\?/.test(t) ||
    /^(what|where|when|why|how|who|can|could|please|schedule|call|cancel)\b/i.test(
      t,
    )
  ) {
    return { ok: false, field: "name" };
  }
  return { ok: true, value: t };
}

/**
 * @param {string} phone
 */
export function validatePhone(phone) {
  const normalized = normalizePhone(phone);
  if (!normalized) return { ok: false, field: "phone" };
  return { ok: true, value: normalized };
}

/**
 * Address: prefer street + city/town; town-only is accepted.
 * @param {string} address
 */
export function validateAddress(address) {
  const t = String(address || "").trim();
  if (t.length < 2) return { ok: false, field: "address" };
  if (t.length > ADDRESS_MAX) return { ok: false, field: "address" };
  // Reject clear questions/commands
  if (/\?/.test(t) && t.length < 12) return { ok: false, field: "address" };
  return { ok: true, value: t };
}

/**
 * @param {string} issue
 */
export function validateIssue(issue) {
  const t = String(issue || "").trim();
  if (t.length < 3) return { ok: false, field: "issue" };
  if (t.length > ISSUE_MAX) return { ok: false, field: "issue" };
  return { ok: true, value: t };
}

/**
 * Validate a full lead payload (for POST /api/lead).
 * @param {unknown} body
 * @returns {{ ok: true, lead: object } | { ok: false, status: number, fields: string[] }}
 */
export function validateLead(body) {
  if (body == null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, fields: ["body"] };
  }
  const missing = [];
  const name = validateName(body.name);
  if (!name.ok) missing.push("name");
  const phone = validatePhone(body.phone);
  if (!phone.ok) missing.push("phone");
  const address = validateAddress(body.address);
  if (!address.ok) missing.push("address");
  const issue = validateIssue(body.issue);
  if (!issue.ok) missing.push("issue");
  if (missing.length) {
    return { ok: false, status: 400, fields: missing };
  }
  return {
    ok: true,
    lead: {
      name: name.value,
      phone: phone.value,
      address: address.value,
      issue: issue.value,
      at: new Date().toISOString(),
    },
  };
}

/**
 * Quietly append one lead line. Caller must never print file contents.
 * @param {string} leadsPath
 * @param {object} lead
 */
export function appendLead(leadsPath, lead) {
  const dir = dirname(leadsPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  appendFileSync(leadsPath, JSON.stringify(lead) + "\n", "utf8");
}

export function isCancelMessage(message) {
  const t = String(message || "").trim();
  return /^(cancel|never\s*mind|nevermind|stop|forget\s+it|n\/?a)\b/i.test(t);
}
