import { getSql } from "@/lib/db";
import { getOrCreateSessionId } from "@/lib/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const sessionId = await getOrCreateSessionId();
  const sql = getSql();
  const [conversation] = await sql`
    SELECT id, locale, created_at AS "createdAt"
    FROM conversations
    WHERE id = ${id} AND session_id = ${sessionId}
  `;
  if (!conversation) {
    return Response.json({ error: "Conversation not found" }, { status: 404 });
  }
  const messages = await sql`
    SELECT m.id, m.role, m.content, m.answerability, m.created_at AS "createdAt"
    FROM messages m
    WHERE m.conversation_id = ${id}
    ORDER BY m.created_at ASC
  `;
  const citations = await sql`
    SELECT mc.message_id AS "messageId", ch.id AS "chunkId", s.title, s.issuer, s.year,
           s.license, s.source_url AS "sourceUrl", s.slug,
           COALESCE(ch.page_start::text, ch.section, 'section') AS page,
           mc.quote AS excerpt
    FROM message_citations mc
    JOIN chunks ch ON ch.id = mc.chunk_id
    JOIN sources s ON s.id = ch.source_id
    JOIN messages m ON m.id = mc.message_id
    WHERE m.conversation_id = ${id}
    ORDER BY mc.rank ASC
  `;
  return Response.json({ conversation, messages, citations });
}
