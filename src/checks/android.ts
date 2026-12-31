import { basename, sep } from "node:path";
import { finding, type Finding } from "../rules.js";
import { findAdsSdk, firstHit, lineAt, read, stripComments } from "../project.js";

// Google Play has required new apps and updates to target API 36 since 31 August 2026.
export const TARGET_SDK_FLOOR = 36;

// Permissions that make Google Play assume a hardware feature is required.
const IMPLIED_FEATURES: Record<string, string> = {
  "android.permission.CAMERA": "android.hardware.camera",
  "android.permission.ACCESS_FINE_LOCATION": "android.hardware.location.gps",
  "android.permission.ACCESS_COARSE_LOCATION": "android.hardware.location",
  "android.permission.RECORD_AUDIO": "android.hardware.microphone",
  "android.permission.BLUETOOTH": "android.hardware.bluetooth",
  "android.permission.BLUETOOTH_ADMIN": "android.hardware.bluetooth",
  "android.permission.CALL_PHONE": "android.hardware.telephony",
  "android.permission.SEND_SMS": "android.hardware.telephony",
  "android.permission.READ_SMS": "android.hardware.telephony",
  "android.permission.NFC": "android.hardware.nfc",
};

const COMPONENT = /<(activity|activity-alias|service|receiver)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g;
// Permissions Google Play only allows after a declaration form in Play Console.
const RESTRICTED = new Set([
  "android.permission.QUERY_ALL_PACKAGES", "android.permission.MANAGE_EXTERNAL_STORAGE",
  "android.permission.READ_SMS", "android.permission.SEND_SMS", "android.permission.RECEIVE_SMS", "android.permission.RECEIVE_MMS",
  "android.permission.READ_CALL_LOG", "android.permission.WRITE_CALL_LOG", "android.permission.PROCESS_OUTGOING_CALLS",
]);
const AD_ID = "com.google.android.gms.permission.AD_ID";
const CONSENT_CALL = /UserMessagingPlatform|requestConsentInfoUpdate|ConsentInformation|requestConsentInfo|showConsentForm|AdsConsent/;
const GRADLE = ["build.gradle", "build.gradle.kts", "variables.gradle", "libs.versions.toml"];

