// Seller tool: generate an activation code for one device.
// Usage (Deno):  LICENSE_SECRET=<secret> deno run --allow-env scripts/gen_code.ts <device_id>
// Or with a .env file loaded by your shell. The secret NEVER leaves the
// seller's machine. The generated code is PH-XXXX-XXXX-XXXX-XXXX and is
// valid only for that device_id.
import { computeCode } from "../license.ts";

const deviceId = Deno.args[0];
if (!deviceId) {
  console.error("Usage: LICENSE_SECRET=<secret> deno run --allow-env scripts/gen_code.ts <device_id>");
  Deno.exit(1);
}
const code = await computeCode(deviceId);
console.log(`device_id: ${deviceId}`);
console.log(`code:      ${code}`);
