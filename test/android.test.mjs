import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAndroid } from "../dist/checks/android.js";
import { walk } from "../dist/project.js";
import { fixture, tempProject } from "./helpers.mjs";

const check = (dir, floor) => checkAndroid(walk(dir), floor);
const ids = (found) => found.map((f) => f.rule.id).sort();

test("a complete Android project passes", () => {
  assert.deepEqual(check(fixture("android-good")), []);
});

test("an incomplete Android project fails every Android rule", () => {
  const found = check(fixture("android-bad"));
  assert.deepEqual(ids(found), [
    "admob-app-id", "android-ad-id", "android-implied-feature", "android-target-sdk", "android-ump-consent",
  ]);
  const sdk = found.find((f) => f.rule.id === "android-target-sdk");
  assert.match(sdk.message, /targetSdk is 34, Google Play needs 36/);
  assert.equal(sdk.line, 4);
  assert.equal(found.find((f) => f.rule.id === "android-ad-id").line, 6);
});

test("the targetSdk floor can be lowered", () => {
  assert.ok(!ids(check(fixture("android-bad"), 34)).includes("android-target-sdk"));
});

test("AD_ID without an ads SDK is a warning", () => {
  const dir = tempProject({
    "app/src/main/AndroidManifest.xml": '<manifest>\n<uses-permission android:name="com.google.android.gms.permission.AD_ID"/>\n</manifest>',
  });
  assert.deepEqual(ids(check(dir)), ["android-ad-id-unused"]);
});

test("a Capacitor app with the AdMob plugin and a consent call passes UMP", () => {
  const dir = tempProject({
    "package.json": JSON.stringify({ dependencies: { "@capacitor-community/admob": "^7.0.0" } }),
    "src/ads.ts": "await AdMob.requestConsentInfo();",
    "android/app/src/main/AndroidManifest.xml":
      '<manifest><meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="@string/admob_app_id"/></manifest>',
  });
  assert.deepEqual(check(dir), []);
});

test("a folder with no Android project is skipped", () => {
  assert.deepEqual(check(fixture("empty")), []);
});
