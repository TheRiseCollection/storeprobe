import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import type { AddressInfo } from "node:net";
import { chromium, devices, type BrowserContext } from "playwright";
import { finding, type Finding } from "../rules.js";

const TIMEOUT = 15_000;
const SETTLE = 1_000; // extra wait after load, so a canvas game can draw its first frames
const DEVICES = ["iPhone 15", "Pixel 7"];

// Short on purpose: the hosts that most often fire on load in hybrid apps. Subdomains match too.
const TRACKERS = [
  "google-analytics.com", "analytics.google.com", "googletagmanager.com", "doubleclick.net",
  "googlesyndication.com", "app-measurement.com", "connect.facebook.net", "api.mixpanel.com",
  "api2.amplitude.com", "api.segment.io", "cdn.segment.com", "hotjar.com", "clarity.ms",
  "appsflyer.com", "adjust.com",
];
const PAYMENTS = [
  "checkout.stripe.com", "buy.stripe.com", "js.stripe.com", "paypal.com", "paddle.com",
  "gumroad.com", "lemonsqueezy.com", "fastspring.com", "chargebee.com",
];
const listed = (list: string[], host: string) => list.some((h) => host === h || host.endsWith(`.${h}`));

const TYPES: Record<string, string> = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".webp": "image/webp", ".ico": "image/x-icon", ".wasm": "application/wasm",
};

// Serves dir on 127.0.0.1. Folders get their index.html; nothing outside dir is served.
function serve(dir: string) {
  const root = resolve(dir);
  return createServer(async (req, res) => {
    try {
      let path = join(root, decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
      if (path !== root && !path.startsWith(root + sep)) throw new Error("outside root");
      if ((await stat(path)).isDirectory()) path = join(path, "index.html");
      const body = await readFile(path);
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
}

// Visible text nodes that look unfinished. TODO is case-sensitive so a to-do app is not flagged.
const PLACEHOLDERS = `(() => {
  const out = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n && out.length < 3; n = walk.nextNode()) {
    const text = n.textContent.trim(), el = n.parentElement;
    if (!text || !el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName) || !el.checkVisibility()) continue;
    if (/lorem ipsum/i.test(text) || /\\b(TODO|FIXME)\\b/.test(text) || /^(test|placeholder)$/i.test(text)) out.push(text.slice(0, 60));
  }
  return out;
})()`;

// Visible controls smaller than 44 by 44 CSS pixels, which are points on iOS. First five only.
const SMALL_TARGETS = `[...document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, [role=button], [onclick]")]
  .filter((el) => el.checkVisibility())
  .map((el) => [el, el.getBoundingClientRect()])
  .filter(([, r]) => r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44))
  .slice(0, 5)
  .map(([el, r]) => "<" + el.tagName.toLowerCase() + "> \\"" + (el.innerText || el.getAttribute("aria-label") || el.value || "").trim().slice(0, 30)
    + "\\" is " + Math.round(r.width) + " by " + Math.round(r.height) + " points")`;

// True when every pixel of a PNG is close to the first one. It is decoded in a fresh about:blank
// tab, so the app's own Content-Security-Policy cannot block the data: URL.
async function oneColor(context: BrowserContext, png: Buffer): Promise<boolean> {
  const tab = await context.newPage();
  try {
    return (await tab.evaluate(`(async () => {
      const img = new Image();
      img.src = "data:image/png;base64,${png.toString("base64")}";
      await img.decode();
      const g = new OffscreenCanvas(img.width, img.height).getContext("2d");
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, img.width, img.height).data;
      for (let i = 4; i < d.length; i += 4) {
        if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 24) return false;
      }
      return true;
    })()`)) as boolean;
  } finally {
    await tab.close();
  }
}

// Loads dir in headless Chromium as an iPhone and a Pixel, with no clicks, so any tracker
// request seen here fired before a consent action. Flagged requests and all media are aborted.
export async function checkRuntime(dir: string): Promise<Finding[]> {
  const found = new Map<string, Finding>();
  const add = (id: string, message: string, file: string) => found.set(`${id} ${message}`, finding(id, message, file));

  const browser = await chromium.launch({ timeout: TIMEOUT, args: ["--mute-audio", "--autoplay-policy=user-gesture-required"] });
  const server = serve(dir).listen(0, "127.0.0.1");
  try {
    await new Promise((ok) => server.once("listening", ok));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const name of DEVICES) {
      const context = await browser.newContext({ ...devices[name], serviceWorkers: "block" });
      context.setDefaultTimeout(TIMEOUT);
      await context.route("**/*", (route) => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin === origin) return route.continue();
        const where = url.origin + url.pathname;
        let flagged = false;
        if (url.protocol === "http:") {
          add("runtime-insecure-load", `a ${req.resourceType()} loads over plain http: ${where}`, where);
          flagged = true;
        }
        if (listed(TRACKERS, url.hostname)) {
          add("runtime-tracker-before-consent", `${url.hostname} is requested on load, before any consent action`, where);
          flagged = true;
        }
        if (listed(PAYMENTS, url.hostname)) {
          add("runtime-external-checkout", `the app requests the payment host ${url.hostname}`, where);
          flagged = true;
        }
        return flagged || req.resourceType() === "media" ? route.abort() : route.continue();
      });
      const page = await context.newPage();
      page.on("pageerror", (e) => add("runtime-page-error", `uncaught ${e.name}: ${e.message}`, dir));
      // Requests we aborted log a console error from their own URL, so only the app's origin counts.
      page.on("console", (m) => {
        const src = m.location().url;
        if (m.type() === "error" && (!src || src.startsWith(origin))) add("runtime-console-error", `console error on load: ${m.text().slice(0, 200)}`, dir);
      });
      await page.goto(origin);
      await page.waitForLoadState("networkidle").catch(() => {});
      const links = (await page.evaluate(
        "[...document.querySelectorAll('a[href], form[action]')].map((e) => e.href || e.action)",
      )) as string[];
      for (const link of links) {
        const url = URL.parse(link);
        if (url && listed(PAYMENTS, url.hostname)) {
          add("runtime-external-checkout", `a link goes to an outside checkout: ${url.origin + url.pathname}`, url.origin + url.pathname);
        }
      }
      for (const text of (await page.evaluate(PLACEHOLDERS)) as string[]) {
        add("runtime-placeholder-text", `placeholder text on screen: "${text}"`, dir);
      }
      for (const small of (await page.evaluate(SMALL_TARGETS)) as string[]) add("runtime-tap-target", small, dir);
      await page.waitForTimeout(SETTLE);
      if (await oneColor(context, await page.screenshot())) {
        add("runtime-blank-screen", `the ${name} screen is a single color ${SETTLE / 1000} s after load`, dir);
      }
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  return [...found.values()];
}
