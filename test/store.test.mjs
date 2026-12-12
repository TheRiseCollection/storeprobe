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
import { checkStore, compareVersions, hasTermsLink, projectBundleId, projectVersion } from "../dist/checks/store.js";
import { ascClient, ascToken, getAll } from "../dist/store-client.js";
import { walk } from "../dist/project.js";
import { fixture, tempProject } from "./helpers.mjs";

const api = (name) => JSON.parse(readFileSync(join(fixture(name), "api.json"), "utf8"));
const ids = (found) => found.map((f) => f.rule.id);

// A Get that answers from recorded routes and fails the test on any request nobody recorded.
function replay(routes, log = []) {
  return async (path) => {
    log.push(path);
    const r = routes[path];
    if (!r) throw new Error(`unrecorded request: ${path}`);
    return r;
  };
}
async function run(name, { routes = api(name), files = walk(fixture(name)), bundleId } = {}) {
  const log = [], notes = [];
  const found = await checkStore(replay(routes, log), { files, bundleId, note: (m) => notes.push(m) });
  return { found, log, notes };
}

for (const rule of ["sub-terms", "sub-review-shot", "version-bump", "whats-new"]) {
  const id = `store-${rule}`;
  test(`${id}: the bad fixture fails with only this rule`, async () => {
    const { found } = await run(`${id}-bad`);
    assert.deepEqual(ids(found), [id]);
  });
  test(`${id}: the good fixture passes`, async () => {
    const { found, notes } = await run(`${id}-good`);
    assert.deepEqual(found, []);
    assert.deepEqual(notes, []);
  });
}

test("the rules have the severities the docs promise", async () => {
  const sev = async (n) => (await run(`store-${n}-bad`)).found[0].rule.severity;
  assert.deepEqual(await Promise.all(["sub-terms", "sub-review-shot", "version-bump", "whats-new"].map(sev)), ["error", "error", "error", "warn"]);
});

test("store-sub-terms names the locale that lacks the link", async () => {
  const [f] = (await run("store-sub-terms-bad")).found;
  assert.match(f.message, /1\.3\.0 description has no Terms of Use or EULA link in en-US, and there is no custom EULA$/);
});

test("store-sub-terms: a custom EULA is enough, links or not", async () => {
  const routes = api("store-sub-terms-bad");
  routes["/v1/apps/6400000001/endUserLicenseAgreement"] = { status: 200, body: { data: { type: "endUserLicenseAgreements", id: "e1" } } };
  assert.deepEqual((await run("store-sub-terms-bad", { routes })).found, []);
});

test("store-sub-terms: no subscriptions, nothing to check and no EULA request", async () => {
  const routes = api("store-sub-terms-bad");
  routes["/v1/apps/6400000001/subscriptionGroups?limit=200"] = { status: 200, body: { data: [] } };
  const { found, log } = await run("store-sub-terms-bad", { routes });
  assert.deepEqual(found, []);
  assert.ok(!log.some((p) => p.includes("endUserLicenseAgreement") || p.includes("appStoreReviewScreenshot")));
});

test("a subscription that was removed from sale is ignored", async () => {
  const routes = api("store-sub-review-shot-bad");
  routes["/v1/subscriptionGroups/g2/subscriptions?limit=200"].body.data[0].attributes.state = "REMOVED_FROM_SALE";
  assert.deepEqual((await run("store-sub-review-shot-bad", { routes })).found, []);
});

test("store-sub-review-shot: a 404 and a failed upload both count as missing, one finding per subscription", async () => {
  const routes = api("store-sub-review-shot-bad");
  routes["/v1/subscriptions/s1/appStoreReviewScreenshot"].body.data.attributes.assetDeliveryState.state = "FAILED";
  routes["/v1/subscriptions/s2/appStoreReviewScreenshot"] = { status: 404, body: { errors: [{ title: "not found" }] } };
  const { found } = await run("store-sub-review-shot-bad", { routes });
  assert.deepEqual(found.map((f) => f.message), [
    "subscription com.example.app.pro.monthly has no review screenshot",
    "subscription com.example.app.pro.yearly has no review screenshot",
  ]);
});

