#!/usr/bin/env node
import { parseArgs } from "node:util";
import { existsSync, statSync } from "node:fs";
import { text, json, sarif } from "./report.js";
import type { Finding } from "./rules.js";
import { walk } from "./project.js";
import { checkIos } from "./checks/ios.js";

const GROUPS = ["static", "artifact", "pages", "runtime"];

const USAGE = `usage: storeprobe check <path> [options]

  <path>                 project folder, web build folder, or an .ipa, .aab or .apk

options:
  --checks <list>        groups to run, comma separated: ${GROUPS.join(",")}
                         (default: every group that applies to <path>)
  --format <fmt>         text (default), json or sarif
  -h, --help             show this help
`;

function fail(msg: string): never {
  process.stderr.write(`${msg}\n\n${USAGE}`);
  process.exit(2);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    checks: { type: "string" },
    format: { type: "string", default: "text" },
    help: { type: "boolean", short: "h" },
  },
});

if (values.help) {
  process.stdout.write(USAGE);
  process.exit(0);
}

const [command, target] = positionals;
if (command !== "check" || !target) fail("expected: storeprobe check <path>");
if (!existsSync(target)) fail(`not found: ${target}`);

const isDir = statSync(target).isDirectory();
const applies: Record<string, boolean> = {
  static: isDir,
};
const groups = values.checks ? values.checks.split(",").map((g) => g.trim()) : GROUPS.filter((g) => applies[g]);
for (const g of groups) {
  if (!GROUPS.includes(g)) fail(`unknown check group: ${g}`);
  if (!applies[g]) fail(`${g} checks do not apply to ${target}`);
}

const reporters = { text, json, sarif };
const report = reporters[values.format as keyof typeof reporters];
if (!report) fail(`unknown format: ${values.format}`);

const findings: Finding[] = [];
if (groups.includes("static")) {
  const files = walk(target);
  findings.push(...checkIos(files));
}

process.stdout.write(report(findings, target));
process.exit(findings.some((f) => f.rule.severity === "error") ? 1 : 0);
