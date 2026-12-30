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

test("a manifest at the module root is checked, a debug one is not", () => {
  const xml = '<manifest><application android:debuggable="true" android:usesCleartextTraffic="true"/></manifest>';
  assert.deepEqual(ids(check(tempProject({ "app/AndroidManifest.xml": xml }))), ["android-cleartext", "android-debuggable"]);
  assert.deepEqual(check(tempProject({ "app/src/debug/AndroidManifest.xml": xml })), []);
});

test("a targetSdk given by name is a warning, unless its number is in the project", () => {
  const app = (extra) => ids(check(tempProject({ "app/src/main/AndroidManifest.xml": "<manifest/>", ...extra })));
  for (const line of ["targetSdkVersion flutter.targetSdkVersion", "targetSdkVersion(flutter.targetSdkVersion)", "targetSdk = flutter.targetSdkVersion", "targetSdk = libs.versions.targetSdk.get().toInt()"]) {
    assert.deepEqual(app({ "app/build.gradle": `defaultConfig {\n  ${line}\n}` }), ["android-target-sdk-unread"], line);
  }
  // Kotlin's call form is a number like any other.
  assert.deepEqual(app({ "app/build.gradle.kts": "defaultConfig {\n  targetSdkVersion(36)\n}" }), []);
  assert.deepEqual(app({ "app/build.gradle.kts": "defaultConfig {\n  targetSdkVersion(30)\n}" }), ["android-target-sdk"]);
  // The block form of Android Gradle Plugin 9, and the platform name in quotes.
  for (const line of ["targetSdk { version = release(N) }", "targetSdk {\n    version = release(N) { minorApiLevel = 1 }\n  }", 'targetSdkVersion "android-N"', "targetSdkVersion 'android-N'", 'targetSdkVersion("android-N")']) {
    assert.deepEqual(app({ "app/build.gradle": `defaultConfig {\n  ${line.replace("N", "36")}\n}` }), [], line);
    assert.deepEqual(app({ "app/build.gradle": `defaultConfig {\n  ${line.replace("N", "30")}\n}` }), ["android-target-sdk"], line);
  }
  const named = { "app/build.gradle": "targetSdkVersion rootProject.ext.targetSdkVersion" };
  assert.deepEqual(app({ ...named, "variables.gradle": "ext {\n  targetSdkVersion = 36\n}" }), []);
  assert.deepEqual(app({ ...named, "gradle/libs.versions.toml": '[versions]\ntargetSdk = "34"' }), ["android-target-sdk"]);
});

test("a folder with no Android project is skipped", () => {
  assert.deepEqual(check(fixture("empty")), []);
});