test("store-whats-new: names the blank locale and ignores the filled one", async () => {
  const [f] = (await run("store-whats-new-bad")).found;
  assert.equal(f.message, "What's New for 1.3.0 is empty in de-DE");
  assert.equal(f.rule.severity, "warn");
});

test("store-version-bump: equal fails, 1.2 equals 1.2.0, lower fails, higher passes", async () => {
  const at = async (version) => {
    const dir = tempProject({ "App/Info.plist": `<plist><dict><key>CFBundleIdentifier</key><string>com.example.app</string><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>` });
    return ids((await run("store-version-bump-good", { files: walk(dir) })).found);
  };
  assert.deepEqual(await at("1.2.0"), ["store-version-bump"]);
  assert.deepEqual(await at("1.2"), ["store-version-bump"]);
  assert.deepEqual(await at("1.1.9"), ["store-version-bump"]);
  assert.deepEqual(await at("1.10.0"), []);
  assert.deepEqual(await at("2.0"), []);
});

test("store-version-bump: the live version is on the second page, and the highest live one wins", async () => {
  const { found, log } = await run("store-version-bump-bad");
  assert.ok(log.includes("/v1/apps/6400000001/appStoreVersions?cursor=AAAA&limit=200"));
  assert.match(found[0].message, /^version 1\.2\.0 is not above the live App Store version 1\.2\.0$/);
  const routes = api("store-version-bump-bad");
  routes["/v1/apps/6400000001/appStoreVersions?cursor=AAAA&limit=200"].body.data.push({ id: "v9", attributes: { versionString: "1.10.0", appStoreState: "READY_FOR_SALE", platform: "IOS" } });
  assert.match((await run("store-version-bump-bad", { routes })).found[0].message, /live App Store version 1\.10\.0$/);
});

test("store-version-bump: other platforms do not count as the live iOS version", async () => {
  const routes = api("store-version-bump-bad");
  routes["/v1/apps/6400000001/appStoreVersions?cursor=AAAA&limit=200"].body.data[0].attributes.platform = "MAC_OS";
  assert.deepEqual((await run("store-version-bump-bad", { routes })).found, []);
});

test("store-version-bump: no version in the project falls back to the pending version, and a non-numeric one is a note", async () => {
  const none = tempProject({ "App/Info.plist": "<plist><dict><key>CFBundleIdentifier</key><string>com.example.app</string></dict></plist>" });
  assert.deepEqual((await run("store-version-bump-good", { files: walk(none) })).found, []);
  const beta = tempProject({ "App/Info.plist": "<plist><dict><key>CFBundleIdentifier</key><string>com.example.app</string><key>CFBundleShortVersionString</key><string>1.3.0-beta</string></dict></plist>" });
  const { found, notes } = await run("store-version-bump-good", { files: walk(beta) });
  assert.deepEqual(found, []);
  assert.match(notes[0], /cannot compare "1\.3\.0-beta" with "1\.2\.0"/);
});

test("a first release has nothing live: no bump and no what's new finding", async () => {
  const routes = api("store-whats-new-bad");
  const v = routes["/v1/apps/6400000001/appStoreVersions?limit=200"];
  delete v.body.links;
  v.body.data = [{ id: "v2", attributes: { versionString: "1.0.0", appStoreState: "PREPARE_FOR_SUBMISSION", platform: "IOS" } }];
  assert.deepEqual((await run("store-whats-new-bad", { routes })).found, []);
});

test("no version being prepared: a note, and the live listing is still read for the terms check", async () => {
  const routes = api("store-sub-terms-bad");
  const v = routes["/v1/apps/6400000001/appStoreVersions?cursor=AAAA&limit=200"].body.data;
  v.pop(); // drop the pending 1.3.0
  routes["/v1/appStoreVersions/v1/appStoreVersionLocalizations?limit=200"] = routes["/v1/appStoreVersions/v2/appStoreVersionLocalizations?limit=200"];
  const { found, notes } = await run("store-sub-terms-bad", { routes });
  assert.deepEqual(ids(found), ["store-sub-terms"]);
  assert.ok(notes.some((n) => n.startsWith("store-whats-new: skipped")));
});

