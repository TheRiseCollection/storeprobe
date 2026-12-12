import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { checkPages } from "../dist/checks/pages.js";
import { admobPublishers, appAdsProblem, parseAppAds } from "../dist/checks/appads.js";
import { walk } from "../dist/project.js";
import { fixture, tempProject } from "./helpers.mjs";

const servers = [];
after(() => servers.forEach((s) => s.close()));

// Starts a local server. handler(req, res, port) answers; returns the base URL.
async function serve(handler) {
  const server = createServer((req, res) => handler(req, res, server.address().port));
  servers.push(server);
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return `http://127.0.0.1:${server.address().port}`;
}

// Serves <fixture>/site. A redirect.txt next to it sends 127.0.0.1 visitors to the host it names.
const serveFixture = (name) => serve((req, res, port) => {
  const dir = fixture(name);
  if (existsSync(join(dir, "redirect.txt")) && req.headers.host.startsWith("127.0.0.1")) {
    return res.writeHead(302, { location: `http://${readFileSync(join(dir, "redirect.txt"), "utf8").trim()}:${port}${req.url}` }).end();
  }
  const file = join(dir, "site", req.url === "/" ? "index.html" : req.url);
  if (!existsSync(file)) return res.writeHead(404).end("not found");
  res.writeHead(200, { "content-type": "text/plain" }).end(readFileSync(file));
});

const run = async (name, extra = {}) => {
  const base = await serveFixture(name);
  const notes = [];
  const found = await checkPages({ developer: base }, undefined, { files: walk(fixture(name)), note: (m) => notes.push(m), ...extra });
  return { found, notes, base };
};
const ids = (found) => found.map((f) => f.rule.id);
const project = (pub) => tempProject({ "Info.plist": `<plist><dict><key>GADApplicationIdentifier</key><string>ca-app-pub-${pub}~1</string></dict></plist>` });
const withFile = async (text, files, status = 200) => {
  const base = await serve((req, res) => (req.url === "/app-ads.txt" ? res.writeHead(status).end(text) : res.writeHead(404).end()));
  return checkPages({ developer: base }, undefined, { files });
};

test("pages-app-ads-txt: no line for the project's publisher is an error", async () => {
  const { found, base } = await run("pages-app-ads-txt-bad");
  assert.deepEqual(ids(found), ["pages-app-ads-txt"]);
  assert.equal(found[0].rule.severity, "error");
  assert.equal(found[0].message, `${base}/app-ads.txt has google.com lines for pub-9999999999999999 but none for pub-1111111111111111`);
});

test("pages-app-ads-txt-cert: a wrong certification id is a warning, not an error", async () => {
  const { found, base } = await run("pages-app-ads-txt-cert-bad");
  assert.deepEqual(ids(found), ["pages-app-ads-txt-cert"]);
  assert.equal(found[0].rule.severity, "warn");
  assert.equal(found[0].message, `${base}/app-ads.txt lists pub-1111111111111111 with certification id aaaaaaaaaaaaaaaa, not f08c47fec0942fa0`);
});

test("pages-app-ads-txt-cert: a DIRECT line without the field is a warning too; reseller-only and missing files stay errors", async () => {
  const files = walk(project("1"));
  assert.deepEqual(ids(await withFile("google.com, pub-1, DIRECT\n", files)), ["pages-app-ads-txt-cert"]);
  assert.deepEqual(ids(await withFile("google.com, pub-1, RESELLER, f08c47fec0942fa0\n", files)), ["pages-app-ads-txt"]);
  assert.deepEqual(ids(await withFile("", files, 404)), ["pages-app-ads-txt"]);
  assert.deepEqual(ids(await withFile("google.com, pub-1, DIRECT\ngoogle.com, pub-1, RESELLER, f08c47fec0942fa0\n", files)), ["pages-app-ads-txt-cert"]);
});

test("pages-app-ads-txt: comments, variables, reseller lines, case and spacing still pass", async () => {
  const { found, notes } = await run("pages-app-ads-txt-good");
  assert.deepEqual(found, []);
  assert.deepEqual(notes, []);
});

test("pages-developer-url: a redirect to another host warns", async () => {
  const { found, base } = await run("pages-developer-url-bad");
  assert.deepEqual(ids(found), ["pages-developer-url"]);
  assert.equal(found[0].rule.severity, "warn");
  assert.match(found[0].message, new RegExp(`^${base} redirects to localhost:\\d+$`));
});

test("pages-developer-url: no redirect passes", async () => {
  assert.deepEqual((await run("pages-developer-url-good")).found, []);
});

