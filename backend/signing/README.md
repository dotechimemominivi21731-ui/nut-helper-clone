# Module signing — how it works

```
build module zip
      │  (zip the module/ directory)
      ▼
SHA-256 over the raw zip bytes        ──►  manifest.sha256
      │
ECDSA P-256 sign the SAME raw bytes   ──►  manifest.signature (base64)
  with signing/private-key.jwk
      │
publish: upload zip to Supabase Storage bucket "modules"
         insert/update row in public.modules (id, name, version,
         sha256, signature, storage_path, enabled=true)
      │
Android client (later milestone):
  GET /api/modules/manifest → pick module → download zip from the
  Supabase public URL → SHA-256 the bytes, compare with manifest.sha256
  → verify manifest.signature with the PUBLIC key embedded in the app
  → only if BOTH pass, unzip and load the module. Otherwise refuse.
```

## Why two checks?

- **SHA-256 alone** proves the file was not corrupted or tampered with
  *in transit*, but anyone can recompute a hash for a modified file.
- **The signature** proves the file was signed by whoever holds the
  private key — i.e. the publisher. An attacker who swaps the zip on
  the CDN cannot forge a valid signature without the private key.

## Key handling (read this before you generate keys)

1. Run `deno run --allow-write signing/generate_keys.ts` **once**, on a
   machine you trust. It writes:
   - `signing/private-key.jwk` — **SECRET**. Never commit it, never
     upload it to Deno Deploy / Supabase / GitHub. Back it up offline
     (e.g. an encrypted USB stick). If it leaks, generate a new pair,
     re-sign every module, and ship an app update with the new public key.
   - `signing/public-key.jwk` — safe to publish. Its base64 form is
     printed for pasting into the Android client's embedded key constant.
2. This repo ships with a `.gitignore` that excludes `private-key.jwk`
   and any `.env` file. Check `git status` before every commit.
3. If you lose the private key you cannot sign new module versions
   under the old public key — you must rotate keys and update the app.
4. Signing is done locally with `signing/sign.ts`; the private key is
   never sent to Deno Deploy or Supabase.

## Publishing a module (checklist)

1. Zip the module directory: `zip -r daily-checklist-0.1.0.zip modules/daily-checklist/`
2. Sign it: `deno run --allow-read --allow-write signing/sign.ts daily-checklist-0.1.0.zip`
   (writes `.sha256` and `.sig` next to the zip)
3. Upload the zip to Supabase Storage bucket `modules` (path e.g.
   `daily-checklist/0.1.0.zip`), public read.
4. Insert/update the row in `public.modules` with the sha256 + signature
   from step 2 and `storage_path = 'daily-checklist/0.1.0.zip'`.
5. `GET /api/modules/manifest` should now list it; download and verify
   with `signing/verify_snippet.ts` before telling the app to load it.
