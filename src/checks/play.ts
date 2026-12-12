import { basename } from "node:path";
import { finding, type Finding } from "../rules.js";
import { read } from "../project.js";
import { playOk, type Get } from "../store-client.js";

export interface PlayOptions { files: string[]; note: (message: string) => void }

const strip = (v: string) => v.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

// applicationId and versionCode, as plain literals in the first app build.gradle(.kts) that sets applicationId.
// The manifest package is the fallback for the id. A value computed in Gradle is not a literal and is skipped.
export function projectPlay(files: string[]): { applicationId?: string; versionCode?: number } {
  for (const f of files.filter((f) => /^build\.gradle(\.kts)?$/.test(basename(f)))) {
    const text = strip(read(f));
    const applicationId = /\bapplicationId\s*=?\s*["']([^"'$]+)["']/.exec(text)?.[1];
    if (!applicationId) continue;
    const code = /\bversionCode\s*=?\s*(\d+)/.exec(text)?.[1];
    return { applicationId, versionCode: code ? Number(code) : undefined };
  }
  for (const f of files.filter((f) => basename(f) === "AndroidManifest.xml")) {
    const pkg = /<manifest\b[^>]*\bpackage\s*=\s*"([^"$]+)"/.exec(read(f))?.[1];
    if (pkg) return { applicationId: pkg };
  }
  return {};
}

const codes = (release: any): number[] => (release?.versionCodes ?? []).map(Number).filter(Number.isInteger);

// `edit` is the path of an open edit. Reads its tracks and listings with GET only.
export async function checkPlay(get: Get, edit: string, { files, note }: PlayOptions): Promise<Finding[]> {
  const out: Finding[] = [];
  const tracks: any[] = (await playOk(await get(`${edit}/tracks`), "the tracks")).body?.tracks ?? [];
  const releases: any[] = tracks.find((t) => t.track === "production")?.releases ?? [];
  const live = [...releases].sort((a, b) => Math.max(0, ...codes(b)) - Math.max(0, ...codes(a)))[0];
  const high = live ? Math.max(0, ...codes(live)) : 0;
  if (!high) {
    note("store-version-bump: skipped the Google Play half, the production track has no release");
    note("store-whats-new: skipped the Google Play half, the production track has no release");
    return out;
  }

  const mine = projectPlay(files).versionCode;
  if (mine === undefined) note("store-version-bump: skipped the Google Play half, no literal versionCode in the project's build.gradle");
  else if (mine <= high) out.push(finding("store-version-bump", `versionCode ${mine} is not above the highest versionCode on the Google Play production track (${high})`));

  const listings: any[] = (await playOk(await get(`${edit}/listings`), "the listings")).body?.listings ?? [];
  const written = new Set<string>((live.releaseNotes ?? []).filter((n: any) => n.text?.trim()).map((n: any) => String(n.language).toLowerCase()));
  const empty = listings.map((l) => String(l.language)).filter((lang) => !written.has(lang.toLowerCase()));
  if (empty.length) out.push(finding("store-whats-new", `Google Play release notes for versionCode ${high} are empty in ${empty.join(", ")}`));
  return out;
}
