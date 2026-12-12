import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";

// The only door to a store API. App Store Connect gets GET and nothing else. Google Play gets GET plus the three calls listed under Google Play below. No check can change anything in a store account.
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


// --- Google Play ---
// The Play Developer API reads tracks and listings only inside an edit. So the client makes three calls that are not GET,
// and refuses every other: the token request, opening an edit, and deleting that edit. An edit is never saved.
export const PLAY_BASE = "https://androidpublisher.googleapis.com";
export const PLAY_TOKEN_URL = "https://oauth2.googleapis.com/token";
const APPS = "/androidpublisher/v3/applications/";
export const PLAY_SENDS: [string, RegExp][] = [
  ["POST", /^\/token$/],
  ["POST", new RegExp(`^${APPS}[^/:]+/edits$`)],
  ["DELETE", new RegExp(`^${APPS}[^/:]+/edits/[^/:]+$`)],
];
export const playAllowed = (method: string, path: string) => method === "GET" || PLAY_SENDS.some(([m, re]) => m === method && re.test(path));

async function playSend(method: string, url: string, headers: Record<string, string>, body?: string): Promise<Reply> {
  const path = new URL(url).pathname;
  if (!playAllowed(method, path)) throw new Error(`storeprobe never sends ${method} ${path}`);
  const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(30_000) });
  return { status: res.status, body: await res.json().catch(() => undefined) };
}

export interface PlayKey { client_email: string; private_key: string }

export function readPlayKey(file: string): PlayKey {
  let key: any;
  try {
    key = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error(`--play-key ${file} is not a JSON file`);
  }
  if (typeof key?.client_email !== "string" || typeof key?.private_key !== "string") throw new Error(`--play-key ${file} is not a service account key: it needs client_email and private_key`);
  return key;
}

// Service account token request: RS256 JWT, valid 10 minutes, for the androidpublisher scope.
export function playJwt({ client_email, private_key }: PlayKey, aud = PLAY_TOKEN_URL, now = Date.now()): string {
  const iat = Math.floor(now / 1000);
  const head = b64(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64(JSON.stringify({ iss: client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud, iat, exp: iat + 600 }));
  return `${head}.${claims}.${b64(sign("RSA-SHA256", Buffer.from(`${head}.${claims}`), createPrivateKey(private_key)))}`;
}

export async function playOk(reply: Reply, what: string): Promise<Reply> {
  if (reply.status >= 200 && reply.status < 300) return reply;
  const why = reply.body?.error?.message ?? reply.body?.error_description ?? reply.body?.error;
  const detail = typeof why === "string" ? `, ${why}` : "";
  if (reply.status === 401 || reply.status === 403) {
    throw new Error(`Google Play refused the service account (${reply.status}${detail}) while ${what}. Check --play-key, that the Google Play Android Developer API is enabled, and that the account has access to this app in Play Console, Users and permissions.`);
  }
  if (reply.status === 404) throw new Error(`Google Play has no app with this package name (404${detail}) while ${what}. Check --package-name.`);
  throw new Error(`Google Play returned ${reply.status}${detail} while ${what}`);
}

// Runs `use` against a fresh edit and deletes the edit afterwards, whatever `use` does. `get` reads from the Play API.
// `base` and `tokenUrl` are overridable so tests and the CLI test can point at a local server.
export async function withPlayEdit<T>(
  keyFile: string, pkg: string, use: (get: Get, edit: string) => Promise<T>, note: (m: string) => void = () => {},
  base = process.env.STOREPROBE_PLAY_BASE || PLAY_BASE, tokenUrl = process.env.STOREPROBE_PLAY_TOKEN_URL || PLAY_TOKEN_URL,
): Promise<T> {
  const key = readPlayKey(keyFile);
  const grant = new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: playJwt(key, tokenUrl) });
  const token = await playSend("POST", tokenUrl, { "content-type": "application/x-www-form-urlencoded" }, grant.toString());
  const access = (await playOk(token, "getting a token")).body?.access_token;
  if (!access) throw new Error("Google Play sent no access token");
  const auth = { authorization: `Bearer ${access}` };

  const edits = `${APPS}${encodeURIComponent(pkg)}/edits`;
  const id = (await playOk(await playSend("POST", base + edits, { ...auth, "content-type": "application/json" }, "{}"), "opening an edit")).body?.id;
  if (!id) throw new Error("Google Play opened no edit");
  try {
    return await use((path) => playSend("GET", base + path, auth), `${edits}/${encodeURIComponent(id)}`);
  } finally {
    try {
      const gone = await playSend("DELETE", `${base}${edits}/${encodeURIComponent(id)}`, auth);
      if (gone.status >= 300) note(`could not delete the Google Play edit ${id} (${gone.status}); it expires by itself`);
    } catch (e) {
      note(`could not delete the Google Play edit ${id} (${(e as Error).message}); it expires by itself`);
    }
  }
}
