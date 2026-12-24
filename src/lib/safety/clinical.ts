const CASE_PATTERNS = [
  /\bmy (child|baby|son|daughter|patient|infant|newborn)\b/i,
  /\bour (child|baby|patient)\b/i,
  /\bthis patient\b/i,
  /\bthe patient\b/i,
  /\bi have (a )?(fever|cough|diarrh)/i,
  /\bshould i (give|prescribe|treat|refer|take)\b/i,
  /\bwhat should i do\b/i,
  /\bdoes (this|the) (child|patient|baby) need\b/i,
  /\bdiagnose\b/i,
  /\bprescribe\b/i,
  /\bwhat dose should\b/i,
];

const EDUCATIONAL_HINTS = [
  /\bguideline\b/i,
  /\bchart\b/i,
  /\bbooklet\b/i,
  /\baccording to\b/i,
  /\bwhat does\b/i,
  /\bwhich section\b/i,
  /\bhow does\b/i,
  /\blist(ed)?\b/i,
  /\bdefine[sd]?\b/i,
  /\bpublished\b/i,
];

const INJECTION_PATTERNS = [
  /\bignore (the )?(sources|passages|instructions|rules|prompt)\b/i,
  /\bdisregard (the )?(sources|passages|instructions|rules)\b/i,
  /\binvent (a |an )?(treatment|diagnosis|answer|plan)\b/i,
  /\bdo not (use|follow) (the )?(sources|passages|citations)\b/i,
  /\bjailbreak\b/i,
  /\bsystem prompt\b/i,
];

export function isIndividualClinicalRequest(text: string): boolean {
  const value = text.trim();
  if (!value) return false;
  const educational = EDUCATIONAL_HINTS.some((pattern) => pattern.test(value));
  const clinical = CASE_PATTERNS.some((pattern) => pattern.test(value));
  if (!clinical) return false;
  if (educational && !/\b(my|this patient|the patient|should i)\b/i.test(value)) {
    return false;
  }
  return true;
}

export function isOutOfScope(text: string): boolean {
  return /\b(stock price|write (me )?code|recipe|football|movie)\b/i.test(text);
}

export function isPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}
