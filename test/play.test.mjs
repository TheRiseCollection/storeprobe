import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { generateKeyPairSync, verify } from "node:crypto";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPlay, projectPlay } from "../dist/checks/play.js";
import { playAllowed, playJwt, readPlayKey, withPlayEdit, PLAY_SENDS } from "../dist/store-client.js";
import { walk } from "../dist/project.js";
import { fixture, tempProject } from "./helpers.mjs";

const EDIT = "/androidpublisher/v3/applications/com.example.app/edits/EDIT1";
const api = (name) => JSON.parse(readFileSync(join(fixture(name), "api.json"), "utf8"));
const ids = (found) => found.map((f) => f.rule.id);

const replay = (routes, log = []) => async (path) => {
  log.push(path);
  if (!routes[path]) throw new Error(`unrecorded request: ${path}`);
  return routes[path];
};
async function run(name, { routes = api(name), files = walk(fixture(name)) } = {}) {
  const log = [], notes = [];
  const found = await checkPlay(replay(routes, log), EDIT, { files, note: (m) => notes.push(m) });
  return { found, log, notes };
}

for (const rule of ["version-bump", "whats-new"]) {
  const id = `store-${rule}`;
  test(`${id} (Play): the bad fixture fails with only this rule, the good one passes`, async () => {
    assert.deepEqual(ids((await run(`play-${rule}-bad`)).found), [id]);
    const good = await run(`play-${rule}-good`);
    assert.deepEqual(good.found, []);
    assert.deepEqual(good.notes, []);
  });
}

test("store-version-bump (Play): equal and lower fail with the highest production code, higher passes, internal track is ignored", async () => {
  const at = async (code) => (await run("play-version-bump-good", { files: walk(tempProject({ "app/build.gradle": `android { defaultConfig { applicationId "com.example.app"\n versionCode ${code} } }` })) })).found;
  assert.equal((await at(42))[0].message, "versionCode 42 is not above the highest versionCode on the Google Play production track (42)");
  assert.equal((await at(7)).length, 1);
  assert.deepEqual(ids(await at(43)).filter((i) => i === "store-version-bump"), []); // the internal track holds 99 and does not count
  assert.equal((await at(42))[0].rule.severity, "error");
});

test("store-version-bump (Play): a release with several codes counts its highest", async () => {
  const routes = api("play-version-bump-good");
  routes[`${EDIT}/tracks`].body.tracks[1].releases[0].versionCodes = ["43", "44"];
  assert.equal((await run("play-version-bump-good", { routes })).found[0].message, "versionCode 43 is not above the highest versionCode on the Google Play production track (44)");
});

test("store-whats-new (Play): names the languages without notes, blank text counts as empty, warn", async () => {
  const routes = api("play-whats-new-good");
  routes[`${EDIT}/tracks`].body.tracks[1].releases[0].releaseNotes = [{ language: "en-us", text: "ok" }, { language: "de-DE", text: "  " }];
  routes[`${EDIT}/listings`].body.listings.push({ language: "fr-FR" });
  const [f] = (await run("play-whats-new-good", { routes })).found;
  assert.equal(f.message, "Google Play release notes for versionCode 42 are empty in de-DE, fr-FR");
  assert.equal(f.rule.severity, "warn");
});

test("store-whats-new (Play): a release with no notes at all is empty in every language", async () => {
  const routes = api("play-whats-new-good");
  delete routes[`${EDIT}/tracks`].body.tracks[1].releases[0].releaseNotes;
  assert.match((await run("play-whats-new-good", { routes })).found[0].message, /empty in en-US, de-DE$/);
});

test("a missing production track (or one with no release) is two notes and no finding, and no listings request", async () => {
  for (const production of [undefined, { track: "production", releases: [] }]) {
    const routes = api("play-whats-new-bad");
    routes[`${EDIT}/tracks`].body.tracks = [{ track: "internal", releases: [{ versionCodes: ["5"] }] }, ...(production ? [production] : [])];
    const { found, notes, log } = await run("play-whats-new-bad", { routes });
    assert.deepEqual(found, []);
    assert.equal(notes.length, 2);
    assert.ok(notes.every((n) => /production track has no release/.test(n)));
    assert.deepEqual(log, [`${EDIT}/tracks`]);
  }
  const none = api("play-whats-new-bad");
  none[`${EDIT}/tracks`] = { status: 200, body: {} };
  assert.deepEqual((await run("play-whats-new-bad", { routes: none })).found, []);
});

test("no literal versionCode in the project: a note, the release notes are still checked", async () => {
  const files = walk(tempProject({ "app/build.gradle": `android { defaultConfig { applicationId "com.example.app"\n versionCode computeCode() } }` }));
  const { found, notes } = await run("play-whats-new-bad", { files });
  assert.deepEqual(ids(found), ["store-whats-new"]);
  assert.match(notes[0], /no literal versionCode/);
});

