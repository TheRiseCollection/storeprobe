import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";

// The only door to a store API. It can send GET and nothing else, so no check can change anything in a store account.
export interface Reply { status: number; body: any }
export type Get = (path: string) => Promise<Reply>;

export const ASC_BASE = "https://api.appstoreconnect.apple.com";
const b64 = (x: string | Buffer) => Buffer.from(x).toString("base64url");

export interface AscKey { keyFile: string; keyId: string; issuer: string }

// App Store Connect API token: ES256 JWT, valid 10 minutes (Apple allows up to 20).
export function ascToken({ keyFile, keyId, issuer }: AscKey, now = Date.now()): string {
  const iat = Math.floor(now / 1000);
  const head = b64(JSON.stringify({ alg: "ES256", kid: keyId, typ: "JWT" }));
  const claims = b64(JSON.stringify({ iss: issuer, iat, exp: iat + 600, aud: "appstoreconnect-v1" }));
  const signature = sign("sha256", Buffer.from(`${head}.${claims}`), { key: createPrivateKey(readFileSync(keyFile)), dsaEncoding: "ieee-p1363" });
  return `${head}.${claims}.${b64(signature)}`;
}

// `base` is overridable so tests and the CLI test can point at a local server.
export function ascClient(key: AscKey, base = process.env.STOREPROBE_ASC_BASE || ASC_BASE): Get {
  const token = ascToken(key);
  return async (path) => {
    const res = await fetch(base + path, { method: "GET", headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
    return { status: res.status, body: await res.json().catch(() => undefined) };
  };
}

// Every item of a paged list, following links.next. The next link keeps its path and query and loses its host.
export async function getAll(get: Get, path: string, what: string): Promise<any[]> {
  const out: any[] = [];
  for (let next: string | undefined = path, pages = 0; next; pages++) {
    if (pages >= 50) throw new Error(`${what}: more than 50 pages, giving up`);
    const reply = await ok(await get(next), what);
    out.push(...(reply.body?.data ?? []));
    const link: string | undefined = reply.body?.links?.next;
    const url = link && new URL(link, ASC_BASE);
    next = url && url.pathname + url.search;
  }
  return out;
}

// Throws for a refused key or any other failed request. A 404 is the caller's to handle: it passes `allow404`.
export async function ok(reply: Reply, what: string, allow404 = false): Promise<Reply> {
  if (reply.status >= 200 && reply.status < 300) return reply;
  if (allow404 && reply.status === 404) return reply;
  const why = reply.body?.errors?.[0]?.title;
  if (reply.status === 401 || reply.status === 403) {
    throw new Error(`App Store Connect refused the key (${reply.status}${why ? `, ${why}` : ""}) while reading ${what}. Check --asc-key, --asc-key-id and --asc-issuer, and that the key may read this app.`);
  }
  throw new Error(`App Store Connect returned ${reply.status}${why ? ` (${why})` : ""} for ${what}`);
}
