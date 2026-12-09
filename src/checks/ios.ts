import { basename, dirname, resolve } from "node:path";
import { finding, type Finding } from "../rules.js";
import { findAdsSdk, firstHit, lineAt, read, stripComments } from "../project.js";

// Native API -> the Info.plist purpose strings that satisfy it (any one of them).
const PERMISSION_APIS: [RegExp, string[]][] = [
  [/\bAVCaptureDevice\b|sourceType\s*=\s*\.camera\b/, ["NSCameraUsageDescription"]],
  [/\bCLLocationManager\b/, ["NSLocationWhenInUseUsageDescription"]],
  [/\bPHPhotoLibrary\b|\bPHAsset\b/, ["NSPhotoLibraryUsageDescription"]],
  [/\bUIImageWriteToSavedPhotosAlbum\b/, ["NSPhotoLibraryAddUsageDescription", "NSPhotoLibraryUsageDescription"]],
  [/\bCNContactStore\b/, ["NSContactsUsageDescription"]],
  [/\bEKEventStore\b/, ["NSCalendarsFullAccessUsageDescription", "NSCalendarsWriteOnlyAccessUsageDescription", "NSCalendarsUsageDescription", "NSRemindersFullAccessUsageDescription"]],
  [/\brequestRecordPermission\b|\bAVAudioRecorder\b/, ["NSMicrophoneUsageDescription"]],
  [/\bCBCentralManager\b|\bCBPeripheralManager\b/, ["NSBluetoothAlwaysUsageDescription"]],
  [/\bLAContext\b/, ["NSFaceIDUsageDescription"]],
  [/\bHKHealthStore\b/, ["NSHealthShareUsageDescription", "NSHealthUpdateUsageDescription"]],
  [/\bSFSpeechRecognizer\b/, ["NSSpeechRecognitionUsageDescription"]],
  [/\bCMMotionActivityManager\b|\bCMPedometer\b/, ["NSMotionUsageDescription"]],
  [/\bATTrackingManager\b/, ["NSUserTrackingUsageDescription"]],
  [/\bMPMediaLibrary\b/, ["NSAppleMusicUsageDescription"]],
  [/\bNFC(?:NDEF|Tag)ReaderSession\b/, ["NFCReaderUsageDescription"]],
];

// Capacitor plugins that call those APIs from inside node_modules, where we do not look.
const PLUGINS: Record<string, string[]> = {
  "@capacitor/camera": ["NSCameraUsageDescription", "NSPhotoLibraryUsageDescription"],
  "@capacitor/geolocation": ["NSLocationWhenInUseUsageDescription"],
  "@capacitor-community/contacts": ["NSContactsUsageDescription"],
  "@capacitor-community/bluetooth-le": ["NSBluetoothAlwaysUsageDescription"],
  "@capacitor-community/speech-recognition": ["NSSpeechRecognitionUsageDescription", "NSMicrophoneUsageDescription"],
  "@capacitor-mlkit/barcode-scanning": ["NSCameraUsageDescription"],
};

// Required-reason API -> the privacy manifest category that must declare it.
const REASON_APIS: [RegExp, string][] = [
  [/\bUserDefaults\b|\bNSUserDefaults\b/, "NSPrivacyAccessedAPICategoryUserDefaults"],
  [/\bcreationDate\b|\bmodificationDate\b|NSFileCreationDate|NSFileModificationDate|contentModificationDateKey|creationDateKey/, "NSPrivacyAccessedAPICategoryFileTimestamp"],
  [/\bsystemUptime\b|\bmach_absolute_time\b/, "NSPrivacyAccessedAPICategorySystemBootTime"],
  [/volumeAvailableCapacity|NSFileSystemFreeSize|NSFileSystemSize|\bstatfs\b|\bstatvfs\b/, "NSPrivacyAccessedAPICategoryDiskSpace"],
  [/\bactiveInputModes\b/, "NSPrivacyAccessedAPICategoryActiveKeyboards"],
];

