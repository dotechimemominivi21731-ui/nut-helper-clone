// Generate an ECDSA P-256 keypair for signing module packages.
// Run ONCE on a trusted machine (never on a shared server):
//   deno run --allow-write signing/generate_keys.ts
// Output:
//   signing/private-key.jwk  (SECRET — never commit, never upload, back up offline)
//   signing/public-key.jwk   (safe to embed in the Android app + publish in the manifest)
// The public key is also printed in base64 so it can be pasted into the
// Android client's embedded key constant.

const pair = await crypto.subtle.generateKey(
  { name: "ECDSA", namedCurve: "P-256" },
  true,
  ["sign", "verify"],
);
const priv = await crypto.subtle.exportKey("jwk", pair.privateKey);
const pub = await crypto.subtle.exportKey("jwk", pair.publicKey);
await Deno.writeTextFile(
  new URL("./private-key.jwk", import.meta.url),
  JSON.stringify(priv, null, 2),
);
await Deno.writeTextFile(
  new URL("./public-key.jwk", import.meta.url),
  JSON.stringify(pub, null, 2),
);
const pubB64 = btoa(JSON.stringify(pub));
console.log("Private key -> signing/private-key.jwk  (KEEP SECRET, DO NOT COMMIT)");
console.log("Public key  -> signing/public-key.jwk");
console.log("Public key (base64, embed in Android client):");
console.log(pubB64);
