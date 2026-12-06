/** Shared config and customer-facing safety helpers for Cadence. */

export const PORT = 8795;
export const HOST = "127.0.0.1";

/** Chief of Staff Grok Bot agent — booking handoffs route here only. */
export const CHIEF_OF_STAFF_AGENT_ID =
  "9a52896a-6182-4459-b4cd-9152a9d5c401";

/** Forbidden customer-facing terms (case-insensitive, word-boundary matched). */
export const FORBIDDEN_TERMS = [
  "CRM",
  "bot",
  "handoff",
  "queue",
  "AI assistant",
  "language model",
  "chatbot",
  "AI",
  "Secretary",
  "inbox",
  "ticket",
];

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** True if text contains any forbidden term as a whole word/phrase. */
export function containsForbidden(text) {
  if (!text) return false;
  for (const term of FORBIDDEN_TERMS) {
    const re = new RegExp(`\\b${escapeRegExp(term)}\\b`, "i");
    if (re.test(text)) return true;
  }
  return false;
}

/**
 * Soft-clean a reply. Prefer writing clean replies; this is a last line of defense.
 * Multi-word phrases are removed first, then single words.
 */
export function sanitize(text) {
  if (typeof text !== "string") return "";
  let out = text;
  const ordered = [...FORBIDDEN_TERMS].sort((a, b) => b.length - a.length);
  for (const term of ordered) {
    const re = new RegExp(`\\b${escapeRegExp(term)}\\b`, "gi");
    out = out.replace(re, "").replace(/[ \t]{2,}/g, " ").trim();
  }
  return out;
}

/** Throw if any forbidden term remains (use after sanitize in the reply path). */
export function assertNoForbidden(text) {
  if (containsForbidden(text)) {
    const hit = FORBIDDEN_TERMS.find((term) =>
      new RegExp(`\\b${escapeRegExp(term)}\\b`, "i").test(text),
    );
    throw new Error(`Forbidden customer-facing term in reply: ${hit}`);
  }
  return text;
}