test("401 and 403 stop the run with a message that names the flags and never the token", async () => {
  for (const status of [401, 403]) {
    const routes = { "/v1/apps?filter[bundleId]=com.example.app&limit=1": { status, body: { errors: [{ title: "NOT_AUTHORIZED" }] } } };
    await assert.rejects(run("store-sub-terms-good", { routes }), (e) => {
      assert.match(e.message, new RegExp(`refused the key \\(${status}, NOT_AUTHORIZED\\)`));
      assert.match(e.message, /--asc-key-id/);
      return true;
    });
  }
});

test("a 401 on a later page of a list also stops the run", async () => {
  const routes = api("store-version-bump-bad");
  routes["/v1/apps/6400000001/appStoreVersions?cursor=AAAA&limit=200"] = { status: 401, body: {} };
  await assert.rejects(run("store-version-bump-bad", { routes }), /refused the key \(401\) while reading the app versions/);
});

test("a server error stops the run too", async () => {
  const routes = api("store-version-bump-bad");
  routes["/v1/apps/6400000001/subscriptionGroups?limit=200"] = { status: 500, body: {} };
  await assert.rejects(run("store-version-bump-bad", { routes }), /returned 500/);
});

test("an unknown bundle ID and a project without one are errors, --bundle-id fills the gap", async () => {
  const routes = api("store-sub-terms-good");
  await assert.rejects(run("store-sub-terms-good", { routes, bundleId: "com.other" }), /unrecorded request/);
  const empty = { ...routes, "/v1/apps?filter[bundleId]=com.example.app&limit=1": { status: 200, body: { data: [] } } };
  await assert.rejects(run("store-sub-terms-good", { routes: empty }), /no app with bundle ID com\.example\.app/);
  await assert.rejects(run("store-sub-terms-good", { files: [] }), /Pass --bundle-id/);
  assert.deepEqual((await run("store-sub-terms-good", { files: [], bundleId: "com.example.app" })).found, []);
});

test("getAll follows next links, drops the host, and gives up after 50 pages", async () => {
  const pages = { "/x?limit=1": { status: 200, body: { data: [1], links: { next: "https://elsewhere.example/x?cursor=2&limit=1" } } }, "/x?cursor=2&limit=1": { status: 200, body: { data: [2] } } };
  assert.deepEqual(await getAll(replay(pages), "/x?limit=1", "x"), [1, 2]);
  const loop = { status: 200, body: { data: [0], links: { next: "/x?limit=1" } } };
  await assert.rejects(getAll(async () => loop, "/x?limit=1", "x"), /more than 50 pages/);
});

test("compareVersions", () => {
  assert.equal(compareVersions("1.10", "1.9"), 1);
  assert.equal(compareVersions("1.2", "1.2.0"), 0);
  assert.equal(compareVersions("1.2.0", "1.2.1"), -1);
  assert.equal(compareVersions("1.0.0-rc1", "1.0.0"), undefined);
  assert.equal(compareVersions("", "1"), undefined);
});

test("hasTermsLink wants a link, not just the words, and /photos is not /tos", () => {
  assert.ok(hasTermsLink("Terms: https://example.com/terms-of-use"));
  assert.ok(hasTermsLink("https://www.apple.com/legal/internet-services/itunes/dev/stdeula/"));
  assert.ok(hasTermsLink("(https://example.com/tos)"));
  assert.ok(hasTermsLink("https://example.com/legal/EULA.html"));
  assert.ok(!hasTermsLink("Terms of Use apply."));
  assert.ok(!hasTermsLink("https://example.com/photos https://example.com/privacy"));
  assert.ok(!hasTermsLink(""));
});

