/**
 * Intent matching for Cadence.
 * Emergency detection always wins over lead form, FAQ, booking, or price questions.
 */

const EMERGENCY_PATTERNS = [
  /\bgas\s+smell\b/i,
  /\bsmell(?:s|ing)?\s+(?:like\s+)?gas\b/i,
  /\bnatural\s+gas\b/i,
  /\bcarbon\s+monoxide\b/i,
  /\bCO\s*alarm\b/i,
  /\bco\s+alarm\b/i,
  /\bco\s+detector\b/i,
  /\bfire\b/i,
  /\bsmoke\b/i,
  /\bwater\s+(?:near|by|on|around)\s+(?:electrical|electric|wires?|outlet|panel|furnace|unit)\b/i,
  /\belectrical\s+(?:equipment|panel).{0,40}\bwater\b/i,
  /\bwater.{0,40}\belectrical\b/i,
];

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

/**
 * @param {string} message
 * @param {{ leadStep?: string | null }} [session]
 * @returns {string} intent id
 */
export function detectIntent(message, session = {}) {
  const text = (message || "").trim();
  const lower = text.toLowerCase();

  // Emergency always wins — even mid lead form or empty-ish crisis phrasing.
  if (text && EMERGENCY_PATTERNS.some((re) => re.test(text))) {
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

  // Mid lead-capture turns stay in lead flow unless emergency (already handled).
  if (session.leadStep === "name" || session.leadStep === "phone") {
    return "lead_continue";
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
  const text = (message || "").trim();
  return text.length > 0 && EMERGENCY_PATTERNS.some((re) => re.test(text));
}
