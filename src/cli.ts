#!/usr/bin/env node
import { parseArgs } from "node:util";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { text, json, sarif, junit } from "./report.js";
import type { Finding } from "./rules.js";
import { walk } from "./project.js";
import { checkIos } from "./checks/ios.js";
import { checkAndroid, TARGET_SDK_FLOOR } from "./checks/android.js";
import { checkArtifact } from "./checks/artifact.js";
import { checkPages, findAccounts } from "./checks/pages.js";
import { checkRuntime } from "./checks/runtime.js";

const GROUPS = ["static", "artifact", "pages", "runtime"];

const USAGE = `usage: storeprobe check <path> [options]

  <path>                 project folder, web build folder, or an .ipa, .aab or .apk

options:
  --checks <list>        groups to run, comma separated: ${GROUPS.join(",")}
                         (default: every group that applies to <path>)
  --format <fmt>         text (default), json, sarif or junit
  --fail-on <level>      error (default): exit 1 on any error
                         warn: exit 1 on any error or warning
                         never: exit 0 whatever is found
  --target-sdk <n>       lowest targetSdk Google Play accepts (default ${TARGET_SDK_FLOOR})
  --privacy-url <url>    privacy policy page to load and check (runs the pages group)
  --support-url <url>    support page to load and check
  --deletion-url <url>   account deletion page to load and check
  --web <dir>            web build to load in headless Chromium (runtime checks). Default: <path>
                         the first of www/, dist/, build/ or <path> itself with an index.html
  -h, --help             show this help

exit codes:
  0  nothing found at or above --fail-on
  1  something found at or above --fail-on
  2  bad usage, bad config, or the check itself failed
`;

function fail(msg: string): never {
  process.stderr.write(`${msg}\n\n${USAGE}`);
  process.exit(2);
}

const { values, positionals } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        checks: { type: "string" },
        format: { type: "string", default: "text" },
        "target-sdk": { type: "string", default: String(TARGET_SDK_FLOOR) },
        "privacy-url": { type: "string" },
        "support-url": { type: "string" },
        "deletion-url": { type: "string" },
        web: { type: "string" },
        "fail-on": { type: "string", default: "error" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) {
    fail((e as Error).message);
  }
})();

if (values.help) {
  process.stdout.write(USAGE);
  process.exit(0);
}

const [command, target] = positionals;
if (command !== "check" || !target) fail("expected: storeprobe check <path>");
if (!existsSync(target)) fail(`not found: ${target}`);

const targetSdk = Number(values["target-sdk"]);
if (!Number.isInteger(targetSdk)) fail(`--target-sdk must be a number, got ${values["target-sdk"]}`);
if (values.web && !(existsSync(values.web) && statSync(values.web).isDirectory())) fail(`--web must be a folder, got ${values.web}`);

const urls = { privacy: values["privacy-url"], support: values["support-url"], deletion: values["deletion-url"] };
for (const [name, url] of Object.entries(urls)) {
  if (url && !URL.canParse(url)) fail(`--${name}-url must be a full URL, got ${url}`);
}

const isDir = statSync(target).isDirectory();
const web = values.web ?? (isDir ? ["www", "dist", "build", ""].map((d) => join(target, d)).find((d) => existsSync(join(d, "index.html"))) : undefined);
const applies: Record<string, boolean> = {
  static: isDir,
  artifact: !isDir && /\.(ipa|aab|apk)$/i.test(target),
  pages: Object.values(urls).some(Boolean),
  runtime: Boolean(web),
};
const groups = values.checks ? values.checks.split(",").map((g) => g.trim()) : GROUPS.filter((g) => applies[g]);
for (const g of groups) {
  if (!GROUPS.includes(g)) fail(`unknown check group: ${g}`);
  if (!applies[g]) fail(`${g} checks do not apply to ${target}`);
}

const failOn = values["fail-on"];
if (!["error", "warn", "never"].includes(failOn)) fail(`--fail-on must be error, warn or never, got ${failOn}`);

const reporters = { text, json, sarif, junit };
const report = reporters[values.format as keyof typeof reporters];
if (!report) fail(`unknown format: ${values.format}`);

const findings: Finding[] = [];
try {
  if (groups.includes("static")) {
    const files = walk(target);
    findings.push(...checkIos(files), ...checkAndroid(files, targetSdk));
  }
  if (groups.includes("artifact")) findings.push(...checkArtifact(target));
  if (groups.includes("pages")) findings.push(...await checkPages(urls, isDir ? findAccounts(walk(target)) : undefined));
  if (groups.includes("runtime")) {
    try {
      findings.push(...await checkRuntime(web!));
    } catch (e) {
      // Runtime that was picked by itself must not break a static-only setup with no browser.
      if (values.web || values.checks || !/Executable doesn't exist/.test((e as Error).message)) throw e;
      process.stderr.write("storeprobe: skipped runtime checks, Chromium is not installed (npx playwright install chromium)\n");
    }
  }
} catch (e) {
  process.stderr.write(`storeprobe: ${(e as Error).message}\n`);
  process.exit(2);
}

process.stdout.write(report(findings, target));
const failing = failOn === "never" ? [] : failOn === "warn" ? findings : findings.filter((f) => f.rule.severity === "error");
process.exit(failing.length ? 1 : 0);
