import { closeSync, existsSync, openSync, readSync } from "node:fs";
import { dirname, join } from "node:path";
import { RULES, finding, type Rule } from "../rules.js";
import type { Finding } from "../rules.js";
import { read } from "../project.js";

const APPLE_FIELDS = "https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information";
const APPLE_SHOTS = "https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications";
const PLAY_LISTING = "https://support.google.com/googleplay/android-developer/answer/9859152";
const PLAY_SHOTS = "https://support.google.com/googleplay/android-developer/answer/9866151";

// These rules live here, not in rules.ts, and are added to RULES on import so config, explain and reports see them.
const RULE_LIST: Rule[] = [
  {
    id: "metadata-ios-length", severity: "error", group: "static", store: "Apple", guideline: "App Store Connect field limits", url: APPLE_FIELDS,
    title: "fastlane iOS metadata fits the App Store Connect limits",
    fix: "Shorten the text file: name 30, subtitle 30, keywords 100, promotional text 170, description 4000 characters.",
  },
  {
    id: "metadata-play-length", severity: "error", group: "static", store: "Google", guideline: "Store listing limits", url: PLAY_LISTING,
    title: "fastlane Play metadata fits the Google Play limits",
    fix: "Shorten the text file: title 30, short description 80, full description 4000 characters.",
  },
  {
    id: "metadata-ios-screenshot-size", severity: "warn", group: "static", store: "Apple", guideline: "Screenshot specifications", url: APPLE_SHOTS,
    title: "fastlane iOS screenshots have a size App Store Connect accepts",
    fix: "Export the screenshot at one of the pixel sizes on the Apple page, in portrait or landscape.",
  },
  {
    id: "metadata-play-screenshot-size", severity: "warn", group: "static", store: "Google", guideline: "Preview assets", url: PLAY_SHOTS,
    title: "fastlane Play screenshots have a size Google Play accepts",
    fix: "Phone sides must be 320 to 3840 px, tablet sides 1080 to 7680 px, and the long side at most 2.3 times the short side.",
  },
];
for (const r of RULE_LIST) RULES[r.id] = r;

const IOS_LIMITS: Record<string, number> = { name: 30, subtitle: 30, keywords: 100, promotional_text: 170, description: 4000 };
const PLAY_LIMITS: Record<string, number> = { title: 30, short_description: 80, full_description: 4000 };

const IOS_SIZES = new Set(
  `1398x2034 2007x2853 1260x2736 1290x2796 1320x2868 1284x2778 1242x2688 1179x2556 1206x2622 1170x2532 1125x2436 1080x2340
   1242x2208 750x1334 640x1096 640x1136 640x920 640x960 2064x2752 2048x2732 1488x2266 1512x2316 1668x2420 1668x2388 1640x2360
   1668x2224 1536x2008 1536x2048 768x1004 768x1024`.split(/\s+/).flatMap((s) => {
    const [w, h] = s.split("x");
    return [s, `${h}x${w}`]; // landscape is the same size turned around
  }).concat(["1136x600", "960x600", "2048x1496", "1024x748"]),
);

// Width and height from a PNG or JPEG header. Undefined if it is neither or is cut short.
export function imageSize(path: string): [number, number] | undefined {
  const fd = openSync(path, "r");
  try {
    const head = Buffer.alloc(24);
    readSync(fd, head, 0, 24, 0);
    if (head.readUInt32BE(0) === 0x89504e47) return [head.readUInt32BE(16), head.readUInt32BE(20)];
    if (head[0] !== 0xff || head[1] !== 0xd8) return undefined;
    const buf = Buffer.alloc(65536); // ponytail: the size marker is nearly always in the first 64 KB, a huge EXIF block could push it out
    const n = readSync(fd, buf, 0, buf.length, 0);
    for (let i = 2; i + 9 < n; ) {
      if (buf[i] !== 0xff) return undefined;
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
      i += 2 + buf.readUInt16BE(i + 2);
    }
    return undefined;
  } finally {
    closeSync(fd);
  }
}

