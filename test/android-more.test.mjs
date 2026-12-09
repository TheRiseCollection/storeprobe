import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAndroid } from "../dist/checks/android.js";
import { walk } from "../dist/project.js";
import { fixture } from "./helpers.mjs";

const has = (dir, id) => checkAndroid(walk(fixture(dir))).some((f) => f.rule.id === id);

test("android-exported fails on the bad fixture and passes on the good one", () => {
  assert.ok(has("android-exported-bad", "android-exported"));
  assert.ok(!has("android-exported-good", "android-exported"));
});

test("android-cleartext fails on the bad fixture and passes on the good one", () => {
  assert.ok(has("android-cleartext-bad", "android-cleartext"));
  assert.ok(!has("android-cleartext-good", "android-cleartext"));
});
