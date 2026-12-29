#!/usr/bin/env node
import { parseArgs } from "node:util";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { text, json, sarif, junit, VERSION } from "./report.js";
import type { Finding } from "./rules.js";
import { walk } from "./project.js";
import { checkIos, checkDevServer } from "./checks/ios.js";
import { checkAndroid, TARGET_SDK_FLOOR } from "./checks/android.js";
import { checkMetadata } from "./checks/metadata.js";
import { checkArtifact } from "./checks/artifact.js";
import { checkPages, findAccounts } from "./checks/pages.js";
import { checkRuntime } from "./checks/runtime.js";
import { checkStore } from "./checks/store.js";
import { checkPlay, projectPlay } from "./checks/play.js";
import { ascClient, withPlayEdit } from "./store-client.js";
import { init } from "./init.js";
import { applyBaseline, writeBaseline } from "./baseline.js";
import { explain } from "./explain.js";
import { loadConfig, applyRules, CONFIG_FILE } from "./config.js";

const GROUPS = ["static", "artifact", "pages", "runtime", "store"];

const USAGE = `usage: storeprobe check <path> [options]
       storeprobe init [--force]   write a starter ${CONFIG_FILE} and a GitHub workflow
       storeprobe explain <rule-id>   what a rule checks, why, and how to fix it

  <path>                 project folder, web build folder, or an .ipa, .aab or .apk

options:
  --checks <list>        groups to run, comma separated: ${GROUPS.join(",")}
                         (default: every group that applies to <path>)
  --format <fmt>         text (default), json, sarif or junit
  --fail-on <level>      error (default): exit 1 on any error
                         warn: exit 1 on any error or warning
                         never: exit 0 whatever is found
  --config <file>        config file (default: ./${CONFIG_FILE} if there is one)
  --baseline <file>      ignore findings already listed in this file (rule id plus file, not line)
  --update-baseline      write the current findings to the --baseline file and exit 0
  --target-sdk <n>       lowest targetSdk Google Play accepts (default ${TARGET_SDK_FLOOR})
  --privacy-url <url>    privacy policy page to load and check (runs the pages group)
  --support-url <url>    support page to load and check
  --deletion-url <url>   account deletion page to load and check
  --developer-url <url>  developer website from the store listing: checks it does not redirect to another host
                         and that its /app-ads.txt lists the AdMob publisher found in <path>
  --bundle-id <id>       app to look up for the store group (default: found in the project)
  --asc-key <file>       App Store Connect API key (.p8), with --asc-key-id and --asc-issuer: runs the
                         store group. Read-only, GET requests only. The key never leaves your machine.
  --asc-key-id <id>      key ID of that API key
  --asc-issuer <id>      issuer ID shown above the keys in App Store Connect, Users and Access, Integrations
  --play-key <file>      Google Play service account JSON: runs the Play half of the store group. It opens an edit to
                         read tracks and listings, and always deletes it. Nothing is ever changed or published.
  --package-name <id>    app to look up on Google Play (default: applicationId in the project)
  --web <dir>            web build to load in headless Chromium (runtime checks). Default: <path>
                         the first of www/, dist/, build/ or <path> itself with an index.html
  -v, --version          show the version
  -h, --help             show this help

config file, plain JSON; flags win over it:
  { "rules": { "<rule id>": "off" | "warn" | "error" }, "fail-on": "warn", "web": "www" }
  every option above except --config can be set under its flag name

exit codes:
  0  nothing found at or above --fail-on
  1  something found at or above --fail-on
  2  bad usage, bad config, nothing to check, or the check itself failed
`;

function fail(msg: string): never {
  process.stderr.write(`${msg}\n\n${USAGE}`);
  process.exit(2);
}

