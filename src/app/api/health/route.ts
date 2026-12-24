import { getSql } from "@/lib/db";
import { providerStatus } from "@/lib/providers";

export const maxDuration = 30;

export async function GET() {
  const started = Date.now();
  let database = "down";
  try {
    const sql = getSql();
    await sql`SELECT 1`;
    database = "up";
  } catch {
    database = "down";
  }
  const providers = providerStatus();
  const ok = database === "up" && providers.llmConfigured;
  return Response.json(
    {
      status: ok ? "ok" : "degraded",
      database,
      ...providers,
      latencyMs: Date.now() - started,
    },
    { status: ok ? 200 : 503 },
  );
}
