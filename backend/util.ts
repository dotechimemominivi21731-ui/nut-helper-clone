// Shared helpers for the PlantHelper backend (Deno Deploy).
// Pure WebCrypto / fetch only — no Deno-only APIs, so this file can also
// be type-checked and unit-tested under Node 24 (type stripping).

export type Json = Record<string, unknown> | unknown[] | string | number | boolean | null;

export function envelope(ok: boolean, data?: Json, error?: string, status = 200): Response {
  const body = ok ? { ok: true, data } : { ok: false, error: error ?? "unknown error" };
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export function jsonError(message: string, status = 400): Response {
  return envelope(false, undefined, message, status);
}

/** Parse a JSON request body. Returns null on empty/invalid body. */
export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await req.text();
    if (!text.trim()) return null;
    const parsed: unknown = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Constant-time-ish string comparison for short secrets/codes. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** In-memory fixed-window rate limiter: `limit` requests per `windowMs` per key (IP). */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  private limit: number;
  private windowMs: number;
  constructor(limit = 30, windowMs = 60_000) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  allow(key: string): boolean {
    const now = Date.now();
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length >= this.limit) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    return true;
  }
}
