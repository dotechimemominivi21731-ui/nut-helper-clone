// PlantHelper backend — Deno Deploy entry point.
//
// Endpoints (all JSON, envelope {ok, data} / {ok:false, error}):
//   GET  /api/health
//   POST /api/license/activate {device_id, code}
//   POST /api/license/verify   {device_id}
//   GET  /api/license/account?device_id=
//   GET  /api/modules/manifest
//   GET  /api/modules/:id
//   POST /api/cloud-run {module_id, params}   (stub: queues, never executes code)
//
// Env vars (Deno Deploy dashboard -> Settings -> Environment Variables):
//   LICENSE_SECRET             (required for /license/*)
//   SUPABASE_URL               (optional; without it, license state is
//   SUPABASE_SERVICE_ROLE_KEY   HMAC-only and the module manifest falls
//                               back to the built-in template module)
//   SUPABASE_STORAGE_BUCKET    (default "modules")

import { computeCode, verifyCode } from "./license.ts";
import { envelope, jsonError, readJson, RateLimiter } from "./util.ts";
import {
  getSupabaseConfig,
  listModules,
  getModule,
  upsertLicense,
  getLicense,
  touchDevice,
  publicStorageUrl,
  type ModuleRow,
} from "./supabase.ts";
import { CATALOG } from "../modules/catalog.ts";

const limiter = new RateLimiter(30, 60_000);

// In-memory cloud-run job board (stub only — jobs are never executed here).
const jobs = new Map<string, { module_id: string; params: Record<string, unknown>; status: string; created_at: string }>();

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("cf-connecting-ip") ?? "unknown";
}

function isValidDeviceId(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0 && v.trim().length <= 128;
}

/** Fallback manifest: the one implemented template module plus the
 * placeholder catalog built from feature-names.txt (2160 UI strings).
 * Every catalog entry is status "placeholder" — no execution logic yet. */
function catalogManifest(): Record<string, unknown>[] {
  const template = {
    id: "daily-checklist",
    name: "每日任务清单",
    version: "0.1.0",
    sha256: "",
    signature: null,
    download_url: null,
    status: "template",
    risk: "low",
    risk_note: "纯数据清单，不改游戏数据。",
    evidence_count: 1,
    note: "Template with real JSON data (modules/daily-checklist/). Publish a signed build to replace this entry.",
  };
  const placeholders = CATALOG.map((m) => ({
    id: m.id,
    name: m.name,
    version: m.version,
    sha256: "",
    signature: null,
    download_url: null,
    status: m.status,
    risk: m.risk,
    risk_note: m.risk_note,
    evidence_count: m.evidence_count,
    note: m.note ?? "Placeholder only — real execution logic to be implemented per module. No game interfaces invented.",
  }));
  return [template, ...placeholders];
}

function moduleToManifestEntry(row: ModuleRow, cfg: ReturnType<typeof getSupabaseConfig>): Record<string, unknown> {
  const bucket = (globalThis as unknown as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get("SUPABASE_STORAGE_BUCKET") ?? "modules";
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    sha256: row.sha256,
    signature: row.signature,
    download_url: row.storage_path && cfg ? publicStorageUrl(cfg, bucket, row.storage_path) : null,
  };
}

