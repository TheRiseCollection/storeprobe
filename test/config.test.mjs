import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { fixture, tempProject } from "./helpers.mjs";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const run = (args, cwd) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", cwd });
const config = (name) => fixture(`config/${name}`);

test("a malformed storeprobe.config.json exits 2 and names the file", () => {
  const r = run(["check", fixture("empty")], config("malformed"));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^storeprobe: storeprobe\.config\.json is not valid JSON: /);
  assert.equal(r.stdout, "");
});

test("--help still works next to a malformed config", () => {
  assert.equal(run(["--help"], config("malformed")).status, 0);
});

test("a --config that does not exist exits 2", () => {
  const r = run(["check", fixture("empty"), "--config", "nope.json"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /config not found: nope\.json/);
});

test("a config that is not an object exits 2", () => {
  const dir = tempProject({ "storeprobe.config.json": "[]" });
  const r = run(["check", fixture("empty")], dir);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /must hold a JSON object/);
});

test("rules can be turned off, down to warn, or up to error", () => {
  const bad = run(["check", fixture("android-bad"), "--config", config("rules.json")]);
  assert.equal(bad.status, 1, "android-implied-feature is raised to error");
  assert.doesNotMatch(bad.stdout, /android-target-sdk|android-ad-id|admob-app-id/);
  assert.match(bad.stdout, /^warn   android-ump-consent/m);
  assert.match(bad.stdout, /^error  android-implied-feature/m);
  assert.match(bad.stdout, /1 error\(s\), 1 warning\(s\)/);
});

test("a rule level that is not off, warn or error exits 2", () => {
  const r = run(["check", fixture("empty"), "--config", config("bad-level.json")]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /rule android-target-sdk must be off, warn or error, got "ignore"/);
});

test("the config sets flag defaults and flags win over it", () => {
  const fromFile = run(["check", fixture("android-warn"), "--config", config("defaults.json")]);
  assert.equal(fromFile.status, 1);
  assert.equal(JSON.parse(fromFile.stdout).warnings, 1);
  const flagsWin = run(["check", fixture("android-warn"), "--config", config("defaults.json"), "--fail-on", "error", "--format", "text"]);
  assert.equal(flagsWin.status, 0);
  assert.match(flagsWin.stdout, /^storeprobe .* checked /);
});

test("storeprobe.config.json is read from the folder storeprobe runs in", () => {
  const dir = tempProject({ "storeprobe.config.json": JSON.stringify({ "fail-on": "never" }) });
  assert.equal(run(["check", fixture("android-bad")], dir).status, 0);
});

test("unknown keys and rule ids are ignored with a warning", () => {
  const r = run(["check", fixture("android-good"), "--config", config("unknown.json")]);
  assert.equal(r.status, 0);
  assert.match(r.stderr, /ignoring unknown key "colour"/);
  assert.match(r.stderr, /ignoring unknown rule "no-such-rule"/);
});

test("a relative web path is read from the config file's folder", () => {
  const r = run(["check", fixture("empty"), "--config", config("web.json")]);
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes(`--web must be a folder, got ${join(config(""), "no-such-build")}\n`), r.stderr);
});
