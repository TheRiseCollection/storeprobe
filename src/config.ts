import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { RULES, type Finding, type Severity } from "./rules.js";

export const CONFIG_FILE = "storeprobe.config.json";

// Every flag that takes a value can also be set in the config file, under the same name.
const OPTIONS = ["checks", "format", "fail-on", "target-sdk", "privacy-url", "support-url", "deletion-url", "developer-url", "bundle-id", "asc-key", "asc-key-id", "asc-issuer", "play-key", "package-name", "web"];
const LEVELS = ["off", "warn", "error"];

export interface Config {
  options: Record<string, string>;
  rules: Record<string, Severity | "off">;
}

// Reads the config file. path given: it must exist. Not given: ./storeprobe.config.json if it is there.
// Throws on anything it cannot use; prints a warning for keys it does not know.
export function loadConfig(path?: string): Config {
  const file = path ?? CONFIG_FILE;
  const empty: Config = { options: {}, rules: {} };
  if (!existsSync(file)) {
    if (path) throw new Error(`config not found: ${file}`);
    return empty;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`${file} is not valid JSON: ${(e as Error).message}`);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${file} must hold a JSON object`);
  const warn = (msg: string) => process.stderr.write(`storeprobe: ${file}: ${msg}\n`);

  const config = empty;
  for (const [key, value] of Object.entries(raw)) {
    if (key === "rules") {
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${file}: "rules" must be an object of rule id to off, warn or error`);
      for (const [id, level] of Object.entries(value)) {
        if (!LEVELS.includes(level as string)) throw new Error(`${file}: rule ${id} must be off, warn or error, got ${JSON.stringify(level)}`);
        if (!RULES[id]) warn(`ignoring unknown rule "${id}"`);
        else config.rules[id] = level as Config["rules"][string];
      }
    } else if (OPTIONS.includes(key)) {
      const ok = typeof value === "string" || typeof value === "number" || (key === "checks" && Array.isArray(value) && value.every((v) => typeof v === "string"));
      if (!ok) throw new Error(`${file}: "${key}" must be a ${key === "checks" ? "string or list of strings" : "string"}, got ${JSON.stringify(value)}`);
      config.options[key] = Array.isArray(value) ? value.join(",") : key === "web" ? resolve(dirname(file), String(value)) : String(value);
    } else {
      warn(`ignoring unknown key "${key}"`);
    }
  }
  return config;
}

// Drops findings whose rule is off and gives the rest the severity the config set.
export function applyRules(findings: Finding[], rules: Config["rules"]): Finding[] {
  return findings
    .filter((f) => rules[f.rule.id] !== "off")
    .map((f) => {
      const level = rules[f.rule.id];
      return level && level !== "off" && level !== f.rule.severity ? { ...f, rule: { ...f.rule, severity: level } } : f;
    });
}
