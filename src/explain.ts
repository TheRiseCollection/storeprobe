import { RULES } from "./rules.js";

// Text for `storeprobe explain <id>`, from the rule's own metadata. Returns undefined for an unknown id.
export function explain(id: string): string | undefined {
  const r = RULES[id];
  if (!r) return undefined;
  return [
    r.id,
    "",
    `checks: ${r.title}`,
    `why:    ${r.store} reviews against ${r.guideline}. A ${r.group} check finds this before you submit; ${r.severity === "error" ? "it is an error because the build is likely to be rejected" : "it is a warning because the build may be flagged"}.`,
    `fix:    ${r.fix}`,
    `see:    ${r.url}`,
    "",
  ].join("\n");
}
