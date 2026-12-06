/**
 * Cadence reply engine — local rule-based only. No LLM.
 */

import { readFileSync, appendFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sanitize, assertNoForbidden } from "./config.js";
import { detectIntent, isEmergencyMessage } from "./intents.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const COMPANY_PATH = join(ROOT, "knowledge", "company.json");
const FAQ_PATH = join(ROOT, "knowledge", "faq.json");
const LEADS_PATH = join(ROOT, "data", "leads.jsonl");

const company = JSON.parse(readFileSync(COMPANY_PATH, "utf8"));
const faqData = JSON.parse(readFileSync(FAQ_PATH, "utf8"));

const ESSENTIALS_PITCH = company.essentialsPitch;

function allFaqArticles() {
  const categories = Array.isArray(faqData?.categories) ? faqData.categories : [];
  const articles = [];
  for (const cat of categories) {
    for (const article of cat.articles || []) {
      if (article?.id && article?.answer) articles.push(article);
    }
  }
  return articles;
}

/**
 * Match a customer message to a public FAQ article by keyword hits.
 * Returns the article answer or null.
 * @param {string} message
 */
export function matchFaqArticle(message) {
  const text = (message || "").toLowerCase();
  if (!text.trim()) return null;

  let best = null;
  let bestScore = 0;

  for (const article of allFaqArticles()) {
    const keywords = Array.isArray(article.keywords) ? article.keywords : [];
    let score = 0;
    for (const kw of keywords) {
      const needle = String(kw || "").toLowerCase().trim();
      if (!needle) continue;
      if (text.includes(needle)) {
        // Longer phrases are stronger signals than single tokens.
        score += Math.max(1, needle.split(/\s+/).length);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = article;
    }
  }

  // Require at least one real keyword hit.
  return bestScore > 0 ? best : null;
}

function finalize(reply, sessionPatch = {}) {
  const text = assertNoForbidden(sanitize(reply));
  return { reply: text, session: sessionPatch };
}

function greeting() {
  return (
    `Hi, I'm ${company.displayName} with ${company.shortName}. ` +
    `I can help with common HVAC questions, our hours and location, memberships, or Schedule Now. ` +
    `For emergencies, call ${company.phone}.`
  );
}

function emergencyReply() {
  return (
    `Please leave the house right away. Don't touch switches or lighters. ` +
    `From outside, call 911 or your gas company, then call us at ${company.phone}. ` +
    `We won't try to figure this out over chat — safety comes first.`
  );
}

function hoursReply() {
  return (
    `We're open ${company.hours.weekdays}. ${company.hours.weekend}. ` +
    `All times are ${company.hours.timezone}.`
  );
}

function locationReply() {
  return `We're at ${company.address}.`;
}

function phoneReply() {
  return `You can reach us at ${company.phone}.`;
}

function serviceAreaReply() {
  const towns = company.serviceArea.towns.join(", ");
  return (
    `We serve ${company.serviceArea.summary}: ${towns}. ` +
    `Tell me what you need and we can use Schedule Now or set up a callback.`
  );
}

function membershipsReply(message) {
  const text = message || "";
  const wantsEssentialsDetail =
    /\bessentials\b/i.test(text) &&
    /\b(include|includes|what(?:'s| is)|cover|get|perk)/i.test(text);

  if (wantsEssentialsDetail || /\bwhat\s+does\s+essentials\b/i.test(text)) {
    return ESSENTIALS_PITCH;
  }

  const m = company.memberships;
  let intro = "";
  if (
    /comfort\s+club|priority\s+elite|\bannual\b|\bbi[-\s]?annual\b|\bpremium\b/i.test(
      text,
    )
  ) {
    intro =
      "Those older plan names map to our current memberships. ";
  }

  return (
    intro +
    `Our memberships are Essentials ($${m.Essentials.monthly}/mo or $${m.Essentials.yearly}/yr), ` +
    `Comfort ($${m.Comfort.monthly}/mo or $${m.Comfort.yearly}/yr), ` +
    `and Elite ($${m.Elite.monthly}/mo or $${m.Elite.yearly}/yr). ` +
    `Ask about Essentials if you want what that plan includes.`
  );
}

function installReply() {
  return (
    `We offer a free replacement estimate and free first-year maintenance on new installs. ` +
    `A free 5-year labor warranty comes only with a full AC + furnace (or heat pump + furnace) install, ` +
    `on top of the manufacturer's parts warranty — not on AC-only or furnace-only jobs. ` +
    `We don't do labor-only installs or install customer-supplied equipment.`
  );
}

function pricingReply() {
  return (
    `Every job is different, so I don't quote repair, diagnostic, or install amounts here. ` +
    `You can pick a time with Schedule Now (${company.scheduleNowUrl}) or leave a callback and someone from ${company.shortName} will follow up.`
  );
}

function schedulingReply() {
  return (
    `Use Schedule Now to pick a time that works for you: ${company.scheduleNowUrl}. ` +
    `I can't hold or confirm an appointment time in this chat.`
  );
}

function reviewsReply(message) {
  const asksRating =
    /\b(rating|stars?|how\s+(?:are|good|rated)|5\.0|five\s+star)\b/i.test(
      message || "",
    );
  if (asksRating) {
    return `Our Google rating is 5.0.`;
  }
  return (
    `Happy to help with hours, memberships, installs, or Schedule Now. ` +
    `What can I help you with today?`
  );
}

function helpReply() {
  return (
    `I can help with common HVAC questions, our hours and location, memberships, or Schedule Now. ` +
    `For emergencies, call ${company.phone}.`
  );
}

function fallbackReply() {
  return (
    `I can help with hours, location, memberships, installs, Schedule Now, or a callback. ` +
    `What do you need? For emergencies, call ${company.phone}.`
  );
}

function ensureLeadsDir() {
  const dir = dirname(LEADS_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

/**
 * Quietly append a lead. Never expose path or storage details to the customer.
 * @param {{ name: string, phone: string, note?: string, at: string }} lead
 */
export function storeLead(lead) {
  ensureLeadsDir();
  appendFileSync(LEADS_PATH, JSON.stringify(lead) + "\n", "utf8");
}

function looksLikePhone(text) {
  const digits = (text || "").replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

function looksLikeName(text) {
  const t = (text || "").trim();
  if (t.length < 2 || t.length > 80) return false;
  if (looksLikePhone(t)) return false;
  if (/\b(callback|schedule|price|cost|hours)\b/i.test(t)) return false;
  return true;
}

/**
 * Process one customer message.
 * @param {string} message
 * @param {{ leadStep?: string | null, leadName?: string | null }} [session]
 */
export function processMessage(message, session = {}) {
  const text = typeof message === "string" ? message : "";
  const sess = {
    leadStep: session.leadStep ?? null,
    leadName: session.leadName ?? null,
  };

  // Emergency interrupts any in-progress lead form.
  if (isEmergencyMessage(text)) {
    return finalize(emergencyReply(), { leadStep: null, leadName: null });
  }

  // Lead capture continuation
  if (sess.leadStep === "name") {
    if (!looksLikeName(text)) {
      return finalize(
        `What's a good name so someone from ${company.shortName} can follow up?`,
        { leadStep: "name", leadName: null },
      );
    }
    return finalize(
      `Thanks, ${text.trim()}. What's the best phone number to reach you?`,
      { leadStep: "phone", leadName: text.trim() },
    );
  }

  if (sess.leadStep === "phone") {
    if (!looksLikePhone(text)) {
      return finalize(
        `What's the best phone number so someone from ${company.shortName} can follow up?`,
        { leadStep: "phone", leadName: sess.leadName },
      );
    }
    storeLead({
      name: sess.leadName || "Unknown",
      phone: text.trim(),
      at: new Date().toISOString(),
    });
    return finalize(
      `Thanks. Someone from ${company.shortName} will follow up.`,
      { leadStep: null, leadName: null },
    );
  }

  const intent = detectIntent(text, sess);
  let reply;

  switch (intent) {
    case "greeting":
      reply = greeting();
      break;
    case "emergency":
      reply = emergencyReply();
      break;
    case "hours":
      reply = hoursReply();
      break;
    case "location":
      reply = locationReply();
      break;
    case "phone":
      reply = phoneReply();
      break;
    case "service_area":
      reply = serviceAreaReply();
      break;
    case "memberships":
      reply = membershipsReply(text);
      break;
    case "install":
      reply = installReply();
      break;
    case "pricing":
      reply = pricingReply();
      break;
    case "scheduling":
      reply = schedulingReply();
      break;
    case "reviews":
      reply = reviewsReply(text);
      break;
    case "callback":
      return finalize(
        `Sure — what's a good name so someone from ${company.shortName} can follow up?`,
        { leadStep: "name", leadName: null },
      );
    case "help":
      reply = helpReply();
      break;
    case "fallback":
    default: {
      const faqHit = matchFaqArticle(text);
      reply = faqHit ? faqHit.answer : fallbackReply();
      break;
    }
  }

  return finalize(reply, { leadStep: null, leadName: null });
}

export function getCompany() {
  return company;
}

export { ESSENTIALS_PITCH, LEADS_PATH };
