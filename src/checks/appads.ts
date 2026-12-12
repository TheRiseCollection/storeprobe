import { basename } from "node:path";
import { read } from "../project.js";

// Google's certification authority id for its own ad systems.
export const GOOGLE_CERT = "f08c47fec0942fa0";
// Google's sample publisher, used by test app IDs. It never has an app-ads.txt.
const SAMPLE_PUB = "3940256099942544";

export interface AdsLine { domain: string; account: string; relationship: string; cert?: string }

// Lines of an ads.txt file. Comments, blank lines and variable lines (contact=, subdomain=) are dropped.
export function parseAppAds(text: string): AdsLine[] {
  const out: AdsLine[] = [];
  for (const raw of text.replace(/^﻿/, "").split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line || line.includes("=")) continue;
    const [domain, account, relationship, cert] = line.split(",").map((s) => s.trim());
    if (!domain || !account || !relationship) continue;
    out.push({ domain: domain.toLowerCase(), account: account.toLowerCase(), relationship: relationship.toUpperCase(), cert: cert?.toLowerCase() || undefined });
  }
  return out;
}

const stripXmlComments = (xml: string) => xml.replace(/<!--[\s\S]*?-->/g, "");

// AdMob publisher IDs (the 16 digits after ca-app-pub-) from Info.plist and AndroidManifest.xml. Sample IDs are ignored.
export function admobPublishers(files: string[]): string[] {
  const pubs = new Set<string>();
  for (const file of files) {
    const name = basename(file);
    if (name !== "Info.plist" && name !== "AndroidManifest.xml") continue;
    const xml = stripXmlComments(read(file));
    const ids = name === "Info.plist"
      ? [...xml.matchAll(/<key>GADApplicationIdentifier<\/key>\s*<string>\s*ca-app-pub-(\d+)~\d+\s*<\/string>/g)].map((m) => m[1])
      : [...xml.matchAll(/<meta-data\b[^>]*>/g)]
        .filter((m) => m[0].includes("com.google.android.gms.ads.APPLICATION_ID"))
        .flatMap((m) => /ca-app-pub-(\d+)~\d+/.exec(m[0])?.[1] ?? []);
    for (const id of ids) if (id !== SAMPLE_PUB) pubs.add(id);
  }
  return [...pubs];
}

export interface AdsProblem { id: "pages-app-ads-txt" | "pages-app-ads-txt-cert"; text: string }

// Why `lines` do not list `pub` the way Google needs it, or undefined if they do. No DIRECT line for the publisher is an
// error. A DIRECT line without Google's certification id, or with another one, is only a warning: the IAB spec makes the field optional.
export function appAdsProblem(lines: AdsLine[], pub: string): AdsProblem | undefined {
  const mine = lines.filter((l) => l.domain === "google.com" && l.account === `pub-${pub}`);
  if (mine.some((l) => l.relationship === "DIRECT" && l.cert === GOOGLE_CERT)) return undefined;
  const direct = mine.find((l) => l.relationship === "DIRECT");
  if (direct) {
    return { id: "pages-app-ads-txt-cert", text: direct.cert ? `lists pub-${pub} with certification id ${direct.cert}, not ${GOOGLE_CERT}` : `lists pub-${pub} without the certification id ${GOOGLE_CERT}` };
  }
  const id = "pages-app-ads-txt";
  if (mine[0]) return { id, text: `lists pub-${pub} as ${mine[0].relationship}, not DIRECT` };
  const others = [...new Set(lines.filter((x) => x.domain === "google.com").map((x) => x.account))];
  return { id, text: others.length ? `has google.com lines for ${others.join(", ")} but none for pub-${pub}` : `has no google.com line for pub-${pub}` };
}
