import postgres from "postgres";
import { requireDatabaseUrl } from "./config";

const globalForDb = globalThis as unknown as {
  tenaSql?: ReturnType<typeof postgres>;
};

export function getSql() {
  if (!globalForDb.tenaSql) {
    globalForDb.tenaSql = postgres(requireDatabaseUrl(), {
      max: 5,
      idle_timeout: 20,
      connect_timeout: 15,
    });
  }
  return globalForDb.tenaSql;
}

export function toVectorLiteral(values: number[]): string {
  return `[${values.join(",")}]`;
}
