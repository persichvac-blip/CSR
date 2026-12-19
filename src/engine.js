/**
 * Cadence reply engine — local rule-based only. No LLM.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sanitize, assertNoForbidden } from "./config.js";
import {
  detectIntent,
  isEmergencyMessage,
  classifyEmergency,
  isLifeSafetyEmergency,
} from "./intents.js";
import {
  appendLead,
  validateName,
  validatePhone,
  validateAddress,
  validateIssue,
  validateLead,
  isCancelMessage,
  formatPhoneDisplay,
} from "./leads.js";
import {
  validateBookingAddress,
  validateWindows,
  validateEmail,
  validateBooking,
  submitBooking,
  buildHandoffText,
  setBookingAdapter,
  resetBookingAdapter,
  createMockAdapter,
  createSmtpAdapter,
  getBookingAdapter,
  getSmtpConfig,
  BOOKING_SOURCE,
  BOOKING_EMAIL_SUBJECT,
  DEFAULT_BOOKING_TO,
} from "./booking.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const COMPANY_PATH = join(ROOT, "knowledge", "company.json");
const FAQ_PATH = join(ROOT, "knowledge", "faq.json");
const LEADS_PATH = join(ROOT, "data", "leads.jsonl");

const company = JSON.parse(readFileSync(COMPANY_PATH, "utf8"));
const faqData = JSON.parse(readFileSync(FAQ_PATH, "utf8"));

const ESSENTIALS_PITCH = company.essentialsPitch;
const SPECIALS_WORDING = company.specialsWording;
const SPRAY_FOAM_WORDING = company.noLongerOffered.sprayFoam;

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
        score += Math.max(1, needle.split(/\s+/).length);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = article;
    }
  }

  return bestScore > 0 ? best : null;
}

const SIMPLE_FAQ_TO_ARTICLE = {
  filterChange: "filter-change-frequency",
  merv: "merv-rating",
  ductCleaning: "duct-cleaning-frequency",
  refrigerant: "freon-refrigerant",
  winterPrep: "fall-furnace-prep",
};

function faqArticleById(id) {
  return allFaqArticles().find((a) => a.id === id) || null;
}


function phoneAction() {
  return {
    type: "phone",
    label: `Call ${company.phone}`,
    href: company.phoneTel || `tel:${company.phone.replace(/\D/g, "")}`,
  };
}

/** Schedule Now starts the in-chat booking flow (not an external URL). */
function scheduleAction() {
  return {
    type: "schedule",
    label: "Schedule Now",
    href: "#cadence-schedule",
  };
}

function membershipsAction() {
  return {
    type: "link",
    label: "Memberships",
    href: company.membershipsUrl,
  };
}

function finalize(reply, sessionPatch = {}, actions = []) {
  const text = assertNoForbidden(sanitize(reply));
  return { reply: text, session: sessionPatch, actions };
}

function greeting() {
  return (
    `Hi, I'm ${company.displayName} with ${company.shortName}. ` +
    `I can help with common HVAC questions, our hours and location, memberships, or Schedule Now. ` +
    `For emergencies, call ${company.phone}.`
  );
}

function emergencyReply(kind) {
  const phone = company.phone;
  if (kind === "gas") {
    return (
      `Leave the house immediately and get everyone out. ` +
      `Don't use light switches, lighters, matches, or anything that could spark. ` +
      `Once outside, call 911 or your gas utility from outside. Then call Persic Heating & Air at ${phone}.`
    );
  }
  if (kind === "co") {
    return (
      `Leave immediately and get into fresh air. ` +
      `Don't use switches or lighters on the way out. ` +
      `Call 911 or your gas utility from outside, then ${phone}.`
    );
  }
  if (kind === "fire") {
    return (
      `Get everyone out and call 911 from outside, then call Persic Heating & Air at ${phone}.`
    );
  }
  if (kind === "burning_smell") {
    return (
      `Turn the system off at the thermostat and stay away from the unit. ` +
      `Call Persic Heating & Air at ${phone}. Don't go back to troubleshoot it.`
    );
  }
  if (kind === "water") {
    return (
      `Stay out of the water. Don't touch the unit or outlets. ` +
      `Shut the breaker off only if you can reach it without standing in water, then call ${phone}.`
    );
  }
  // Default life-safety wording when kind is unknown but flagged.
  return (
    `Please leave the house right away. Don't touch switches or lighters. ` +
    `From outside, call 911 or your gas utility, then call us at ${phone}. ` +
    `We won't try to figure this out over chat — safety comes first.`
  );
}

