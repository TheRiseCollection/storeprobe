import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { CONFIG_FILE } from "./config.js";

const CONFIG = `{
  "rules": {},
  "fail-on": "error"
}
`;

export const WORKFLOW_FILE = ".github/workflows/storeprobe.yml";
const WORKFLOW = `name: storeprobe

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  storeprobe:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: TheRiseCollection/storeprobe@v0
`;

// Writes the starter files into `dir`. A file that exists is left alone unless `force`.
// Returns one line per file for the caller to print.
export function init(dir: string, force: boolean): string[] {
  const files: [string, string][] = [[CONFIG_FILE, CONFIG]];
  if (existsSync(`${dir}/.github`)) files.push([WORKFLOW_FILE, WORKFLOW]);
  return files.map(([name, body]) => {
    const path = `${dir}/${name}`;
    if (existsSync(path) && !force) return `skipped ${name}, it exists (use --force to overwrite)`;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body);
    return `wrote ${name}`;
  });
}
