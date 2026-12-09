// Sign a module package zip with the ECDSA P-256 private key.
// Usage:
//   deno run --allow-read --allow-write signing/sign.ts <module.zip> [private-key.jwk]
// Output: <module.zip>.sha256  (hex digest of the zip)
//         <module.zip>.sig     (base64 ECDSA signature over the raw zip bytes)
// The manifest row for the module must carry exactly this sha256 and sig;
// the Android client verifies both before loading (see verify_snippet.ts).
// Signing input is the zip FILE BYTES (not the hex string).

const zipPath = Deno.args[0];
const keyPath = Deno.args[1] ?? new URL("./private-key.jwk", import.meta.url).pathname;
if (!zipPath) {
  console.error("Usage: deno run --allow-read --allow-write signing/sign.ts <module.zip> [private-key.jwk]");
  Deno.exit(1);
}
const zipBytes = await Deno.readFile(zipPath);
const digest = await crypto.subtle.digest("SHA-256", zipBytes);
const shaHex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");

const jwk = JSON.parse(await Deno.readTextFile(keyPath));
const priv = await crypto.subtle.importKey(
  "jwk",
  jwk,
  { name: "ECDSA", namedCurve: "P-256" },
  false,
  ["sign"],
);
const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, zipBytes);
const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig)));

await Deno.writeTextFile(`${zipPath}.sha256`, shaHex + "\n");
await Deno.writeTextFile(`${zipPath}.sig`, sigB64 + "\n");
console.log(`sha256: ${shaHex}`);
console.log(`sig (base64): ${sigB64}`);
console.log(`wrote ${zipPath}.sha256 and ${zipPath}.sig`);
