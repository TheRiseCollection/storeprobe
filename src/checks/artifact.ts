import { finding, type Finding } from "../rules.js";
import { unzip } from "../zip.js";

const TEST_PUBLISHER = "ca-app-pub-3940256099942544";
const APP_ID = /ca-app-pub-\d{16}~\d{10}/g;

// Android binary XML stores strings as UTF-16, so search both encodings. The UTF-16 needle is
// passed as bytes: Buffer.includes(string, 0, "utf16le") can hang on a buffer at an odd offset.
const contains = (b: Buffer, s: string) => b.includes(s, 0, "latin1") || b.includes(Buffer.from(s, "utf16le"));

// Every ca-app-pub app ID in a buffer, in either encoding and either byte alignment.
// The all-zero ID is a dummy the SDK ships with, so it does not count.
function appIds(b: Buffer): string[] {
  const text = [b.toString("latin1"), b.toString("utf16le"), b.subarray(1).toString("utf16le")].join("\n");
  return [...text.matchAll(APP_ID)].map((m) => m[0]).filter((id) => !/^ca-app-pub-0+~0+$/.test(id));
}

// Smallest PT_LOAD alignment in a 64-bit little-endian ELF file, or undefined if it is not one.
function loadAlign(b: Buffer): number | undefined {
  if (b.length < 64 || b.readUInt32BE(0) !== 0x7f454c46 || b[4] !== 2 || b[5] !== 1) return undefined;
  const off = Number(b.readBigUInt64LE(0x20)), size = b.readUInt16LE(0x36), count = b.readUInt16LE(0x38);
  let min: number | undefined;
  for (let i = 0; i < count; i++) {
    const p = off + i * size;
    if (p + 56 > b.length) break;
    if (b.readUInt32LE(p) === 1) min = Math.min(min ?? Infinity, Number(b.readBigUInt64LE(p + 0x30)));
  }
  return min;
}

export function checkArtifact(path: string): Finding[] {
  const entries = unzip(path);
  const names = [...entries.keys()];
  const out: Finding[] = [];

  const withTestIds = names.filter((n) => contains(entries.get(n)!(), TEST_PUBLISHER));
  if (withTestIds.length) {
    const list = withTestIds.slice(0, 3).join(", ") + (withTestIds.length > 3 ? ", ..." : "");
    out.push(finding("artifact-test-ad-id", `Google's test publisher ${TEST_PUBLISHER} is in ${list}`, path));
  }

  // Google Play needs 64-bit libraries aligned to 16 KB (0x4000). An align of 0 or 1 means no constraint.
  const small = names.filter((n) => /(^|\/)lib\/(arm64-v8a|x86_64)\/[^/]+\.so$/.test(n))
    .filter((n) => { const a = loadAlign(entries.get(n)!()); return a !== undefined && a > 1 && a < 0x4000; });
  if (small.length) {
    const list = small.slice(0, 3).join(", ") + (small.length > 3 ? ", ..." : "");
    out.push(finding("artifact-16kb-page", `these libraries are not 16 KB aligned: ${list}`, path));
  }

  if (/\.ipa$/i.test(path)) {
    const plist = names.find((n) => /^Payload\/[^/]+\.app\/Info\.plist$/.test(n));
    if (!plist) throw new Error(`no Payload/*.app/Info.plist in ${path}`);
    const app = plist.slice(0, -"Info.plist".length);
    const binary = app + app.slice("Payload/".length, -".app/".length);
    const admob = names.some((n) => n.startsWith(app) && n.includes("GoogleMobileAds"))
      || (entries.has(binary) && entries.get(binary)!().includes("GADMobileAds"));
    const info = entries.get(plist)!();
    if (admob && !(info.includes("GADApplicationIdentifier") && appIds(info).length)) {
      out.push(finding("artifact-admob-app-id", `the Google Mobile Ads SDK is in the build but ${plist} has no GADApplicationIdentifier`, path));
    }
  } else {
    const aab = /\.aab$/i.test(path);
    const admob = names.some((n) => /play-services-ads(-lite)?\.version$/.test(n))
      || names.some((n) => n.endsWith(".dex") && entries.get(n)!().includes("Lcom/google/android/gms/ads/MobileAds;"));
    const config = aab ? ["base/manifest/AndroidManifest.xml", "base/resources.pb"] : ["AndroidManifest.xml", "resources.arsc"];
    const ids = config.filter((n) => entries.has(n)).flatMap((n) => appIds(entries.get(n)!()));
    if (admob && !ids.length) {
      out.push(finding("artifact-admob-app-id", "the Google Mobile Ads SDK is in the build but the manifest and resources have no AdMob app ID", path));
    }
  }
  return out;
}
