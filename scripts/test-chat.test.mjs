/**
 * Cadence hard-rule tests. Fake names/numbers only.
 * Never read or print data/leads.jsonl contents.
 */

import { describe, expect, test, beforeEach } from "bun:test";
import { unlinkSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
  processMessage,
  getCompany,
  ESSENTIALS_PITCH,
  LEADS_PATH,
  matchFaqArticle,
} from "../src/engine.js";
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

function reply(message, session = {}) {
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
});

describe("greeting", () => {
  test("empty message introduces Cadence with Persic Heating & Air", () => {
    const { reply: text } = reply("");
    expect(text).toMatch(/Cadence/i);
    expect(text).toMatch(/Persic Heating & Air/i);
    expect(text).toMatch(/\(605\) 531-0945/);
  });

  test("hi greeting introduces Cadence", () => {
    const { reply: text } = reply("Hi");
    expect(text).toMatch(/Cadence/);
    expect(text).toMatch(/Persic Heating & Air/);
  });
});

describe("NAP and hours", () => {
  test("location uses public Madison address only", () => {
    const { reply: text } = reply("Where are you located?");
    expect(text).toContain("1317 John Deere Cir, Madison SD");
    expect(text.toLowerCase()).not.toContain("colman");
    expect(text).not.toMatch(/box|po box|mailing/i);
  });

  test("phone is the public number only", () => {
    const { reply: text } = reply("What's your phone number?");
    expect(text).toContain("(605) 531-0945");
    const phones = text.match(/\(\d{3}\) \d{3}-\d{4}/g) || [];
    expect(phones.length).toBeGreaterThan(0);
    expect(phones.every((p) => p === "(605) 531-0945")).toBe(true);
  });

  test("hours are Central Time", () => {
    const { reply: text } = reply("What are your hours?");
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

  test("no reply from common intents contains forbidden terms", () => {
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
      const { reply: text } = reply(msg);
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
  test("never quotes repair/diagnostic/install dollar amounts", () => {
    for (const msg of [
      "How much for an AC repair?",
      "What's the diagnostic fee?",
      "Price for a new furnace install?",
      "Can I get a quote for $500?",
    ]) {
      const { reply: text } = reply(msg);
      expect(text).not.toMatch(/\$\d/);
      expect(text.toLowerCase()).toMatch(/schedule now|callback|follow up/);
    }
  });
});

describe("memberships", () => {
  test("published fees use current names only", () => {
    const { reply: text } = reply("What memberships do you offer?");
    expect(text).toMatch(/Essentials \(\$16\/mo or \$176\/yr\)/);
    expect(text).toMatch(/Comfort \(\$27\/mo or \$297\/yr\)/);
    expect(text).toMatch(/Elite \(\$38\/mo or \$418\/yr\)/);
    expect(text).not.toMatch(/Comfort Club|Priority Elite|Premium \$399|\$179|\$299/);
  });

  test("Essentials pitch is word for word", () => {
    const { reply: text } = reply("What does Essentials include?");
    expect(text).toBe(ESSENTIALS_PITCH);
    expect(text).toBe(
      "Essentials members get 2 maintenance visits a year, priority scheduling, and 10% off repairs for $16/mo or $176/yr.",
    );
  });

  test("retired names are recognized then answered with current names", () => {
    const { reply: text } = reply("Do you still have Comfort Club?");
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

  test("emergency reply is safety-first with public phone", () => {
    const { reply: text, actions } = reply("I smell gas");
    expect(text.toLowerCase()).toMatch(/leave the house/);
    expect(text.toLowerCase()).toMatch(/911|gas company/);
    expect(text).toContain("(605) 531-0945");
    expect(text.toLowerCase()).not.toMatch(/diagnos/);
    expect(actions.every((a) => a.type !== "schedule")).toBe(true);
    expect(actions.some((a) => a.type === "phone")).toBe(true);
  });

  test("emergency interrupts in-progress lead form", () => {
    const first = reply("I need a callback");
    expect(first.session.leadStep).toBe("name");
    const second = reply("I smell gas", first.session);
    expect(second.reply.toLowerCase()).toMatch(/leave the house/);
    expect(second.session.leadStep).toBeNull();
  });

  test("typo and phrasing coverage for gas/CO/fire/water", () => {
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
      const r = reply(msg);
      expect(r.reply).toMatch(/\(605\) 531-0945|605-531-0945/);
      expect(r.actions.some((a) => a.type === "schedule")).toBe(false);
      expect(r.reply.toLowerCase()).not.toMatch(
        /probably|you're fine|dirty filter|go back inside|reset the furnace/,
      );
    }
  });

  test("CO wording gets people outside first", () => {
    const r = reply("carbon monoxide alarm");
    expect(classifyEmergency("carbon monoxide alarm")).toBe("co");
    expect(r.reply.toLowerCase()).toMatch(/leave|fresh air/);
    expect(r.reply.toLowerCase()).toMatch(/911|gas company/);
    expect(r.reply).toContain("(605) 531-0945");
  });

  test("false positives are not emergencies", () => {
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
    const price = reply("How much for a flame sensor?");
    expect(detectIntent("How much for a flame sensor?")).toBe("pricing");
    expect(price.reply).not.toMatch(/\$\d/);
  });
});

describe("service area", () => {
  test("lists lake-country coverage and never says outside", () => {
    const { reply: text } = reply("Do you serve Dell Rapids?");
    expect(text.toLowerCase()).not.toMatch(/outside|don't serve|do not serve|not in our (area|service)/);
    expect(text).toMatch(/Schedule Now|callback/i);
  });

  test("unknown-sounding town still not refused", () => {
    const { reply: text } = reply("Do you come to my town?");
    expect(text.toLowerCase()).not.toMatch(/outside the service area/);
  });
});

describe("scheduling", () => {
  test("points to Schedule Now URL and never confirms a time", () => {
    const { reply: text } = reply("Can you book me Tuesday at 2pm?");
    expect(text).toContain(company.scheduleNowUrl);
    expect(text.toLowerCase()).toMatch(/schedule now/);
    expect(text.toLowerCase()).not.toMatch(/you're booked|confirmed for|see you tuesday|held/i);
  });

  test("scheduleNowUrl is clearly a placeholder", () => {
    expect(company.scheduleNowUrl).toMatch(/PLACEHOLDER/i);
  });
});

describe("reviews", () => {
  test("no solicitation, links, or counts by default", () => {
    const { reply: text } = reply("Can I leave a review?");
    expect(text.toLowerCase()).not.toMatch(/please (leave|write) a review|google\.com|g\.page|reviews?\s*\d+/);
    expect(text).not.toMatch(/\d+\s+reviews?/i);
  });

  test("5.0 rating only when asked", () => {
    const asked = reply("What is your Google rating?");
    expect(asked.reply).toMatch(/5\.0/);
    const notAsked = reply("Hello");
    expect(notAsked.reply).not.toMatch(/5\.0/);
  });
});

describe("callback / lead capture", () => {
  test("customer only hears that someone from Persic Heating & Air will follow up", () => {
    const a = reply("Please call me back");
    expect(a.session.leadStep).toBe("name");
    expect(a.reply).toMatch(/Persic Heating & Air/);
    expect(a.reply.toLowerCase()).not.toMatch(/\b(lead|inbox|ticket|file)\b/);

    const b = reply("Jane Test", a.session);
    expect(b.session.leadStep).toBe("phone");
    expect(b.reply.toLowerCase()).not.toMatch(/\b(lead|inbox|ticket|file)\b/);

    const c = reply("605-555-0199", b.session);
    expect(c.session.leadStep).toBe("address");

    const d = reply("123 Example St, Madison SD", c.session);
    expect(d.session.leadStep).toBe("issue");

    const e = reply("Furnace blowing cold air", d.session);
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

  test("cancel mid-form ends politely without completing a lead", () => {
    const a = reply("Please call me back");
    const b = reply("Jane Test", a.session);
    const c = reply("cancel", b.session);
    expect(c.session.leadStep).toBeNull();
    expect(c.reply.toLowerCase()).toMatch(/stopped|no problem/);
    expect(c.reply.toLowerCase()).not.toMatch(/will follow up/);
  });

  test("emergency aborts lead form without asking for a name", () => {
    const a = reply("I need a callback");
    expect(a.session.leadStep).toBe("name");
    const b = reply("I smell gas", a.session);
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
  test("states allowed install facts without inventing prices", () => {
    const { reply: text } = reply("What do I get with a new install?");
    expect(text.toLowerCase()).toMatch(/free replacement estimate/);
    expect(text.toLowerCase()).toMatch(/first-year maintenance|first year maintenance/);
    expect(text.toLowerCase()).toMatch(/5-year labor warranty|5 year labor warranty/);
    expect(text.toLowerCase()).toMatch(/not on ac-only|furnace-only/);
    expect(text).not.toMatch(/\$\d/);
  });
});

describe("displayName", () => {
  test("company displayName is Cadence", () => {
    expect(company.displayName).toBe("Cadence");
  });
});

describe("hours location phone actions", () => {
  test("hours offer Schedule Now and phone", () => {
    const r = reply("What are your hours?");
    expect(r.reply).toMatch(/Monday/i);
    expect(r.reply).toContain("(605) 531-0945");
    expect(r.reply).toMatch(/Schedule Now/i);
    expect(r.actions.some((a) => a.type === "phone")).toBe(true);
    expect(r.actions.some((a) => a.type === "schedule")).toBe(true);
  });

  test("where are you / what's your number use official NAP only", () => {
    const loc = reply("Where are you?");
    expect(loc.reply).toContain("1317 John Deere Cir, Madison SD");
    expect(loc.reply.toLowerCase()).not.toContain("colman");
    const phone = reply("What's your number?");
    expect(phone.reply).toContain("(605) 531-0945");
    expect(phone.actions.some((a) => a.type === "phone")).toBe(true);
  });
});

describe("simple FAQ", () => {
  test("filter change is FAQ not a service call", () => {
    expect(detectIntent("How often should I change my furnace filter?")).toBe(
      "faq_filter",
    );
    const { reply: text, session, actions } = reply(
      "How often should I change my furnace filter?",
    );
    expect(text.toLowerCase()).toMatch(/1\s*[–-]\s*3 months|1 to 3 months|every 1 to 3 months|30[–-]90/);
    expect(session.leadStep).toBeNull();
    // Live FAQ answers are informational; Schedule Now chip optional.

  });

  test("MERV, duct cleaning, freon, winter prep match FAQ intents", () => {
    expect(detectIntent("What MERV filter should I use?")).toBe("faq_merv");
    expect(detectIntent("Do I need duct cleaning?")).toBe("faq_duct");
    expect(detectIntent("Is my Freon low?")).toBe("faq_refrigerant");
    expect(detectIntent("How do I prep my furnace for winter?")).toBe(
      "faq_winter",
    );
    const freon = reply("Is my Freon low?");
    expect(freon.reply).not.toMatch(/\$\d/);
    expect(freon.reply.toLowerCase()).toMatch(/refrigerant|freon|leak|schedule now|callback/);
    const merv = reply("What MERV filter should I use?");
    expect(merv.reply).toMatch(/MERV 8 to 11|MERV 8–11|8 to 11/);
  });
});

describe("no heat and no AC", () => {
  test("plain no heat / AC offer Schedule Now without diagnosing", () => {
    for (const msg of [
      "My furnace is not heating",
      "Furnace blowing cold",
      "AC not cooling",
      "AC won't turn on",
    ]) {
      const r = reply(msg);
      expect(r.reply.toLowerCase()).toMatch(/schedule now/);
      expect(r.reply).toContain("(605) 531-0945");
      expect(r.reply.toLowerCase()).toMatch(/can'?t hold/);
      expect(r.reply).not.toMatch(/\$\d/);
      expect(r.reply.toLowerCase()).not.toMatch(/dirty filter|you're fine/);
    }
  });

  test("urgent no heat in freezing weather is phone-first with safety note", () => {
    const r = reply("No heat and the house is freezing");
    expect(detectIntent("No heat and the house is freezing")).toBe(
      "no_heat_urgent",
    );
    expect(r.reply).toContain("(605) 531-0945");
    expect(r.reply.toLowerCase()).toMatch(/oven|grill|generator/);
    expect(r.actions[0].type).toBe("phone");
    expect(r.actions.some((a) => a.type === "schedule")).toBe(true);
  });

  test("urgent no AC in extreme heat is phone-first", () => {
    const r = reply("AC not cooling during extreme heat with elderly at home");
    expect(detectIntent("AC not cooling during extreme heat with elderly at home")).toBe(
      "no_ac_urgent",
    );
    expect(r.reply).toContain("(605) 531-0945");
    expect(r.actions[0].type).toBe("phone");
  });
});

describe("memberships links", () => {
  test("membership reply links memberships page and Schedule Now", () => {
    const r = reply("What memberships do you offer?");
    expect(r.reply).toContain("https://persichvac.com/memberships");
    expect(r.actions.some((a) => a.type === "link")).toBe(true);
    expect(r.actions.some((a) => a.type === "schedule")).toBe(true);
  });

  test("Comfort/Elite perk questions do not invent details", () => {
    const r = reply("What perks does Elite include? Do members get after-hours fees waived?");
    expect(r.reply.toLowerCase()).not.toMatch(/after-hours fees waived|emergency fees waived/);
    expect(r.reply).toMatch(/persichvac\.com\/memberships|callback/i);
    expect(r.reply).not.toMatch(/Comfort Club|\$399|\$179/);
  });
});

describe("scheduling cannot hold time", () => {
  test("Schedule Now shows open times wording", () => {
    const { reply: text } = reply("Book me Tuesday at 2");
    expect(text.toLowerCase()).toMatch(/schedule now shows the open times|can'?t hold a specific time/);
  });
});

describe("live FAQ articles", () => {
  test("filter change frequency matches verified public guidance", () => {
    const { reply: text } = reply("How often should I change my furnace filter?");
    expect(text.toLowerCase()).toMatch(/1–3 months|1-3 months|30–90|30-90/);
    expect(text.toLowerCase()).toMatch(/monthly/);
    expect(text).not.toMatch(/\$\d/);
  });

  test("MERV guidance is mid-range 8 to 11 per Kevin (not highest)", () => {
    const { reply: text } = reply("What MERV rating should I use?");
    expect(text).toMatch(/MERV 8 to 11|MERV 8–11|8 to 11/);
    expect(text.toLowerCase()).toMatch(/mid-range|highest/);
    expect(text.toLowerCase()).not.toMatch(/merv 5[–-]8/);
    expect(text).not.toMatch(/\$\d/);
  });

  test("duct cleaning frequency from live FAQ", () => {
    const { reply: text } = reply("How often should air ducts be cleaned?");
    expect(text.toLowerCase()).toMatch(/3 years|every 3 year/);
    expect(text).not.toMatch(/\$\d/);
  });

  test("do not just add Freon", () => {
    const { reply: text } = reply("Can I just add more Freon to my AC?");
    expect(text.toLowerCase()).toMatch(/don't just add|do not just add|no — don't|no - don't|sealed system|leak/);
    expect(text).not.toMatch(/\$\d/);
  });

  test("do not cover outdoor AC unit", () => {
    const { reply: text } = reply("Should I cover my outdoor AC unit for winter?");
    expect(text.toLowerCase()).toMatch(/\bno\b/);
    expect(text.toLowerCase()).toMatch(/cover|rodents|moisture/);
  });

  test("do not heat the house with the oven", () => {
    const { reply: text } = reply("Is it safe to heat my house with the oven?");
    expect(text.toLowerCase()).toMatch(/\bno\b/);
    expect(text.toLowerCase()).toMatch(/oven|stovetop|carbon monoxide|space heater/);
    expect(text).not.toMatch(/\$\d/);
  });

  test("furnace blowing cold air tips", () => {
    const { reply: text } = reply("Why is my furnace blowing cold air?");
    expect(text.toLowerCase()).toMatch(/auto|filter|defrost|burner/);
  });

  test("pilot light / ignition FAQ", () => {
    const { reply: text } = reply("Is my pilot light out?");
    expect(text.toLowerCase()).toMatch(/electronic ignition|standing pilot|igniter|flame sensor/);
  });

  test("fall furnace prep from public tip", () => {
    const { reply: text } = reply("What should I do for fall furnace prep?");
    expect(text.toLowerCase()).toMatch(/filter|thermostat|co|smoke/);
  });

  test("services overview", () => {
    const { reply: text } = reply("What HVAC services do you offer?");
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

  test("emergency still wins over FAQ gas wording", () => {
    const { reply: text } = reply("I smell gas near the furnace");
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

describe("Cadence suite scan", () => {
  test("sampled replies mention Cadence on greetings and never forbidden terms", () => {
    const greet = reply("");
    expect(greet.reply).toMatch(/Cadence/);
    expect(greet.reply).toMatch(/Persic Heating & Air/);
    const hi = reply("Hi");
    expect(hi.reply).toMatch(/Cadence/);
    expect(hi.reply).toMatch(/Persic Heating & Air/);

    for (const msg of SAMPLE_REPLIES) {
      const { reply: text } = reply(msg);
      expect(containsForbidden(text)).toBe(false);
      assertNoForbidden(text);
      for (const bad of CADENCE_FORBIDDEN_SCAN) {
        expect(
          new RegExp(`\\b${bad.replace(/ /g, "\\s+")}\\b`, "i").test(text),
        ).toBe(false);
      }
    }
  });

  test("membership replies only allow published dollar amounts", () => {
    for (const msg of [
      "What memberships do you offer?",
      "Comfort Club pricing",
      "Priority Elite",
      "Annual 179",
      "Bi-Annual",
      "Premium 399",
    ]) {
      const { reply: text } = reply(msg);
      expect(text).not.toMatch(/Comfort Club|Priority Elite/);
      expect(text).not.toMatch(/\$179|\$299|\$399/);
      const dollars = text.match(/\$\d+/g) || [];
      for (const d of dollars) {
        expect(["$16", "$176", "$27", "$297", "$38", "$418"]).toContain(d);
      }
    }
  });

  test("hours/location include NAP and never Colman or other phones", () => {
    const hours = reply("What are your hours?");
    expect(hours.reply).toMatch(/Monday/);
    expect(hours.reply).toMatch(/8 AM/);
    expect(hours.reply).toMatch(/5 PM/);
    expect(hours.reply).toMatch(/Central/);
    expect(hours.reply).toContain("(605) 531-0945");
    const loc = reply("Where are you?");
    expect(loc.reply).toContain("1317 John Deere Cir, Madison SD");
    expect(loc.reply.toLowerCase()).not.toContain("colman");
    const phones =
      `${hours.reply} ${loc.reply}`.match(/\(\d{3}\) \d{3}-\d{4}/g) || [];
    expect(phones.every((p) => p === "(605) 531-0945")).toBe(true);
  });

  test("service-area unknown town is never refused as outside", () => {
    const { reply: text } = reply("Do you serve Aberdeen?");
    expect(text.toLowerCase()).not.toMatch(
      /outside|don't serve|do not serve|not in our (area|service)/,
    );
    expect(text).toMatch(/Schedule Now|callback/i);
  });

  test("life-safety emergencies have phone and no Schedule Now action", () => {
    for (const msg of [
      "I smell gas",
      "carbon monoxide alarm",
      "smoke in the basement",
      "standing water by the furnace with power on",
    ]) {
      const r = reply(msg);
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
