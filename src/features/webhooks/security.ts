import { createHmac } from "node:crypto";
import { resolve4 } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";
export function publicIPv4(ip: string): boolean {
  if (isIP(ip) !== 4) return false;
  const [a = 0, b = 0] = ip.split(".").map(Number);
  return (
    a !== 0 &&
    a !== 10 &&
    a !== 127 &&
    a < 224 &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || b === 0 || b === 2)) &&
    !(a === 198 && (b === 18 || b === 19 || b === 51)) &&
    !(a === 203 && b === 0)
  );
}
export function webhookSignature(
  secret: string,
  timestamp: string,
  body: string,
): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
}
export function webhookUrl(value: string): URL {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.hash ||
    (u.port && u.port !== "443") ||
    isIP(u.hostname) ||
    !u.hostname.includes(".")
  )
    throw new Error("Use a public HTTPS hostname on port 443");
  return u;
}
export async function deliver(
  url: string,
  secret: string,
  id: string,
  body: string,
): Promise<void> {
  const u = webhookUrl(url);
  const addresses = await resolve4(u.hostname);
  if (!addresses.length || addresses.some((a) => !publicIPv4(a)))
    throw new Error("Destination is not public");
  const timestamp = Math.floor(Date.now() / 1000).toString();
  // Pin the validated address, retain hostname for TLS, never follow redirects.
  await new Promise<void>((resolve, reject) => {
    const req = request(
      u,
      {
        method: "POST",
        lookup: (_host, _options, cb) => cb(null, addresses[0]!, 4),
        timeout: 10000,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
          "X-ClientFlow-Id": id,
          "X-ClientFlow-Timestamp": timestamp,
          "X-ClientFlow-Signature": `v1=${webhookSignature(secret, timestamp, body)}`,
        },
      },
      (res) => {
        res.resume();
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300)
          resolve();
        else reject(new Error(`HTTP ${res.statusCode}`));
      },
    );
    req.on("timeout", () => req.destroy(new Error("Webhook timeout")));
    req.on("error", reject);
    req.end(body);
  });
}
