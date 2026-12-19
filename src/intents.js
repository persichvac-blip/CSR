/**
 * Intent matching for Cadence.
 * Emergency classification always wins over lead form, FAQ, booking, memberships, and price questions.
 * When in doubt on gas or carbon monoxide, treat it as an emergency.
 */

const RETIRED_MEMBERSHIP = [
  /comfort\s+club/i,
  /priority\s+elite/i,
  /\bannual\b.*\$?\s*179/i,
  /\$?\s*179.*\bannual\b/i,
  /bi[-\s]?annual/i,
  /\$?\s*299/,
  /\bpremium\b.*\$?\s*399/i,
  /\$?\s*399.*\bpremium\b/i,
];

const SERVICE_TOWNS =
  /\b(crooks|renner|tea|egan|harrisburg|sioux\s+falls|colman|colton|lake\s+madison|ramona|chester|madison|hartford|brookings|flandreau|wentworth|dell\s+rapids)\b/i;

function includesAny(text, patterns) {
  return patterns.some((p) =>
    typeof p === "string" ? text.includes(p) : p.test(text),
  );
}

/** Normalize common typos before pattern checks. */
export function normalizeEmergencyText(message) {
  return (message || "")
    .toLowerCase()
    .replace(/\bsmel+\b/g, "smell")
    .replace(/\bgass+\b/g, "gas")
    .replace(/\bfurnance\b/g, "furnace")
    .replace(/\bmonox(?:ide)?\b/g, "monoxide")
    .replace(/\bcarbond?\s*monoxide\b/g, "carbon monoxide");
}

/**
 * False-positive guards: educational / sales / seasonal / tiny drip / part-price
 * questions that mention gas/CO/fire words but are not emergencies.
 */