test("projectBundleId and projectVersion: plist, pbxproj, capacitor, and variables are skipped", () => {
  const dir = (files) => walk(tempProject(files));
  const plist = (id, v) => `<plist><dict><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundleShortVersionString</key><string>${v}</string></dict></plist>`;
  assert.equal(projectBundleId(dir({ "a/Info.plist": plist("com.a", "1.0") })), "com.a");
  assert.equal(projectVersion(dir({ "a/Info.plist": plist("com.a", "1.4") })), "1.4");
  const pbx = `PRODUCT_BUNDLE_IDENTIFIER = com.a.AppTests;\nPRODUCT_BUNDLE_IDENTIFIER = "com.b";\nMARKETING_VERSION = 2.1;`;
  const viaPbx = dir({ "a/Info.plist": plist("$(PRODUCT_BUNDLE_IDENTIFIER)", "$(MARKETING_VERSION)"), "a/App.xcodeproj/project.pbxproj": pbx });
  assert.equal(projectBundleId(viaPbx), "com.b");
  assert.equal(projectVersion(viaPbx), "2.1");
  assert.equal(projectBundleId(dir({ "capacitor.config.ts": "export default { appId: 'com.cap', appName: 'x' }" })), "com.cap");
  assert.equal(projectBundleId(dir({ "capacitor.config.json": `{ "appId": "com.cap2" }` })), "com.cap2");
  assert.equal(projectBundleId(dir({ "x.txt": "" })), undefined);
  assert.equal(projectBundleId(dir({ "AppTests/Info.plist": plist("com.tests", "1") })), undefined);
});

// --- the API key: a JWT signed with ES256 ---

const keys = () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const keyFile = join(mkdtempSync(join(tmpdir(), "storeprobe-key-")), "AuthKey_TEST.p8");
  writeFileSync(keyFile, privateKey.export({ type: "pkcs8", format: "pem" }));
  return { keyFile, publicKey };
};
const part = (token, i) => JSON.parse(Buffer.from(token.split(".")[i], "base64url").toString());