function hoursReply() {
  return (
    `We're ${company.businessName}. Open ${company.hours.weekdays}. ${company.hours.weekend}. ` +
    `All times are ${company.hours.timezone}. ` +
    `You can call ${company.phone} or use Schedule Now if you want to pick a time.`
  );
}

function locationReply() {
  return (
    `We're ${company.businessName} at ${company.address}. ` +
    `Call ${company.phone} or use Schedule Now when you're ready.`
  );
}

function phoneReply() {
  return (
    `You can reach ${company.businessName} at ${company.phone} or ${company.email}. ` +
    `Schedule Now is there too if you'd rather pick a time online.`
  );
}

function emailReply() {
  return (
    `You can email ${company.shortName} at ${company.email}. ` +
    `You can also call ${company.phone} or use Schedule Now.`
  );
}

function bbbReply() {
  return (
    `${company.shortName} is a ${company.bbb.wording}. ` +
    `Call ${company.phone} or use Schedule Now if you need a visit.`
  );
}

function specialsReply() {
  return SPECIALS_WORDING;
}

function sprayFoamReply() {
  return `${SPRAY_FOAM_WORDING}.`;
}

function takeMessageForKevinReply(topic) {
  return (
    `I can't promise ${topic} from here. ` +
    `I can take a message for Kevin. What's a good name to start? ${leadSkipHint()}`
  );
}

function appointmentLookupReply() {
  return (
    `For your own existing appointment, you can verify your name, phone, and service address, ` +
    `or leave a message for Kevin. I never share another customer's information. ` +
    `Call ${company.phone} if you'd rather talk with the office.`
  );
}

function serviceAreaReply(message) {
  const towns = company.serviceArea.towns.join(", ");
  const named =
    /\b(crooks|renner|tea|egan|harrisburg|sioux\s+falls|colman|colton|lake\s+madison|ramona|chester|madison|hartford|brookings|flandreau|wentworth|dell\s+rapids|[A-Za-z]+)\b/i.exec(
      message || "",
    );
  const townHint = named ? named[0] : null;
  let lead = `We serve ${company.serviceArea.summary}: ${towns}.`;
  if (townHint && !/serve|cover|area|where/i.test(townHint)) {
    lead = `Thanks for asking about ${townHint}. ${lead}`;
  }
  return (
    `${lead} ` +
    `Tell me what you need and we can use Schedule Now or set up a callback — Kevin decides the rest.`
  );
}