const { values: flags, positionals } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        checks: { type: "string" },
        format: { type: "string" },
        "target-sdk": { type: "string" },
        "privacy-url": { type: "string" },
        "support-url": { type: "string" },
        "deletion-url": { type: "string" },
        "developer-url": { type: "string" },
        "bundle-id": { type: "string" },
        "asc-key": { type: "string" },
        "asc-key-id": { type: "string" },
        "asc-issuer": { type: "string" },
        "play-key": { type: "string" },
        "package-name": { type: "string" },
        web: { type: "string" },
        "fail-on": { type: "string" },
        config: { type: "string" },
        force: { type: "boolean" },
        baseline: { type: "string" },
        "update-baseline": { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (e) {
    fail((e as Error).message);
  }
})();

if (flags.help) {
  process.stdout.write(USAGE);
  process.exit(0);
}

if (flags.version) {
  process.stdout.write(`${VERSION}\n`);
  process.exit(0);
}

if (positionals[0] === "init") {
  process.stdout.write(init(".", Boolean(flags.force)).join("\n") + "\n");
  process.exit(0);
}

if (positionals[0] === "explain") {
  const out = positionals[1] && explain(positionals[1]);
  if (!out) fail(positionals[1] ? `unknown rule: ${positionals[1]} (docs/rules.md lists them)` : "expected: storeprobe explain <rule-id>");
  process.stdout.write(out);
  process.exit(0);
}

const config = (() => {
  try {
    return loadConfig(flags.config);
  } catch (e) {
    process.stderr.write(`storeprobe: ${(e as Error).message}\n`);
    process.exit(2);
  }
})();
const { help, version, config: _, force: __, "update-baseline": updateBaseline, ...given } = flags;
const values: Record<string, string | undefined> = {
  format: "text",
  "target-sdk": String(TARGET_SDK_FLOOR),
  "fail-on": "error",
  ...config.options,
  ...given,
};

const [command, target] = positionals;
if (command !== "check" || !target) fail("expected: storeprobe check <path>");
if (!existsSync(target)) fail(`not found: ${target}`);

const targetSdk = Number(values["target-sdk"]);
if (!Number.isInteger(targetSdk)) fail(`--target-sdk must be a number, got ${values["target-sdk"]}`);
if (values.web && !(existsSync(values.web) && statSync(values.web).isDirectory())) fail(`--web must be a folder, got ${values.web}`);

const urls = { privacy: values["privacy-url"], support: values["support-url"], deletion: values["deletion-url"], developer: values["developer-url"] };
for (const [name, url] of Object.entries(urls)) {
  if (url && !URL.canParse(url)) fail(`--${name}-url must be a full URL, got ${url}`);
}

const asc = ["asc-key", "asc-key-id", "asc-issuer"] as const;
if (asc.some((k) => values[k]) && !asc.every((k) => values[k])) fail("--asc-key, --asc-key-id and --asc-issuer go together");
for (const k of ["asc-key", "play-key"] as const) {
  if (values[k] && !(existsSync(values[k]!) && statSync(values[k]!).isFile())) fail(`--${k} must be a file, got ${values[k]}`);
}

const isDir = statSync(target).isDirectory();
const web = values.web ?? (isDir ? ["www", "dist", "build", ""].map((d) => join(target, d)).find((d) => existsSync(join(d, "index.html"))) : undefined);
const applies: Record<string, boolean> = {
  static: isDir,
  artifact: !isDir && /\.(ipa|aab|apk)$/i.test(target),
  pages: Object.values(urls).some(Boolean),
  runtime: Boolean(web),
  store: Boolean(values["asc-key"] || values["play-key"]),
};
const groups = values.checks ? values.checks.split(",").map((g) => g.trim()) : GROUPS.filter((g) => applies[g]);
for (const g of groups) {
  if (!GROUPS.includes(g)) fail(`unknown check group: ${g}`);
  if (!applies[g]) fail(`${g} checks do not apply to ${target}`);
}

const failOn = values["fail-on"]!;
if (!["error", "warn", "never"].includes(failOn)) fail(`--fail-on must be error, warn or never, got ${failOn}`);