test("parseAppAds drops comments, blank lines, variables and the BOM, and reads CRLF", () => {
  const lines = parseAppAds("﻿# top\r\n\r\ncontact=a@b.c\r\nsubdomain=x.example.com\r\nGoogle.com , pub-1 , direct , F08C47FEC0942FA0 # note\r\nnot a record\r\nexample.com, 7, RESELLER\r\n");
  assert.deepEqual(lines, [
    { domain: "google.com", account: "pub-1", relationship: "DIRECT", cert: "f08c47fec0942fa0" },
    { domain: "example.com", account: "7", relationship: "RESELLER", cert: undefined },
  ]);
});

test("appAdsProblem: reseller, missing cert, wrong cert, other publisher, empty", () => {
  const p = (text, pub = "1") => { const x = appAdsProblem(parseAppAds(text), pub); return x && [x.id, x.text]; };
  assert.equal(p("google.com, pub-1, DIRECT, f08c47fec0942fa0"), undefined);
  assert.deepEqual(p("google.com, pub-1, DIRECT"), ["pages-app-ads-txt-cert", "lists pub-1 without the certification id f08c47fec0942fa0"]);
  assert.deepEqual(p("google.com, pub-1, RESELLER, f08c47fec0942fa0"), ["pages-app-ads-txt", "lists pub-1 as RESELLER, not DIRECT"]);
  assert.deepEqual(p("google.com, pub-1, DIRECT, 0000000000000000"), ["pages-app-ads-txt-cert", "lists pub-1 with certification id 0000000000000000, not f08c47fec0942fa0"]);
  assert.deepEqual(p("google.com, pub-2, DIRECT, f08c47fec0942fa0"), ["pages-app-ads-txt", "has google.com lines for pub-2 but none for pub-1"]);
  assert.deepEqual(p("adnetwork.com, pub-1, DIRECT, f08c47fec0942fa0"), ["pages-app-ads-txt", "has no google.com line for pub-1"]);
  assert.deepEqual(p(""), ["pages-app-ads-txt", "has no google.com line for pub-1"]);
});

test("a DIRECT line wins over a reseller line for the same publisher, in either order", () => {
  const direct = "google.com, pub-1, DIRECT, f08c47fec0942fa0";
  const reseller = "google.com, pub-1, RESELLER, f08c47fec0942fa0";
  assert.equal(appAdsProblem(parseAppAds(`${reseller}\n${direct}`), "1"), undefined);
  assert.equal(appAdsProblem(parseAppAds(`${direct}\n${reseller}`), "1"), undefined);
});

test("a file with several publishers passes when the project's publisher is among them", async () => {
  const text = "google.com, pub-5, DIRECT, f08c47fec0942fa0\ngoogle.com, pub-1, DIRECT, f08c47fec0942fa0\n";
  assert.deepEqual(await withFile(text, walk(project("1"))), []);
});

test("a project with two publishers needs both, and the finding names the missing one", async () => {
  const dir = tempProject({
    "ios/Info.plist": `<plist><dict><key>GADApplicationIdentifier</key><string>ca-app-pub-1~1</string></dict></plist>`,
    "android/AndroidManifest.xml": `<manifest><application><meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="ca-app-pub-2~2"/></application></manifest>`,
  });
  const found = await withFile("google.com, pub-1, DIRECT, f08c47fec0942fa0\n", walk(dir));
  assert.equal(found.length, 1);
  assert.match(found[0].message, /has google\.com lines for pub-1 but none for pub-2$/);
});

test("a 404, an HTML page and a dead host each fail", async () => {
  const files = walk(project("1"));
  assert.match((await withFile("", files, 404))[0].message, /returned 404, expected 200$/);
  const html = await withFile("<!doctype html><title>Welcome</title>", files);
  assert.match(html[0].message, /has no google\.com line for pub-1$/);
  const dead = await checkPages({ developer: "http://127.0.0.1:1" }, undefined, { files });
  assert.match(dead[0].message, /^http:\/\/127\.0\.0\.1:1\/app-ads\.txt did not load: /);
});

test("a redirect inside the same host to the real file is followed", async () => {
  const base = await serve((req, res) => {
    if (req.url === "/app-ads.txt") return res.writeHead(301, { location: "/ads/app-ads.txt" }).end();
    if (req.url === "/ads/app-ads.txt") return res.writeHead(200).end("google.com, pub-1, DIRECT, f08c47fec0942fa0");
    res.writeHead(200).end("home");
  });
  assert.deepEqual(await checkPages({ developer: base }, undefined, { files: walk(project("1")) }), []);
});

