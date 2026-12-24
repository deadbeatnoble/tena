import { getSql } from "@/lib/db";

export async function GET() {
  const sql = getSql();
  const sources = await sql`
    SELECT slug, title, issuer, year, language, license, license_url AS "licenseUrl",
           source_url AS "sourceUrl", attribution, version, status
    FROM sources
    WHERE status = 'approved'
    ORDER BY year DESC, title ASC
  `;
  return Response.json({ sources });
}
