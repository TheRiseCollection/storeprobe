import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, "explain", ...args], { encoding: "utf8" });

test("explain prints the rule's check, fix and link", () => {
  const r = run("ios-usage-string");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /checks: Every permission/);
  assert.match(r.stdout, /why: .*5\.1\.1/);
  assert.match(r.stdout, /fix: +Add the key to Info\.plist/);
  assert.match(r.stdout, /see: +https:\/\/developer\.apple\.com/);
});

test("explain exits 2 on an unknown or missing rule", () => {
  assert.equal(run("nope").status, 2);
  assert.equal(run().status, 2);
});
