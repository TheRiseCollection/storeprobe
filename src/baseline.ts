import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { relative, sep } from "node:path";
import type { Finding } from "./rules.js";

// A finding is known by its rule and file, not its line, so edits above it do not break the match.
const key = (f: Finding): string => {
  const file = !f.file ? "" : /^https?:/.test(f.file) ? f.file : relative(process.cwd(), f.file).split(sep).join("/");
  return `${f.rule.id}\t${file}`;
};

export function writeBaseline(path: string, findings: Finding[]): number {
  const entries = [...new Set(findings.map(key))].sort().map((k) => {
    const [rule, file] = k.split("\t");
    return file ? { rule, file } : { rule };
  });
  writeFileSync(path, JSON.stringify({ findings: entries }, null, 2) + "\n");
  return entries.length;
}

// Findings that are not in the baseline file. Throws if the file is missing or unreadable.
export function applyBaseline(path: string, findings: Finding[]): Finding[] {
  if (!existsSync(path)) throw new Error(`baseline not found: ${path} (create it with --update-baseline)`);
  let known: Set<string>;
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as { findings: { rule: string; file?: string }[] };
    known = new Set(raw.findings.map((e) => `${e.rule}\t${e.file ?? ""}`));
  } catch {
    throw new Error(`${path} is not a storeprobe baseline file`);
  }
  return findings.filter((f) => !known.has(key(f)));
}
