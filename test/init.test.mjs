import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const run = (cwd, ...args) => spawnSync(process.execPath, [cli, "init", ...args], { cwd, encoding: "utf8" });
const tmp = () => mkdtempSync(join(tmpdir(), "sp-init-"));

test("init writes the config, and no workflow without .github", () => {
  const d = tmp();
  assert.equal(run(d).status, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(d, "storeprobe.config.json"), "utf8")).rules, {});
  assert.equal(existsSync(join(d, ".github")), false);
});

test("init writes the workflow when .github exists", () => {
  const d = tmp();
  mkdirSync(join(d, ".github"));
  run(d);
  assert.match(readFileSync(join(d, ".github/workflows/storeprobe.yml"), "utf8"), /uses: TheRiseCollection\/storeprobe@v0/);
});

test("init never overwrites without --force", () => {
  const d = tmp();
  writeFileSync(join(d, "storeprobe.config.json"), "mine");
  assert.match(run(d).stdout, /skipped/);
  assert.equal(readFileSync(join(d, "storeprobe.config.json"), "utf8"), "mine");
  run(d, "--force");
  assert.notEqual(readFileSync(join(d, "storeprobe.config.json"), "utf8"), "mine");
});
