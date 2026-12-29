import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

test("prints usage with --help", () => {
  const r = run("--help");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /usage: storeprobe check <path>/);
});

test("exits 2 without a command", () => {
  assert.equal(run().status, 2);
});

test("exits 2 on a missing path", () => {
  const r = run("check", "no/such/dir");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /not found/);
});

test("exits 2 on an unknown check group", () => {
  const r = run("check", "test/fixtures/empty", "--checks", "static,vibes");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown check group: vibes/);
});

test("a clean run exits 0 and json is valid", () => {
  const r = run("check", "test/fixtures/android-good", "--format", "json");
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).errors, 0);
});

test("a folder with nothing to check exits 2, not clean", () => {
  const r = run("check", "test/fixtures/empty");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /nothing to check in test\/fixtures\/empty/);
  assert.equal(r.stdout, "");
});

test("the text report ends with what ran", () => {
  assert.match(run("check", "test/fixtures/android-good").stdout, /no problems found\nran: static\n$/);
});

test("--version prints the package version", () => {
  assert.equal(run("--version").stdout.trim(), JSON.parse(readFileSync("package.json", "utf8")).version);
});

test("exits 2 on an unknown format", () => {
  assert.equal(run("check", "test/fixtures/empty", "--format", "xml").status, 2);
});

test("exits 2 on a non-numeric --target-sdk", () => {
  assert.equal(run("check", "test/fixtures/empty", "--target-sdk", "latest").status, 2);
});

test("exits 1 when a static check finds an error", () => {
  const r = run("check", "test/fixtures/android-bad");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^error  android-target-sdk/m);
});

test("exits 2 on a privacy URL that is not a URL", () => {
  const r = run("check", "test/fixtures/empty", "--privacy-url", "example.com/privacy");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--privacy-url must be a full URL/);
});

test("--help lists the exit codes", () => {
  assert.match(run("--help").stdout, /exit codes:\n  0 .*\n  1 .*\n  2 /);
});

test("--fail-on warn exits 1 on a warning, the default does not", () => {
  assert.equal(run("check", "test/fixtures/android-warn").status, 0);
  assert.equal(run("check", "test/fixtures/android-warn", "--fail-on", "warn").status, 1);
});

test("--fail-on never exits 0 on errors", () => {
  assert.equal(run("check", "test/fixtures/android-bad", "--fail-on", "never").status, 0);
});

test("exits 2 on a bad --fail-on", () => {
  const r = run("check", "test/fixtures/empty", "--fail-on", "sometimes");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--fail-on must be error, warn or never/);
});

test("--format junit writes JUnit XML", () => {
  const r = run("check", "test/fixtures/android-bad", "--format", "junit");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^<\?xml[^]*<testsuites [^>]*failures="4"[^]*<\/testsuites>\n$/);
});

test("exits 2 on an unknown flag", () => {
  const r = run("check", "test/fixtures/empty", "--nope");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Unknown option '--nope'/);
});
