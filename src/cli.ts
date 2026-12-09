#!/usr/bin/env node
import { parseArgs } from "node:util";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const GROUPS = ["static", "artifact", "pages", "runtime"];

const USAGE = `usage: storeprobe check <path> [options]

  <path>                 project folder, web build folder, or an .ipa, .aab or .apk

options:
  --checks <list>        groups to run, comma separated: ${GROUPS.join(",")}
                         (default: every group that applies to <path>)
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

const groups = values.checks ? values.checks.split(",").map((g) => g.trim()) : GROUPS;
for (const g of groups) if (!GROUPS.includes(g)) fail(`unknown check group: ${g}`);

process.stdout.write(`checked ${resolve(target)}: no checks yet\n`);