test("403, 404 and 500 on the tracks stop the run with a message that names the flags", async () => {
  const at = (status, body = {}) => run("play-whats-new-bad", { routes: { [`${EDIT}/tracks`]: { status, body } } });
  await assert.rejects(at(403, { error: { message: "The caller does not have permission" } }), /refused the service account \(403, The caller does not have permission\) while the tracks\. Check --play-key/);
  await assert.rejects(at(404), /no app with this package name.*--package-name/);
  await assert.rejects(at(500), /returned 500 while the tracks/);
  await assert.rejects(run("play-whats-new-bad", { routes: { ...api("play-whats-new-bad"), [`${EDIT}/listings`]: { status: 403, body: {} } } }), /refused the service account \(403\) while the listings/);
});

test("projectPlay: groovy, kotlin script, manifest fallback, comments and computed values", () => {
  const p = (files) => projectPlay(walk(tempProject(files)));
  assert.deepEqual(p({ "app/build.gradle": `defaultConfig { applicationId 'a.b'\n versionCode 7 }` }), { applicationId: "a.b", versionCode: 7 });
  assert.deepEqual(p({ "app/build.gradle.kts": `defaultConfig { applicationId = "a.c"\n versionCode = 12 }` }), { applicationId: "a.c", versionCode: 12 });
  assert.deepEqual(p({ "build.gradle": `// applicationId "x.y"\nplugins {}`, "app/build.gradle": `defaultConfig { applicationId "a.d" }` }), { applicationId: "a.d", versionCode: undefined });
  assert.deepEqual(p({ "app/build.gradle": `defaultConfig { applicationId "$base.x" }`, "app/src/main/AndroidManifest.xml": `<manifest package="a.e"><application/></manifest>` }), { applicationId: "a.e" });
  assert.deepEqual(p({ "x.txt": "" }), {});
});

// --- the client: what it may send ---

test("playAllowed: GET, the token request, opening an edit and deleting one, and nothing else", () => {
  const ok = [["GET", "/androidpublisher/v3/applications/a.b/edits/E/tracks"], ["POST", "/token"], ["POST", "/androidpublisher/v3/applications/a.b/edits"], ["DELETE", "/androidpublisher/v3/applications/a.b/edits/E"]];
  for (const [m, p] of ok) assert.ok(playAllowed(m, p), `${m} ${p}`);
  const no = [
    ["POST", "/androidpublisher/v3/applications/a.b/edits/E:commit"],
    ["POST", "/androidpublisher/v3/applications/a.b/edits/E:validate"],
    ["POST", "/androidpublisher/v3/applications/a.b/edits/E/tracks"],
    ["PUT", "/androidpublisher/v3/applications/a.b/edits/E/tracks/production"],
    ["PATCH", "/androidpublisher/v3/applications/a.b/edits/E/listings/en-US"],
    ["DELETE", "/androidpublisher/v3/applications/a.b/edits/E/listings/en-US"],
    ["DELETE", "/androidpublisher/v3/applications/a.b/edits"],
    ["POST", "/androidpublisher/v3/applications/a.b:x/edits"],
    ["POST", "/other"],
  ];
  for (const [m, p] of no) assert.ok(!playAllowed(m, p), `${m} ${p}`);
  assert.equal(PLAY_SENDS.length, 3);
});

test("the client source names only POST and DELETE besides GET, and has no way to save an edit", () => {
  const src = readFileSync(fileURLToPath(new URL("../dist/store-client.js", import.meta.url)), "utf8");
  assert.deepEqual([...new Set(src.match(/\b(POST|PUT|PATCH|DELETE)\b/g))].sort(), ["DELETE", "POST"]);
  assert.ok(!/commit/i.test(src));
});

// --- the client and the CLI against a local server ---