const norm = (p: string) => p.replace(/\\/g, "/");

const KEYWORDS_MIN = 80;
const wordsOf = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ");
const splitKeywords = (s: string) => s.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean);

// What `plural` could be the plural of, by the plain English rules: city/cities, box/boxes, meet/meets.
// ponytail: no irregular plurals (mouse/mice) and "news"/"new" is a false hit; a singular under 3 letters is ignored so "gas" is not "ga" + s.
function singulars(plural: string): string[] {
  const out: string[] = [];
  if (plural.endsWith("ies")) out.push(plural.slice(0, -3) + "y");
  if (/(?:s|x|z|ch|sh)es$/.test(plural)) out.push(plural.slice(0, -2));
  if (plural.endsWith("s") && !plural.endsWith("ss")) out.push(plural.slice(0, -1));
  return out.filter((s) => s.length >= 3);
}

function checkKeywords(file: string, text: string): Finding[] {
  const out: Finding[] = [];
  const keywords = splitKeywords(text);
  const dir = dirname(file);
  const sibling = (name: string) => (existsSync(join(dir, name)) ? wordsOf(read(join(dir, name))) : "");
  const used = [sibling("name.txt"), sibling("subtitle.txt")].filter(Boolean).map((t) => ` ${t} `);
  const repeats = keywords.filter((k) => used.some((t) => t.includes(` ${wordsOf(k)} `)) && wordsOf(k));
  if (repeats.length) out.push(finding("metadata-ios-keyword-repeat", `already in name.txt or subtitle.txt: ${repeats.join(", ")}`, file));

  const set = new Set(keywords);
  const pairs = [...set].flatMap((p) => singulars(p).filter((s) => set.has(s)).map((s) => `${s} and ${p}`));
  if (pairs.length) out.push(finding("metadata-ios-keyword-plural", `both forms are listed: ${pairs.join(", ")}`, file));

  const length = [...text.replace(/\r?\n$/, "")].length;
  if (length < KEYWORDS_MIN) out.push(finding("metadata-ios-keyword-unused", `keywords.txt uses ${length} of ${IOS_LIMITS.keywords} characters, aim for at least ${KEYWORDS_MIN}`, file));
  return out;
}

export function checkMetadata(files: string[]): Finding[] {
  const out: Finding[] = [];
  for (const file of files) {
    const p = norm(file);
    const text = /fastlane\/metadata\/(android\/)?[^/]+\/([a-z_]+)\.txt$/.exec(p);
    if (text) {
      const [, android, field] = text;
      const limit = (android ? PLAY_LIMITS : IOS_LIMITS)[field];
      const body = read(file);
      const length = limit && [...body.replace(/\r?\n$/, "")].length;
      if (limit && length > limit) {
        out.push(finding(android ? "metadata-play-length" : "metadata-ios-length", `${field} is ${length} characters, the limit is ${limit}`, file));
      }
      if (!android && field === "keywords") out.push(...checkKeywords(file, body));
      continue;
    }
    if (!/\.(png|jpe?g)$/i.test(p)) continue;
    const play = /fastlane\/metadata\/android\/[^/]+\/images\/(phone|sevenInch|tenInch)Screenshots\//.exec(p);
    if (!play && !/fastlane\/screenshots\//.test(p)) continue;
    const size = imageSize(file);
    if (!size) continue;
    const [w, h] = size;
    if (play) {
      const [lo, hi] = play[1] === "phone" ? [320, 3840] : [1080, 7680];
      if ([w, h].some((s) => s < lo || s > hi) || Math.max(w, h) > 2.3 * Math.min(w, h)) {
        out.push(finding("metadata-play-screenshot-size", `${w}x${h} is outside what Google Play accepts for ${play[1]} screenshots`, file));
      }
    } else if (!IOS_SIZES.has(`${w}x${h}`)) {
      out.push(finding("metadata-ios-screenshot-size", `${w}x${h} is not a screenshot size App Store Connect accepts`, file));
    }
  }
  return out;
}
