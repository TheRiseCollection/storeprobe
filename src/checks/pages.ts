import type { BrowserContext } from "playwright";
import { finding, type Finding } from "../rules.js";
import { firstHit, type Hit } from "../project.js";

export interface PageUrls { privacy?: string; support?: string; deletion?: string }

// Sign-in SDKs and calls. Any hit means the app has accounts and needs a deletion page.
const ACCOUNTS = /ASAuthorizationAppleIDProvider|GoogleSignIn|FirebaseAuth|firebase\/auth|firebase_auth|@capacitor-firebase\/authentication|@codetrix-studio\/capacitor-google-auth|createUserWithEmailAndPassword|supabase\.auth|@aws-amplify\/auth|react-native-auth0|Auth0\.swift/;
const SOURCE = /\.(swift|mm?|kt|java|[cm]?[jt]sx?|dart|json|gradle|kts|resolved)$|\/Podfile$/;

export const findAccounts = (files: string[]): Hit | undefined => firstHit(files.filter((f) => SOURCE.test(f)), ACCOUNTS);

const NAV_TIMEOUT = 15_000;
const SETTLE_TIMEOUT = 3_000; // extra time for a single-page app to render after the HTML loads
const BLOCKED = new Set(["image", "media", "font"]);
const PARKED = /domain (?:is |may be )?for sale|buy this domain|this domain is parked|parked free/i;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const bareHost = (u: URL) => u.hostname.replace(/^www\./, "");

interface Page { status: number; url: URL; text: string; password: boolean; contact: boolean }

async function load(ctx: BrowserContext, url: string): Promise<Page | string> {
  const page = await ctx.newPage();
  try {
    const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT });
    await page.waitForLoadState("networkidle", { timeout: SETTLE_TIMEOUT }).catch(() => {});
    return {
      status: res?.status() ?? 0,
      url: new URL(page.url()),
      text: (await page.locator("body").innerText().catch(() => "")).trim(),
      password: (await page.locator("input[type=password]").count()) > 0,
      contact: (await page.locator("a[href^='mailto:'], a[href^='tel:'], form textarea, form input[type=email]").count()) > 0,
    };
  } catch (e) {
    return (e as Error).message.split("\n")[0];
  } finally {
    await page.close();
  }
}

// Loads the page and reports what every store URL needs: it loads, returns 200 and stays on its host.
async function reachable(ctx: BrowserContext, id: string, url: string, out: Finding[]): Promise<Page | undefined> {
  const page = await load(ctx, url);
  if (typeof page === "string") return void out.push(finding(id, `${url} did not load: ${page}`));
  if (bareHost(page.url) !== bareHost(new URL(url))) {
    out.push(finding("pages-redirect", `${url} redirects to ${page.url.host}`));
  }
  if (page.status !== 200) return void out.push(finding(id, `${url} returned ${page.status}, expected 200`));
  return page;
}

async function privacy(ctx: BrowserContext, url: string, out: Finding[]) {
  const id = "pages-privacy-policy";
  const page = await reachable(ctx, id, url, out);
  if (!page) return;
  if (page.url.protocol !== "https:" && !LOOPBACK.has(page.url.hostname)) out.push(finding(id, `${url} is not served over HTTPS`));
  if (page.password) out.push(finding(id, `${url} shows a login form instead of the policy`));
  else if (PARKED.test(page.text)) out.push(finding(id, `${url} is a parked domain`));
  else if (page.text.length < 500) out.push(finding(id, `${url} renders only ${page.text.length} characters of text, not a full policy`));
  else if (!/privacy/i.test(page.text)) out.push(finding(id, `${url} does not mention privacy`));
}

async function support(ctx: BrowserContext, url: string, out: Finding[]) {
  const page = await reachable(ctx, "pages-support-url", url, out);
  if (page && !page.contact && !EMAIL.test(page.text)) {
    out.push(finding("pages-support-url", `${url} shows no email address, mailto or tel link, or contact form`));
  }
}

async function deletion(ctx: BrowserContext, url: string, out: Finding[]) {
  const page = await reachable(ctx, "pages-account-deletion", url, out);
  if (page && !/delet/i.test(page.text)) out.push(finding("pages-account-deletion", `${url} does not explain how to delete an account`));
}

export async function checkPages(urls: PageUrls, accounts?: Hit): Promise<Finding[]> {
  const out: Finding[] = [];
  if (accounts && !urls.deletion) {
    out.push(finding("pages-account-deletion", `the app signs users in (${accounts.match}) but no --deletion-url was given`, accounts.file, accounts.line));
  }
  const jobs: [typeof privacy, string | undefined][] = [[privacy, urls.privacy], [support, urls.support], [deletion, urls.deletion]];
  if (!jobs.some(([, url]) => url)) return out;

  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true, args: ["--mute-audio", "--autoplay-policy=user-gesture-required"] });
  try {
    const ctx = await browser.newContext({ serviceWorkers: "block" });
    await ctx.route("**/*", (r) => (BLOCKED.has(r.request().resourceType()) ? r.abort() : r.continue()));
    await Promise.all(jobs.filter(([, url]) => url).map(([check, url]) => check(ctx, url!, out)));
  } finally {
    await browser.close();
  }
  // Pages load in parallel, so sort for a stable report.
  return out.sort((a, b) => a.rule.id.localeCompare(b.rule.id) || a.message.localeCompare(b.message));
}