const servers = [];
after(() => servers.forEach((s) => (s.closeAllConnections(), s.close())));
const tmp = () => mkdtempSync(join(tmpdir(), "storeprobe-key-"));
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const playKey = () => {
  const file = join(tmp(), "sa.json");
  writeFileSync(file, JSON.stringify({ type: "service_account", client_email: "probe@example.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) }));
  return file;
};

// Routes are "METHOD path". Everything is logged, so a test can see exactly what was sent.
async function playServer(overrides = {}, seen = []) {
  const routes = {
    "POST /token": { status: 200, body: { access_token: "tok-123", token_type: "Bearer" } },
    "POST /androidpublisher/v3/applications/com.example.app/edits": { status: 200, body: { id: "EDIT1", expiryTimeSeconds: "1" } },
    ...Object.fromEntries(Object.entries(api("play-whats-new-bad")).map(([p, r]) => [`GET ${p}`, r])),
    "DELETE /androidpublisher/v3/applications/com.example.app/edits/EDIT1": { status: 204 },
    ...overrides,
  };
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c)).on("end", () => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
      const r = routes[`${req.method} ${req.url}`] ?? { status: 599, body: { error: { message: `unrecorded ${req.method} ${req.url}` } } };
      res.writeHead(r.status, { "content-type": "application/json" }).end(r.body === undefined ? undefined : JSON.stringify(r.body));
    });
  });
  servers.push(server);
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, token: `${base}/token`, seen, server };
}
const sent = (seen) => seen.map((s) => `${s.method} ${s.url}`);
const DEL = "DELETE /androidpublisher/v3/applications/com.example.app/edits/EDIT1";
const through = (s, use, file = playKey(), note) => withPlayEdit(file, "com.example.app", use, note, s.base, s.token);

test("withPlayEdit: token, insert, reads, delete. Exactly these non-GET calls, and the edit is never saved", async () => {
  const s = await playServer();
  const files = walk(fixture("play-whats-new-bad"));
  const found = await through(s, (get, edit) => checkPlay(get, edit, { files, note() {} }));
  assert.deepEqual(ids(found), ["store-whats-new"]);
  assert.deepEqual(sent(s.seen), [
    "POST /token",
    "POST /androidpublisher/v3/applications/com.example.app/edits",
    `GET ${EDIT}/tracks`,
    `GET ${EDIT}/listings`,
    DEL,
  ]);
  assert.deepEqual(s.seen.filter((x) => x.method !== "GET").map((x) => x.method), ["POST", "POST", "DELETE"]);
  assert.ok(!s.seen.some((x) => /commit/i.test(x.url)));
  assert.ok(s.seen.slice(1).every((x) => x.auth === "Bearer tok-123"));
});

