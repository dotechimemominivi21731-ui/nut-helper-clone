// supabase/functions/plant-helper/license.ts
var PREFIX = "PH-";
function getSecret() {
  const env = globalThis.Deno?.env;
  const secret = env?.get("LICENSE_SECRET") ?? globalThis.process?.env?.LICENSE_SECRET;
  if (!secret) throw new Error("LICENSE_SECRET is not configured on the server");
  return secret;
}
async function computeCode(deviceId, secret) {
  const id = String(deviceId || "").trim();
  const key = String(secret ?? getSecret()).trim();
  if (!id || !key) throw new Error("device_id and secret must not be empty");
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(id));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const body = hex.slice(0, 16).toUpperCase();
  return PREFIX + (body.match(/.{1,4}/g) ?? []).join("-");
}
function normalizeCode(code) {
  return String(code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}
async function verifyCode(deviceId, code, secret) {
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

// supabase/functions/plant-helper/util.ts
function envelope(ok, data, error, status = 200) {
  const body = ok ? { ok: true, data } : { ok: false, error: error ?? "unknown error" };
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}
function jsonError(message, status = 400) {
  return envelope(false, void 0, message, status);
}
async function readJson(req) {
  try {
    const text = await req.text();
    if (!text.trim()) return null;
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}
var RateLimiter = class {
  hits = /* @__PURE__ */ new Map();
  limit;
  windowMs;
  constructor(limit = 30, windowMs = 6e4) {
    this.limit = limit;
    this.windowMs = windowMs;
  }
  allow(key) {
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
};

// supabase/functions/plant-helper/supabase.ts
function getSupabaseConfig() {
  const env = globalThis.Deno?.env;
  const proc = globalThis.process?.env;
  const url = env?.get("SUPABASE_URL") ?? proc?.SUPABASE_URL;
  const key = env?.get("SUPABASE_SERVICE_ROLE_KEY") ?? proc?.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ""), serviceRoleKey: key };
}
function publicStorageUrl(cfg, bucket, path) {
  return `${cfg.url}/storage/v1/object/public/${bucket}/${path}`;
}
async function rest(cfg, method, path, body) {
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: cfg.serviceRoleKey,
      Authorization: `Bearer ${cfg.serviceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: body === void 0 ? void 0 : JSON.stringify(body)
  });
  if (!res.ok) {
    const text2 = await res.text().catch(() => "");
    throw new Error(`Supabase ${method} ${path} failed (${res.status}): ${text2.slice(0, 200)}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
async function listModules(cfg) {
  const rows = await rest(cfg, "GET", "modules?enabled=eq.true&order=id.asc");
  return Array.isArray(rows) ? rows : [];
}
async function getModule(cfg, id) {
  const rows = await rest(cfg, "GET", `modules?id=eq.${encodeURIComponent(id)}&enabled=eq.true`);
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}
async function upsertLicense(cfg, deviceId, code) {
  await rest(cfg, "POST", "licenses?on_conflict=device_id", {
    device_id: deviceId,
    code,
    status: "active",
    activated_at: (/* @__PURE__ */ new Date()).toISOString()
  });
}
async function getLicense(cfg, deviceId) {
  const rows = await rest(
    cfg,
    "GET",
    `licenses?device_id=eq.${encodeURIComponent(deviceId)}&select=device_id,code,status,activated_at`
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}
async function touchDevice(cfg, deviceId) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  try {
    await rest(cfg, "POST", "devices?on_conflict=device_id", {
      device_id: deviceId,
      first_seen: now,
      last_seen: now
    });
  } catch {
  }
}

// supabase/functions/plant-helper/catalog.ts
var CATALOG = [
  {
    "id": "daily-oneclick",
    "name": "\u4E00\u952E\u65E5\u5E38",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u6279\u91CF\u9886\u53D6\u7C7B\u64CD\u4F5C\uFF0C\u539F\u8F6F\u4EF6\u672A\u5728\u8BE5\u7C7B\u65C1\u6807\u6CE8\u5FC5\u7136\u5C01\u53F7\uFF0C\u4F46\u540C\u7C7B\u81EA\u52A8\u5316\u64CD\u4F5C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 7,
    "evidence": [
      "\u4E00\u952E\u65E5\u5E38",
      "\u539F\u6728\u4E16\u754C\u4EFB\u52A1\u5168\u9886\u53D6"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "currency-farming",
    "name": "\u5237\u5E01/\u5237\u5206",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "high",
    "risk_note": "\u6D89\u53CA\u8D27\u5E01/\u5206\u6570\u6570\u503C\uFF0C\u539F\u8F6F\u4EF6\u540C\u7C7B\u5B57\u7B26\u4E32\u65C1\u51FA\u73B0\u5C01\u53F7\u8B66\u544A\uFF0C\u98CE\u9669\u9AD8\u3002",
    "evidence_count": 16,
    "evidence": [
      "\u5237\u5E01",
      "\u5237\u5206",
      "\u4E0D\u5B9A\u699C\u5237\u5206"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "save-tools",
    "name": "\u5B58\u6863\u5DE5\u5177",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u539F\u8F6F\u4EF6\u5B57\u7B26\u4E32\u4E2D\u5728\u5B58\u6863\u76F8\u5173\u4F4D\u7F6E\u51FA\u73B0\u201C\u5B58\u5728\u5C01\u53F7\u98CE\u9669\u201D\u3002",
    "evidence_count": 17,
    "evidence": [
      "\u5B58\u6863\u5DE5\u5177",
      "\u5B58\u6863\u67E5\u8BE2",
      "\u597D\u6E38\u5FEB\u7206\u72EC\u7ACB\u5B58\u6863"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "world-save",
    "name": "\u4E16\u754C\u5B58\u6863",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u63D0\u524D\u9886\u53D6\u7C7B\u64CD\u4F5C\uFF0C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 6,
    "evidence": [
      "\u4E16\u754C\u5B58\u6863\u5DE5\u5177",
      "\u4E16\u754C\u89E3\u9501\u690D\u7269\u9886\u53D6",
      "\u4E16\u754C\u5173\u5361\u94BB\u77F3\u63D0\u524D\u9886\u53D6"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "redeem-codes",
    "name": "\u5151\u6362\u7801",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u6279\u91CF\u9886\u53D6\u5151\u6362\u7801\uFF0C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 13,
    "evidence": [
      "\u5151\u6362\u7801",
      "\u5151\u6362\u7801\u9886\u53D6",
      "\u5151\u6362\u7801\u9886\u53D6\u5B8C\u6210"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "monthly-signin",
    "name": "\u6BCF\u6708\u7B7E\u5230",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u6279\u91CF\u7B7E\u5230\u9886\u53D6\uFF0C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 8,
    "evidence": [
      "\u6BCF\u6708\u7B7E\u5230",
      "\u6BCF\u6708\u7B7E\u5230\u5168\u9886"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "treasure-draw",
    "name": "\u79D8\u5B9D/\u9650\u65F6\u5B9D\u7269\u62BD\u5956",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u62BD\u5956\u7ED3\u679C\u7C7B\u64CD\u4F5C\uFF0C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 40,
    "evidence": [
      "\u79D8\u5B9D",
      "\u9650\u65F6\u5B9D\u7269",
      "\u5956\u6C60"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "penny-pursuit",
    "name": "\u6F58\u59AE\u8FFD\u51FB",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u6A21\u5F0F\u5956\u52B1\u7C7B\u64CD\u4F5C\uFF0C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 2,
    "evidence": [
      "\u6F58\u59AE\u8FFD\u51FB"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "pvp-duo",
    "name": "\u53CC\u4EBA\u5BF9\u6218",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "high",
    "risk_note": "\u539F\u8F6F\u4EF6\u5B57\u7B26\u4E32\u4E2D\u5728\u53CC\u4EBA/\u5BF9\u6218\u76F8\u5173\u4F4D\u7F6E\u51FA\u73B0\u201C\u53CA\u4EE5\u4E0A\u5FC5\u7136\u5C01\u53F7\u201D\u201C\u5C06\u5BFC\u81F4\u5C01\u53F7\u201D\uFF0C\u98CE\u9669\u6700\u9AD8\u3002",
    "evidence_count": 7,
    "evidence": [
      "\u53CC\u4EBA\u5BF9\u51B3",
      "\u53CC\u4EBA\u6392\u4F4D\u5956\u52B1\u9886\u53D6",
      "\u53CC\u4EBA\u50F5\u5C38\u4E00\u952E\u6FC0\u6D3B\u5E76\u5347\u9636"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "family-affixes",
    "name": "\u5BB6\u65CF\u8BCD\u6761",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u6570\u503C\u8C03\u6574\u7C7B\u64CD\u4F5C\uFF0C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 27,
    "evidence": [
      "\u5BB6\u65CF",
      "\u5BB6\u65CF\u6570\u503C\u81EA\u67E5",
      "\u4E0A\u4E0B\u8BCD\u6761"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "plant-ascend",
    "name": "\u690D\u7269\u5347\u9636\u4E0E\u8F6C\u57FA\u56E0",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u5347\u9636/\u8F6C\u57FA\u56E0\u6570\u503C\u7C7B\u64CD\u4F5C\uFF0C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 9,
    "evidence": [
      "\u5347\u9636\u4E0E\u8F6C\u57FA\u56E0",
      "\u5347\u9636\u50F5\u5C38"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "pendant-craft",
    "name": "\u6302\u4EF6\u5408\u6210\u552E\u5356",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u6E05\u5355\u4E2D\u4EC5\u51FA\u73B0\u201C\u6302\u4EF6\u201D\u201C\u6302\u4EF6\u6570\u91CF\u201D\u7B49\u8BCD\uFF0C\u5408\u6210\u4E0E\u552E\u5356\u7684\u5177\u4F53\u903B\u8F91\u672A\u5728\u6E05\u5355\u4E2D\u51FA\u73B0\uFF0C\u5148\u5360\u4F4D\u3002",
    "evidence_count": 12,
    "evidence": [
      "\u6302\u4EF6",
      "\u6302\u4EF6\u6570\u91CF"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "collection",
    "name": "\u85CF\u54C1",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "high",
    "risk_note": "\u201C\u4E00\u952E\u5237\u5B8C\u85CF\u54C1\u201D\u5C5E\u4E8E\u6279\u91CF\u5237\u53D6\uFF0C\u98CE\u9669\u9AD8\u3002",
    "evidence_count": 10,
    "evidence": [
      "\u85CF\u54C1",
      "\u4E00\u952E\u5237\u5B8C\u85CF\u54C1"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "endless-shop",
    "name": "\u65E0\u5C3D\u5546\u5E97",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u5546\u5E97\u5237\u65B0\u4E0E\u4EFB\u52A1\u9886\u53D6\u7C7B\u64CD\u4F5C\uFF0C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 7,
    "evidence": [
      "\u65E0\u5C3D\u5546\u5E97",
      "\u65E0\u5C3D\u5546\u5E97\u5E7F\u544A\u5237\u65B0",
      "\u65E0\u5C3D\u4EFB\u52A1"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "zombie-boss",
    "name": "\u50F5\u535A",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u6311\u6218\u4FDD\u5E95\u4E0E\u80FD\u91CF\u7C7B\u64CD\u4F5C\uFF0C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 7,
    "evidence": [
      "\u50F5\u535A",
      "\u50F5\u535A\u5173\u5361",
      "\u50F5\u535A\u6311\u6218\u4FDD\u5E95"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "dave-treasure",
    "name": "\u6234\u592B\u5B9D\u85CF",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u5B9D\u85CF\u9886\u53D6\u7C7B\u64CD\u4F5C\uFF0C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 3,
    "evidence": [
      "\u6234\u592B\u5B9D\u85CF\u9886\u53D6",
      "\u6234\u592B\u53A8\u623F\u6BCF\u65E5"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "memory-journey",
    "name": "\u56DE\u5FC6\u4E4B\u65C5",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u6A21\u5F0F\u5956\u52B1\u7C7B\u64CD\u4F5C\uFF0C\u5B58\u5728\u88AB\u68C0\u6D4B\u98CE\u9669\u3002",
    "evidence_count": 2,
    "evidence": [
      "\u56DE\u5FC6\u4E4B\u65C5",
      "\u56DE\u5FC6\u4E4B\u65C5\u6A21\u5F0F\u5956\u52B1"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "channel-login",
    "name": "\u6E20\u9053\u767B\u5F55",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "low",
    "risk_note": "\u4EC5\u505A\u5404\u6E20\u9053\u8D26\u53F7\u767B\u5F55\u4E2D\u8F6C\uFF0C\u4E0D\u6539\u6E38\u620F\u6570\u636E\uFF1B\u4F46\u767B\u5F55\u672C\u8EAB\u4ECD\u9700\u9075\u5B88\u5404\u6E20\u9053\u6761\u6B3E\u3002",
    "evidence_count": 85,
    "evidence": [
      "\u5C0F\u7C73",
      "\u534E\u4E3A",
      "\u8363\u8000",
      "\u4E5D\u6E38",
      "\u5E94\u7528\u5B9D",
      "\u4E09\u661F",
      "\u8054\u60F3"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)",
    "note": "4399\u3001vivo\u3001TapTap \u4E09\u4E2A\u6E20\u9053\u672A\u5728 feature-names.txt \u4E2D\u51FA\u73B0\uFF0C\u4EC5\u89C1\u4E8E\u539F\u8F6F\u4EF6\u7F51\u5173\u63A5\u53E3\u8DEF\u5F84\uFF08/api/4399\u3001/api/vivo\u3001/api/taptap\uFF09\uFF0C\u6545\u5217\u4E3A\u5F85\u6838\u5B9E\u6E20\u9053\uFF0C\u5148\u5360\u4F4D\uFF0C\u4E0D\u7F16\u9020\u5176\u767B\u5F55\u6D41\u7A0B\u3002"
  },
  {
    "id": "cloud-run",
    "name": "\u4E91\u7AEF\u8FD0\u884C",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "medium",
    "risk_note": "\u4E91\u7AEF\u4EE3\u8DD1\u4EFB\u52A1\uFF0C\u98CE\u9669\u53D6\u51B3\u4E8E\u6240\u8DD1\u4EFB\u52A1\u672C\u8EAB\u3002",
    "evidence_count": 5,
    "evidence": [
      "\u4E91\u7AEF\u8FD0\u884C",
      "\u8BBE\u7F6E\u4E91\u7AEF\u8FD0\u884C\u8BA1\u5212",
      "\u9ED8\u8BA4\u4E91\u7AEF\u8FD0\u884C"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  },
  {
    "id": "task-overlay",
    "name": "\u4EFB\u52A1\u6D6E\u7A97",
    "version": "0.1.0",
    "status": "placeholder",
    "risk": "low",
    "risk_note": "\u7EAF\u754C\u9762\u6D6E\u7A97\uFF0C\u4E0D\u6539\u6E38\u620F\u6570\u636E\u3002",
    "evidence_count": 5,
    "evidence": [
      "\u4EFB\u52A1\u6D6E\u7A97",
      "\u4EFB\u52A1\u6D6E\u7A97\u5DF2\u5F00\u542F"
    ],
    "source": "feature-names.txt (2160 \u6761\u539F\u59CB APK \u58F3\u5185\u53EF\u8BFB\u4E2D\u6587\u5B57\u7B26\u4E32)"
  }
];

// supabase/functions/plant-helper/main.ts
var limiter = new RateLimiter(30, 6e4);
var jobs = /* @__PURE__ */ new Map();
function clientIp(req) {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("cf-connecting-ip") ?? "unknown";
}
function isValidDeviceId(v) {
  return typeof v === "string" && v.trim().length > 0 && v.trim().length <= 128;
}
function catalogManifest() {
  const template = {
    id: "daily-checklist",
    name: "\u6BCF\u65E5\u4EFB\u52A1\u6E05\u5355",
    version: "0.1.0",
    sha256: "",
    signature: null,
    download_url: null,
    status: "template",
    risk: "low",
    risk_note: "\u7EAF\u6570\u636E\u6E05\u5355\uFF0C\u4E0D\u6539\u6E38\u620F\u6570\u636E\u3002",
    evidence_count: 1,
    note: "Template with real JSON data (modules/daily-checklist/). Publish a signed build to replace this entry."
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
    note: m.note ?? "Placeholder only \u2014 real execution logic to be implemented per module. No game interfaces invented."
  }));
  return [template, ...placeholders];
}
function moduleToManifestEntry(row, cfg) {
  const bucket = globalThis.Deno?.env.get("SUPABASE_STORAGE_BUCKET") ?? "modules";
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    sha256: row.sha256,
    signature: row.signature,
    download_url: row.storage_path && cfg ? publicStorageUrl(cfg, bucket, row.storage_path) : null
  };
}
async function handler(req) {
  const url = new URL(req.url);
  const path = url.pathname;
  if (!limiter.allow(clientIp(req))) {
    return jsonError("rate limit exceeded: max 30 requests/minute", 429);
  }
  try {
    if (req.method === "GET" && path === "/api/health") {
      const cfg = getSupabaseConfig();
      return envelope(true, {
        status: "ok",
        service: "plant-helper-backend",
        time: (/* @__PURE__ */ new Date()).toISOString(),
        supabase_configured: cfg !== null,
        license_configured: (() => {
          try {
            const env = globalThis.Deno?.env;
            return Boolean(env?.get("LICENSE_SECRET"));
          } catch {
            return false;
          }
        })()
      });
    }
    if (req.method === "POST" && path === "/api/license/activate") {
      const body = await readJson(req);
      if (!body || !isValidDeviceId(body.device_id) || typeof body.code !== "string") {
        return jsonError("device_id and code are required", 400);
      }
      const deviceId = body.device_id.trim();
      const ok = await verifyCode(deviceId, body.code);
      if (!ok) return envelope(false, void 0, "invalid activation code", 403);
      const cfg = getSupabaseConfig();
      if (cfg) {
        try {
          await upsertLicense(cfg, deviceId, body.code.trim().toUpperCase());
          await touchDevice(cfg, deviceId);
        } catch (e) {
          return jsonError(`license verified but could not be recorded: ${e.message}`, 500);
        }
      }
      return envelope(true, { device_id: deviceId, activated: true, persisted: cfg !== null });
    }
    if (req.method === "POST" && path === "/api/license/verify") {
      const body = await readJson(req);
      if (!body || !isValidDeviceId(body.device_id)) {
        return jsonError("device_id is required", 400);
      }
      const deviceId = body.device_id.trim();
      const cfg = getSupabaseConfig();
      if (cfg) {
        const row = await getLicense(cfg, deviceId).catch(() => null);
        return envelope(true, { device_id: deviceId, activated: row?.status === "active" });
      }
      return envelope(true, {
        device_id: deviceId,
        activated: false,
        note: "no database configured; use POST /api/license/activate with the device code"
      });
    }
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
        activated_at: row.activated_at
      });
    }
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
          note: found.note ?? "Placeholder only \u2014 real execution logic to be implemented per module. No game interfaces invented.",
          source: "catalog"
        });
      }
      return jsonError(`module not found: ${id}`, 404);
    }
    if (req.method === "POST" && path === "/api/cloud-run") {
      const body = await readJson(req);
      if (!body || typeof body.module_id !== "string" || !body.module_id.trim()) {
        return jsonError("module_id is required", 400);
      }
      if (body.params !== void 0 && (typeof body.params !== "object" || body.params === null || Array.isArray(body.params))) {
        return jsonError("params must be a JSON object", 400);
      }
      const jobId = crypto.randomUUID();
      jobs.set(jobId, {
        module_id: body.module_id.trim(),
        params: body.params ?? {},
        status: "queued",
        created_at: (/* @__PURE__ */ new Date()).toISOString()
      });
      return envelope(true, {
        job_id: jobId,
        status: "queued",
        note: "Stub only: jobs are queued and never executed on this backend. Real execution is a later milestone and will run only allow-listed, signed modules."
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
    return jsonError(`internal error: ${e.message}`, 500);
  }
}

// supabase/functions/plant-helper/index.ts
var PREFIX2 = "/plant-helper";
Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (url.pathname === PREFIX2 || url.pathname.startsWith(PREFIX2 + "/")) {
    url.pathname = url.pathname.slice(PREFIX2.length) || "/";
    return handler(new Request(url.toString(), req));
  }
  return handler(req);
});
