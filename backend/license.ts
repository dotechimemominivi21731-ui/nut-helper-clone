// Device-bound activation codes for PlantHelper.
// Same HMAC-SHA256 pattern as the Ziwei offline-code system (see
// ~/workspace/ziwei-android/app/src/offline-code.js), but with a NEW
// prefix ("PH-") and a NEW secret that lives ONLY on the server
// (env var LICENSE_SECRET). The secret is never shipped inside the app,
// so unlike the Ziwei offline scheme an attacker cannot recompute codes
// by decompiling the APK — verification happens here, server-side.
//
// code = 'PH-' + first 16 hex chars of HMAC-SHA256(secret, deviceId),
// upper-cased, grouped in fours: PH-XXXX-XXXX-XXXX-XXXX
// The seller generates a code per device with scripts/gen_code.ts
// (needs LICENSE_SECRET); the buyer enters device_id + code once.

const PREFIX = "PH-";

function getSecret(): string {
  // Deno: Deno.env.get ; Node fallback: process.env (used only in tests).
  const env = (globalThis as unknown as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env;
  const secret = env?.get("LICENSE_SECRET") ?? (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env?.LICENSE_SECRET;
  if (!secret) throw new Error("LICENSE_SECRET is not configured on the server");
  return secret;
}

export async function computeCode(deviceId: string, secret?: string): Promise<string> {
  const id = String(deviceId || "").trim();
  const key = String(secret ?? getSecret()).trim();
  if (!id || !key) throw new Error("device_id and secret must not be empty");
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(id));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const body = hex.slice(0, 16).toUpperCase();
  return PREFIX + (body.match(/.{1,4}/g) ?? []).join("-");
}

export function normalizeCode(code: string): string {
  return String(code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** True when `code` is the correct code for `deviceId` under the server secret. */
export async function verifyCode(deviceId: string, code: string, secret?: string): Promise<boolean> {
  try {
    const expected = await computeCode(deviceId, secret);
    const a = normalizeCode(code);
    const b = normalizeCode(expected);
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  } catch {
    return false;
  }
}
