# Example module: daily-checklist (template)

A harmless, data-only feature module that shows the shape a real module
takes. It is a JSON data pack: the app downloads it, verifies
SHA-256 + ECDSA signature (see `backend/signing/`), unzips it, reads
`module.json` for metadata and renders `data.json` as a checklist the
user ticks off locally.

It deliberately does **not**:

- read or write game memory,
- modify the game client or its files,
- automate gameplay, or
- bypass any login, payment, or anti-cheat protection.

To publish it for real: zip this directory, sign it with
`backend/signing/sign.ts`, upload the zip to the Supabase Storage bucket
`modules`, and insert/update the row in `public.modules` with the
sha256 + signature (see `backend/signing/README.md`).
