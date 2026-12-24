import { readFile } from "fs/promises";
import path from "path";
import postgres from "postgres";
import { config } from "dotenv";

config({ path: ".env.local" });
config();

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const sql = postgres(url, { max: 1 });
  const file = path.join(process.cwd(), "drizzle", "0000_init.sql");
  const migration = await readFile(file, "utf8");
  await sql.unsafe(migration);
  await sql.end();
  console.log("Migration applied");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
