// Android-client verification snippet (Kotlin-friendly logic, written here
// in TypeScript so the flow can be tested on the backend first).
// The Android app will re-implement this with java.security (ECDSA P-256,
// "SHA256withECDSA") and MessageDigest SHA-256. The rules are identical:
//   1. Download module zip -> compute SHA-256 over the raw bytes.
//      It MUST equal manifest.sha256, else refuse to load.
//   2. Verify manifest.signature (base64 ECDSA signature over the raw zip
//      bytes) against the PUBLIC key embedded in the app. If it fails,
//      refuse to load — even if the sha256 matches (sha256 alone only
//      proves integrity, not authorship).
//   3. Only then unzip + load the module.

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function importPublicKey(publicKeyJwk: JsonWebKey): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    "jwk",
    publicKeyJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
}

/**
 * Verify a downloaded module package.
 * @param zipBytes raw bytes of the downloaded .zip
 * @param expectedSha256 hex digest from the manifest (lowercase)
 * @param signatureB64 base64 ECDSA signature from the manifest
 * @param publicKey the app's embedded public key (JWK)
 * @returns true only if BOTH checks pass
 */
export async function verifyModulePackage(
  zipBytes: Uint8Array,
  expectedSha256: string,
  signatureB64: string,
  publicKey: CryptoKey,
): Promise<boolean> {
  const actual = await sha256Hex(zipBytes);
  if (actual.toLowerCase() !== expectedSha256.toLowerCase()) return false;
  const sig = b64ToBytes(signatureB64);
  return await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    sig as BufferSource,
    zipBytes as BufferSource,
  );
}