const IOS_DEPS = ["Podfile", "Package.swift", "project.pbxproj", "package.json", "pubspec.yaml"];
const SOURCES = /\.(swift|m|mm|ts|tsx|js|jsx|dart)$/;
const SOCIAL_LOGIN = /FBSDKLoginKit|FacebookLogin|GoogleSignIn|react-native-fbsdk-next|@react-native-google-signin\/google-signin|@codetrix-studio\/capacitor-google-auth|@capacitor-community\/facebook-login|google_sign_in|flutter_facebook_auth/;
const APPLE_LOGIN = /ASAuthorizationAppleIDProvider|AuthenticationServices|apple-sign-in|apple-authentication|sign_in_with_apple|com\.apple\.developer\.applesignin/;
const SIGN_UP = /createUser\s*\(\s*withEmail|createUserWithEmailAndPassword|signUpWithEmail|auth\.signUp\s*\(/;
const DELETE_ACCOUNT = /deleteAccount|delete_account|deleteUser|deleteMyAccount|accountDeletion|account-deletion|currentUser\??\.delete\s*\(/i;
const ATT_CALL = /requestTrackingAuthorization|ATTrackingManager|AppTrackingTransparency|app-tracking-transparency|app_tracking_transparency|requestTrackingPermission|react-native-tracking-transparency/;
// Background mode -> native API that needs it. Native-only projects are checked: a plugin or Flutter package hides the call.
const BACKGROUND_APIS: Record<string, RegExp> = {
  audio: /\bAVAudioSession\b|\bAVAudioPlayer\b|\bAVPlayer\b|\bAVAudioEngine\b|\bAVSpeechSynthesizer\b/,
  location: /\bCLLocationManager\b/,
  voip: /\bPKPushRegistry\b|\bCXProvider\b/,
  "bluetooth-central": /\bCBCentralManager\b/,
};
const DEV_HOST = /localhost|127\.0\.0\.1|0\.0\.0\.0|\/\/10\.\d+\.\d+\.\d+|192\.168\.|\/\/172\.(1[6-9]|2\d|3[01])\.|\.local\b|ngrok|staging|\/\/dev\./i;
const SERVER_URL = /\bserver["']?\s*:\s*\{[^}]*?\burl["']?\s*:\s*["']([^"']+)["']/;
const isTestTarget = (f: string) => /Tests?$/.test(basename(dirname(f)));

// Runs on iOS and Android projects alike: the Capacitor config is shared.
export function checkDevServer(files: string[]): Finding[] {
  const out: Finding[] = [];
  for (const f of files.filter((f) => /^capacitor\.config\.(json|ts|js)$/.test(basename(f)))) {
    const text = stripComments(read(f));
    const m = SERVER_URL.exec(text);
    if (m && DEV_HOST.test(m[1])) out.push(finding("dev-server-url", `server.url is ${m[1]}, a dev or staging address`, f, lineAt(text, m.index)));
  }
  return out;
}

export function checkIos(files: string[]): Finding[] {
  const pbxprojs = files.filter((f) => f.endsWith(".pbxproj"));
  // A partial plist (GENERATE_INFOPLIST_FILE) has no bundle keys but is still the app's, if a project points at it.
  const referenced = new Set<string>();
  for (const pbx of pbxprojs) {
    for (const m of read(pbx).matchAll(/INFOPLIST_FILE = "?([^";]+)"?;/g)) referenced.add(resolve(dirname(dirname(pbx)), m[1]));
  }
  const plists = files.filter((f) => basename(f) === "Info.plist" && !isTestTarget(f))
    .filter((f) => (/CFBundleExecutable|CFBundleIdentifier/.test(read(f)) || referenced.has(resolve(f))) && !read(f).includes("NSExtension"));
  if (!plists.length && !pbxprojs.length) return [];

  // Keys can live in Info.plist or, in newer Xcode projects, as INFOPLIST_KEY_ build settings.
  const keys = new Map<string, string>();
  for (const f of plists) {
    for (const m of read(f).matchAll(/<key>([^<]+)<\/key>\s*(?:<string>([^<]*)<\/string>)?/g)) keys.set(m[1], m[2] ?? "set");
  }
  for (const f of pbxprojs) {
    for (const m of read(f).matchAll(/INFOPLIST_KEY_(\w+) = "?(.*?)"?;/g)) keys.set(m[1], m[2]);
  }
  const plistFile = plists[0] ?? pbxprojs[0];
  const has = (k: string) => keys.has(k);
  const out: Finding[] = [];

  const sources = files.filter((f) => /\.(swift|m|mm)$/.test(f) && !isTestTarget(f));
  const needs: { keys: string[]; why: string; file: string; line?: number }[] = [];
  for (const [re, want] of PERMISSION_APIS) {
    const hit = firstHit(sources, re);
    if (hit) needs.push({ keys: want, why: `${hit.match} is used`, file: hit.file, line: hit.line });
  }
  for (const pkg of files.filter((f) => basename(f) === "package.json")) {
    const deps = JSON.parse(read(pkg)).dependencies ?? {};
    for (const [name, want] of Object.entries(PLUGINS)) {
      for (const k of want) if (deps[name]) needs.push({ keys: [k], why: `${name} is a dependency`, file: pkg });
    }
  }
  const seen = new Set<string>();
  for (const n of needs) {
    if (seen.has(n.keys[0])) continue;
    seen.add(n.keys[0]);
    const present = n.keys.find(has);
    if (!present) out.push(finding("ios-usage-string", `${n.why} but ${n.keys[0]} is missing from Info.plist`, n.file, n.line));
    else if (!keys.get(present)?.trim()) out.push(finding("ios-usage-string", `${present} is empty`, plistFile));
  }

  const manifests = files.filter((f) => basename(f) === "PrivacyInfo.xcprivacy");
  const declared = manifests.map(read).join("\n");
  if (!manifests.length) out.push(finding("ios-privacy-manifest", "no PrivacyInfo.xcprivacy found in the app", plistFile));
  for (const [re, category] of REASON_APIS) {
    const hit = firstHit(sources, re);
    if (hit && !declared.includes(category)) {
      out.push(finding("ios-required-reason", `uses a required-reason API but the privacy manifest does not declare ${category}`, hit.file, hit.line));
    }
  }

  const ads = findAdsSdk(files, "ios");
  if (ads && !has("NSUserTrackingUsageDescription")) {
    out.push(finding("ios-att-string", "an ads SDK is present but NSUserTrackingUsageDescription is missing", ads.file, ads.line));
  }
  if (ads?.admob && !has("GADApplicationIdentifier")) {
    out.push(finding("admob-app-id", "the Google Mobile Ads SDK is present but GADApplicationIdentifier is missing from Info.plist", ads.file, ads.line));
  }
  if (plists.length && !has("ITSAppUsesNonExemptEncryption")) {
    out.push(finding("ios-export-compliance", "ITSAppUsesNonExemptEncryption is not set", plistFile));
  }

  const deps = files.filter((f) => IOS_DEPS.includes(basename(f)));
  const social = firstHit(deps, SOCIAL_LOGIN, (t) => t);
  const appleLogin = firstHit([...deps, ...files.filter((f) => SOURCES.test(f) || f.endsWith(".entitlements"))], APPLE_LOGIN, (t) => t);
  if (social && !appleLogin) {
    out.push(finding("ios-siwa", `${social.match} offers a third-party login but nothing offers Sign in with Apple`, social.file, social.line));
  }

  const appCode = files.filter((f) => SOURCES.test(f) && !isTestTarget(f));
  const signUp = firstHit(appCode, SIGN_UP);
  if (signUp && !firstHit(appCode, DELETE_ACCOUNT)) {
    out.push(finding("ios-account-deletion", "the app creates accounts but no code deletes one", signUp.file, signUp.line));
  }

  if (has("NSUserTrackingUsageDescription")) {
    const callers = files.filter((f) => (SOURCES.test(f) || IOS_DEPS.includes(basename(f))) && !isTestTarget(f));
    if (!firstHit(callers, ATT_CALL, (t) => t)) {
      out.push(finding("ios-att-call", "NSUserTrackingUsageDescription is set but nothing asks for tracking permission", plistFile));
    }
  }

  const hybrid = files.some((f) => ["package.json", "pubspec.yaml"].includes(basename(f)));
  const modes = plists.flatMap((f) => [...(/<key>UIBackgroundModes<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(read(f))?.[1] ?? "").matchAll(/<string>([^<]+)<\/string>/g)].map((m) => m[1]));
  for (const mode of hybrid ? [] : modes) {
    const re = BACKGROUND_APIS[mode];
    if (re && !firstHit(sources, re)) out.push(finding("ios-background-modes", `UIBackgroundModes lists ${mode} but no source file uses it`, plistFile));
  }

  for (const f of plists) {
    if (/<key>NSAllowsArbitraryLoads<\/key>\s*<true\s*\/>/.test(read(f))) out.push(finding("ios-ats-arbitrary-loads", "NSAllowsArbitraryLoads is true, so App Transport Security is off for every host", f));
  }
  return out;
}
