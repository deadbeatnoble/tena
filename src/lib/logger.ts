export function logEvent(
  event: string,
  fields: Record<string, string | number | boolean | null | undefined> = {},
) {
  const payload = {
    ts: new Date().toISOString(),
    event,
    ...fields,
  };
  console.info(JSON.stringify(payload));
}