async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  if (!limiter.allow(clientIp(req))) {
    return jsonError("rate limit exceeded: max 30 requests/minute", 429);
  }

  try {
    // ---- health ---------------------------------------------------------
    if (req.method === "GET" && path === "/api/health") {
      const cfg = getSupabaseConfig();
      return envelope(true, {
        status: "ok",
        service: "plant-helper-backend",
        time: new Date().toISOString(),
        supabase_configured: cfg !== null,
        license_configured: (() => {
          try {
            const env = (globalThis as unknown as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env;
            return Boolean(env?.get("LICENSE_SECRET"));
          } catch { return false; }
        })(),
      });
    }

    // ---- license: activate ----------------------------------------------
    if (req.method === "POST" && path === "/api/license/activate") {
      const body = await readJson(req);
      if (!body || !isValidDeviceId(body.device_id) || typeof body.code !== "string") {
        return jsonError("device_id and code are required", 400);
      }
      const deviceId = (body.device_id as string).trim();
      const ok = await verifyCode(deviceId, body.code as string);
      if (!ok) return envelope(false, undefined, "invalid activation code", 403);
      const cfg = getSupabaseConfig();
      if (cfg) {
        try {
          await upsertLicense(cfg, deviceId, (body.code as string).trim().toUpperCase());
          await touchDevice(cfg, deviceId);
        } catch (e) {
          return jsonError(`license verified but could not be recorded: ${(e as Error).message}`, 500);
        }
      }
      return envelope(true, { device_id: deviceId, activated: true, persisted: cfg !== null });
    }

    // ---- license: verify -------------------------------------------------
    if (req.method === "POST" && path === "/api/license/verify") {
      const body = await readJson(req);
      if (!body || !isValidDeviceId(body.device_id)) {
        return jsonError("device_id is required", 400);
      }
      const deviceId = (body.device_id as string).trim();
      const cfg = getSupabaseConfig();
      if (cfg) {
        const row = await getLicense(cfg, deviceId).catch(() => null);
        return envelope(true, { device_id: deviceId, activated: row?.status === "active" });
      }
      // No database: the server cannot remember activations, so the app
      // must call /activate with its code each time. Report honestly.
      return envelope(true, {
        device_id: deviceId,
        activated: false,
        note: "no database configured; use POST /api/license/activate with the device code",
      });
    }

    // ---- license: account ------------------------------------------------
    if (req.method === "GET" && path === "/api/license/account") {
      const deviceId = url.searchParams.get("device_id") ?? "";
      if (!isValidDeviceId(deviceId)) return jsonError("device_id query param is required", 400);
      const cfg = getSupabaseConfig();
      if (!cfg) {
        return envelope(true, { device_id: deviceId.trim(), status: "unknown", activated: false, note: "no database configured" });
      }
      const row = await getLicense(cfg, deviceId.trim()).catch(() => null);
      if (!row) return envelope(true, { device_id: deviceId.trim(), status: "none", activated: false });
      return envelope(true, {
        device_id: row.device_id,
        status: row.status,
        activated: row.status === "active",
        activated_at: row.activated_at,
      });
    }

    // ---- modules: manifest ------------------------------------------------
    if (req.method === "GET" && path === "/api/modules/manifest") {
      const cfg = getSupabaseConfig();
      if (cfg) {
        const rows = await listModules(cfg).catch(() => null);
        if (rows && rows.length > 0) {
          return envelope(true, { modules: rows.map((r) => moduleToManifestEntry(r, cfg)), source: "supabase" });
        }
      }
      return envelope(true, { modules: catalogManifest(), source: "catalog" });
    }

    // ---- modules: single ---------------------------------------------------
    if (req.method === "GET" && path.startsWith("/api/modules/")) {
      const id = decodeURIComponent(path.slice("/api/modules/".length)).split("/")[0];
      if (!id) return jsonError("module id is required", 400);
      const cfg = getSupabaseConfig();
      if (cfg) {
        const row = await getModule(cfg, id).catch(() => null);
        if (row) return envelope(true, { ...moduleToManifestEntry(row, cfg), source: "supabase" });
      }
      if (id === "daily-checklist") {
        return envelope(true, { ...catalogManifest()[0], source: "catalog" });
      }
      const found = CATALOG.find((m) => m.id === id);
      if (found) {
        return envelope(true, {
          id: found.id,
          name: found.name,
          version: found.version,
          sha256: "",
          signature: null,
          download_url: null,
          status: found.status,
          risk: found.risk,
          risk_note: found.risk_note,
          evidence_count: found.evidence_count,
          evidence: found.evidence,
          note: found.note ?? "Placeholder only — real execution logic to be implemented per module. No game interfaces invented.",
          source: "catalog",
        });
      }
      return jsonError(`module not found: ${id}`, 404);
    }

    // ---- cloud-run (stub) ---------------------------------------------------
    if (req.method === "POST" && path === "/api/cloud-run") {
      const body = await readJson(req);
      if (!body || typeof body.module_id !== "string" || !body.module_id.trim()) {
        return jsonError("module_id is required", 400);
      }
      if (body.params !== undefined && (typeof body.params !== "object" || body.params === null || Array.isArray(body.params))) {
        return jsonError("params must be a JSON object", 400);
      }
      const jobId = crypto.randomUUID();
      jobs.set(jobId, {
        module_id: (body.module_id as string).trim(),
        params: (body.params as Record<string, unknown>) ?? {},
        status: "queued",
        created_at: new Date().toISOString(),
      });
      return envelope(true, {
        job_id: jobId,
        status: "queued",
        note: "Stub only: jobs are queued and never executed on this backend. Real execution is a later milestone and will run only allow-listed, signed modules.",
      });
    }

    if (req.method === "GET" && path.startsWith("/api/cloud-run/")) {
      const jobId = decodeURIComponent(path.slice("/api/cloud-run/".length)).split("/")[0];
      const job = jobs.get(jobId);
      if (!job) return jsonError(`job not found: ${jobId}`, 404);
      return envelope(true, { job_id: jobId, ...job });
    }

    return jsonError(`not found: ${req.method} ${path}`, 404);
  } catch (e) {
    return jsonError(`internal error: ${(e as Error).message}`, 500);
  }
}

// Deno Deploy entry point. Under Node (tests) this file is imported with a
// stubbed globalThis.Deno, so guard the serve call.
const denoGlobal = (globalThis as unknown as { Deno?: { serve(h: (req: Request) => Promise<Response> | Response): unknown } }).Deno;
if (denoGlobal && typeof denoGlobal.serve === "function") {
  denoGlobal.serve(handler);
}

export { handler };
export { computeCode };
