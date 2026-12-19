/**
 * Cadence hard-rule tests. Fake names/numbers only.
 * Never read or print data/leads.jsonl contents.
 */

import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { unlinkSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
  processMessage,
  getCompany,
  ESSENTIALS_PITCH,
  SPECIALS_WORDING,
  SPRAY_FOAM_WORDING,
  LEADS_PATH,
  BOOKING_SOURCE,
  BOOKING_EMAIL_SUBJECT,
  DEFAULT_BOOKING_TO,
  matchFaqArticle,
  setBookingAdapter,
  resetBookingAdapter,
  createMockAdapter,
  buildHandoffText,
  scheduleAction,
} from "../src/engine.js";
import {
  validateBookingAddress,
  validateZip,
  validateEmail,
  validateWindows,
  validateBooking,
  submitBooking,
  getSmtpConfig,
  buildBookingMail,
  buildNodemailerTransportOptions,
  resolveSmtpTls,
  sendHandoffEmail,
  parseStructuredBookingResponse,
  setBookingMailSender,
  resetBookingMailSender,
  storeBookingAsLead,
} from "../src/booking.js";
import {
  FORBIDDEN_TERMS,
  containsForbidden,
  sanitize,
  assertNoForbidden,
} from "../src/config.js";
import {
  detectIntent,
  isEmergencyMessage,
  classifyEmergency,
} from "../src/intents.js";

const company = getCompany();

async function reply(message, session = {}) {
  return processMessage(message, session);
}

function wipeLeadsFileQuietly() {
  // Tests may create the file; remove it without reading contents.
  try {
    if (existsSync(LEADS_PATH)) unlinkSync(LEADS_PATH);
  } catch {
    /* ignore */
  }
}

beforeEach(() => {
  wipeLeadsFileQuietly();
  setBookingAdapter(createMockAdapter());
  resetBookingMailSender();
  for (const key of [
    "CADENCE_SMTP_HOST",
    "CADENCE_SMTP_PORT",
    "CADENCE_SMTP_USER",
    "CADENCE_SMTP_PASS",
    "CADENCE_MAIL_FROM",
    "CADENCE_BOOKING_TO",
    "CADENCE_SMTP_TIMEOUT_MS",
    "CADENCE_SMTP_SECURE",
  ]) {
    delete process.env[key];
  }
});

afterEach(() => {
  resetBookingAdapter();
  resetBookingMailSender();
  wipeLeadsFileQuietly();
  for (const key of [
    "CADENCE_SMTP_HOST",
    "CADENCE_SMTP_PORT",
    "CADENCE_SMTP_USER",
    "CADENCE_SMTP_PASS",
    "CADENCE_MAIL_FROM",
    "CADENCE_BOOKING_TO",
    "CADENCE_SMTP_TIMEOUT_MS",
    "CADENCE_SMTP_SECURE",
  ]) {
    delete process.env[key];
  }
});

describe("greeting", () => {
  test("empty message introduces Cadence with Persic Heating & Air", async () => {
    const { reply: text } = await reply("");
    expect(text).toMatch(/Cadence/i);
    expect(text).toMatch(/Persic Heating & Air/i);
    expect(text).toMatch(/\(605\) 531-0945/);
  });

  test("hi greeting introduces Cadence", async () => {
    const { reply: text } = await reply("Hi");
    expect(text).toMatch(/Cadence/);
    expect(text).toMatch(/Persic Heating & Air/);
  });
});

describe("NAP and hours", () => {
  test("location uses public Madison address only", async () => {
    const { reply: text } = await reply("Where are you located?");
    expect(text).toContain("1317 John Deere Cir, Madison, SD 57042");
    expect(text.toLowerCase()).not.toContain("colman");
    expect(text).not.toMatch(/box|po box|mailing/i);
  });

  test("phone is the public number only", async () => {
    const { reply: text } = await reply("What's your phone number?");
    expect(text).toContain("(605) 531-0945");
    const phones = text.match(/\(\d{3}\) \d{3}-\d{4}/g) || [];
    expect(phones.length).toBeGreaterThan(0);
    expect(phones.every((p) => p === "(605) 531-0945")).toBe(true);
  });

  test("hours are Central Time", async () => {
    const { reply: text } = await reply("What are your hours?");
    expect(text).toMatch(/Monday/i);
    expect(text).toMatch(/8 AM/i);
    expect(text).toMatch(/5 PM/i);
    expect(text).toMatch(/Central Time/);
    expect(text).toMatch(/Saturday and Sunday closed/i);
  });
});

describe("forbidden terms", () => {
  test("config lists required forbidden terms", () => {
    for (const term of [
      "CRM",
      "bot",
      "handoff",
      "queue",
      "AI assistant",
      "language model",
    ]) {
      expect(FORBIDDEN_TERMS.map((t) => t.toLowerCase())).toContain(
        term.toLowerCase(),
      );
    }
  });

  test("sanitize and assertNoForbidden work", () => {
    expect(containsForbidden("talk to our bot please")).toBe(true);
    expect(sanitize("talk to our bot please").toLowerCase()).not.toMatch(
      /\bbot\b/,
    );
    expect(() => assertNoForbidden("handoff to CRM")).toThrow();
    expect(assertNoForbidden("We're open weekdays.")).toBe(
      "We're open weekdays.",
    );
  });

  test("no reply from common intents contains forbidden terms", async () => {
    const samples = [
      "",
      "Hi",
      "hours?",
      "address",
      "phone",
      "Do you serve Tea?",
      "memberships",
      "What does Essentials include?",
      "Comfort Club pricing",
      "How much for a repair?",
      "Schedule an appointment for Tuesday at 2",
      "What is your Google rating?",
      "I need a callback",
      "new furnace install warranty",
      "leave a review?",
      "asdfqwerty",
      "I smell gas",
      "CO alarm going off",
    ];
    for (const msg of samples) {
      const { reply: text } = await reply(msg);
      expect(containsForbidden(text)).toBe(false);
      for (const bad of [
        "chatbot",
        "language model",
        "handoff",
        "CRM",
        "inbox",
        "ticket",
      ]) {
        expect(new RegExp(`\\b${bad}\\b`, "i").test(text)).toBe(false);
      }
    }
  });
});

describe("pricing hard rule", () => {
  test("never quotes repair/diagnostic/install dollar amounts", async () => {
    for (const msg of [
      "How much for an AC repair?",
      "What's the diagnostic fee?",
      "Price for a new furnace install?",
      "Can I get a quote for $500?",
    ]) {
      const { reply: text } = await reply(msg);
      expect(text).not.toMatch(/\$\d/);
      expect(text.toLowerCase()).toMatch(/schedule now|callback|follow up/);
    }
  });
});

describe("memberships", () => {
  test("published fees use current names only", async () => {
    const { reply: text } = await reply("What memberships do you offer?");
    expect(text).toMatch(/Essentials \(\$16\/mo or \$176\/yr\)/);
    expect(text).toMatch(/Comfort \(\$27\/mo or \$297\/yr\)/);
    expect(text).toMatch(/Elite \(\$38\/mo or \$418\/yr\)/);
    expect(text).not.toMatch(/Comfort Club|Priority Elite|Premium \$399|\$179|\$299/);
  });

  test("Essentials pitch is word for word", async () => {
    const { reply: text } = await reply("What does Essentials include?");
    expect(text).toBe(ESSENTIALS_PITCH);
    expect(text).toBe(
      "Essentials members get 2 maintenance visits a year, priority scheduling, and 10% off repairs for $16/mo or $176/yr.",
    );
  });

  test("retired names are recognized then answered with current names", async () => {
    const { reply: text } = await reply("Do you still have Comfort Club?");
    expect(text).toMatch(/Essentials/);
    expect(text).toMatch(/Comfort/);
    expect(text).toMatch(/Elite/);
    expect(text).not.toMatch(/Comfort Club/);
    expect(text).not.toMatch(/Priority Elite/);
  });
});