const reporters = { text, json, sarif, junit };
const report = reporters[values.format as keyof typeof reporters];
if (!report) fail(`unknown format: ${values.format}`);

// What the static checks read. A folder with none of it is the wrong folder, not a clean app.
const PROJECT = /(^|\/)(AndroidManifest\.xml|Info\.plist|Podfile|Package\.swift|package\.json|pubspec\.yaml|build\.gradle(\.kts)?|capacitor\.config\.\w+|[^/]+\.pbxproj|[^/]+\.swift|fastlane\/(metadata|screenshots)\/.+)$/;

const findings: Finding[] = [];
const skipped: string[] = [];
let empty = false;
try {
  if (groups.includes("static")) {
    const files = walk(target);
    empty = !files.some((f) => PROJECT.test(f.replace(/\\/g, "/")));
    findings.push(...checkIos(files), ...checkDevServer(files), ...checkAndroid(files, targetSdk), ...checkMetadata(files));
  }
  if (groups.includes("artifact")) findings.push(...checkArtifact(target));
  if (groups.includes("pages")) {
    const files = isDir ? walk(target) : undefined;
    findings.push(...await checkPages(urls, files && findAccounts(files), { files, note: (m) => process.stderr.write(`storeprobe: ${m}\n`) }));
  }
  if (groups.includes("store")) {
    const note = (m: string) => process.stderr.write(`storeprobe: ${m}\n`);
    const files = isDir ? walk(target) : [];
    if (values["asc-key"]) {
      const get = ascClient({ keyFile: values["asc-key"], keyId: values["asc-key-id"]!, issuer: values["asc-issuer"]! });
      findings.push(...await checkStore(get, { files, bundleId: values["bundle-id"], note }));
    }
    if (values["play-key"]) {
      const pkg = values["package-name"] ?? projectPlay(files).applicationId;
      if (!pkg) throw new Error("Google Play checks need the app's package name and none was found in the project. Pass --package-name.");
      findings.push(...await withPlayEdit(values["play-key"], pkg, (get, edit) => checkPlay(get, edit, { files, note }), note));
    }
  }
  if (groups.includes("runtime")) {
    try {
      findings.push(...await checkRuntime(web!));
    } catch (e) {
      // Runtime that was picked by itself must not break a static-only setup with no browser.
      if (values.web || values.checks || !/Executable doesn't exist/.test((e as Error).message)) throw e;
      skipped.push("runtime (Chromium is not installed)");
      process.stderr.write("storeprobe: skipped runtime checks, Chromium is not installed (npx playwright install chromium)\n");
    }
  }
  if (empty && groups.length - skipped.length === 1) throw new Error(`nothing ${skipped.length ? "was checked" : "to check"} in ${target}: no iOS or Android project${skipped.length ? "" : ", fastlane metadata or web build"} found${skipped.length ? `, and skipped ${skipped[0]}` : ""}`);
} catch (e) {
  process.stderr.write(`storeprobe: ${(e as Error).message}\n`);
  process.exit(2);
}

let results = applyRules(findings, config.rules);
if (updateBaseline && !values.baseline) fail("--update-baseline needs --baseline <file>");
if (updateBaseline) {
  const n = writeBaseline(values.baseline!, results);
  process.stdout.write(`wrote ${n} finding(s) to ${values.baseline}\n`);
  process.exit(0);
}
if (values.baseline) {
  try {
    results = applyBaseline(values.baseline, results);
  } catch (e) {
    process.stderr.write(`storeprobe: ${(e as Error).message}\n`);
    process.exit(2);
  }
}
process.stdout.write(report(results, target));
if (report === text) process.stdout.write(`ran: ${groups.filter((g) => !skipped.some((s) => s.startsWith(g))).join(", ")}${skipped.length ? `; skipped: ${skipped.join(", ")}` : ""}\n`);
const failing = failOn === "never" ? [] : failOn === "warn" ? results : results.filter((f) => f.rule.severity === "error");
process.exit(failing.length ? 1 : 0);
