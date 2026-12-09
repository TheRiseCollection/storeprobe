import { createRequire } from "node:module";
import { relative, sep } from "node:path";
import type { Finding, Rule } from "./rules.js";

export const VERSION: string = createRequire(import.meta.url)("../package.json").version;
const HOME = "https://github.com/TheRiseCollection/storeprobe";

// Paths in every format are relative to where the tool was run, with forward slashes.
function where(f: Finding): string | undefined {
  if (!f.file) return undefined;
  const p = /^https?:/.test(f.file) ? f.file : relative(process.cwd(), f.file).split(sep).join("/") || ".";
  return f.line ? `${p}:${f.line}` : p;
}

function counts(findings: Finding[]) {
  const errors = findings.filter((f) => f.rule.severity === "error").length;
  return { errors, warnings: findings.length - errors };
}

export function text(findings: Finding[], target: string): string {
  const out = [`storeprobe ${VERSION} checked ${target}`, ""];
  for (const f of findings) {
    const r = f.rule;
    out.push(`${r.severity === "error" ? "error" : "warn "}  ${r.id}${where(f) ? `  ${where(f)}` : ""}`);
    out.push(`       ${f.message}`);
    out.push(`       fix: ${r.fix}`);
    out.push(`       see: ${r.store} ${r.guideline}, ${r.url}`, "");
  }
  const { errors, warnings } = counts(findings);
  out.push(findings.length ? `${errors} error(s), ${warnings} warning(s)` : "no problems found");
  return out.join("\n") + "\n";
}

export function json(findings: Finding[], target: string): string {
  return JSON.stringify({
    tool: "storeprobe",
    version: VERSION,
    target,
    ...counts(findings),
    findings: findings.map((f) => ({
      id: f.rule.id,
      severity: f.rule.severity,
      store: f.rule.store,
      guideline: f.rule.guideline,
      url: f.rule.url,
      message: f.message,
      fix: f.rule.fix,
      file: f.file && where({ ...f, line: undefined }),
      line: f.line,
    })),
  }, null, 2) + "\n";
}

export function sarif(findings: Finding[], target: string): string {
  const used = [...new Map(findings.map((f) => [f.rule.id, f.rule])).values()];
  const ruleJson = (r: Rule) => ({
    id: r.id,
    shortDescription: { text: r.title },
    help: { text: r.fix },
    helpUri: r.url,
    defaultConfiguration: { level: r.severity === "error" ? "error" : "warning" },
    properties: { store: r.store, guideline: r.guideline },
  });
  return JSON.stringify({
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [{
      tool: { driver: { name: "storeprobe", version: VERSION, informationUri: HOME, rules: used.map(ruleJson) } },
      results: findings.map((f) => {
        // Code scanning wants a file on every result, so findings about a URL point at the target.
        const isFile = !!f.file && !/^https?:/.test(f.file);
        return {
          ruleId: f.rule.id,
          level: f.rule.severity === "error" ? "error" : "warning",
          message: { text: isFile || !f.file ? f.message : `${f.message} (${f.file})` },
          locations: [{
            physicalLocation: {
              artifactLocation: { uri: where({ ...f, file: isFile ? f.file : target, line: undefined }) },
              ...(isFile && f.line ? { region: { startLine: f.line } } : {}),
            },
          }],
        };
      }),
    }],
  }, null, 2) + "\n";
}

// Characters XML 1.0 cannot hold at all are dropped; the five special ones are escaped.
const xml = (s: string) => s
  .replace(/[^\t\n\r\x20-퟿-�\u{10000}-\u{10FFFF}]/gu, "")
  .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

// One testcase per finding: errors are failures, warnings are skipped so CI shows them without going red.
export function junit(findings: Finding[], target: string): string {
  const { errors, warnings } = counts(findings);
  const cases = findings.map((f) => {
    const r = f.rule;
    const attrs = `classname="${xml(r.id)}" name="${xml(where(f) ?? target)}"`;
    const body = `${f.message}\nfix: ${r.fix}\nsee: ${r.store} ${r.guideline}, ${r.url}`;
    return r.severity === "error"
      ? `    <testcase ${attrs}>\n      <failure message="${xml(f.message)}" type="error">${xml(body)}</failure>\n    </testcase>`
      : `    <testcase ${attrs}>\n      <skipped message="${xml(`warning: ${f.message}`)}"/>\n      <system-out>${xml(body)}</system-out>\n    </testcase>`;
  });
  if (!cases.length) cases.push(`    <testcase classname="storeprobe" name="${xml(target)}"/>`);
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<testsuites name="storeprobe" tests="${cases.length}" failures="${errors}" errors="0" skipped="${warnings}">`,
    `  <testsuite name="storeprobe ${xml(VERSION)} ${xml(target)}" tests="${cases.length}" failures="${errors}" errors="0" skipped="${warnings}">`,
    ...cases,
    `  </testsuite>`,
    `</testsuites>`,
  ].join("\n") + "\n";
}
