import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { checkRuntime } from "../dist/checks/runtime.js";
import { fixture, tempProject } from "./helpers.mjs";

const ids = async (name) => (await checkRuntime(fixture(name))).map((f) => f.rule.id);

test("a clean site that waits for consent passes", async () => {
  assert.deepEqual(await ids("web-clean"), []);
});

test("a tracker on load is flagged once across both devices", async () => {
  const found = await checkRuntime(fixture("web-tracker"));
  assert.deepEqual(found.map((f) => f.rule.id), ["runtime-tracker-before-consent"]);
  assert.match(found[0].message, /www\.googletagmanager\.com/);
});

test("a plain http load is flagged", async () => {
  assert.deepEqual(await ids("web-http"), ["runtime-insecure-load"]);
});

test("an uncaught exception on load is flagged", async () => {
  const found = await checkRuntime(fixture("web-throw"));
  assert.deepEqual(found.map((f) => f.rule.id), ["runtime-page-error"]);
  assert.match(found[0].message, /TypeError/);
});

test("a link to an outside checkout is flagged", async () => {
  assert.deepEqual(await ids("web-checkout"), ["runtime-external-checkout"]);
});

test("the CLI runs runtime checks with --web and exits 1 on an error", () => {
  const r = spawnSync(process.execPath, ["dist/cli.js", "check", "test/fixtures/empty", "--web", "test/fixtures/web-http"], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^error  runtime-insecure-load/m);
});

test("the CLI exits 2 when --web is not a folder", () => {
  const r = spawnSync(process.execPath, ["dist/cli.js", "check", "test/fixtures/empty", "--web", "no/such/dir"], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--web must be a folder/);
});

test("a console error on load is flagged", async () => {
  const found = await checkRuntime(fixture("web-console"));
  assert.deepEqual(found.map((f) => f.rule.id), ["runtime-console-error"]);
  assert.match(found[0].message, /config\.json missing/);
});

test("a screen that is one flat color is flagged", async () => {
  const found = await checkRuntime(fixture("web-blank"));
  assert.ok(found.some((f) => f.rule.id === "runtime-blank-screen"));
});

test("placeholder text on screen is flagged, a to-do app and hidden text are not", async () => {
  const found = await checkRuntime(fixture("web-placeholder"));
  assert.deepEqual(found.map((f) => f.message), [
    'placeholder text on screen: "Lorem ipsum dolor sit amet"',
    'placeholder text on screen: "TODO: write the onboarding copy"',
  ]);
});

test("a tap target under 44 by 44 points is a warning", async () => {
  const found = await checkRuntime(fixture("web-tap"));
  assert.deepEqual(found.map((f) => [f.rule.id, f.rule.severity]), [["runtime-tap-target", "warn"]]);
  assert.match(found[0].message, /<button> "x" is 30 by 30 points/);
});

test("the CLI runs runtime checks on its own for a folder with www/index.html", () => {
  const r = spawnSync(process.execPath, ["dist/cli.js", "check", "test/fixtures/capacitor-app"], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^error  runtime-console-error/m);
});

test("the CLI runs runtime checks on a build folder passed as the path", () => {
  const r = spawnSync(process.execPath, ["dist/cli.js", "check", "test/fixtures/web-tap", "--checks", "runtime"], { encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^warn   runtime-tap-target/m);
});

test("auto-detected runtime checks are skipped when Chromium is missing", () => {
  const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: "/nonexistent" };
  const app = tempProject({ "www/index.html": "<p>app</p>", "android/app/src/main/AndroidManifest.xml": "<manifest/>" });
  const auto = spawnSync(process.execPath, ["dist/cli.js", "check", app], { encoding: "utf8", env });
  assert.equal(auto.status, 0);
  assert.match(auto.stderr, /skipped runtime checks, Chromium is not installed/);
  assert.match(auto.stdout, /\nran: static; skipped: runtime \(Chromium is not installed\)\n$/);
  // Nothing but a web build, and it could not be loaded: nothing was checked, so not a pass.
  const none = spawnSync(process.execPath, ["dist/cli.js", "check", "test/fixtures/capacitor-app"], { encoding: "utf8", env });
  assert.equal(none.status, 2);
  assert.match(none.stderr, /nothing was checked/);
  const asked = spawnSync(process.execPath, ["dist/cli.js", "check", "test/fixtures/capacitor-app", "--checks", "runtime"], { encoding: "utf8", env });
  assert.equal(asked.status, 2);
});