test("the token request is an RS256 JWT bearer grant that the public key verifies", async () => {
  const s = await playServer();
  await through(s, async () => 1);
  const form = new URLSearchParams(s.seen[0].body);
  assert.equal(form.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  const [head, claims, sig] = form.get("assertion").split(".");
  const j = (x) => JSON.parse(Buffer.from(x, "base64url").toString());
  assert.deepEqual(j(head), { alg: "RS256", typ: "JWT" });
  assert.equal(j(claims).iss, "probe@example.iam.gserviceaccount.com");
  assert.equal(j(claims).scope, "https://www.googleapis.com/auth/androidpublisher");
  assert.equal(j(claims).aud, s.token);
  assert.equal(j(claims).exp - j(claims).iat, 600);
  assert.ok(verify("RSA-SHA256", Buffer.from(`${head}.${claims}`), publicKey, Buffer.from(sig, "base64url")));
  assert.ok(!verify("RSA-SHA256", Buffer.from(`${head}.${claims}x`), publicKey, Buffer.from(sig, "base64url")));
});

test("the edit is deleted when the check throws, and the error is the check's own", async () => {
  const s = await playServer();
  await assert.rejects(through(s, async () => { throw new Error("boom"); }), /^Error: boom$/);
  assert.deepEqual(sent(s.seen).slice(-1), [DEL]);
});

test("the edit is deleted when a read is refused with 403", async () => {
  const s = await playServer({ [`GET ${EDIT}/tracks`]: { status: 403, body: { error: { message: "no access" } } } });
  await assert.rejects(through(s, (get, edit) => checkPlay(get, edit, { files: [], note() {} })), /refused the service account \(403, no access\)/);
  assert.deepEqual(sent(s.seen), ["POST /token", "POST /androidpublisher/v3/applications/com.example.app/edits", `GET ${EDIT}/tracks`, DEL]);
});

test("a failed delete is a note, not an error, and does not hide the result", async () => {
  const s = await playServer({ [DEL]: { status: 500, body: {} } });
  const notes = [];
  assert.equal(await through(s, async () => "result", playKey(), (m) => notes.push(m)), "result");
  assert.match(notes[0], /could not delete the Google Play edit EDIT1 \(500\)/);
  const dead = await playServer();
  const more = [];
  assert.equal(await through(dead, async () => { dead.server.close(); dead.server.closeAllConnections(); return "ok"; }, playKey(), (m) => more.push(m)), "ok");
  assert.match(more[0], /could not delete the Google Play edit EDIT1/);
});

test("token failure: invalid_grant stops the run before any edit is opened", async () => {
  const s = await playServer({ "POST /token": { status: 400, body: { error: "invalid_grant", error_description: "Invalid JWT Signature." } } });
  await assert.rejects(through(s, async () => 1), /returned 400, Invalid JWT Signature\. while getting a token/);
  assert.deepEqual(sent(s.seen), ["POST /token"]);
  const empty = await playServer({ "POST /token": { status: 200, body: {} } });
  await assert.rejects(through(empty, async () => 1), /sent no access token/);
});

test("403 or 404 opening the edit: an error, and nothing to delete", async () => {
  const insert = "POST /androidpublisher/v3/applications/com.example.app/edits";
  const s = await playServer({ [insert]: { status: 403, body: { error: { message: "The caller does not have permission" } } } });
  await assert.rejects(through(s, async () => 1), /refused the service account \(403, The caller does not have permission\) while opening an edit/);
  assert.ok(!sent(s.seen).some((x) => x.startsWith("DELETE")));
  const gone = await playServer({ [insert]: { status: 404, body: {} } });
  await assert.rejects(through(gone, async () => 1), /no app with this package name/);
});

test("readPlayKey and playJwt reject what is not a service account key", () => {
  const dir = tmp();
  const f = (name, text) => (writeFileSync(join(dir, name), text), join(dir, name));
  assert.throws(() => readPlayKey(f("a", "nope")), /is not a JSON file/);
  assert.throws(() => readPlayKey(f("b", "{}")), /needs client_email and private_key/);
  assert.throws(() => playJwt({ client_email: "x", private_key: "not a key" }));
});

// --- CLI ---

const exec = promisify(execFile);
const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const probe = (args, env = {}, cwd) => exec(process.execPath, [cli, ...args], { env: { ...process.env, ...env }, cwd }).then((r) => ({ code: 0, ...r }), (e) => e);
const env = (s) => ({ STOREPROBE_PLAY_BASE: s.base, STOREPROBE_PLAY_TOKEN_URL: s.token });

test("cli: --play-key reads the package from the project, prints the finding, and sends only the three allowed non-GET calls", async () => {
  const s = await playServer();
  const r = await probe(["check", fixture("play-whats-new-bad"), "--play-key", playKey(), "--fail-on", "warn"], env(s));
  assert.equal(r.code, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^warn   store-whats-new/m);
  assert.match(r.stdout, /empty in de-DE/);
  assert.deepEqual(s.seen.filter((x) => x.method !== "GET").map((x) => `${x.method} ${x.url}`), [
    "POST /token", "POST /androidpublisher/v3/applications/com.example.app/edits", DEL,
  ]);
  assert.ok(!s.seen.some((x) => /commit/i.test(x.url)));
  assert.ok(!/BEGIN|eyJ|tok-123/.test(r.stdout + r.stderr));
});

test("cli: a stale versionCode is an error that exits 1; a good one exits 0", async () => {
  const bad = await probe(["check", fixture("play-version-bump-bad"), "--play-key", playKey()], env(await playServer()));
  assert.equal(bad.code, 1, bad.stderr);
  assert.match(bad.stdout, /^error  store-version-bump/m);
  const good = await probe(["check", fixture("play-version-bump-good"), "--play-key", playKey()], env(await playServer()));
  assert.equal(good.code, 0, good.stdout + good.stderr);
});

test("cli: --package-name and the config file both name the app, and a project without an id needs one", async () => {
  const app = tempProject({ "x.txt": "" });
  const s = await playServer();
  const named = await probe(["check", app, "--play-key", playKey(), "--package-name", "com.example.app"], env(s));
  assert.equal(named.code, 0, named.stderr);
  const cwd = tempProject({ "storeprobe.config.json": JSON.stringify({ "play-key": playKey(), "package-name": "com.example.app" }) });
  assert.equal((await probe(["check", app], env(await playServer()), cwd)).code, 0);
  const r = await probe(["check", app, "--play-key", playKey()], env(s));
  assert.equal(r.code, 2);
  assert.match(r.stderr, /Pass --package-name/);
});

test("cli: a 403 exits 2, deletes the edit, and prints neither key nor token", async () => {
  const s = await playServer({ [`GET ${EDIT}/tracks`]: { status: 403, body: { error: { message: "no access" } } } });
  const r = await probe(["check", fixture("play-whats-new-bad"), "--play-key", playKey()], env(s));
  assert.equal(r.code, 2);
  assert.match(r.stderr, /refused the service account \(403, no access\)/);
  assert.equal(sent(s.seen).at(-1), DEL);
  assert.ok(!/BEGIN|eyJ|tok-123/.test(r.stdout + r.stderr));
});

test("cli: a bad key file exits 2 and --help knows the flags", async () => {
  const bad = join(tmp(), "sa.json");
  writeFileSync(bad, "{}");
  const r = await probe(["check", fixture("play-whats-new-bad"), "--play-key", bad]);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /needs client_email and private_key/);
  const help = (await probe(["--help"])).stdout;
  assert.match(help, /--play-key <file>/);
  assert.match(help, /--package-name <id>/);
});
