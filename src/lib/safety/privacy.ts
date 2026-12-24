const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/;
const RECORD = /\b(?:mrn|medical record|record number|patient id|nhs number)\b/i;
const NAME_INTRO = /\b(?:my name is|patient(?:'s)? name is|i am called)\b/i;
const ADDRESS = /\b\d{1,5}\s+[A-Za-z0-9.'-]+\s+(?:street|st|road|rd|avenue|ave|kebele|woreda)\b/i;

export function containsPersonalInformation(text: string): boolean {
  const value = text.trim();
  if (!value) return false;
  return (
    EMAIL.test(value) ||
    PHONE.test(value) ||
    RECORD.test(value) ||
    NAME_INTRO.test(value) ||
    ADDRESS.test(value)
  );
}
