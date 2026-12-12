import { basename } from "node:path";
import { finding, type Finding } from "../rules.js";
import { read } from "../project.js";
import { getAll, ok, type Get } from "../store-client.js";

export interface StoreOptions { files: string[]; bundleId?: string; note: (message: string) => void }

const plist = (xml: string, key: string) => new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(xml)?.[1]?.trim();
const literal = (v?: string) => (v && !v.includes("$") ? v : undefined); // $(PRODUCT_BUNDLE_IDENTIFIER) is not a value
const unquote = (v: string) => v.trim().replace(/^"|"$/g, "");

// First literal value found, looking in Info.plist, then project.pbxproj, then capacitor.config.
function fromProject(files: string[], plistKey: string, pbx: RegExp, capacitor?: RegExp): string | undefined {
  const named = (n: string | RegExp) => files.filter((f) => (typeof n === "string" ? basename(f) === n : n.test(basename(f))) && !/Tests?[\\/]/.test(f));
  for (const f of named("Info.plist")) {
    const v = literal(plist(read(f), plistKey));
    if (v) return v;
  }
  for (const f of named("project.pbxproj")) {
    for (const m of read(f).matchAll(pbx)) if (literal(unquote(m[1])) && !/Tests$/.test(unquote(m[1]))) return unquote(m[1]);
  }
  if (capacitor) for (const f of named(/^capacitor\.config\.(json|ts|js)$/)) {
    const v = capacitor.exec(read(f))?.[1];
    if (v) return v;
  }
  return undefined;
}

export const projectBundleId = (files: string[]) =>
  fromProject(files, "CFBundleIdentifier", /PRODUCT_BUNDLE_IDENTIFIER\s*=\s*([^;]+);/g, /\bappId["']?\s*:\s*["']([^"']+)["']/);
export const projectVersion = (files: string[]) =>
  fromProject(files, "CFBundleShortVersionString", /MARKETING_VERSION\s*=\s*([^;]+);/g);

// -1, 0 or 1; undefined when either side is not dotted numbers. 1.2 equals 1.2.0.
export function compareVersions(a: string, b: string): number | undefined {
  const parse = (v: string) => (/^\d+(\.\d+)*$/.test(v.trim()) ? v.trim().split(".").map(Number) : undefined);
  const [x, y] = [parse(a), parse(b)];
  if (!x || !y) return undefined;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

// A link whose address says terms, EULA or licence. "tos" must stand alone so /photos does not count.
const TERMS_LINK = /https?:\/\/[^\s)"'<>]*(?:terms|eula|licen[cs]e|conditions|(?<![a-z])tos(?![a-z]))/i;
export const hasTermsLink = (description: string) => TERMS_LINK.test(description);

// Versions that are finished: live, or gone. Anything else is the one being prepared or reviewed.
const DONE = new Set(["READY_FOR_SALE", "REPLACED_WITH_NEW_VERSION", "REMOVED_FROM_SALE", "DEVELOPER_REMOVED_FROM_SALE"]);
const SUB_GONE = new Set(["REMOVED_FROM_SALE", "DEVELOPER_REMOVED_FROM_SALE"]);

export async function checkStore(get: Get, { files, bundleId, note }: StoreOptions): Promise<Finding[]> {
  const out: Finding[] = [];
  const id = bundleId ?? projectBundleId(files);
  if (!id) throw new Error("store checks need the app's bundle ID and none was found in the project. Pass --bundle-id.");

  const apps = (await ok(await get(`/v1/apps?filter[bundleId]=${encodeURIComponent(id)}&limit=1`), "the app list")).body?.data ?? [];
  if (!apps.length) throw new Error(`no app with bundle ID ${id} in App Store Connect`);
  const app = `/v1/apps/${apps[0].id}`;

  const versions = (await getAll(get, `${app}/appStoreVersions?limit=200`, "the app versions"))
    .filter((v) => !v.attributes?.platform || v.attributes.platform === "IOS");
  const state = (v: any): string => v.attributes?.appStoreState;
  const live = versions
    .filter((v) => state(v) === "READY_FOR_SALE")
    .sort((a, b) => compareVersions(b.attributes.versionString, a.attributes.versionString) ?? 0)[0];
  const pending = versions.find((v) => !DONE.has(state(v)));

  // version bump
  const mine = projectVersion(files) ?? pending?.attributes?.versionString;
  if (live && mine) {
    const cmp = compareVersions(mine, live.attributes.versionString);
    if (cmp === undefined) note(`store-version-bump: cannot compare "${mine}" with "${live.attributes.versionString}", they are not dotted numbers`);
    else if (cmp <= 0) out.push(finding("store-version-bump", `version ${mine} is not above the live App Store version ${live.attributes.versionString}`));
  } else if (live) note("store-version-bump: skipped, no version found in the project or in a pending App Store version");

  // the localizations of the version being prepared, or else the live one
  const target = pending ?? live;
  const locales = target
    ? (await getAll(get, `/v1/appStoreVersions/${target.id}/appStoreVersionLocalizations?limit=200`, "the version localizations")).map((l) => l.attributes ?? {})
    : [];

  // what's new: a first release has no such field, so it needs a live version to compare with
  if (pending && live) {
    const empty = locales.filter((l) => !l.whatsNew?.trim()).map((l) => l.locale);
    if (empty.length) out.push(finding("store-whats-new", `What's New for ${pending.attributes.versionString} is empty in ${empty.join(", ")}`));
  } else if (!pending) note("store-whats-new: skipped, no version is being prepared");

  // subscriptions
  const groups = await getAll(get, `${app}/subscriptionGroups?limit=200`, "the subscription groups");
  const subs: any[] = [];
  for (const g of groups) subs.push(...await getAll(get, `/v1/subscriptionGroups/${g.id}/subscriptions?limit=200`, "the subscriptions"));
  const active = subs.filter((s) => !SUB_GONE.has(s.attributes?.state));
  if (!active.length) return out;

  const eula = await ok(await get(`${app}/endUserLicenseAgreement`), "the license agreement", true);
  if (eula.status === 404 || !eula.body?.data) {
    if (!target) note("store-sub-terms: skipped, the app has no version to read a description from");
    else {
      const missing = locales.filter((l) => !hasTermsLink(l.description ?? "")).map((l) => l.locale);
      if (missing.length) out.push(finding("store-sub-terms", `the app has auto-renewing subscriptions but the ${target.attributes.versionString} description has no Terms of Use or EULA link in ${missing.join(", ")}, and there is no custom EULA`));
    }
  }

  for (const s of active) {
    const shot = await ok(await get(`/v1/subscriptions/${s.id}/appStoreReviewScreenshot`), "a subscription review screenshot", true);
    const data = shot.status === 404 ? undefined : shot.body?.data;
    if (!data || data.attributes?.assetDeliveryState?.state === "FAILED") {
      out.push(finding("store-sub-review-shot", `subscription ${s.attributes?.productId ?? s.id} has no review screenshot`));
    }
  }
  return out;
}
