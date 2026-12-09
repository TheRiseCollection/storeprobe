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

test("android-restricted-permission fails on the bad fixture and passes on the good one", () => {
  assert.ok(has("android-restricted-permission-bad", "android-restricted-permission"));
  assert.ok(!has("android-restricted-permission-good", "android-restricted-permission"));
});

test("android-fgs-type fails on the bad fixture and passes on the good one", () => {
  assert.ok(has("android-fgs-type-bad", "android-fgs-type"));
  assert.ok(!has("android-fgs-type-good", "android-fgs-type"));
});

test("android-debuggable fails on the bad fixture and passes on the good one", () => {
  assert.ok(has("android-debuggable-bad", "android-debuggable"));
  assert.ok(!has("android-debuggable-good", "android-debuggable"));
});

test("android-debuggable also reads a release build type in Gradle", () => {
  assert.ok(has("android-debuggable-bad", "android-debuggable"));
});