test("ascToken is an ES256 JWT that the public key verifies", () => {
  const { keyFile, publicKey } = keys();
  const token = ascToken({ keyFile, keyId: "KEY123", issuer: "issuer-uuid" }, 1_700_000_000_000);
  const [head, claims, sig] = token.split(".");
  assert.deepEqual(part(token, 0), { alg: "ES256", kid: "KEY123", typ: "JWT" });
  assert.deepEqual(part(token, 1), { iss: "issuer-uuid", iat: 1_700_000_000, exp: 1_700_000_600, aud: "appstoreconnect-v1" });
  assert.equal(Buffer.from(sig, "base64url").length, 64); // raw r||s, not DER
  assert.ok(verify("sha256", Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
  assert.ok(!verify("sha256", Buffer.from(`${head}.${claims}x`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
});

test("ascToken fails on a file that is not a key", () => {
  const keyFile = join(mkdtempSync(join(tmpdir(), "storeprobe-key-")), "nope.p8");
  writeFileSync(keyFile, "not a key");
  assert.throws(() => ascToken({ keyFile, keyId: "k", issuer: "i" }));
});

test("the client module has no way to send anything but GET", () => {
  const src = readFileSync(fileURLToPath(new URL("../dist/store-client.js", import.meta.url)), "utf8");
  assert.deepEqual(src.match(/method:\s*"[A-Z]+"/g), ['method: "GET"']);
  assert.ok(!/\b(POST|PUT|PATCH|DELETE)\b/.test(src));
});

// --- the client and the CLI against a local server that replays a fixture ---

const servers = [];
after(() => servers.forEach((s) => s.close()));
async function apiServer(routes, seen = []) {
  const server = createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, auth: req.headers.authorization });
    const r = routes[req.url] ?? { status: 599, body: { errors: [{ title: `unrecorded ${req.url}` }] } };
    res.writeHead(r.status, { "content-type": "application/json" }).end(JSON.stringify(r.body));
  });
  servers.push(server);
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return `http://127.0.0.1:${server.address().port}`;
}

test("ascClient sends GET with a bearer token and parses the JSON", async () => {
  const seen = [];
  const base = await apiServer({ "/v1/apps?x=1": { status: 200, body: { data: [1] } } }, seen);
  const { keyFile } = keys();
  const get = ascClient({ keyFile, keyId: "K", issuer: "I" }, base);
  assert.deepEqual(await get("/v1/apps?x=1"), { status: 200, body: { data: [1] } });
  assert.equal((await get("/nope")).status, 599);
  assert.deepEqual(seen.map((s) => s.method), ["GET", "GET"]);
  assert.match(seen[0].auth, /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
});

const exec = promisify(execFile);
const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const probe = (args, env = {}, cwd) => exec(process.execPath, [cli, ...args], { env: { ...process.env, ...env }, cwd }).then((r) => ({ code: 0, ...r }), (e) => e);
const flags = (keyFile) => ["--asc-key", keyFile, "--asc-key-id", "KEY123", "--asc-issuer", "issuer-uuid"];

test("cli: a bad fixture prints the finding and exits 1, a good one exits 0, and only GETs were sent", async () => {
  const { keyFile } = keys();
  const seen = [];
  const bad = await apiServer(api("store-sub-terms-bad"), seen);
  const r = await probe(["check", fixture("store-sub-terms-bad"), ...flags(keyFile)], { STOREPROBE_ASC_BASE: bad });
  assert.equal(r.code, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^error  store-sub-terms/m);
  assert.ok(seen.length > 5 && seen.every((s) => s.method === "GET"));
  const good = await apiServer(api("store-sub-terms-good"));
  assert.equal((await probe(["check", fixture("store-sub-terms-good"), ...flags(keyFile)], { STOREPROBE_ASC_BASE: good })).code, 0);
});

test("cli: a 401 exits 2 and prints neither the key nor the token", async () => {
  const { keyFile } = keys();
  const base = await apiServer({ "/v1/apps?filter[bundleId]=com.example.app&limit=1": { status: 401, body: { errors: [{ title: "NOT_AUTHORIZED" }] } } });
  const r = await probe(["check", fixture("store-sub-terms-good"), ...flags(keyFile)], { STOREPROBE_ASC_BASE: base });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /refused the key \(401, NOT_AUTHORIZED\)/);
  assert.ok(!/BEGIN|eyJ/.test(r.stdout + r.stderr));
});

test("cli: the ASC settings can come from the config file", async () => {
  const { keyFile } = keys();
  const base = await apiServer(api("store-whats-new-bad"));
  const cwd = tempProject({ "storeprobe.config.json": JSON.stringify({ "asc-key": keyFile, "asc-key-id": "K", "asc-issuer": "I" }) });
  const r = await probe(["check", fixture("store-whats-new-bad"), "--fail-on", "warn"], { STOREPROBE_ASC_BASE: base }, cwd);
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stdout, /^warn   store-whats-new/m);
});

test("cli: usage errors exit 2", async () => {
  const { keyFile } = keys();
  assert.match((await probe(["check", fixture("empty"), "--asc-key", keyFile])).stderr, /go together/);
  assert.match((await probe(["check", fixture("empty"), "--asc-key", "/no/such.p8", "--asc-key-id", "k", "--asc-issuer", "i"])).stderr, /--asc-key must be a file/);
  const r = await probe(["check", fixture("empty"), "--checks", "store"]);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /store checks do not apply/);
});

test("cli: --play-key is accepted and says why no Play check ran", async () => {
  const play = join(mkdtempSync(join(tmpdir(), "storeprobe-key-")), "sa.json");
  writeFileSync(play, "{}");
  const r = await probe(["check", fixture("empty"), "--play-key", play]);
  assert.equal(r.code, 0);
  assert.match(r.stderr, /skipped Google Play checks/);
});

test("cli: help and explain know the store group", async () => {
  assert.match((await probe(["--help"])).stdout, /--asc-key <file>/);
  assert.match((await probe(["explain", "store-version-bump"])).stdout, /checks: The version is above the live App Store version/);
});
