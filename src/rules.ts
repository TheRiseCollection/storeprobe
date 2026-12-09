export type Severity = "error" | "warn";
export type Group = "static" | "artifact" | "pages" | "runtime";

export interface Rule {
  id: string;
  severity: Severity;
  group: Group;
  store: "Apple" | "Google" | "Both";
  guideline: string;
  url: string;
  title: string;
  fix: string;
}

export interface Finding {
  rule: Rule;
  message: string;
  file?: string;
  line?: number;
}

const list: Rule[] = [];

export const RULES: Record<string, Rule> = Object.fromEntries(list.map((r) => [r.id, r]));

export function finding(id: string, message: string, file?: string, line?: number): Finding {
  const rule = RULES[id];
  if (!rule) throw new Error(`unknown rule: ${id}`);
  return { rule, message, file, line };
}
