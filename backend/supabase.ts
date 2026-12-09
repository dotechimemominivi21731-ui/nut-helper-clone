// Minimal Supabase client for the backend (PostgREST over fetch).
// Server-side only: uses the SERVICE ROLE key, which must never be
// shipped to the app. If SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are
// not configured, every call returns null and the API falls back to
// in-memory/HMAC-only behaviour (documented in README.md).

export interface SupabaseConfig {
  url: string;
  serviceRoleKey: string;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const env = (globalThis as unknown as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env;
  const proc = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env;
  const url = env?.get("SUPABASE_URL") ?? proc?.SUPABASE_URL;
  const key = env?.get("SUPABASE_SERVICE_ROLE_KEY") ?? proc?.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ""), serviceRoleKey: key };
}

export function publicStorageUrl(cfg: SupabaseConfig, bucket: string, path: string): string {
  return `${cfg.url}/storage/v1/object/public/${bucket}/${path}`;
}

async function rest(
  cfg: SupabaseConfig,
  method: string,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: cfg.serviceRoleKey,
      Authorization: `Bearer ${cfg.serviceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Supabase ${method} ${path} failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export interface ModuleRow {
  id: string;
  name: string;
  version: string;
  sha256: string;
  signature: string | null;
  storage_path: string | null;
  enabled: boolean;
}

export async function listModules(cfg: SupabaseConfig): Promise<ModuleRow[]> {
  const rows = await rest(cfg, "GET", "modules?enabled=eq.true&order=id.asc") as ModuleRow[];
  return Array.isArray(rows) ? rows : [];
}

export async function getModule(cfg: SupabaseConfig, id: string): Promise<ModuleRow | null> {
  const rows = await rest(cfg, "GET", `modules?id=eq.${encodeURIComponent(id)}&enabled=eq.true`) as ModuleRow[];
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

export async function upsertLicense(
  cfg: SupabaseConfig,
  deviceId: string,
  code: string,
): Promise<void> {
  await rest(cfg, "POST", "licenses?on_conflict=device_id", {
    device_id: deviceId,
    code,
    status: "active",
    activated_at: new Date().toISOString(),
  });
}

export async function getLicense(
  cfg: SupabaseConfig,
  deviceId: string,
): Promise<{ device_id: string; code: string; status: string; activated_at: string | null } | null> {
  const rows = await rest(
    cfg,
    "GET",
    `licenses?device_id=eq.${encodeURIComponent(deviceId)}&select=device_id,code,status,activated_at`,
  ) as Array<{ device_id: string; code: string; status: string; activated_at: string | null }>;
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

export async function touchDevice(cfg: SupabaseConfig, deviceId: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    await rest(cfg, "POST", "devices?on_conflict=device_id", {
      device_id: deviceId,
      first_seen: now,
      last_seen: now,
    });
  } catch {
    // best-effort only; a failed touch must never break the request
  }
}