function membershipsReply(message) {
  const text = message || "";
  const wantsEssentialsDetail =
    /\bessentials\b/i.test(text) &&
    /\b(include|includes|what(?:'s| is)|cover|get|perk|benefit)/i.test(text);

  if (wantsEssentialsDetail || /\bwhat\s+does\s+essentials\b/i.test(text)) {
    return { text: ESSENTIALS_PITCH, extras: [membershipsAction(), scheduleAction()] };
  }

  const wantsOtherPerks =
    /\b(comfort|elite)\b/i.test(text) &&
    /\b(include|includes|perk|benefit|what(?:'s| is)|cover|get|waive|emergency|after[-\s]?hours)\b/i.test(
      text,
    ) &&
    !/\bessentials\b/i.test(text);

  const m = company.memberships;
  let intro = "";
  if (
    /comfort\s+club|priority\s+elite|\bannual\b|\bbi[-\s]?annual\b|\bpremium\b/i.test(
      text,
    )
  ) {
    intro = "Those older plan names map to our current memberships. ";
  }

  if (wantsOtherPerks) {
    return {
      text:
        intro +
        `For Comfort and Elite details beyond the published prices, see ${company.membershipsUrl} ` +
        `or leave a message for Kevin. ` +
        `Published prices: Essentials ($${m.Essentials.monthly}/mo or $${m.Essentials.yearly}/yr), ` +
        `Comfort ($${m.Comfort.monthly}/mo or $${m.Comfort.yearly}/yr), ` +
        `Elite ($${m.Elite.monthly}/mo or $${m.Elite.yearly}/yr).`,
      extras: [membershipsAction(), scheduleAction(), phoneAction()],
    };
  }

  return {
    text:
      intro +
      `Our memberships are Essentials ($${m.Essentials.monthly}/mo or $${m.Essentials.yearly}/yr), ` +
      `Comfort ($${m.Comfort.monthly}/mo or $${m.Comfort.yearly}/yr), ` +
      `and Elite ($${m.Elite.monthly}/mo or $${m.Elite.yearly}/yr). ` +
      `Details: ${company.membershipsUrl}. Ask about Essentials if you want what that plan includes, ` +
      `or use Schedule Now when you're ready.`,
    extras: [membershipsAction(), scheduleAction()],
  };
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
    `You can use Schedule Now to line up a visit, or leave a callback and someone from ${company.shortName} will follow up. ` +
    `Or call ${company.phone}.`
  );
}

function schedulingStartReply() {
  return (
    `Sure — I can help line up a visit. What's your full name? ` +
    `If you'd rather call, ${company.phone} works too.`
  );
}

function serviceVisitReply(kind) {
  if (kind === "no_heat_urgent") {
    return (
      `If the heat is out in freezing weather, call ${company.phone} right away. ` +
      `Don't try to warm the house with an oven, grill, or generator indoors — that's dangerous. ` +
      `Schedule Now is a backup if you can wait for an open slot. ` +
      `I won't confirm a time until the team picks one with you.`
    );
  }
  if (kind === "no_ac_urgent") {
    return (
      `If the AC is out in extreme heat, call ${company.phone} right away — especially if someone vulnerable is in the home. ` +
      `Schedule Now is a backup for open times. ` +
      `I won't confirm a time until the team picks one with you.`
    );
  }
  if (kind === "no_heat") {
    return (
      `Sorry the heat isn't cooperating. Use Schedule Now to line up a visit, ` +
      `or call ${company.phone}. I won't confirm a time until the team picks one with you.`
    );
  }
  return (
    `Sorry the AC isn't cooling right. Use Schedule Now to line up a visit, ` +
    `or call ${company.phone}. I won't confirm a time until the team picks one with you.`
  );
}

function faqReply(key) {
  const articleId = SIMPLE_FAQ_TO_ARTICLE[key];
  if (articleId) {
    const article = faqArticleById(articleId);
    if (article?.answer) return article.answer;
  }
  const faq = company.simpleFaq || {};
  return faq[key] || fallbackReply();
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

/**
 * Quietly append a lead. Never expose path or storage details to the customer.
 */
export function storeLead(lead) {
  appendLead(LEADS_PATH, lead);
}

function clearLeadSession() {
  return {
    leadStep: null,
    leadName: null,
    leadPhone: null,
    leadAddress: null,
  };
}

function clearBookingSession() {
  return {
    bookingStep: null,
    bookingName: null,
    bookingPhone: null,
    bookingAddress: null,
    bookingIssue: null,
    bookingWindows: null,
    bookingEmail: null,
    bookingOptions: null,
  };
}

function clearAllForms() {
  return { ...clearLeadSession(), ...clearBookingSession() };
}

function leadSkipHint() {
  return `You can also call ${company.phone} or use Schedule Now anytime.`;
}

function bookingSkipHint() {
  return `You can also call ${company.phone} anytime.`;
}

function leadActions() {
  return [scheduleAction(), phoneAction()];
}

function bookingCollectActions() {
  return [phoneAction()];
}

function emptyBookingFields(sess) {
  return {
    name: sess.bookingName,
    phone: sess.bookingPhone,
    address: sess.bookingAddress,
    issue: sess.bookingIssue,
    windows: sess.bookingWindows,
    email: sess.bookingEmail || null,
  };
}

function formatOptionsReply(options) {
  const list = (options || []).slice(0, 3);
  const lines = list.map((opt, i) => `${i + 1}) ${opt}`);
  return (
    `Here are a few open times:\n${lines.join("\n")}\n` +
    `Which works best? Reply with 1, 2, or 3, or type the time.`
  );
}

function pendingBookingReply() {
  return (
    `Thanks — the team is lining up a time and will confirm with you. ` +
    `If you need someone sooner, call ${company.phone}.`
  );
}

/** Used when transport is off or fails — never mention the failure. */
function bookingFollowUpReply() {
  return (
    `Thanks — someone from ${company.shortName} will follow up. ` +
    `If you need someone sooner, call ${company.phone}.`
  );
}

function confirmedBookingReply(confirmedTime) {
  return (
    `You're set for ${confirmedTime}. ` +
    `If you need to change it, call ${company.phone}.`
  );
}

function parseOptionChoice(text, options) {
  const t = String(text || "").trim();
  const numbered = /^([123])\b/.exec(t);
  if (numbered) {
    const idx = Number(numbered[1]) - 1;
    if (options && options[idx]) return options[idx];
  }
  const lower = t.toLowerCase();
  for (const opt of options || []) {
    if (opt.toLowerCase() === lower || lower.includes(opt.toLowerCase())) {
      return opt;
    }
  }
  // Loose match: customer pasted a time fragment
  for (const opt of options || []) {
    const core = opt.replace(/\s*Central Time\s*/i, "").trim().toLowerCase();
    if (core && lower.includes(core)) return opt;
  }
  return null;
}

async function finishBookingSubmit(sess, selectedOption = null) {
  const fields = emptyBookingFields(sess);
  const { handoff, result } = await submitBooking(fields, {
    selectedOption: selectedOption || null,
  });
  // Never leak internal handoff into customer reply.
  void handoff;

  if (result.status === "options" && Array.isArray(result.options) && result.options.length) {
    return finalize(
      formatOptionsReply(result.options),
      {
        ...clearLeadSession(),
        bookingStep: "choose",
        bookingName: fields.name,
        bookingPhone: fields.phone,
        bookingAddress: fields.address,
        bookingIssue: fields.issue,
        bookingWindows: fields.windows,
        bookingEmail: fields.email,
        bookingOptions: result.options.slice(0, 3),
      },
      [],
    );
  }

  if (result.status === "confirmed" && result.confirmedTime) {
    return finalize(
      confirmedBookingReply(result.confirmedTime),
      clearAllForms(),
      [phoneAction()],
    );
  }

  // Not configured / transport failure — quiet lead store already done; follow-up language only.
  if (result.status === "fallback") {
    return finalize(bookingFollowUpReply(), clearAllForms(), [phoneAction()]);
  }

  // Successful handoff without a structured confirmed time — lining up language only.
  return finalize(pendingBookingReply(), clearAllForms(), [phoneAction()]);
}

/**
 * Process one customer message.
 * @param {string} message
 * @param {object} [session]
 */
export async function processMessage(message, session = {}) {
  const text = typeof message === "string" ? message : "";
  const sess = {
    leadStep: session.leadStep ?? null,
    leadName: session.leadName ?? null,
    leadPhone: session.leadPhone ?? null,
    leadAddress: session.leadAddress ?? null,
    bookingStep: session.bookingStep ?? null,
    bookingName: session.bookingName ?? null,
    bookingPhone: session.bookingPhone ?? null,
    bookingAddress: session.bookingAddress ?? null,
    bookingIssue: session.bookingIssue ?? null,
    bookingWindows: session.bookingWindows ?? null,
    bookingEmail: session.bookingEmail ?? null,
    bookingOptions: session.bookingOptions ?? null,
  };

  // Emergency interrupts any in-progress lead or booking form — always first.
  const emergencyKind = classifyEmergency(text);
  if (emergencyKind || isEmergencyMessage(text)) {
    const kind = emergencyKind || "gas";
    const actions = isLifeSafetyEmergency(kind)
      ? [phoneAction()]
      : [phoneAction(), scheduleAction()];
    return finalize(emergencyReply(kind), clearAllForms(), actions);
  }

  // Cancel mid-form — never store a half-finished lead/booking as complete.
  if ((sess.leadStep || sess.bookingStep) && isCancelMessage(text)) {
    return finalize(
      `No problem — we stopped that request. I can still help with hours, memberships, Schedule Now, or common HVAC questions.`,
      clearAllForms(),
      leadActions(),
    );
  }

  // ---- Booking capture: name → phone → address → issue → windows → email → submit ----
  if (sess.bookingStep === "name") {
    const name = validateName(text);
    if (!name.ok) {
      return finalize(
        `What's your full name so we can set up the visit? ${bookingSkipHint()}`,
        { ...sess, bookingStep: "name", bookingName: null },
        bookingCollectActions(),
      );
    }
    return finalize(
      `Thanks, ${name.value}. What's the best phone number to reach you? ${bookingSkipHint()}`,
      { ...sess, bookingStep: "phone", bookingName: name.value },
      bookingCollectActions(),
    );
  }

  if (sess.bookingStep === "phone") {
    const phone = validatePhone(text);
    if (!phone.ok) {
      return finalize(
        `What's the best phone number to reach you? ${bookingSkipHint()}`,
        { ...sess, bookingStep: "phone" },
        bookingCollectActions(),
      );
    }
    return finalize(
      `Got it. What's the service address — street, city, and ZIP?`,
      { ...sess, bookingStep: "address", bookingPhone: phone.value },
      bookingCollectActions(),
    );
  }

  if (sess.bookingStep === "address") {
    const address = validateBookingAddress(text);
    if (!address.ok) {
      const tip =
        address.field === "zip"
          ? `Please include the street, city, and a 5-digit ZIP.`
          : `What's the service street, city, and ZIP?`;
      return finalize(tip, { ...sess, bookingStep: "address" }, bookingCollectActions());
    }
    return finalize(
      `Thanks. In a short note, what's going on or what service do you need?`,
      { ...sess, bookingStep: "issue", bookingAddress: address.value },
      bookingCollectActions(),
    );
  }

  if (sess.bookingStep === "issue") {
    const issue = validateIssue(text);
    if (!issue.ok) {
      return finalize(
        `In a short note, what's going on or what service do you need?`,
        { ...sess, bookingStep: "issue" },
        bookingCollectActions(),
      );
    }
    return finalize(
      `What dates or time windows work best? You can also say next available.`,
      { ...sess, bookingStep: "windows", bookingIssue: issue.value },
      bookingCollectActions(),
    );
  }

  if (sess.bookingStep === "windows") {
    const windows = validateWindows(text);
    if (!windows.ok) {
      return finalize(
        `What dates or time windows work best? You can also say next available.`,
        { ...sess, bookingStep: "windows" },
        bookingCollectActions(),
      );
    }
    // Required fields are in — stop pushing the phone number.
    return finalize(
      `Got it. If you'd like a confirmation by email, share that address — or say skip.`,
      {
        ...sess,
        bookingStep: "email",
        bookingWindows: windows.value,
      },
      [],
    );
  }

  if (sess.bookingStep === "email") {
    const email = validateEmail(text, { optional: true });
    if (!email.ok) {
      return finalize(
        `That email doesn't look right. Share an email address, or say skip.`,
        { ...sess, bookingStep: "email" },
        [],
      );
    }
    const next = {
      ...sess,
      bookingStep: "email",
      bookingEmail: email.value,
    };
    return finishBookingSubmit(next);
  }

  if (sess.bookingStep === "choose") {
    const picked = parseOptionChoice(text, sess.bookingOptions || []);
    if (!picked) {
      return finalize(
        formatOptionsReply(sess.bookingOptions || []),
        sess,
        [],
      );
    }
    return finishBookingSubmit(sess, picked);
  }

  // Lead capture: name → phone → address → issue
  if (sess.leadStep === "name") {
    const name = validateName(text);
    if (!name.ok) {
      return finalize(
        `What's a good name so someone from ${company.shortName} can follow up? ${leadSkipHint()}`,
        { ...sess, leadStep: "name", leadName: null },
        leadActions(),
      );
    }
    return finalize(
      `Thanks, ${name.value}. What's the best phone number to reach you? ${leadSkipHint()}`,
      { ...sess, leadStep: "phone", leadName: name.value },
      leadActions(),
    );
  }

  if (sess.leadStep === "phone") {
    const phone = validatePhone(text);
    if (!phone.ok) {
      return finalize(
        `What's the best phone number so someone from ${company.shortName} can follow up? ${leadSkipHint()}`,
        { ...sess, leadStep: "phone" },
        leadActions(),
      );
    }
    return finalize(
      `Got it. What's the service address — street and city or town? ${leadSkipHint()}`,
      { ...sess, leadStep: "address", leadPhone: phone.value },
      leadActions(),
    );
  }

  if (sess.leadStep === "address") {
    const address = validateAddress(text);
    if (!address.ok) {
      return finalize(
        `What's the service street and city or town? A town name is fine if that's what you have. ${leadSkipHint()}`,
        { ...sess, leadStep: "address" },
        leadActions(),
      );
    }
    return finalize(
      `Thanks. In a short note, what's going on with the system? ${leadSkipHint()}`,
      { ...sess, leadStep: "issue", leadAddress: address.value },
      leadActions(),
    );
  }

  if (sess.leadStep === "issue") {
    const issue = validateIssue(text);
    if (!issue.ok) {
      return finalize(
        `In a short note, what's going on so someone from ${company.shortName} can follow up? ${leadSkipHint()}`,
        { ...sess, leadStep: "issue" },
        leadActions(),
      );
    }
    storeLead({
      name: sess.leadName || "Unknown",
      phone: sess.leadPhone,
      address: sess.leadAddress,
      issue: issue.value,
      at: new Date().toISOString(),
    });
    return finalize(
      `Thanks — someone from ${company.shortName} will follow up. ` +
        `If you need someone sooner, call ${company.phone} or use Schedule Now.`,
      clearAllForms(),
      leadActions(),
    );
  }

  const intent = detectIntent(text, sess);
  let reply;
  let actions = [];

  switch (intent) {
    case "greeting":
      reply = greeting();
      actions = [scheduleAction(), phoneAction()];
      break;
    case "emergency": {
      const kind = classifyEmergency(text) || "gas";
      reply = emergencyReply(kind);
      actions = isLifeSafetyEmergency(kind)
        ? [phoneAction()]
        : [phoneAction(), scheduleAction()];
      break;
    }
    case "faq_co_test":
      reply =
        `A CO detector should be tested about once a month and replaced per the maker's date on the unit. ` +
        `If yours is beeping for no clear reason, treat it as urgent — leave immediately and call 911 or your gas utility from outside, then ${company.phone}.`;
      actions = [phoneAction()];
      break;
    case "hours":
      reply = hoursReply();
      actions = [scheduleAction(), phoneAction()];
      break;
    case "location":
      reply = locationReply();
      actions = [scheduleAction(), phoneAction()];
      break;
    case "phone":
      reply = phoneReply();
      actions = [phoneAction(), scheduleAction()];
      break;
    case "email":
      reply = emailReply();
      actions = [phoneAction(), scheduleAction()];
      break;
    case "bbb":
      reply = bbbReply();
      actions = [phoneAction(), scheduleAction()];
      break;
    case "specials":
      reply = specialsReply();
      actions = [scheduleAction(), phoneAction()];
      break;
    case "spray_foam":
      reply = sprayFoamReply();
      actions = [scheduleAction(), phoneAction()];
      break;
    case "lake_cabin_care":
      return finalize(
        takeMessageForKevinReply("Lake Cabin Care"),
        { ...clearAllForms(), leadStep: "name" },
        leadActions(),
      );
    case "edge_service":
      return finalize(
        takeMessageForKevinReply("that service"),
        { ...clearAllForms(), leadStep: "name" },
        leadActions(),
      );
    case "appointment_lookup":
      reply = appointmentLookupReply();
      actions = [phoneAction(), scheduleAction()];
      break;
    case "service_area":
      reply = serviceAreaReply(text);
      actions = [scheduleAction(), phoneAction()];
      break;
    case "memberships": {
      const m = membershipsReply(text);
      reply = m.text;
      actions = m.extras;
      break;
    }
    case "install":
      reply = installReply();
      actions = [scheduleAction(), phoneAction()];
      break;
    case "pricing":
      reply = pricingReply();
      actions = [scheduleAction(), phoneAction()];
      break;
    case "scheduling":
      return finalize(
        schedulingStartReply(),
        { ...clearAllForms(), bookingStep: "name" },
        bookingCollectActions(),
      );
    case "no_heat":
    case "no_ac":
    case "no_heat_urgent":
    case "no_ac_urgent": {
      const tip = matchFaqArticle(text);
      if (
        tip &&
        (intent === "no_heat" || intent === "no_ac") &&
        /^(why|how|is my|what)\b/i.test(text.trim())
      ) {
        reply = tip.answer;
        actions = [scheduleAction(), phoneAction()];
        break;
      }
      reply = serviceVisitReply(intent);
      actions =
        intent === "no_heat_urgent" || intent === "no_ac_urgent"
          ? [phoneAction(), scheduleAction()]
          : [scheduleAction(), phoneAction()];
      break;
    }
    case "faq_filter":
      reply = faqReply("filterChange");
      break;
    case "faq_merv":
      reply = faqReply("merv");
      break;
    case "faq_duct":
      reply = faqReply("ductCleaning");
      actions = [scheduleAction()];
      break;
    case "faq_refrigerant":
      reply = faqReply("refrigerant");
      actions = [scheduleAction(), phoneAction()];
      break;
    case "faq_winter":
      reply = faqReply("winterPrep");
      actions = [scheduleAction()];
      break;
    case "reviews":
      reply = reviewsReply(text);
      break;
    case "callback":
      return finalize(
        `Sure — I can take a name, phone, service address, and a short note on the issue so someone from ${company.shortName} can follow up. ` +
          `What's a good name to start? ${leadSkipHint()}`,
        { ...clearAllForms(), leadStep: "name" },
        leadActions(),
      );
    case "help":
      reply = helpReply();
      actions = [scheduleAction(), phoneAction()];
      break;
    case "fallback":
    default: {
      const faqHit = matchFaqArticle(text);
      reply = faqHit ? faqHit.answer : fallbackReply();
      actions = [scheduleAction(), phoneAction()];
      break;
    }
  }

  return finalize(reply, clearAllForms(), actions);
}

export function getCompany() {
  return company;
}

export {
  ESSENTIALS_PITCH,
  SPECIALS_WORDING,
  SPRAY_FOAM_WORDING,
  LEADS_PATH,
  BOOKING_SOURCE,
  BOOKING_EMAIL_SUBJECT,
  DEFAULT_BOOKING_TO,
  phoneAction,
  scheduleAction,
  validateLead,
  validateBooking,
  formatPhoneDisplay,
  buildHandoffText,
  setBookingAdapter,
  resetBookingAdapter,
  createMockAdapter,
  createSmtpAdapter,
  getBookingAdapter,
  getSmtpConfig,
};
