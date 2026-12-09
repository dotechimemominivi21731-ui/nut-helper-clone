// Node-based test harness for the Deno backend (Deno is not installed here).
// Stubs globalThis.Deno (serve + env) then imports backend/main.ts and
// exercises every endpoint over the exported handler. Run:
//   LICENSE_SECRET=TEST-SECRET-1234 node tests/run_node_tests.mjs
import { strict as assert } from "node:assert";

process.env.LICENSE_SECRET ??= "TEST-SECRET-1234";

let capturedHandler = null;
globalThis.Deno = {
  serve(h) { capturedHandler = h; return {}; },
  env: { get: (k) => process.env[k] },
};

const main = await import("../backend/main.ts");
const { computeCode } = main;
const handler = capturedHandler ?? main.handler;
assert.ok(handler, "handler must be captured from Deno.serve stub");

const verify = await import("../backend/signing/verify_snippet.ts");

async function req(method, path, body) {
  const r = await handler(new Request(`https://test.local${path}`, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": "1.2.3.4" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  return { status: r.status, json: await r.json() };
}

let pass = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  pass++;
  console.log(`PASS ${name}`);
}

// 1. health
{
  const r = await req("GET", "/api/health");
  ok("health ok", r.status === 200 && r.json.ok && r.json.data.status === "ok");
  ok("health reports license configured", r.json.data.license_configured === true);
  ok("health reports supabase not configured", r.json.data.supabase_configured === false);
}

// 2. license code round-trip (test secret only)
const deviceId = "test-device-001";
const code = await computeCode(deviceId, "TEST-SECRET-1234");
ok("code format PH-XXXX-XXXX-XXXX-XXXX", /^PH-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(code));
console.log(`     test code for ${deviceId}: ${code}`);

{
  const r = await req("POST", "/api/license/activate", { device_id: deviceId, code });
  ok("activate with correct code", r.status === 200 && r.json.ok && r.json.data.activated === true);
}
{
  const r = await req("POST", "/api/license/activate", { device_id: deviceId, code: "PH-0000-0000-0000-0000" });
  ok("activate with wrong code -> 403", r.status === 403 && r.json.ok === false);
}
{
  const r = await req("POST", "/api/license/verify", { device_id: deviceId });
  ok("verify without DB reports not activated + note", r.status === 200 && r.json.data.activated === false);
}
{
  const r = await req("GET", `/api/license/account?device_id=${deviceId}`);
  ok("account without DB reports unknown", r.status === 200 && r.json.data.status === "unknown");
}

// 3. modules
{
  const r = await req("GET", "/api/modules/manifest");
  ok("manifest returns template + catalog", r.status === 200 && r.json.data.modules[0].id === "daily-checklist" && r.json.data.source === "catalog");
  ok("manifest has 21 entries (1 template + 20 catalog)", r.json.data.modules.length === 21);
  ok("all catalog entries are placeholders", r.json.data.modules.slice(1).every((m) => m.status === "placeholder"));
  ok("catalog includes high-risk pvp-duo", r.json.data.modules.some((m) => m.id === "pvp-duo" && m.risk === "high"));
}
{
  const r = await req("GET", "/api/modules/daily-checklist");
  ok("single template module", r.status === 200 && r.json.data.id === "daily-checklist");
}
{
  const r = await req("GET", "/api/modules/pvp-duo");
  ok("single catalog placeholder", r.status === 200 && r.json.data.id === "pvp-duo" && r.json.data.status === "placeholder");
}
{
  const r = await req("GET", "/api/modules/does-not-exist");
  ok("unknown module -> 404", r.status === 404);
}

// 4. cloud-run stub
let jobId;
{
  const r = await req("POST", "/api/cloud-run", { module_id: "daily-checklist", params: { a: 1 } });
  ok("cloud-run queues a job", r.status === 200 && r.json.data.status === "queued" && typeof r.json.data.job_id === "string");
  jobId = r.json.data.job_id;
}
{
  const r = await req("GET", `/api/cloud-run/${jobId}`);
  ok("cloud-run job lookup", r.status === 200 && r.json.data.status === "queued");
}
{
  const r = await req("POST", "/api/cloud-run", { params: {} });
  ok("cloud-run without module_id -> 400", r.status === 400);
}

// 5. ECDSA sign / verify round-trip (verify_snippet)
{
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pubJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const pub = await verify.importPublicKey(pubJwk);
  const bytes = new TextEncoder().encode("fake module zip bytes");
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, bytes);
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig)));
  const sha = await verify.sha256Hex(bytes);
  ok("verifyModulePackage accepts good package", await verify.verifyModulePackage(bytes, sha, sigB64, pub));
  const tampered = new TextEncoder().encode("fake module zip byteS");
  ok("verifyModulePackage rejects tampered bytes", !(await verify.verifyModulePackage(tampered, sha, sigB64, pub)));
}

// 6. rate limit (last: the shared limiter counts all requests above, so
//    hammer it with a different IP and expect a 429 within 31 requests)
{
  let saw429 = false;
  for (let i = 0; i < 35; i++) {
    const r = await handler(new Request("https://test.local/api/health", {
      headers: { "x-forwarded-for": "9.9.9.9" },
    }));
    if (r.status === 429) { saw429 = true; break; }
  }
  ok("rate limit triggers at 30 req/min per IP", saw429);
}

console.log(`\nAll ${pass} checks passed.`);
