import { getSql } from "@/lib/db";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const sql = getSql();
  const [source] = await sql`
    SELECT id, slug, title, issuer, year, language, license, license_url AS "licenseUrl",
           source_url AS "sourceUrl", attribution, version, status
    FROM sources
    WHERE slug = ${slug} AND status = 'approved'
  `;
  if (!source) {
    return Response.json({ error: "Source not found" }, { status: 404 });
  }
  const excerpts = await sql`
    SELECT id, ordinal, page_start AS "pageStart", page_end AS "pageEnd", section,
           left(content, 420) AS excerpt
    FROM chunks
    WHERE source_id = ${source.id}
    ORDER BY ordinal ASC
    LIMIT 12
  `;
  return Response.json({ source, excerpts });
}
