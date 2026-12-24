import { z } from "zod";
import { answerQuestion, publicError } from "@/lib/rag/answer";
import { logEvent } from "@/lib/logger";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isIndividualClinicalRequest } from "@/lib/safety/clinical";
import { containsPersonalInformation } from "@/lib/safety/privacy";
import { getOrCreateSessionId } from "@/lib/session";

export const maxDuration = 120;

const bodySchema = z.object({
  message: z.string().trim().min(3).max(800),
  conversationId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  const started = Date.now();
  const requestId = crypto.randomUUID();
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON question." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return Response.json({ error: "Enter an educational question between 3 and 800 characters." }, { status: 400 });
  }

  const sessionId = await getOrCreateSessionId();
  if (containsPersonalInformation(parsed.data.message) || isIndividualClinicalRequest(parsed.data.message)) {
    const result = await answerQuestion({
      message: parsed.data.message,
      conversationId: parsed.data.conversationId,
      sessionId,
    });
    logEvent("chat.complete", {
      requestId,
      answerability: result.answerability,
      citations: 0,
      latencyMs: Date.now() - started,
    });
    return streamChatResult(result);
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limit = await consumeRateLimit(ip, sessionId);
  if (!limit.allowed) {
    logEvent("chat.rate_limited", { requestId, scope: limit.scope, latencyMs: Date.now() - started });
    return Response.json(
      { error: "Too many questions. Please wait before asking again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  try {
    const result = await answerQuestion({
      message: parsed.data.message,
      conversationId: parsed.data.conversationId,
      sessionId,
    });
    logEvent("chat.complete", {
      requestId,
      answerability: result.answerability,
      citations: result.citations.length,
      latencyMs: Date.now() - started,
    });

    return streamChatResult(result);
  } catch (error) {
    const mapped = publicError(error);
    logEvent("chat.error", { requestId, status: mapped.status, latencyMs: Date.now() - started });
    return Response.json({ error: mapped.message }, { status: mapped.status });
  }
}

function streamChatResult(result: {
  conversationId: string;
  answer: string;
  answerability: string;
  citations: unknown[];
  disclaimer: string;
}) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: unknown) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      send({
        type: "meta",
        conversationId: result.conversationId,
        answerability: result.answerability,
        disclaimer: result.disclaimer,
      });
      const words = result.answer.split(/(\s+)/);
      for (const word of words) {
        send({ type: "token", text: word });
      }
      send({ type: "final", ...result });
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
