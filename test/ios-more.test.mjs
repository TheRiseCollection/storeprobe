import { test } from "node:test";
import assert from "node:assert/strict";
import { checkIos, checkDevServer } from "../dist/checks/ios.js";
import { walk } from "../dist/project.js";
import { fixture } from "./helpers.mjs";

const files = (dir) => walk(fixture(dir));
const has = (dir, id) => [...checkIos(files(dir)), ...checkDevServer(files(dir))].some((f) => f.rule.id === id);

test("ios-siwa fails on the bad fixture and passes on the good one", () => {
  assert.ok(has("ios-siwa-bad", "ios-siwa"));
  assert.ok(!has("ios-siwa-good", "ios-siwa"));
});

test("ios-account-deletion fails on the bad fixture and passes on the good one", () => {
  assert.ok(has("ios-account-deletion-bad", "ios-account-deletion"));
  assert.ok(!has("ios-account-deletion-good", "ios-account-deletion"));
});

test("ios-att-call fails on the bad fixture and passes on the good one", () => {
  assert.ok(has("ios-att-call-bad", "ios-att-call"));
  assert.ok(!has("ios-att-call-good", "ios-att-call"));
});

test("ios-background-modes fails on the bad fixture and passes on the good one", () => {
  assert.ok(has("ios-background-modes-bad", "ios-background-modes"));
  assert.ok(!has("ios-background-modes-good", "ios-background-modes"));
});

test("ios-ats-arbitrary-loads fails on the bad fixture and passes on the good one", () => {
  assert.ok(has("ios-ats-arbitrary-loads-bad", "ios-ats-arbitrary-loads"));
  assert.ok(!has("ios-ats-arbitrary-loads-good", "ios-ats-arbitrary-loads"));
});

test("dev-server-url fails on the bad fixture and passes on the good one", () => {
  assert.ok(has("dev-server-url-bad", "dev-server-url"));
  assert.ok(!has("dev-server-url-good", "dev-server-url"));
});
