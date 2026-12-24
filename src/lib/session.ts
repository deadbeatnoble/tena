import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { getConfig } from "./config";

const COOKIE = "tena_session";

function sign(value: string): string {
  return createHmac("sha256", getConfig().sessionSecret).update(value).digest("hex");
}

export function encodeSession(id: string): string {
  return `${id}.${sign(id)}`;
}

export function decodeSession(raw: string | undefined): string | null {
  if (!raw) return null;
  const [id, signature] = raw.split(".");
  if (!id || !signature) return null;
  const expected = sign(id);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return id;
}

export async function getOrCreateSessionId(): Promise<string> {
  const store = await cookies();
  const existing = decodeSession(store.get(COOKIE)?.value);
  if (existing) return existing;
  const id = randomUUID();
  store.set(COOKIE, encodeSession(id), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return id;
}

export function hashIdentifier(value: string): string {
  return createHmac("sha256", getConfig().rateLimitSecret).update(value).digest("hex");
}
