import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, "check", "test/fixtures/android-bad", ...args], { encoding: "utf8" });
const file = () => join(mkdtempSync(join(tmpdir(), "sp-bl-")), "baseline.json");

test("--update-baseline writes the file and exits 0", () => {
  const b = file();
  const r = run("--baseline", b, "--update-baseline");
  assert.equal(r.status, 0);
  const { findings } = JSON.parse(readFileSync(b, "utf8"));
  assert.ok(findings.some((e) => e.rule === "android-target-sdk"));
  assert.ok(findings.every((e) => !("line" in e)));
});

test("a baseline hides known findings", () => {
  const b = file();
  run("--baseline", b, "--update-baseline");
  const r = run("--baseline", b);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /no problems found/);
});

test("a finding not in the baseline still fails", () => {
  const b = file();
  writeFileSync(b, JSON.stringify({ findings: [] }));
  assert.equal(run("--baseline", b).status, 1);
  writeFileSync(b, JSON.stringify({ findings: [{ rule: "android-target-sdk", file: "elsewhere.gradle" }] }));
  assert.equal(run("--baseline", b).status, 1);
});

test("missing baseline and --update-baseline without --baseline exit 2", () => {
  assert.equal(run("--baseline", "no/such.json").status, 2);
  assert.equal(run("--update-baseline").status, 2);
});
