import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { checkArtifact } from "../dist/checks/artifact.js";
import { zip } from "./helpers.mjs";

const APP_ID = "ca-app-pub-1111111111111111~2222222222";
const TEST_UNIT = "ca-app-pub-3940256099942544/1033173712";
const ADS_DEX = "dex\n035 Lcom/google/android/gms/ads/MobileAds; more";
const utf16 = (s) => Buffer.from(s, "utf16le");
const ids = (path) => checkArtifact(path).map((f) => f.rule.id).sort();

test("an .apk with a real app ID passes", () => {
  const apk = zip("good.apk", {
    "AndroidManifest.xml": Buffer.concat([utf16("\0meta-data"), utf16(APP_ID)]),
    "classes.dex": ADS_DEX,
    "resources.arsc": "res",
  });
  assert.deepEqual(ids(apk), []);
});

test("an .apk with a test unit and no app ID fails both rules", () => {
  const apk = zip("bad.apk", {
    "AndroidManifest.xml": utf16("<manifest/>"),
    "classes.dex": `${ADS_DEX} "${TEST_UNIT}"`,
    "resources.arsc": utf16("ca-app-pub-0000000000000000~0000000000"),
  });
  const found = checkArtifact(apk);
  assert.deepEqual(found.map((f) => f.rule.id).sort(), ["artifact-admob-app-id", "artifact-test-ad-id"]);
  assert.match(found.find((f) => f.rule.id === "artifact-test-ad-id").message, /in classes\.dex/);
});

test("an .aab reads the app ID from base/manifest", () => {
  const good = zip("good.aab", { "base/manifest/AndroidManifest.xml": APP_ID, "base/dex/classes.dex": ADS_DEX });
  const bad = zip("bad.aab", { "base/manifest/AndroidManifest.xml": "x", "base/dex/classes.dex": ADS_DEX });
  assert.deepEqual(ids(good), []);
  assert.deepEqual(ids(bad), ["artifact-admob-app-id"]);
});

test("an .apk without an ads SDK needs no app ID", () => {
  assert.deepEqual(ids(zip("plain.apk", { "AndroidManifest.xml": "x", "classes.dex": "dex" })), []);
});

test("an .ipa is checked for GADApplicationIdentifier and test units", () => {
  const good = zip("good.ipa", {
    "Payload/Demo.app/Info.plist": `bplist00 GADApplicationIdentifier ${APP_ID}`,
    "Payload/Demo.app/Demo": "binary GADMobileAds",
  });
  const bad = zip("bad.ipa", {
    "Payload/Demo.app/Info.plist": "bplist00 CFBundleExecutable",
    "Payload/Demo.app/Frameworks/GoogleMobileAds.framework/GoogleMobileAds": "sdk",
    "Payload/Demo.app/public/main.js": `const unit = "${TEST_UNIT}";`,
  });
  assert.deepEqual(ids(good), []);
  assert.deepEqual(ids(bad), ["artifact-admob-app-id", "artifact-test-ad-id"]);
});

test("the CLI exits 2 on a file that is not a zip", () => {
  const path = zip("x.apk", {}).replace(/x\.apk$/, "broken.apk");
  writeFileSync(path, "not a zip");
  const r = spawnSync(process.execPath, ["dist/cli.js", "check", path], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /not a zip archive/);
});
