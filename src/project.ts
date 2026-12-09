import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

// Folders that hold dependencies or build output, not the app's own files.
const SKIP = new Set(["node_modules", ".git", "Pods", "build", "DerivedData", ".gradle", ".build", "xcuserdata"]);

export function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory() && !SKIP.has(e.name)) walk(join(dir, e.name), out);
    else if (e.isFile()) out.push(join(dir, e.name));
  }
  return out;
}

export const read = (p: string): string => readFileSync(p, "utf8");

export const lineAt = (text: string, index: number): number => text.slice(0, index).split("\n").length;

// Blank out comments but keep line numbers, so a commented-out call is not a hit.
export const stripComments = (code: string): string =>
  code.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:])\/\/[^\n]*/g, "$1");

// First match of `re` across `files`, as a file and line.
export interface Hit { file: string; line: number; match: string }

export function firstHit(files: string[], re: RegExp, clean = stripComments): Hit | undefined {
  for (const file of files) {
    const text = clean(read(file));
    const m = re.exec(text);
    if (m) return { file, line: lineAt(text, m.index), match: m[0] };
  }
  return undefined;
}

// Files that declare dependencies, per platform. package.json and pubspec.yaml cover Capacitor,
// React Native and Flutter, which pull native SDKs in through plugins. Lock files such as
// Package.resolved are left out: they keep packages that were removed from the project.
const DEP_FILES = {
  ios: ["Podfile", "Package.swift", "project.pbxproj", "package.json", "pubspec.yaml"],
  android: ["build.gradle", "build.gradle.kts", "libs.versions.toml", "package.json", "pubspec.yaml"],
};
const ADMOB = /Google-Mobile-Ads-SDK|swift-package-manager-google-mobile-ads|play-services-ads(?!-identifier)|@capacitor-community\/admob|react-native-google-mobile-ads|google_mobile_ads/;
const OTHER_ADS = /AppLovinSDK|com\.applovin|UnityAds|com\.unity3d\.ads|IronSourceSDK|com\.ironsource|com\.vungle|com\.chartboost/;

export interface AdsSdk { admob: boolean; file: string; line: number }

export function findAdsSdk(files: string[], platform: "ios" | "android"): AdsSdk | undefined {
  const deps = files.filter((f) => DEP_FILES[platform].includes(basename(f)));
  const admob = firstHit(deps, ADMOB, (t) => t);
  if (admob) return { admob: true, ...admob };
  const other = firstHit(deps, OTHER_ADS, (t) => t);
  return other && { admob: false, ...other };
}