describe("emergency priority", () => {
  test("detects gas, CO, fire/smoke, water near electrical", () => {
    expect(isEmergencyMessage("I smell gas in the basement")).toBe(true);
    expect(isEmergencyMessage("carbon monoxide alarm")).toBe(true);
    expect(isEmergencyMessage("CO alarm going off")).toBe(true);
    expect(isEmergencyMessage("there is smoke near the furnace")).toBe(true);
    expect(isEmergencyMessage("water near electrical panel")).toBe(true);
    expect(detectIntent("I smell gas")).toBe("emergency");
  });

  test("emergency reply is safety-first with public phone", async () => {
    const { reply: text, actions } = await reply("I smell gas");
    expect(text.toLowerCase()).toMatch(/leave the house/);
    expect(text.toLowerCase()).toMatch(/911|gas company/);
    expect(text).toContain("(605) 531-0945");
    expect(text.toLowerCase()).not.toMatch(/diagnos/);
    expect(actions.every((a) => a.type !== "schedule")).toBe(true);
    expect(actions.some((a) => a.type === "phone")).toBe(true);
  });

  test("emergency interrupts in-progress lead form", async () => {
    const first = await reply("I need a callback");
    expect(first.session.leadStep).toBe("name");
    const second = await reply("I smell gas", first.session);
    expect(second.reply.toLowerCase()).toMatch(/leave the house/);
    expect(second.session.leadStep).toBeNull();
  });

  test("typo and phrasing coverage for gas/CO/fire/water", async () => {
    const phrases = [
      "I smel gass near the furnance",
      "rotten eggs smell in the basement",
      "sulfur odor by the water heater",
      "propane leak outside",
      "hissing gas line in the utility room",
      "CO detector beeping",
      "headaches and dizziness when the heat is on",
      "smoke in the hallway",
      "flames from the furnace",
      "burning electrical smell from the unit",
      "standing water by the unit with power on",
    ];
    for (const msg of phrases) {
      expect(detectIntent(msg)).toBe("emergency");
      const r = await reply(msg);
      expect(r.reply).toMatch(/\(605\) 531-0945|605-531-0945/);
      expect(r.actions.some((a) => a.type === "schedule")).toBe(false);
      expect(r.reply.toLowerCase()).not.toMatch(
        /probably|you're fine|dirty filter|go back inside|reset the furnace/,
      );
    }
  });

  test("CO wording gets people outside first", async () => {
    const r = await reply("carbon monoxide alarm");
    expect(classifyEmergency("carbon monoxide alarm")).toBe("co");
    expect(r.reply.toLowerCase()).toMatch(/leave|fresh air/);
    expect(r.reply.toLowerCase()).toMatch(/911|gas company/);
    expect(r.reply).toContain("(605) 531-0945");
  });

  test("false positives are not emergencies", async () => {
    expect(detectIntent("How often should I test my CO detector?")).not.toBe(
      "emergency",
    );
    expect(detectIntent("Do you sell gas furnaces?")).not.toBe("emergency");
    expect(
      detectIntent("When should I fire up my furnace for the season?"),
    ).not.toBe("emergency");
    expect(detectIntent("My AC has a small condensate drip")).not.toBe(
      "emergency",
    );
    const price = await reply("How much for a flame sensor?");
    expect(detectIntent("How much for a flame sensor?")).toBe("pricing");
    expect(price.reply).not.toMatch(/\$\d/);
  });
});