export function checkAndroid(files: string[], targetSdkFloor = TARGET_SDK_FLOOR): Finding[] {
  const all = files.filter((f) => basename(f) === "AndroidManifest.xml");
  const main = all.filter((f) => f.includes(`${sep}src${sep}main${sep}`));
  // Older projects keep it at the module root. A src/debug or src/test manifest is not what ships.
  const manifests = main.length ? main : all.filter((f) => !f.includes(`${sep}src${sep}`));
  if (!manifests.length) return [];
  const out: Finding[] = [];
  const ads = findAdsSdk(files, "android");

  for (const file of manifests) {
    const xml = stripXmlComments(read(file));
    const tags = [...xml.matchAll(/<uses-permission\b[^>]*>/g)];
    const features = new Set([...xml.matchAll(/<uses-feature\b[^>]*android:name="([^"]+)"/g)].map((m) => m[1]));

    for (const tag of tags) {
      const name = /android:name="([^"]+)"/.exec(tag[0])?.[1] ?? "";
      const removed = /tools:node="remove"/.test(tag[0]);
      const line = lineAt(xml, tag.index);
      const feature = IMPLIED_FEATURES[name];
      if (feature && !removed && !features.has(feature)) {
        out.push(finding("android-implied-feature", `${name} makes Google Play require ${feature}, and no <uses-feature> says otherwise`, file, line));
      }
      if (name === AD_ID && removed && ads) {
        out.push(finding("android-ad-id", "AD_ID is removed with tools:node=\"remove\" but the app has an ads SDK, so ads lose the advertising ID", file, line));
      }
      if (name === AD_ID && !removed && !ads) {
        out.push(finding("android-ad-id-unused", "AD_ID is declared but no ads SDK was found", file, line));
      }
    }

    for (const c of xml.matchAll(COMPONENT)) {
      if (c[3]?.includes("<intent-filter") && !/android:exported\s*=/.test(c[2])) {
        const name = /android:name="([^"]+)"/.exec(c[2])?.[1] ?? "";
        out.push(finding("android-exported", `<${c[1]} ${name}> has an intent filter but no android:exported`, file, lineAt(xml, c.index)));
      }
    }

    for (const m of xml.matchAll(/android:usesCleartextTraffic\s*=\s*"true"/g)) {
      out.push(finding("android-cleartext", "android:usesCleartextTraffic is true, so the whole app may use plain HTTP", file, lineAt(xml, m.index)));
    }

    for (const tag of tags) {
      const name = /android:name="([^"]+)"/.exec(tag[0])?.[1] ?? "";
      if (RESTRICTED.has(name) && !/tools:node="remove"/.test(tag[0])) {
        out.push(finding("android-restricted-permission", `${name} needs a permission declaration in Play Console`, file, lineAt(xml, tag.index)));
      }
    }

    if (/android\.permission\.FOREGROUND_SERVICE"/.test(xml) && /<service\b/.test(xml) && !/android:foregroundServiceType\s*=/.test(xml)) {
      out.push(finding("android-fgs-type", "the app declares FOREGROUND_SERVICE but no <service> has android:foregroundServiceType", file));
    }

    for (const m of xml.matchAll(/android:debuggable\s*=\s*"true"/g)) {
      out.push(finding("android-debuggable", "android:debuggable is true in the manifest, so release builds are debuggable", file, lineAt(xml, m.index)));
    }

    for (const m of xml.matchAll(/android:targetSdkVersion="(\d+)"/g)) {
      if (+m[1] < targetSdkFloor) out.push(finding("android-target-sdk", `targetSdkVersion is ${m[1]}, Google Play needs ${targetSdkFloor} or higher`, file, lineAt(xml, m.index)));
    }
  }

  let literal = false;
  let unread: Finding | undefined;
  for (const file of files.filter((f) => GRADLE.includes(basename(f)))) {
    const text = stripComments(read(file));
    const release = /\brelease\s*\{[^}]*?\b(?:isDebuggable|debuggable)\s*(?:=\s*)?true\b/.exec(text);
    if (release) out.push(finding("android-debuggable", "the release build type sets debuggable to true", file, lineAt(text, release.index)));
    const named = /(?<![.\w])targetSdk(?:Version)?\b[ \t]*(?:=[ \t]*)?\(?[ \t]*([A-Za-z][\w.]*(?:\(\))?)/.exec(text);
    if (named) unread ??= finding("android-target-sdk-unread", `targetSdk is set to ${named[1]}, so its number was not checked against ${targetSdkFloor}`, file, lineAt(text, named.index));
    for (const m of text.matchAll(/\btargetSdk(?:Version)?\s*(?:\{\s*version\s*=\s*release\s*\(|=?\s*\(?\s*["']?(?:android-)?)\s*(\d+)/g)) {
      literal = true;
      if (+m[1] < targetSdkFloor) out.push(finding("android-target-sdk", `targetSdk is ${m[1]}, Google Play needs ${targetSdkFloor} or higher`, file, lineAt(text, m.index)));
    }
  }

  // A number anywhere (variables.gradle, a version catalog) is the one the name stands for.
  if (unread && !literal) out.push(unread);

  if (ads?.admob) {
    const meta = manifests.some((f) => read(f).includes("com.google.android.gms.ads.APPLICATION_ID"));
    if (!meta) out.push(finding("admob-app-id", "the Google Mobile Ads SDK is present but no manifest has the com.google.android.gms.ads.APPLICATION_ID meta-data", ads.file, ads.line));
    const sources = files.filter((f) => /\.(kt|java|ts|tsx|js|jsx|mjs|dart)$/.test(f));
    // No comment stripping here: minified bundles are one long line and a "//" in a string would hide the call.
    if (!firstHit(sources, CONSENT_CALL, (t) => t)) {
      out.push(finding("android-ump-consent", "the Google Mobile Ads SDK is present but no code asks for consent through the UMP SDK", ads.file, ads.line));
    }
  }
  return out;
}

// Keep line numbers while dropping <!-- --> blocks.
const stripXmlComments = (xml: string) => xml.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "));