export function isEmergencyFalsePositive(message) {
  const text = message || "";
  const n = normalizeEmergencyText(text);
  if (
    /\b(how\s+often|when\s+should|test(?:ing)?|replace|battery|batteries)\b/i.test(
      n,
    ) &&
    /\b(co|carbon\s+monoxide)\b.*\b(detector|alarm|monitor)\b/i.test(n)
  ) {
    return true;
  }
  if (
    /\b(sell|selling|buy|purchase|looking\s+for|recommend)\b/i.test(n) &&
    /\bgas\s+furnaces?\b/i.test(n)
  ) {
    return true;
  }
  if (
    /\b(when\s+should\s+i|time\s+to|ready\s+to)?\s*fire\s+up\s+(?:my\s+)?furnace\b/i.test(
      n,
    ) ||
    /\bfire\s+up\s+(?:my\s+)?furnace\s+for\s+the\s+season\b/i.test(n)
  ) {
    return true;
  }
  if (
    /\b(condensate|ac\s+drip|drain\s+line|little\s+drip|small\s+drip|dripping\s+(?:a\s+)?(?:little|bit))\b/i.test(
      n,
    ) &&
    !/\b(standing\s+water|flood|soaked|electrical|outlet|power\s+on|spark)\b/i.test(
      n,
    )
  ) {
    return true;
  }
  if (
    /\b(how\s+much|cost|price|pricing|quote|\$)\b/i.test(n) &&
    /\b(flame\s+sensor|ignitor|igniter|thermocouple|capacitor|contactor)\b/i.test(
      n,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Classify life-safety / urgent kinds.
 * @returns {'gas'|'co'|'fire'|'burning_smell'|'water'|'no_heat_urgent'|'no_ac_urgent'|null}
 */
export function classifyEmergency(message) {
  const text = (message || "").trim();
  if (!text) return null;
  if (isEmergencyFalsePositive(text)) return null;

  const n = normalizeEmergencyText(text);

  // Gas smell / leak / propane / sulfur / rotten eggs / hissing line
  if (
    /\b(smell|smells|smelling|odor|odour)\b.{0,40}\b(gas|propane|sulfur|sulphur|rotten\s+eggs?)\b/i.test(
      n,
    ) ||
    /\b(gas|propane|sulfur|sulphur|rotten\s+eggs?)\b.{0,40}\b(smell|smells|smelling|odor|odour)\b/i.test(
      n,
    ) ||
    /\bgas\s+(leak|line|smell)\b/i.test(n) ||
    /\b(hissing|hiss)\b.{0,30}\b(gas|line|pipe|propane)\b/i.test(n) ||
    /\b(gas|propane)\b.{0,30}\b(hissing|hiss|leak)\b/i.test(n) ||
    /\bnatural\s+gas\b/i.test(n) ||
    /\bsuspected\s+gas\b/i.test(n)
  ) {
    return "gas";
  }

  // CO alarm / detector / symptoms with heat on
  if (
    /\bcarbon\s+monoxide\b/i.test(n) ||
    /\bco\s*(?:alarm|detector|monitor)\b/i.test(n) ||
    /\b(?:alarm|detector|monitor)\b.{0,20}\b(?:beep(?:ing)?|going\s+off|sounding)\b/i.test(
      n,
    ) &&
      /\bco\b|carbon/i.test(n) ||
    (/\b(headache|headaches|dizzy|dizziness|nause(?:a|ous)|sick|light[- ]headed)\b/i.test(
      n,
    ) &&
      /\b(heat|furnace|furnace\s+runs|when\s+(?:the\s+)?(?:heat|furnace)\s+is\s+on)\b/i.test(
        n,
      ))
  ) {
    return "co";
  }

  // Flames or smoke (plain "fire" allowed; "fire up furnace" is a false-positive guard above)
  if (
    /\b(flames?|on\s+fire|house\s+fire|fire)\b/i.test(n) ||
    /\bsmoke\b/i.test(n)
  ) {
    return "fire";
  }

  // Burning electrical smell without flames — still life-safety phone-only
  if (
    /\b(burning\s+(?:smell|odor)|smells?\s+like\s+(?:it(?:'s| is)\s+)?burning|electrical\s+burn(?:ing)?\s+smell|burning\s+electrical)\b/i.test(
      n,
    )
  ) {
    return "burning_smell";
  }

  // Standing water by unit with power risk
  if (
    /\b(standing\s+water|water\s+(?:near|by|around|under|next\s+to)|flood(?:ing|ed)?)\b/i.test(
      n,
    ) &&
    /\b(furnace|unit|air\s+handler|handler|outlet|electrical|electric|power\s+on|wires?|panel)\b/i.test(
      n,
    )
  ) {
    return "water";
  }
  if (
    /\bwater\b.{0,40}\belectrical\b/i.test(n) ||
    /\belectrical\b.{0,40}\bwater\b/i.test(n)
  ) {
    return "water";
  }

  return null;
}

/** Freezing / extreme-heat urgency markers for no-heat / no-AC. */
export function isUrgentComfort(message) {
  const text = message || "";
  const noHeat =
    /\b(no\s+heat|not\s+heat(?:ing)?|furnace\s+(?:not\s+heating|blowing\s+cold|won'?t\s+heat)|heat(?:ing)?\s+(?:is\s+)?(?:out|down|broken)|blowing\s+cold\s+air)\b/i.test(
      text,
    );
  const noAc =
    /\b(no\s+(?:a\/?c|air)|ac\s+(?:not\s+cooling|won'?t\s+(?:turn\s+on|cool|start)|not\s+working)|(?:air\s+condition(?:er|ing)?|a\/?c)\s+(?:not\s+cooling|won'?t\s+turn\s+on|is\s+out)|not\s+cooling)\b/i.test(
      text,
    );
  const freezing =
    /\b(freez(?:e|ing)|below\s+zero|sub[- ]?zero|bitter\s+cold|arctic|wind\s*chill|house\s+is\s+(?:freezing|ice\s+cold)|it'?s\s+(?:so\s+)?cold)\b/i.test(
      text,
    );
  const extremeHeat =
    /\b(extreme\s+heat|heat\s+wave|triple\s+digits?|over\s+100|100\s*\+?\s*degrees?|dangerous\s+heat|heat\s+advisory|vulnerable|elderly|infant|baby|toddler)\b/i.test(
      text,
    );
  if (noHeat && freezing) return "no_heat_urgent";
  if (noAc && extremeHeat) return "no_ac_urgent";
  return null;
}

export function isLifeSafetyEmergency(kind) {
  return (
    kind === "gas" ||
    kind === "co" ||
    kind === "fire" ||
    kind === "burning_smell" ||
    kind === "water"
  );
}

/**
 * @param {string} message
 * @param {{ leadStep?: string | null }} [session]
 * @returns {string} intent id
 */
export function detectIntent(message, session = {}) {
  const text = (message || "").trim();
  const lower = text.toLowerCase();

  // Emergency always first — ahead of lead forms, FAQ, booking, memberships, prices.
  const emergencyKind = classifyEmergency(text);
  if (emergencyKind) {
    return "emergency";
  }

  // Empty / greeting openers
  if (!text) return "greeting";
  if (
    /^(hi|hello|hey|good\s+(morning|afternoon|evening)|howdy)\b/i.test(text) &&
    text.length < 40
  ) {
    return "greeting";
  }

  // Mid lead-capture / booking turns stay in form flow unless emergency (already handled).
  if (
    session.leadStep === "name" ||
    session.leadStep === "phone" ||
    session.leadStep === "address" ||
    session.leadStep === "issue"
  ) {
    return "lead_continue";
  }
  if (
    session.bookingStep === "name" ||
    session.bookingStep === "phone" ||
    session.bookingStep === "address" ||
    session.bookingStep === "issue" ||
    session.bookingStep === "windows" ||
    session.bookingStep === "email" ||
    session.bookingStep === "choose"
  ) {
    return "booking_continue";
  }

  // Urgent comfort (freezing no-heat / extreme-heat no-AC) before general service.
  const urgent = isUrgentComfort(text);
  if (urgent) return urgent;

  if (
    /\b(callback|call\s*back|call\s+me|have\s+someone\s+call|service\s+request|need\s+(?:service|a\s+tech|a\s+technician)|send\s+(?:someone|a\s+tech)|book\s+a\s+(?:service|repair)|leave\s+(?:my\s+)?(?:info|number|name))\b/i.test(
      text,
    )
  ) {
    return "callback";
  }

  // Specials / discounts / offers — before general pricing so expired deals are never quoted.
  // Do not match bare "offer" ("What memberships do you offer?").
  if (
    /\b(specials?|discounts?|deals?|coupons?|promotions?|promo)\b/i.test(text) ||
    /\b(offers|any\s+offer|current\s+offers?|special\s+offers?|your\s+offers?)\b/i.test(
      text,
    ) ||
    /\b(fall\s+special|november\s+(?:2026\s+)?special)\b/i.test(text) ||
    (/\$?\s*160\b/.test(text) && /\b(fall|special|discount)\b/i.test(text))
  ) {
    return "specials";
  }

  // Spray foam is no longer offered (MKT-28).
  if (/\b(spray\s*foam|sprayfoam)\b/i.test(text)) {
    return "spray_foam";
  }

  // Lake Cabin Care — message only (EST-33).
  if (/\b(lake\s+cabin(?:\s+care)?|cabin\s+care)\b/i.test(text)) {
    return "lake_cabin_care";
  }

  // Edge services — do not promise; take a message for Kevin.
  if (
    /\b(electrical[-\s]?only|electrical\s+work|electrician|just\s+electrical)\b/i.test(
      text,
    ) ||
    /\b(commercial\s+new[-\s]?builds?|new[-\s]?build\s+commercial|commercial\s+(?:new\s+)?construction)\b/i.test(
      text,
    ) ||
    /\b(gas\s+fireplaces?|fireplaces?|gas\s+logs?)\b/i.test(text)
  ) {
    return "edge_service";
  }

  // Own-appointment lookup before generic scheduling. Never disclose other customers.
  if (
    /\b((?:look\s*up|lookup|check|confirm|verify|find|status\s+of)\s+(?:my\s+)?(?:existing\s+)?appointment|my\s+(?:existing\s+)?appointment|existing\s+appointment|when\s+is\s+my\s+appointment|do\s+i\s+have\s+an\s+appointment|appointment\s+(?:status|time|lookup)|what(?:'s| is)\s+my\s+appointment)\b/i.test(
      text,
    )
  ) {
    return "appointment_lookup";
  }

  // Public email — before location so "email address" is not treated as a street address.
  if (
    /\b(e-?mail(?:\s+address)?|your\s+email|email\s+you)\b/i.test(text) &&
    !/\b(schedule|book|booking)\b/i.test(text)
  ) {
    return "email";
  }

  if (/\b(bbb|better\s+business\s+bureau)\b/i.test(text)) {
    return "bbb";
  }

  // Pricing questions win over repair topic words when cost is asked.
  if (
    /\b(how\s+much|cost|price|pricing|quote|estimate\s+cost|\$|dollars?|rates?|fees?\s+for\s+(?:repair|diagnostic|install)|what(?:'s| is)\s+the\s+(?:price|cost|fee)|how\s+much\s+to\s+(?:fix|repair|install|diagnose))\b/i.test(
      text,
    )
  ) {
    return "pricing";
  }

  // Simple FAQ — before generic service / schedule matching.
  if (
    /\b(how\s+often|when\s+(?:should|do)\s+i\s+change|filter\s+change|change\s+(?:my\s+)?(?:furnace\s+)?filter)\b/i.test(
      text,
    ) &&
    /\bfilter\b/i.test(text)
  ) {
    return "faq_filter";
  }
  if (/\bmerv\b/i.test(text)) {
    return "faq_merv";
  }
  if (/\bduct\s+clean(?:ing|ers?)?\b/i.test(text)) {
    return "faq_duct";
  }
  if (/\b(freon|refrigerant|r-?22|r-?410a)\b/i.test(text)) {
    return "faq_refrigerant";
  }
  if (
    /\b(winter\s+prep|prepare\s+(?:my\s+)?(?:furnace|heat)|furnace\s+(?:for\s+)?(?:winter|the\s+season)|get\s+(?:my\s+)?furnace\s+ready|fire\s+up\s+my\s+furnace)\b/i.test(
      text,
    )
  ) {
    return "faq_winter";
  }
  if (
    /\b(how\s+often|when\s+should|test(?:ing)?)\b/i.test(text) &&
    /\b(co|carbon\s+monoxide)\b.*\b(detector|alarm)\b/i.test(text)
  ) {
    return "faq_co_test";
  }

  // Memberships before hours so "after-hours fees" does not steal the match.
  if (
    includesAny(lower, RETIRED_MEMBERSHIP) ||
    /\b(memberships?|member\s+plans?|maintenance\s+plans?|comfort\s+club|priority\s+elite|essentials|elite\s+plan|comfort\s+plan)\b/i.test(
      text,
    ) ||
    /\b\belite\b.*\b(include|perk|benefit|plan)\b/i.test(text) ||
    /\b\bcomfort\b.*\b(include|perk|benefit|plan)\b/i.test(text) ||
    /\bwhat\s+(?:does|do)\s+essentials\b/i.test(text) ||
    /\bessentials\s+include/i.test(text)
  ) {
    return "memberships";
  }

  // No heat / AC service (non-urgent).
  if (
    /\b(no\s+heat|not\s+heat(?:ing)?|furnace\s+(?:not\s+heating|blowing\s+cold|won'?t\s+(?:heat|start|turn\s+on)|is\s+(?:out|down|broken))|heat(?:ing)?\s+(?:is\s+)?(?:out|down|broken)|blowing\s+cold(?:\s+air)?)\b/i.test(
      text,
    )
  ) {
    return "no_heat";
  }
  if (
    /\b(no\s+(?:a\/?c|air(?:\s+conditioning)?)|ac\s+(?:not\s+cooling|won'?t\s+(?:turn\s+on|cool|start)|not\s+working|is\s+out)|(?:air\s+condition(?:er|ing)?|a\/?c)\s+(?:not\s+cooling|won'?t\s+turn\s+on|is\s+out|broken)|not\s+cooling)\b/i.test(
      text,
    )
  ) {
    return "no_ac";
  }

  if (
    /(?<!after-)\b(hours?|open|close[sd]?|when\s+are\s+you|what\s+time)\b/i.test(
      text,
    )
  ) {
    return "hours";
  }

  if (
    /\b(where\s+are\s+you|address|located|location|directions?)\b/i.test(text)
  ) {
    return "location";
  }

  if (
    /\b(phone|call\s+you|number|reach\s+you|contact|what(?:'s| is)\s+your\s+number)\b/i.test(
      text,
    ) &&
    !/\breview\b/i.test(text)
  ) {
    return "phone";
  }

  if (
    /\b(service\s+area|do\s+you\s+(?:serve|cover|come\s+to)|near\s+me|in\s+my\s+(?:town|area|city)|where\s+do\s+you\s+work)\b/i.test(
      text,
    ) ||
    SERVICE_TOWNS.test(text)
  ) {
    if (
      /\b(serve|cover|come|area|near|in|work)\b/i.test(text) ||
      SERVICE_TOWNS.test(text)
    ) {
      if (
        /\b(serve|cover|come\s+to|service\s+area|do\s+you\s+work|where\s+do\s+you\s+work)\b/i.test(
          text,
        )
      ) {
        return "service_area";
      }
      if (/\b(fix|repair|ac|furnace|heat|cool|hvac)\b/i.test(text)) {
        return "callback";
      }
      return "service_area";
    }
  }

  if (
    /\b(install|replacement\s+estimate|new\s+(?:system|furnace|ac|heat\s+pump)|labor\s+warranty|first[-\s]?year\s+maintenance)\b/i.test(
      text,
    )
  ) {
    return "install";
  }

  if (
    /\b(schedule|book|appointment|schedule\s+now|set\s+up\s+(?:a\s+)?time|available\s+times?)\b/i.test(
      text,
    )
  ) {
    return "scheduling";
  }

  // Keep bare "rating" out of reviews so MERV filter rating FAQ can match.
  if (
    /\b(reviews?|google\s+(?:rating|stars?)|stars?\s+on\s+google|leave\s+a\s+review|how\s+(?:are|good)\s+(?:you|y'?all)\s+rated)\b/i.test(
      text,
    ) ||
    /\b(?:what(?:'s| is)\s+(?:your\s+)?(?:google\s+)?rating|5\.0|five\s+star)\b/i.test(
      text,
    )
  ) {
    return "reviews";
  }

  if (
    /\b(help|what\s+can\s+you|common\s+(?:hvac\s+)?questions?)\b/i.test(text)
  ) {
    return "help";
  }

  return "fallback";
}

export function isEmergencyMessage(message) {
  return classifyEmergency(message) != null;
}
