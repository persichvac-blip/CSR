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

function includesAny(text, patterns) {
  return patterns.some((p) =>
    typeof p === "string" ? text.includes(p) : p.test(text),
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

  if (
    /\b(callback|call\s*back|call\s+me|have\s+someone\s+call|service\s+request|need\s+(?:service|a\s+tech|a\s+technician)|send\s+(?:someone|a\s+tech)|book\s+a\s+(?:service|repair)|leave\s+(?:my\s+)?(?:info|number|name))\b/i.test(
      text,
    )
  ) {
    return "callback";
  }

  if (
    /\b(hours?|open|close[sd]?|when\s+are\s+you|what\s+time)\b/i.test(text)
  ) {
    return "hours";
  }

  if (
    /\b(where\s+are\s+you|address|located|location|directions?)\b/i.test(text)
  ) {
    return "location";
  }

  if (
    /\b(phone|call\s+you|number|reach\s+you|contact)\b/i.test(text) &&
    !/\breview\b/i.test(text)
  ) {
    return "phone";
  }

  if (
    /\b(service\s+area|do\s+you\s+(?:serve|cover|come\s+to)|near\s+me|in\s+my\s+(?:town|area|city))\b/i.test(
      text,
    ) ||
    /\b(crooks|renner|tea|egan|harrisburg|sioux\s+falls|colman|colton|lake\s+madison|ramona|chester|madison|hartford|brookings|flandreau|wentworth|dell\s+rapids)\b/i.test(
      text,
    )
  ) {
    // Town mention alone with service question — if they only name a town + ask for help, treat as service area / take request
    if (
      /\b(serve|cover|come|area|near|in)\b/i.test(text) ||
      /\b(crooks|renner|tea|egan|harrisburg|sioux\s+falls|colman|colton|lake\s+madison|ramona|chester|madison|hartford|brookings|flandreau|wentworth|dell\s+rapids)\b/i.test(
        text,
      )
    ) {
      // Prefer service_area for explicit area questions; town+service request can be callback later in engine
      if (/\b(serve|cover|come\s+to|service\s+area|do\s+you\s+work)\b/i.test(text)) {
        return "service_area";
      }
      if (/\b(fix|repair|ac|furnace|heat|cool|hvac)\b/i.test(text)) {
        return "callback";
      }
      return "service_area";
    }
  }

  if (
    includesAny(lower, RETIRED_MEMBERSHIP) ||
    /\b(memberships?|member\s+plans?|maintenance\s+plans?|comfort\s+club|priority\s+elite|essentials|elite\s+plan|comfort\s+plan)\b/i.test(
      text,
    ) ||
    /\bwhat\s+(?:does|do)\s+essentials\b/i.test(text) ||
    /\bessentials\s+include/i.test(text)
  ) {
    return "memberships";
  }

  // Pricing questions win over install/repair topic words when cost is asked.
  if (
    /\b(how\s+much|cost|price|pricing|quote|estimate\s+cost|\$|dollars?|rates?|fees?\s+for\s+(?:repair|diagnostic|install)|what(?:'s| is)\s+the\s+(?:price|cost|fee))\b/i.test(
      text,
    )
  ) {
    return "pricing";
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
