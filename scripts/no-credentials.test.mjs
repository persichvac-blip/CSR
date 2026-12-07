/**
 * Guard against committed credentials.
 * Fake samples are built in memory so this file does not contain a real-looking secret.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

/** Published non-secrets that .env.example is supposed to show. */
const PUBLISHED_NONSECRETS = new Set([
  "smtp.gmail.com",
  "465",
  "587",
  "persichvac@mail.grokbot.com",
]);

const CREDENTIAL_KEY = /(?:^|[_.])(?:pass(?:word)?|passwd|secret|token|api[_-]?key)$/i;

function isCodeExpression(value) {
  return /[()[\]{}|&<>]/.test(value) || value.includes("=>");
}

function isObviousPlaceholder(value) {
  return (
    /^your-/i.test(value) ||
    /example\.(com|org|net)\b/i.test(value) ||
    /(placeholder|changeme|redacted|replace-me|never-log|fake|sample)/i.test(value) ||
    /^x{4,}$/i.test(value) ||
    /^<[^>\s]+>$/.test(value) ||
    /^test-/i.test(value)
  );
}

function isAllowedValue(value) {
  const v = value.trim();
  if (v === "") return true;
  if (PUBLISHED_NONSECRETS.has(v)) return true;
  return isObviousPlaceholder(v);
}

function isGmailAppPassword(value) {
  return /^[a-z]{16}$/.test(value.trim());
}

function stripInlineComment(value) {
  const hash = value.indexOf(" #");
  return (hash === -1 ? value : value.slice(0, hash)).trim();
}

function assignmentOf(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//") || trimmed.startsWith("*")) {
    return null;
  }
  const eq = trimmed.indexOf("=");
  if (eq <= 0) return null;
  if (trimmed.slice(eq, eq + 2) === "==" || trimmed.slice(eq, eq + 2) === "=>") return null;
  const key = trimmed.slice(0, eq).trim().replace(/^(?:export|const|let|var)\s+/, "");
  const raw = trimmed.slice(eq + 1).trim();
  if (!raw || raw.startsWith(">")) return null;
  const quoted = raw.match(/^(['"])([\s\S]*)\1\s*;?$/);
  if (quoted) return { key, value: quoted[2], literal: true };
  const bare = raw.replace(/;$/, "");
  const codeIdentifier = /^(?:[A-Za-z_$][\w$]*)(?:\.[A-Za-z_$][\w$]*)*$/.test(bare);
  const looksLikeCode = raw.endsWith(";") || key.includes(".") || /^(?:export|const|let|var)\s/.test(trimmed);
  if (codeIdentifier && looksLikeCode) return { key, value: bare, literal: false };
  return { key, value: stripInlineComment(bare), literal: true };
}

function privateKeyPattern() {
  return new RegExp("-".repeat(5) + "BEGIN [A-Z0-9 ]*PRIVATE KEY" + "-".repeat(5));
}

function trackedFiles() {
  const out = execFileSync("git", ["ls-files", "-z"]);
  return Buffer.from(out).toString("utf8").split("\0").filter(Boolean);
}

describe("no credentials in the repo", () => {
  test("every .env.example value is empty, a placeholder, or a published non-secret", () => {
    const text = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
    const failures = [];
    for (const line of text.split("\n")) {
      const found = assignmentOf(line);
      if (!found) continue;
      if (isGmailAppPassword(found.value) || !isAllowedValue(found.value)) {
        failures.push(found.key);
      }
    }
    expect(failures).toEqual([]);
  });

  test("tracked files do not match common secret patterns", () => {
    const marker = privateKeyPattern();
    const problems = [];
    for (const file of trackedFiles()) {
      let text;
      try {
        text = readFileSync(file);
      } catch {
        continue;
      }
      if (text.subarray(0, 8192).includes(0)) continue;
      const body = text.toString("utf8");
      if (marker.test(body)) problems.push(`${file}: private key`);
      for (const line of body.split("\n")) {
        const found = assignmentOf(line);
        if (!found || !found.literal) continue;
        if (!CREDENTIAL_KEY.test(found.key) || isCodeExpression(found.value)) continue;
        if (isGmailAppPassword(found.value)) {
          problems.push(`${file}: app-password shape on ${found.key}`);
        } else if (found.value.length >= 8 && !isAllowedValue(found.value)) {
          problems.push(`${file}: real-looking value on ${found.key}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  test("detector rejects a synthetic app password and a real-looking assignment", () => {
    const appPassword = "abcdefgh".slice(0, 4).repeat(4);
    expect(appPassword).toHaveLength(16);
    expect(isGmailAppPassword(appPassword)).toBe(true);
    expect(isAllowedValue(appPassword)).toBe(false);
    expect(isAllowedValue("your-app-password-here")).toBe(true);
    expect(isAllowedValue("")).toBe(true);
    const line = "CADENCE_SMTP_" + "PASS=" + "S3cretValue99";
    const found = assignmentOf(line);
    expect(found.literal).toBe(true);
    expect(CREDENTIAL_KEY.test(found.key)).toBe(true);
    expect(isAllowedValue(found.value)).toBe(false);
  });
});
