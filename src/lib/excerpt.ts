export function splitExcerpt(excerpt: string): string[] {
  const parts = excerpt
    .split(/(?<=[.;])\s+|\s+D\s+(?=[A-Z])/)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [excerpt];
}
