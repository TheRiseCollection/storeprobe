import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import type { AddressInfo } from "node:net";
import { chromium, devices } from "playwright";
import { finding, type Finding } from "../rules.js";

const TIMEOUT = 15_000;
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
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  return [...found.values()];
}