test("a non-local developer URL is fetched over HTTPS", async () => {
  const [f] = await checkPages({ developer: "http://storeprobe-test.invalid/about" }, undefined, { files: walk(project("1")), note() {} });
  assert.equal(f.rule.id, "pages-app-ads-txt");
  assert.match(f.message, /^https:\/\/storeprobe-test\.invalid\/app-ads\.txt did not load/);
});

test("no AdMob ID in the project: no finding and a note, the redirect check still runs", async () => {
  const notes = [];
  const base = await serve((req, res) => res.writeHead(200).end("home"));
  const dir = tempProject({ "Info.plist": "<plist><dict><key>CFBundleIdentifier</key><string>a.b</string></dict></plist>" });
  assert.deepEqual(await checkPages({ developer: base }, undefined, { files: walk(dir), note: (m) => notes.push(m) }), []);
  assert.deepEqual(notes, ["skipped pages-app-ads-txt, no AdMob app ID in the project"]);
});

test("no project folder (an .aab, say): skipped with a note", async () => {
  const notes = [];
  const base = await serve((req, res) => res.writeHead(200).end("home"));
  assert.deepEqual(await checkPages({ developer: base }, undefined, { note: (m) => notes.push(m) }), []);
  assert.match(notes[0], /needs a project folder/);
});

test("admobPublishers: plist and manifest, comments, placeholders and the Google sample ID are ignored", () => {
  const dir = tempProject({
    "ios/Info.plist": `<plist><dict><!-- <key>GADApplicationIdentifier</key><string>ca-app-pub-7~1</string> -->
      <key>GADApplicationIdentifier</key><string>ca-app-pub-1111~2</string></dict></plist>`,
    "android/AndroidManifest.xml": `<manifest><application>
      <meta-data android:value="ca-app-pub-2222~3" android:name="com.google.android.gms.ads.APPLICATION_ID"/>
      <meta-data android:name="other" android:value="ca-app-pub-8~1"/>
    </application></manifest>`,
    "other/Info.plist": `<plist><dict><key>GADApplicationIdentifier</key><string>$(ADMOB_APP_ID)</string></dict></plist>`,
    "sample/Info.plist": `<plist><dict><key>GADApplicationIdentifier</key><string>ca-app-pub-3940256099942544~1458002511</string></dict></plist>`,
  });
  assert.deepEqual(admobPublishers(walk(dir)).sort(), ["1111", "2222"]);
});

// CLI: the flag and the config key reach the check.
const exec = promisify(execFile);
const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const probe = (args, cwd) => exec(process.execPath, [cli, ...args], { cwd }).then((r) => ({ code: 0, ...r }), (e) => e);

test("cli: --developer-url runs the pages group and exits 1 on a bad app-ads.txt", async () => {
  const base = await serveFixture("pages-app-ads-txt-bad");
  const r = await probe(["check", fixture("pages-app-ads-txt-bad"), "--developer-url", base]);
  assert.equal(r.code, 1);
  assert.match(r.stdout, /^error  pages-app-ads-txt/m);
});

test("cli: a wrong certification id exits 0 by default and 1 with --fail-on warn", async () => {
  const base = await serveFixture("pages-app-ads-txt-cert-bad");
  const r = await probe(["check", fixture("pages-app-ads-txt-cert-bad"), "--developer-url", base]);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^warn   pages-app-ads-txt-cert/m);
  assert.equal((await probe(["check", fixture("pages-app-ads-txt-cert-bad"), "--developer-url", base, "--fail-on", "warn"])).code, 1);
});

test("cli: developer-url can be set in the config file", async () => {
  const base = await serveFixture("pages-app-ads-txt-good");
  const cwd = tempProject({ "storeprobe.config.json": JSON.stringify({ "developer-url": base }) });
  const r = await probe(["check", fixture("pages-app-ads-txt-good")], cwd);
  assert.equal(r.code, 0, r.stdout + r.stderr);
});

test("cli: --developer-url must be a URL", async () => {
  const r = await probe(["check", fixture("empty"), "--developer-url", "example.com"]);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /--developer-url must be a full URL/);
});

test("cli: --help and explain know the new flag and rules", async () => {
  assert.match((await probe(["--help"])).stdout, /--developer-url <url>/);
  assert.match((await probe(["explain", "pages-app-ads-txt"])).stdout, /f08c47fec0942fa0/);
  assert.match((await probe(["explain", "pages-app-ads-txt-cert"])).stdout, /optional/);
  assert.match((await probe(["explain", "pages-developer-url"])).stdout, /checks: The developer URL does not redirect/);
});