describe("service area", () => {
  test("lists lake-country coverage and never says outside", async () => {
    const { reply: text } = await reply("Do you serve Dell Rapids?");
    expect(text.toLowerCase()).not.toMatch(/outside|don't serve|do not serve|not in our (area|service)/);
    expect(text).toMatch(/Schedule Now|callback/i);
  });

  test("unknown-sounding town still not refused", async () => {
    const { reply: text } = await reply("Do you come to my town?");
    expect(text.toLowerCase()).not.toMatch(/outside the service area/);
  });
});

describe("scheduling", () => {
  test("starts booking flow and never invents a confirmed time", async () => {
    const { reply: text, session, actions } = await reply(
      "Can you book me Tuesday at 2pm?",
    );
    expect(session.bookingStep).toBe("name");
    expect(text.toLowerCase()).toMatch(/full name|name/);
    expect(text.toLowerCase()).not.toMatch(
      /you're booked|confirmed for|see you tuesday|held|you're set for/i,
    );
    expect(text).not.toMatch(/PLACEHOLDER|BOOKING REQUEST|Cadence AI CSR/);
    expect(actions.some((a) => a.type === "phone")).toBe(true);
    expect(scheduleAction().href).toBe("#cadence-schedule");
  });

  test("scheduleNowUrl is no longer an external placeholder", () => {
    expect(company.scheduleNowUrl).toBeNull();
  });
});

describe("reviews", () => {
  test("no solicitation, links, or counts by default", async () => {
    const { reply: text } = await reply("Can I leave a review?");
    expect(text.toLowerCase()).not.toMatch(/please (leave|write) a review|google\.com|g\.page|reviews?\s*\d+/);
    expect(text).not.toMatch(/\d+\s+reviews?/i);
  });

  test("5.0 rating only when asked", async () => {
    const asked = await reply("What is your Google rating?");
    expect(asked.reply).toMatch(/5\.0/);
    const notAsked = await reply("Hello");
    expect(notAsked.reply).not.toMatch(/5\.0/);
  });
});

describe("callback / lead capture", () => {
  test("customer only hears that someone from Persic Heating & Air will follow up", async () => {
    const a = await reply("Please call me back");
    expect(a.session.leadStep).toBe("name");
    expect(a.reply).toMatch(/Persic Heating & Air/);
    expect(a.reply.toLowerCase()).not.toMatch(/\b(lead|inbox|ticket|file)\b/);

    const b = await reply("Jane Test", a.session);
    expect(b.session.leadStep).toBe("phone");
    expect(b.reply.toLowerCase()).not.toMatch(/\b(lead|inbox|ticket|file)\b/);

    const c = await reply("605-555-0199", b.session);
    expect(c.session.leadStep).toBe("address");

    const d = await reply("123 Example St, Madison SD", c.session);
    expect(d.session.leadStep).toBe("issue");

    const e = await reply("Furnace blowing cold air", d.session);
    expect(e.session.leadStep).toBeNull();
    expect(e.reply).toMatch(
      /Thanks — someone from Persic Heating & Air will follow up/,
    );
    expect(e.reply.toLowerCase()).toMatch(/schedule now|605/);
    expect(e.reply.toLowerCase()).not.toMatch(
      /\b(lead|inbox|ticket|file|jsonl|crm|email|queue|handoff|bot)\b/,
    );
    // File may exist after store; never print its contents.
    expect(typeof LEADS_PATH).toBe("string");
  });

  test("cancel mid-form ends politely without completing a lead", async () => {
    const a = await reply("Please call me back");
    const b = await reply("Jane Test", a.session);
    const c = await reply("cancel", b.session);
    expect(c.session.leadStep).toBeNull();
    expect(c.reply.toLowerCase()).toMatch(/stopped|no problem/);
    expect(c.reply.toLowerCase()).not.toMatch(/will follow up/);
  });

  test("emergency aborts lead form without asking for a name", async () => {
    const a = await reply("I need a callback");
    expect(a.session.leadStep).toBe("name");
    const b = await reply("I smell gas", a.session);
    expect(b.session.leadStep).toBeNull();
    expect(b.reply.toLowerCase()).toMatch(/leave/);
    expect(b.reply.toLowerCase()).not.toMatch(/what(?:'s| is) a good name/);
    expect(b.actions.some((x) => x.type === "schedule")).toBe(false);
  });
});

describe("validateLead /api helpers", () => {
  test("validateLead accepts fake complete payload and rejects empties", async () => {
    const { validateLead } = await import("../src/leads.js");
    const ok = validateLead({
      name: "Jane Test",
      phone: "605-555-0199",
      address: "123 Example St, Madison SD",
      issue: "No heat this morning",
    });
    expect(ok.ok).toBe(true);
    expect(ok.lead.phone).toBe("6055550199");

    expect(validateLead({}).ok).toBe(false);
    expect(validateLead({ name: "J", phone: "555", address: "", issue: "x" }).fields).toEqual(
      expect.arrayContaining(["name", "phone", "address", "issue"]),
    );
  });

  test("POST /api/lead validation and no public GET list", async () => {
    const { createHandler } = await import("../src/app.js");
    const handler = createHandler();
    const bad = await handler(
      new Request("http://127.0.0.1/api/lead", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(bad.status).toBe(400);
    const badJson = await bad.json();
    expect(badJson.fields).toBeDefined();
    expect(JSON.stringify(badJson).toLowerCase()).not.toMatch(/stack|leads\.jsonl|\/workspace/);

    const good = await handler(
      new Request("http://127.0.0.1/api/lead", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Jane Test",
          phone: "1 (605) 555-0199",
          address: "Madison SD",
          issue: "AC not cooling",
        }),
      }),
    );
    expect(good.status).toBe(200);
    const goodJson = await good.json();
    expect(goodJson.reply).toMatch(/someone from Persic Heating & Air will follow up/i);

    const list = await handler(new Request("http://127.0.0.1/api/lead"));
    expect(list.status).toBe(404);
  });
});

describe("install facts", () => {
  test("states allowed install facts without inventing prices", async () => {
    const { reply: text } = await reply("What do I get with a new install?");
    expect(text.toLowerCase()).toMatch(/free replacement estimate/);
    expect(text.toLowerCase()).toMatch(/first-year maintenance|first year maintenance/);
    expect(text.toLowerCase()).toMatch(/5-year labor warranty|5 year labor warranty/);
    expect(text.toLowerCase()).toMatch(/not on ac-only|furnace-only/);
    expect(text).not.toMatch(/\$\d/);
  });
});

describe("Dec 18 2026 finalized rules", () => {
  test("company knowledge has ZIP, public email, BBB, and policy fields", () => {
    expect(company.address).toBe("1317 John Deere Cir, Madison, SD 57042");
    expect(company.email).toBe("persichvac@gmail.com");
    expect(company.bbb.wording).toBe("BBB Accredited Business since Oct 7, 2026");
    expect(company.bbb.since).toBe("Oct 7, 2026");
    expect(company.specialsWording).toBe(
      "Free replacement estimate — Kevin can share current specials.",
    );
    expect(company.noLongerOffered.sprayFoam).toBe(
      "Persic Heating & Air no longer offers spray foam services",
    );
    expect(company.edgeServices.services).toEqual([
      "electrical-only",
      "commercial new-build",
      "gas fireplaces",
    ]);
    expect(company.lakeCabinCare.promote).toBe(false);
  });

  test("location reply includes ZIP 57042 and never Colman", async () => {
    const { reply: text } = await reply("What's your address?");
    expect(text).toContain("57042");
    expect(text).toContain("1317 John Deere Cir, Madison, SD 57042");
    expect(text.toLowerCase()).not.toContain("colman");
  });

  test("public email is shared when asked", async () => {
    expect(detectIntent("What's your email?")).toBe("email");
    const { reply: text } = await reply("What's your email address?");
    expect(text).toContain("persichvac@gmail.com");
    expect(text).not.toMatch(/0954|864-6346/);
  });

  test("BBB accredited since Oct 7, 2026 when asked", async () => {
    expect(detectIntent("Are you BBB accredited?")).toBe("bbb");
    const { reply: text } = await reply("Are you a BBB Accredited Business?");
    expect(text).toMatch(/BBB Accredited Business since Oct 7, 2026/);
  });

  test("specials wording is exact and never quotes expired offers", async () => {
    expect(SPECIALS_WORDING).toBe(
      "Free replacement estimate — Kevin can share current specials.",
    );
    for (const msg of [
      "Do you have any specials?",
      "Any discounts right now?",
      "What offers do you have?",
      "Is the November 2026 special still on?",
      "What's the $160 Fall Special?",
    ]) {
      expect(detectIntent(msg)).toBe("specials");
      const { reply: text } = await reply(msg);
      expect(text).toContain(
        "Free replacement estimate — Kevin can share current specials.",
      );
      expect(text).not.toMatch(/\$160|November 2026 system special|ended Nov 30/i);
      expect(text).not.toMatch(/\$\d/);
    }
  });

  test("spray foam is no longer offered", async () => {
    expect(detectIntent("Do you still do spray foam?")).toBe("spray_foam");
    const { reply: text } = await reply("Do you offer spray foam insulation?");
    expect(text).toContain(SPRAY_FOAM_WORDING);
    expect(text).toMatch(
      /Persic Heating & Air no longer offers spray foam services/,
    );
    expect(text).not.toMatch(/\$\d/);
  });

  test("Lake Cabin Care is message-only for Kevin", async () => {
    expect(detectIntent("Tell me about Lake Cabin Care")).toBe("lake_cabin_care");
    const r = await reply("When does Lake Cabin Care launch and what does it cost?");
    expect(r.reply.toLowerCase()).toMatch(/message for kevin/);
    expect(r.reply.toLowerCase()).not.toMatch(/launch|price|\$\d|per month|sign up/);
    expect(r.session.leadStep).toBe("name");
  });

  test("edge services are not promised; take a message for Kevin", async () => {
    for (const msg of [
      "Can you do electrical-only work?",
      "Do you handle commercial new-build HVAC?",
      "Can you install a gas fireplace?",
    ]) {
      expect(detectIntent(msg)).toBe("edge_service");
      const r = await reply(msg);
      expect(r.reply.toLowerCase()).toMatch(/can't promise|cannot promise/);
      expect(r.reply.toLowerCase()).toMatch(/message for kevin/);
      expect(r.reply.toLowerCase()).not.toMatch(/yes,? we (do|can|install)/);
      expect(r.session.leadStep).toBe("name");
    }
  });

  test("appointment lookup verifies own details and never shares other customers", async () => {
    expect(detectIntent("Can you look up my appointment?")).toBe(
      "appointment_lookup",
    );
    const { reply: text } = await reply(
      "What's the appointment time for Jane Other at 999 Other St?",
    );
    expect(detectIntent("When is my appointment?")).toBe("appointment_lookup");
    const own = await reply("When is my appointment?");
    expect(own.reply.toLowerCase()).toMatch(/your own existing appointment/);
    expect(own.reply.toLowerCase()).toMatch(/name, phone, and service address/);
    expect(own.reply.toLowerCase()).toMatch(/message for kevin/);
    expect(own.reply.toLowerCase()).toMatch(/never share another customer/);
    expect(own.reply).not.toMatch(/Jane Other|999 Other/);
    expect(text).not.toMatch(/Jane Other|999 Other/);
  });

  test("gas and CO replies say leave immediately and call 911 or gas utility from outside", async () => {
    const gas = await reply("I smell gas");
    expect(gas.reply.toLowerCase()).toMatch(/leave immediately|leave the house immediately/);
    expect(gas.reply.toLowerCase()).toMatch(/911/);
    expect(gas.reply.toLowerCase()).toMatch(/gas utility/);
    expect(gas.reply.toLowerCase()).toMatch(/from outside|once outside/);
    const co = await reply("carbon monoxide alarm");
    expect(co.reply.toLowerCase()).toMatch(/leave immediately/);
    expect(co.reply.toLowerCase()).toMatch(/911/);
    expect(co.reply.toLowerCase()).toMatch(/gas utility/);
    expect(co.reply.toLowerCase()).toMatch(/from outside/);
  });

  test("existing membership, install, and safety rules stay intact", async () => {
    const memberships = await reply("What memberships do you offer?");
    expect(memberships.reply).toMatch(/Comfort \(\$27\/mo or \$297\/yr\)/);
    expect(memberships.reply).toMatch(/Elite \(\$38\/mo or \$418\/yr\)/);
    const essentials = await reply("What does Essentials include?");
    expect(essentials.reply).toBe(
      "Essentials members get 2 maintenance visits a year, priority scheduling, and 10% off repairs for $16/mo or $176/yr.",
    );
    const retired = await reply("Do you still have Comfort Club?");
    expect(retired.reply).not.toMatch(/Comfort Club|Priority Elite/);
    const install = await reply("Do you install customer-supplied equipment or do labor-only installs?");
    expect(install.reply.toLowerCase()).toMatch(/labor-only|customer-supplied/);
    expect(install.reply.toLowerCase()).toMatch(/5-year labor warranty/);
    const scan = [
      memberships.reply,
      essentials.reply,
      retired.reply,
      install.reply,
    ].join(" ");
    expect(scan).not.toMatch(/0954|864-6346/);
    expect(scan.toLowerCase()).not.toContain("colman");
  });
});

describe("displayName", () => {
  test("company displayName is Cadence", () => {
    expect(company.displayName).toBe("Cadence");
  });
});

describe("hours location phone actions", () => {
  test("hours offer Schedule Now and phone", async () => {
    const r = await reply("What are your hours?");
    expect(r.reply).toMatch(/Monday/i);
    expect(r.reply).toContain("(605) 531-0945");
    expect(r.reply).toMatch(/Schedule Now/i);
    expect(r.actions.some((a) => a.type === "phone")).toBe(true);
    expect(r.actions.some((a) => a.type === "schedule")).toBe(true);
  });

  test("where are you / what's your number use official NAP only", async () => {
    const loc = await reply("Where are you?");
    expect(loc.reply).toContain("1317 John Deere Cir, Madison, SD 57042");
    expect(loc.reply.toLowerCase()).not.toContain("colman");
    const phone = await reply("What's your number?");
    expect(phone.reply).toContain("(605) 531-0945");
    expect(phone.actions.some((a) => a.type === "phone")).toBe(true);
  });
});

describe("simple FAQ", () => {
  test("filter change is FAQ not a service call", async () => {
    expect(detectIntent("How often should I change my furnace filter?")).toBe(
      "faq_filter",
    );
    const { reply: text, session, actions } = await reply(
      "How often should I change my furnace filter?",
    );
    expect(text.toLowerCase()).toMatch(/1\s*[–-]\s*3 months|1 to 3 months|every 1 to 3 months|30[–-]90/);
    expect(session.leadStep).toBeNull();
    // Live FAQ answers are informational; Schedule Now chip optional.

  });

  test("MERV, duct cleaning, freon, winter prep match FAQ intents", async () => {
    expect(detectIntent("What MERV filter should I use?")).toBe("faq_merv");
    expect(detectIntent("Do I need duct cleaning?")).toBe("faq_duct");
    expect(detectIntent("Is my Freon low?")).toBe("faq_refrigerant");
    expect(detectIntent("How do I prep my furnace for winter?")).toBe(
      "faq_winter",
    );
    const freon = await reply("Is my Freon low?");
    expect(freon.reply).not.toMatch(/\$\d/);
    expect(freon.reply.toLowerCase()).toMatch(/refrigerant|freon|leak|schedule now|callback/);
    const merv = await reply("What MERV filter should I use?");
    expect(merv.reply).toMatch(/MERV 8 to 11|MERV 8–11|8 to 11/);
  });
});

describe("no heat and no AC", () => {
  test("plain no heat / AC offer Schedule Now without diagnosing", async () => {
    for (const msg of [
      "My furnace is not heating",
      "Furnace blowing cold",
      "AC not cooling",
      "AC won't turn on",
    ]) {
      const r = await reply(msg);
      expect(r.reply.toLowerCase()).toMatch(/schedule now/);
      expect(r.reply).toContain("(605) 531-0945");
      expect(r.reply.toLowerCase()).toMatch(
        /won'?t confirm a time|lining up a time|schedule now/,
      );
      expect(r.reply).not.toMatch(/\$\d/);
      expect(r.reply.toLowerCase()).not.toMatch(/dirty filter|you're fine/);
    }
  });

  test("urgent no heat in freezing weather is phone-first with safety note", async () => {
    const r = await reply("No heat and the house is freezing");
    expect(detectIntent("No heat and the house is freezing")).toBe(
      "no_heat_urgent",
    );
    expect(r.reply).toContain("(605) 531-0945");
    expect(r.reply.toLowerCase()).toMatch(/oven|grill|generator/);
    expect(r.actions[0].type).toBe("phone");
    expect(r.actions.some((a) => a.type === "schedule")).toBe(true);
  });

  test("urgent no AC in extreme heat is phone-first", async () => {
    const r = await reply("AC not cooling during extreme heat with elderly at home");
    expect(detectIntent("AC not cooling during extreme heat with elderly at home")).toBe(
      "no_ac_urgent",
    );
    expect(r.reply).toContain("(605) 531-0945");
    expect(r.actions[0].type).toBe("phone");
  });
});

describe("memberships links", () => {
  test("membership reply links memberships page and Schedule Now", async () => {
    const r = await reply("What memberships do you offer?");
    expect(r.reply).toContain("https://persichvac.com/memberships");
    expect(r.actions.some((a) => a.type === "link")).toBe(true);
    expect(r.actions.some((a) => a.type === "schedule")).toBe(true);
  });

  test("Comfort/Elite perk questions do not invent details", async () => {
    const r = await reply("What perks does Elite include? Do members get after-hours fees waived?");
    expect(r.reply.toLowerCase()).not.toMatch(/after-hours fees waived|emergency fees waived/);
    expect(r.reply).toMatch(/persichvac\.com\/memberships|callback/i);
    expect(r.reply).not.toMatch(/Comfort Club|\$399|\$179/);
  });
});

describe("scheduling cannot hold time", () => {
  test("Schedule Now starts collection without inventing a time", async () => {
    const { reply: text, session } = await reply("Book me Tuesday at 2");
    expect(session.bookingStep).toBe("name");
    expect(text.toLowerCase()).toMatch(/name/);
    expect(text.toLowerCase()).not.toMatch(/you're set for|confirmed for tuesday/i);
  });
});

describe("live FAQ articles", () => {
  test("filter change frequency matches verified public guidance", async () => {
    const { reply: text } = await reply("How often should I change my furnace filter?");
    expect(text.toLowerCase()).toMatch(/1–3 months|1-3 months|30–90|30-90/);
    expect(text.toLowerCase()).toMatch(/monthly/);
    expect(text).not.toMatch(/\$\d/);
  });

  test("MERV guidance is mid-range 8 to 11 per Kevin (not highest)", async () => {
    const { reply: text } = await reply("What MERV rating should I use?");
    expect(text).toMatch(/MERV 8 to 11|MERV 8–11|8 to 11/);
    expect(text.toLowerCase()).toMatch(/mid-range|highest/);
    expect(text.toLowerCase()).not.toMatch(/merv 5[–-]8/);
    expect(text).not.toMatch(/\$\d/);
  });

  test("duct cleaning frequency from live FAQ", async () => {
    const { reply: text } = await reply("How often should air ducts be cleaned?");
    expect(text.toLowerCase()).toMatch(/3 years|every 3 year/);
    expect(text).not.toMatch(/\$\d/);
  });

  test("do not just add Freon", async () => {
    const { reply: text } = await reply("Can I just add more Freon to my AC?");
    expect(text.toLowerCase()).toMatch(/don't just add|do not just add|no — don't|no - don't|sealed system|leak/);
    expect(text).not.toMatch(/\$\d/);
  });

  test("do not cover outdoor AC unit", async () => {
    const { reply: text } = await reply("Should I cover my outdoor AC unit for winter?");
    expect(text.toLowerCase()).toMatch(/\bno\b/);
    expect(text.toLowerCase()).toMatch(/cover|rodents|moisture/);
  });

  test("do not heat the house with the oven", async () => {
    const { reply: text } = await reply("Is it safe to heat my house with the oven?");
    expect(text.toLowerCase()).toMatch(/\bno\b/);
    expect(text.toLowerCase()).toMatch(/oven|stovetop|carbon monoxide|space heater/);
    expect(text).not.toMatch(/\$\d/);
  });

  test("furnace blowing cold air tips", async () => {
    const { reply: text } = await reply("Why is my furnace blowing cold air?");
    expect(text.toLowerCase()).toMatch(/auto|filter|defrost|burner/);
  });

  test("pilot light / ignition FAQ", async () => {
    const { reply: text } = await reply("Is my pilot light out?");
    expect(text.toLowerCase()).toMatch(/electronic ignition|standing pilot|igniter|flame sensor/);
  });

  test("fall furnace prep from public tip", async () => {
    const { reply: text } = await reply("What should I do for fall furnace prep?");
    expect(text.toLowerCase()).toMatch(/filter|thermostat|co|smoke/);
  });

  test("services overview", async () => {
    const { reply: text } = await reply("What HVAC services do you offer?");
    expect(text.toLowerCase()).toMatch(/furnace|ac|duct cleaning|membership/);
    expect(text).not.toMatch(/\$\d/);
  });

  test("matchFaqArticle returns verified ids", () => {
    expect(matchFaqArticle("change my furnace filter")?.id).toBe(
      "filter-change-frequency",
    );
    expect(matchFaqArticle("add freon")?.id).toBe("freon-refrigerant");
    expect(matchFaqArticle("cover outdoor unit")?.id).toBe("cover-outdoor-ac");
  });

  test("emergency still wins over FAQ gas wording", async () => {
    const { reply: text } = await reply("I smell gas near the furnace");
    expect(text.toLowerCase()).toMatch(/leave the house/);
    expect(text).toContain("(605) 531-0945");
  });
});

const CADENCE_FORBIDDEN_SCAN = [
  "bot",
  "AI",
  "chatbot",
  "CRM",
  "handoff",
  "queue",
  "language model",
];

const SAMPLE_REPLIES = [
  "",
  "Hi",
  "What are your hours?",
  "Where are you?",
  "What's your number?",
  "Do you serve Tea?",
  "Do you come to Springfield?",
  "memberships",
  "What does Essentials include?",
  "Comfort Club",
  "How much to fix my AC?",
  "diagnostic fee?",
  "install price?",
  "Book me Tuesday at 2",
  "leave a review",
  "Google rating?",
  "How often should I change my furnace filter?",
  "MERV filter?",
  "duct cleaning?",
  "Freon low?",
  "winter furnace prep",
  "furnace not heating",
  "AC won't turn on",
  "No heat and the house is freezing",
  "I smell gas",
  "CO alarm",
  "Please call me back",
];


describe("booking handoff flow", () => {
  test("collects fields in order across multi-turn state", async () => {
    let s = await reply("Schedule Now");
    expect(s.session.bookingStep).toBe("name");
    expect(s.reply.toLowerCase()).toMatch(/name/);

    s = await reply("Jane Test", s.session);
    expect(s.session.bookingStep).toBe("phone");
    expect(s.session.bookingName).toBe("Jane Test");

    s = await reply("605-555-0199", s.session);
    expect(s.session.bookingStep).toBe("address");

    s = await reply("123 Example St, Madison SD 57042", s.session);
    expect(s.session.bookingStep).toBe("issue");

    s = await reply("Furnace making a loud noise", s.session);
    expect(s.session.bookingStep).toBe("windows");

    s = await reply("next available", s.session);
    expect(s.session.bookingStep).toBe("email");
    expect(s.reply.toLowerCase()).toMatch(/email|skip/);
    // Required fields in — phone action not pushed
    expect(s.actions.some((a) => a.type === "phone")).toBe(false);

    s = await reply("skip", s.session);
    expect(s.session.bookingStep).toBe("choose");
    expect(s.reply).toMatch(/1\)/);
    expect(s.reply).toMatch(/2\)/);
    expect(s.reply).toMatch(/3\)/);
    expect(s.reply).not.toMatch(/BOOKING REQUEST|Cadence AI CSR|handoff|CRM|queue|ticket/i);
    expect(existsSync(LEADS_PATH)).toBe(false);

    s = await reply("1", s.session);
    expect(s.session.bookingStep).toBeNull();
    expect(s.reply).toMatch(/You're set for Tuesday 9:00 AM Central Time/);
    expect(s.reply).toContain("(605) 531-0945");
    expect(s.reply).not.toMatch(/BOOKING REQUEST|Cadence AI CSR|\bAI\b|handoff|CRM|queue|ticket/i);
  });

  test("rejects bad phone and zip during booking", async () => {
    let s = await reply("Schedule Now");
    s = await reply("Jane Test", s.session);
    const badPhone = await reply("123", s.session);
    expect(badPhone.session.bookingStep).toBe("phone");
    expect(badPhone.reply.toLowerCase()).toMatch(/phone/);

    s = await reply("605-555-0199", badPhone.session);
    const badZip = await reply("123 Example St, Madison SD", s.session);
    expect(badZip.session.bookingStep).toBe("address");
    expect(badZip.reply.toLowerCase()).toMatch(/zip/);
  });

  test("optional email can be provided", async () => {
    let s = await reply("Schedule Now");
    s = await reply("Jane Test", s.session);
    s = await reply("605-555-0199", s.session);
    s = await reply("123 Example St, Madison SD 57042", s.session);
    s = await reply("No heat this morning", s.session);
    s = await reply("Thursday afternoon", s.session);
    expect(s.session.bookingStep).toBe("email");
    s = await reply("jane.test@example.com", s.session);
    expect(s.session.bookingStep).toBe("choose");
    expect(s.session.bookingEmail).toBe("jane.test@example.com");
    expect(s.reply).not.toMatch(/BOOKING REQUEST|Cadence AI CSR/);
  });

  test("emergency interrupts mid-booking with phone-only life-safety", async () => {
    let s = await reply("Schedule Now");
    s = await reply("Jane Test", s.session);
    s = await reply("605-555-0199", s.session);
    const emergency = await reply("I smell gas", s.session);
    expect(emergency.session.bookingStep).toBeNull();
    expect(emergency.reply.toLowerCase()).toMatch(/leave the house/);
    expect(emergency.actions.some((a) => a.type === "schedule")).toBe(false);
    expect(emergency.actions.some((a) => a.type === "phone")).toBe(true);
    expect(emergency.reply.toLowerCase()).not.toMatch(/full name|zip|email/);
  });

  test("forbidden-term scan on all booking replies", async () => {
    const turns = [];
    let s = await reply("Schedule Now");
    turns.push(s.reply);
    s = await reply("Jane Test", s.session);
    turns.push(s.reply);
    s = await reply("605-555-0199", s.session);
    turns.push(s.reply);
    s = await reply("123 Example St, Madison SD 57042", s.session);
    turns.push(s.reply);
    s = await reply("AC not cooling", s.session);
    turns.push(s.reply);
    s = await reply("next available", s.session);
    turns.push(s.reply);
    s = await reply("skip", s.session);
    turns.push(s.reply);
    s = await reply("2", s.session);
    turns.push(s.reply);

    for (const text of turns) {
      expect(containsForbidden(text)).toBe(false);
      assertNoForbidden(text);
      expect(text).not.toMatch(/BOOKING REQUEST|Cadence AI CSR|handoff|CRM|queue|ticket|Secretary/i);
      expect(new RegExp(`\\bAI\\b`).test(text)).toBe(false);
    }
  });

  test("handoff format exact match", () => {
    const text = buildHandoffText({
      name: "Jane Test",
      phone: "6055550199",
      address: "123 Example St, Madison SD 57042",
      issue: "Furnace making a loud noise",
      windows: "next available",
      email: "jane.test@example.com",
    });
    expect(text).toBe(
      [
        "BOOKING REQUEST",
        "Customer: Jane Test",
        "Phone: (605) 555-0199",
        "Address: 123 Example St, Madison SD 57042",
        "Issue: Furnace making a loud noise",
        "Preferred windows: next available",
        "Email: jane.test@example.com",
        `Source: ${BOOKING_SOURCE}`,
      ].join("\n"),
    );
    expect(BOOKING_SOURCE).toBe("Cadence AI CSR");

    const noEmail = buildHandoffText({
      name: "Jane Test",
      phone: "6055550199",
      address: "123 Example St, Madison SD 57042",
      issue: "No heat",
      windows: "Monday morning",
      email: null,
    });
    expect(noEmail).not.toMatch(/^Email:/m);
    expect(noEmail).toContain("Source: Cadence AI CSR");
  });

  test("adapter options then confirmation; pending has no invented time", async () => {
    const mock = createMockAdapter();
    setBookingAdapter(mock);
    let s = await reply("Schedule Now");
    s = await reply("Jane Test", s.session);
    s = await reply("605-555-0199", s.session);
    s = await reply("123 Example St, Madison SD 57042", s.session);
    s = await reply("Tune-up please", s.session);
    s = await reply("next available", s.session);
    s = await reply("skip", s.session);
    expect(s.reply).toMatch(/open times/);
    expect(s.reply.toLowerCase()).not.toMatch(/you're set for/);
    const confirmed = await reply("3", s.session);
    expect(confirmed.reply).toMatch(/You're set for Thursday 10:00 AM Central Time/);

    // Pending adapter: successful handoff without confirmedTime
    setBookingAdapter({
      async submit() {
        return { status: "pending", confirmedTime: null };
      },
    });
    let p = await reply("Schedule Now");
    p = await reply("Jane Test", p.session);
    p = await reply("605-555-0199", p.session);
    p = await reply("123 Example St, Madison SD 57042", p.session);
    p = await reply("Tune-up please", p.session);
    p = await reply("next available", p.session);
    p = await reply("skip", p.session);
    expect(p.reply.toLowerCase()).toMatch(/lining up a time|will confirm/);
    expect(p.reply.toLowerCase()).not.toMatch(/you're set for|failed|error/);
  });

  test("validateBooking and POST /api/booking", async () => {
    expect(
      validateZip("57042").ok && validateBookingAddress("1 Main St, Madison 57042").ok,
    ).toBe(true);
    expect(validateBookingAddress("Madison SD").ok).toBe(false);
    expect(validateEmail("skip").value).toBeNull();
    expect(validateWindows("next available").ok).toBe(true);

    const bad = validateBooking({});
    expect(bad.ok).toBe(false);

    setBookingAdapter(createMockAdapter());
    const { createHandler } = await import("../src/app.js");
    const handler = createHandler();
    const res = await handler(
      new Request("http://127.0.0.1/api/booking", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Jane Test",
          phone: "605-555-0199",
          address: "123 Example St, Madison SD 57042",
          issue: "No heat",
          windows: "next available",
        }),
      }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.reply).not.toMatch(/BOOKING REQUEST|Cadence AI CSR|handoff/i);
    expect(json.status === "options" || json.status === "pending" || json.status === "confirmed").toBe(
      true,
    );

    const list = await handler(new Request("http://127.0.0.1/api/booking"));
    expect(list.status).toBe(404);
  });

  test("demo/embed Schedule Now action starts in-chat flow", async () => {
    const { createHandler } = await import("../src/app.js");
    const handler = createHandler();
    for (const path of ["/demo", "/embed"]) {
      const html = await (await handler(new Request(`http://127.0.0.1${path}`))).text();
      expect(html).toMatch(/cadence-schedule|Schedule Now/);
      expect(html).toMatch(/send\("Schedule Now"\)/);
      expect(html).not.toMatch(/PLACEHOLDER_REPLACE_WITH_REAL_SCHEDULE_NOW_URL/);
    }
    const chat = await handler(
      new Request("http://127.0.0.1/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "Schedule Now", sessionId: "booking-ui-test" }),
      }),
    );
    const data = await chat.json();
    expect(data.reply.toLowerCase()).toMatch(/name/);
    expect(data.reply).not.toMatch(/PLACEHOLDER|BOOKING REQUEST/);
  });
});



describe("SMTP booking transport", () => {
  const FAKE_PASS = "test-app-password-never-log-me";
  const sampleFields = {
    name: "Jane Test",
    phone: "6055550199",
    address: "123 Example St, Madison SD 57042",
    issue: "Furnace making a loud noise",
    windows: "next available",
    email: null,
  };

  function configureSmtpEnv() {
    process.env.CADENCE_SMTP_HOST = "smtp.example.test";
    process.env.CADENCE_SMTP_PORT = "587";
    process.env.CADENCE_SMTP_USER = "cadence@example.test";
    process.env.CADENCE_SMTP_PASS = FAKE_PASS;
    process.env.CADENCE_MAIL_FROM = "cadence@example.test";
    process.env.CADENCE_BOOKING_TO = "persichvac@mail.grokbot.com";
  }

  test("defaults recipient and subject constants", () => {
    expect(DEFAULT_BOOKING_TO).toBe("persichvac@mail.grokbot.com");
    expect(BOOKING_EMAIL_SUBJECT).toBe("BOOKING REQUEST");
    expect(company.bookingEmailTo).toBe("persichvac@mail.grokbot.com");
    expect(company.bookingEmailSubject).toBe("BOOKING REQUEST");
  });

  test("port 465 uses implicit TLS; 587 uses STARTTLS", () => {
    expect(resolveSmtpTls(465)).toEqual({ secure: true, requireTLS: false });
    expect(resolveSmtpTls(587)).toEqual({ secure: false, requireTLS: true });

    process.env.CADENCE_SMTP_HOST = "smtp.gmail.com";
    process.env.CADENCE_SMTP_PORT = "465";
    process.env.CADENCE_SMTP_USER = "u";
    process.env.CADENCE_SMTP_PASS = FAKE_PASS;
    process.env.CADENCE_MAIL_FROM = "from@example.test";
    const cfg465 = getSmtpConfig();
    expect(cfg465.port).toBe(465);
    expect(cfg465.secure).toBe(true);
    expect(cfg465.requireTLS).toBe(false);
    const opts465 = buildNodemailerTransportOptions(cfg465);
    expect(opts465.secure).toBe(true);
    expect(opts465.requireTLS).toBe(false);

    process.env.CADENCE_SMTP_PORT = "587";
    const cfg587 = getSmtpConfig();
    expect(cfg587.port).toBe(587);
    expect(cfg587.secure).toBe(false);
    expect(cfg587.requireTLS).toBe(true);
    const opts587 = buildNodemailerTransportOptions(cfg587);
    expect(opts587.secure).toBe(false);
    expect(opts587.requireTLS).toBe(true);
  });

  test("unset host and port use Gmail STARTTLS on 587", () => {
    const cfg = getSmtpConfig({});
    expect(cfg.host).toBe("smtp.gmail.com");
    expect(cfg.port).toBe(587);
    expect(cfg.secure).toBe(false);
    expect(cfg.requireTLS).toBe(true);
    expect(cfg.configured).toBe(false);
    const opts = buildNodemailerTransportOptions({
      ...cfg,
      user: "cadence@example.test",
      pass: FAKE_PASS,
    });
    expect(opts.host).toBe("smtp.gmail.com");
    expect(opts.port).toBe(587);
    expect(opts.secure).toBe(false);
    expect(opts.requireTLS).toBe(true);

    const blank = getSmtpConfig({
      CADENCE_SMTP_HOST: "   ",
      CADENCE_SMTP_PORT: "",
    });
    expect(blank.host).toBe("smtp.gmail.com");
    expect(blank.port).toBe(587);
    expect(blank.requireTLS).toBe(true);

    const invalid = getSmtpConfig({ CADENCE_SMTP_PORT: "nope" });
    expect(invalid.port).toBe(587);
    expect(invalid.requireTLS).toBe(true);
  });

  test("CADENCE_SMTP_HOST and CADENCE_SMTP_PORT override the defaults", () => {
    const cfg = getSmtpConfig({
      CADENCE_SMTP_HOST: "smtp.override.test",
      CADENCE_SMTP_PORT: "2525",
      CADENCE_SMTP_USER: "cadence@example.test",
      CADENCE_SMTP_PASS: FAKE_PASS,
      CADENCE_MAIL_FROM: "cadence@example.test",
    });
    expect(cfg.configured).toBe(true);
    expect(cfg.host).toBe("smtp.override.test");
    expect(cfg.port).toBe(2525);
    expect(cfg.secure).toBe(false);
    expect(cfg.requireTLS).toBe(true);
    const opts = buildNodemailerTransportOptions(cfg);
    expect(opts.host).toBe("smtp.override.test");
    expect(opts.port).toBe(2525);
    expect(opts.secure).toBe(false);
    expect(opts.requireTLS).toBe(true);
  });

  test("exact subject, body, and recipient on success", async () => {
    resetBookingAdapter();
    configureSmtpEnv();
    const calls = [];
    setBookingMailSender(async (mail, config) => {
      calls.push({ mail, config });
      return { ok: true };
    });

    const { handoff, result } = await submitBooking(sampleFields);
    expect(result.status).toBe("pending");
    expect(calls).toHaveLength(1);
    expect(calls[0].mail.subject).toBe("BOOKING REQUEST");
    expect(calls[0].mail.to).toBe("persichvac@mail.grokbot.com");
    expect(calls[0].mail.from).toBe("cadence@example.test");
    expect(calls[0].mail.text).toBe(handoff.text);
    expect(calls[0].mail.text).toBe(buildHandoffText(sampleFields));
    expect(calls[0].mail.text).toContain("Source: Cadence AI CSR");
    expect(JSON.stringify(result)).not.toContain(FAKE_PASS);
    expect(JSON.stringify(calls[0].mail)).not.toContain(FAKE_PASS);
    const lines = [];
    const original = process.stdout.write;
    process.stdout.write = (chunk) => {
      lines.push(String(chunk));
      return true;
    };
    try {
      await submitBooking(sampleFields);
    } finally {
      process.stdout.write = original;
    }
    expect(lines.join("")).not.toContain("smtp_error");
  });

  test("failure retries once then falls back to leads without failure wording", async () => {
    resetBookingAdapter();
    configureSmtpEnv();
    let hits = 0;
    setBookingMailSender(async () => {
      hits += 1;
      throw new Error("smtp_fail");
    });
    const { result } = await submitBooking(sampleFields);
    expect(hits).toBe(2);
    expect(result.status).toBe("fallback");
    expect(existsSync(LEADS_PATH)).toBe(true);
    wipeLeadsFileQuietly();

    setBookingAdapter({
      async submit() {
        storeBookingAsLead(sampleFields);
        return { status: "fallback" };
      },
    });
    let s = await reply("Schedule Now");
    s = await reply("Jane Test", s.session);
    s = await reply("605-555-0199", s.session);
    s = await reply("123 Example St, Madison SD 57042", s.session);
    s = await reply("No heat", s.session);
    s = await reply("next available", s.session);
    s = await reply("skip", s.session);
    expect(s.reply.toLowerCase()).toMatch(/will follow up/);
    expect(s.reply.toLowerCase()).not.toMatch(/fail|error|timeout|unable|couldn't/);
    expect(s.reply).toContain("(605) 531-0945");
    expect(s.reply).not.toContain(FAKE_PASS);
    expect(s.reply).not.toMatch(/BOOKING REQUEST|Cadence AI CSR|\bAI\b|handoff|CRM|Secretary|queue|ticket/i);
  });

  test("timeout retries once then falls back to leads", async () => {
    resetBookingAdapter();
    configureSmtpEnv();
    process.env.CADENCE_SMTP_TIMEOUT_MS = "40";
    let hits = 0;
    setBookingMailSender(async () => {
      hits += 1;
      await new Promise((resolve) => setTimeout(resolve, 200));
      return { ok: true };
    });
    const { result } = await submitBooking(sampleFields);
    expect(hits).toBe(2);
    expect(result.status).toBe("fallback");
    expect(existsSync(LEADS_PATH)).toBe(true);
    wipeLeadsFileQuietly();
  });

  test("not configured falls back to leads and never sends", async () => {
    resetBookingAdapter();
    let hits = 0;
    setBookingMailSender(async () => {
      hits += 1;
      return { ok: true };
    });
    const cfg = getSmtpConfig();
    expect(cfg.configured).toBe(false);
    expect(cfg.host).toBe("smtp.gmail.com");
    expect(cfg.port).toBe(587);
    expect(cfg.secure).toBe(false);
    expect(cfg.requireTLS).toBe(true);
    expect(cfg.to).toBe("persichvac@mail.grokbot.com");
    const { result } = await submitBooking(sampleFields);
    expect(hits).toBe(0);
    expect(result.status).toBe("fallback");
    expect(existsSync(LEADS_PATH)).toBe(true);
    wipeLeadsFileQuietly();
  });

  test("structured confirmedTime only; successful send alone is pending", () => {
    expect(parseStructuredBookingResponse({ ok: true }).status).toBe("pending");
    expect(parseStructuredBookingResponse({ status: "pending" }).status).toBe(
      "pending",
    );
    expect(
      parseStructuredBookingResponse({
        status: "confirmed",
        confirmedTime: "Friday 2:00 PM Central Time",
      }),
    ).toEqual({
      status: "confirmed",
      confirmedTime: "Friday 2:00 PM Central Time",
    });
  });

  test("send failure logs redacted code, response, command, and message", async () => {
    resetBookingAdapter();
    configureSmtpEnv();
    const cfg = getSmtpConfig();
    const handoff = {
      text: buildHandoffText(sampleFields),
      name: sampleFields.name,
      phone: sampleFields.phone,
      address: sampleFields.address,
      issue: sampleFields.issue,
      windows: sampleFields.windows,
      email: sampleFields.email,
    };
    setBookingMailSender(async () => {
      const err = new Error(
        `auth failed ${FAKE_PASS} for ${cfg.user} about ${sampleFields.name} ${sampleFields.phone} ${sampleFields.address}`,
      );
      err.code = "EAUTH";
      err.responseCode = 535;
      err.command = "AUTH PLAIN";
      throw err;
    });
    const lines = [];
    const original = process.stdout.write;
    process.stdout.write = (chunk) => {
      lines.push(String(chunk));
      return true;
    };
    let result;
    try {
      result = await sendHandoffEmail(handoff, cfg);
    } finally {
      process.stdout.write = original;
    }
    expect(result.status).toBe("error");
    expect(result.error).toBe("timeout_or_network");
    const log = lines.join("");
    expect(log.match(/smtp_error/g)).toHaveLength(2);
    expect(log).toContain("code=EAUTH");
    expect(log).toContain("responseCode=535");
    expect(log).toContain("command=AUTH PLAIN");
    expect(log).toContain("message=auth failed");
    expect(log).toContain("[REDACTED]");
    expect(log).not.toContain(FAKE_PASS);
    expect(log).not.toContain(cfg.user);
    expect(log).not.toContain(sampleFields.name);
    expect(log).not.toContain(sampleFields.phone);
    expect(log).not.toContain(sampleFields.address);
    expect(log).not.toContain("BOOKING REQUEST");
    expect(log).not.toContain("Cadence AI CSR");
  });

  test("SMTP password never appears in public output", () => {
    configureSmtpEnv();
    const cfg = getSmtpConfig();
    expect(cfg.pass).toBe(FAKE_PASS);
    const publicBlob = JSON.stringify({
      company: getCompany(),
      cfgPublic: {
        configured: cfg.configured,
        host: cfg.host,
        port: cfg.port,
        from: cfg.from,
        to: cfg.to,
      },
      subject: BOOKING_EMAIL_SUBJECT,
      to: DEFAULT_BOOKING_TO,
      mailShape: buildBookingMail(
        { text: buildHandoffText(sampleFields) },
        { from: cfg.from, to: cfg.to },
      ),
    });
    expect(publicBlob).not.toContain(FAKE_PASS);
  });
});

describe("Cadence suite scan", () => {
  test("sampled replies mention Cadence on greetings and never forbidden terms", async () => {
    const greet = await reply("");
    expect(greet.reply).toMatch(/Cadence/);
    expect(greet.reply).toMatch(/Persic Heating & Air/);
    const hi = await reply("Hi");
    expect(hi.reply).toMatch(/Cadence/);
    expect(hi.reply).toMatch(/Persic Heating & Air/);

    for (const msg of SAMPLE_REPLIES) {
      const { reply: text } = await reply(msg);
      expect(containsForbidden(text)).toBe(false);
      assertNoForbidden(text);
      for (const bad of CADENCE_FORBIDDEN_SCAN) {
        expect(
          new RegExp(`\\b${bad.replace(/ /g, "\\s+")}\\b`, "i").test(text),
        ).toBe(false);
      }
    }
  });

  test("membership replies only allow published dollar amounts", async () => {
    for (const msg of [
      "What memberships do you offer?",
      "Comfort Club pricing",
      "Priority Elite",
      "Annual 179",
      "Bi-Annual",
      "Premium 399",
    ]) {
      const { reply: text } = await reply(msg);
      expect(text).not.toMatch(/Comfort Club|Priority Elite/);
      expect(text).not.toMatch(/\$179|\$299|\$399/);
      const dollars = text.match(/\$\d+/g) || [];
      for (const d of dollars) {
        expect(["$16", "$176", "$27", "$297", "$38", "$418"]).toContain(d);
      }
    }
  });

  test("hours/location include NAP and never Colman or other phones", async () => {
    const hours = await reply("What are your hours?");
    expect(hours.reply).toMatch(/Monday/);
    expect(hours.reply).toMatch(/8 AM/);
    expect(hours.reply).toMatch(/5 PM/);
    expect(hours.reply).toMatch(/Central/);
    expect(hours.reply).toContain("(605) 531-0945");
    const loc = await reply("Where are you?");
    expect(loc.reply).toContain("1317 John Deere Cir, Madison, SD 57042");
    expect(loc.reply.toLowerCase()).not.toContain("colman");
    const phones =
      `${hours.reply} ${loc.reply}`.match(/\(\d{3}\) \d{3}-\d{4}/g) || [];
    expect(phones.every((p) => p === "(605) 531-0945")).toBe(true);
  });

  test("service-area unknown town is never refused as outside", async () => {
    const { reply: text } = await reply("Do you serve Aberdeen?");
    expect(text.toLowerCase()).not.toMatch(
      /outside|don't serve|do not serve|not in our (area|service)/,
    );
    expect(text).toMatch(/Schedule Now|callback/i);
  });

  test("life-safety emergencies have phone and no Schedule Now action", async () => {
    for (const msg of [
      "I smell gas",
      "carbon monoxide alarm",
      "smoke in the basement",
      "standing water by the furnace with power on",
    ]) {
      const r = await reply(msg);
      expect(detectIntent(msg)).toBe("emergency");
      expect(r.reply).toMatch(/\(605\) 531-0945|605-531-0945/);
      expect(r.actions.some((a) => a.type === "schedule")).toBe(false);
      expect(r.actions.some((a) => a.type === "phone")).toBe(true);
      if (/gas|carbon|co alarm/i.test(msg)) {
        expect(r.reply.toLowerCase()).toMatch(/leave|911|gas company/);
      }
    }
  });

  test("UI strings stay free of bot/AI/chatbot labels", async () => {
    const { createHandler } = await import("../src/app.js");
    const handler = createHandler();
    for (const path of ["/demo", "/embed"]) {
      const res = await handler(new Request(`http://127.0.0.1${path}`));
      const html = await res.text();
      expect(html).toMatch(/Cadence/);
      expect(html).toMatch(/Persic Heating & Air/);
      expect(html.toLowerCase()).not.toMatch(/\b(bot|chatbot|ai assistant)\b/);
      expect(html).toMatch(/aria-live="polite"/);
      expect(html).toMatch(/LOCAL DEMO ONLY|Chat with Cadence/);
      expect(html).toMatch(/Repair prices are not quoted/);
    }
    const widget = await (
      await handler(new Request("http://127.0.0.1/widget.js"))
    ).text();
    expect(widget).toContain("Chat with Cadence at Persic Heating & Air");
    expect(widget.toLowerCase()).not.toMatch(/\b(bot|chatbot)\b/);
  });
});
