import { test } from "node:test";
import assert from "node:assert/strict";
import { checkIos } from "../dist/checks/ios.js";
import { walk } from "../dist/project.js";
import { fixture, tempProject } from "./helpers.mjs";

const check = (dir) => checkIos(walk(dir));

test("a complete iOS project passes", () => {
  assert.deepEqual(check(fixture("ios-good")), []);
});

test("an incomplete iOS project fails every iOS rule", () => {
  const found = check(fixture("ios-bad"));
  const byRule = (id) => found.filter((f) => f.rule.id === id);
  assert.deepEqual([...new Set(found.map((f) => f.rule.id))].sort(), [
    "admob-app-id", "ios-att-string", "ios-export-compliance",
    "ios-privacy-manifest", "ios-required-reason", "ios-usage-string",
  ]);
  const usage = byRule("ios-usage-string").map((f) => f.message);
  assert.ok(usage.some((m) => /AVCaptureDevice is used but NSCameraUsageDescription is missing/.test(m)));
  assert.ok(usage.some((m) => /NSLocationWhenInUseUsageDescription is empty/.test(m)));
  assert.ok(!usage.some((m) => /CNContactStore/.test(m)), "a commented-out API is not a use");
  assert.match(byRule("ios-required-reason")[0].message, /NSPrivacyAccessedAPICategoryUserDefaults/);
  assert.equal(byRule("ios-required-reason")[0].line, 10);
});

test("Capacitor plugins and INFOPLIST_KEY build settings count", () => {
  const dir = tempProject({
    "package.json": JSON.stringify({ dependencies: { "@capacitor/camera": "^7.0.0" } }),
    "ios/App/App.xcodeproj/project.pbxproj": 'INFOPLIST_KEY_NSCameraUsageDescription = "Take a profile photo.";\n',
    "ios/App/App/PrivacyInfo.xcprivacy": "<plist/>",
  });
  const found = check(dir).filter((f) => f.rule.id === "ios-usage-string");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /@capacitor\/camera is a dependency but NSPhotoLibraryUsageDescription is missing/);
});

test("a folder with no iOS project is skipped", () => {
  assert.deepEqual(check(fixture("empty")), []);
});

test("a stale Package.resolved does not count as an ads SDK", () => {
  const dir = tempProject({
    "ios/App/App/Info.plist": "<dict><key>CFBundleExecutable</key><string>App</string></dict>",
    "ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved":
      '{ "pins": [{ "identity": "swift-package-manager-google-mobile-ads" }] }',
  });
  assert.deepEqual(check(dir).map((f) => f.rule.id).filter((id) => /admob|att/.test(id)), []);
});

test("an Xcode-managed Swift package counts as an ads SDK", () => {
  const dir = tempProject({
    "ios/App/App/Info.plist": "<dict><key>CFBundleExecutable</key><string>App</string></dict>",
    "ios/App/App.xcodeproj/project.pbxproj":
      'repositoryURL = "https://github.com/googleads/swift-package-manager-google-mobile-ads.git";',
  });
  assert.ok(check(dir).some((f) => f.rule.id === "admob-app-id"));
});

test("a partial Info.plist that a project points at still supplies purpose strings", () => {
  const dir = tempProject({
    "App/Info.plist": "<dict><key>NSLocationWhenInUseUsageDescription</key><string>Show meets near you.</string><key>NSCalendarsWriteOnlyAccessUsageDescription</key><string>Add a meet.</string></dict>",
    "App.xcodeproj/project.pbxproj": "INFOPLIST_FILE = App/Info.plist;\nGENERATE_INFOPLIST_FILE = YES;\n",
    "App/Loc.swift": "import CoreLocation\nlet m = CLLocationManager()\n",
    "App/Cal.swift": "import EventKit\nlet s = EKEventStore()\n",
  });
  assert.deepEqual(check(dir).filter((f) => f.rule.id === "ios-usage-string"), []);
});
