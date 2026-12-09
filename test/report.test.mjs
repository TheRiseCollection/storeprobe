import { test } from "node:test";
import assert from "node:assert/strict";
import { text, json, sarif, junit } from "../dist/report.js";

const rule = (id, severity) => ({
  id, severity, group: "static", store: "Apple", guideline: "5.1.1",
  url: "https://developer.apple.com/app-store/review/guidelines/", title: "A title", fix: "Do the thing.",
});
const findings = [
  { rule: rule("a-rule", "error"), message: "broke", file: "ios/Info.plist", line: 3 },
  { rule: rule("b-rule", "warn"), message: "page is thin", file: "https://example.org/privacy" },
];

test("text lists each finding with its fix and a summary", () => {
  const out = text(findings, "app");
  assert.match(out, /^error  a-rule  ios\/Info\.plist:3$/m);
  assert.match(out, /fix: Do the thing\./);
  assert.match(out, /^warn   b-rule  https:\/\/example\.org\/privacy$/m);
  assert.match(out, /1 error\(s\), 1 warning\(s\)/);
  assert.match(text([], "app"), /no problems found/);
});

test("json carries counts and rule data", () => {
  const out = JSON.parse(json(findings, "app"));
  assert.equal(out.errors, 1);
  assert.equal(out.warnings, 1);
  assert.deepEqual(
    { id: out.findings[0].id, file: out.findings[0].file, line: out.findings[0].line },
    { id: "a-rule", file: "ios/Info.plist", line: 3 },
  );
});

test("sarif is 2.1.0 with a location on every result", () => {
  const out = JSON.parse(sarif(findings, "app"));
  assert.equal(out.version, "2.1.0");
  const run = out.runs[0];
  assert.deepEqual(run.tool.driver.rules.map((r) => r.id), ["a-rule", "b-rule"]);
  assert.equal(run.results[0].level, "error");
  assert.equal(run.results[0].locations[0].physicalLocation.region.startLine, 3);
  assert.equal(run.results[1].level, "warning");
  assert.equal(run.results[1].locations[0].physicalLocation.artifactLocation.uri, "app");
  assert.match(run.results[1].message.text, /example\.org\/privacy/);
});

test("junit has a failure per error and a skipped case per warning", () => {
  const out = junit(findings, "app");
  assert.match(out, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<testsuites name="storeprobe" tests="2" failures="1" errors="0" skipped="1">/);
  assert.match(out, /<testcase classname="a-rule" name="ios\/Info\.plist:3">\n\s+<failure message="broke" type="error">/);
  assert.match(out, /<testcase classname="b-rule" name="https:\/\/example\.org\/privacy">\n\s+<skipped message="warning: page is thin"\/>/);
});

test("junit escapes markup and drops characters XML cannot hold", () => {
  const out = junit([{ rule: rule("c-rule", "error"), message: `<uses-feature android:name="x"> & 'y'\u0007` }], "a&b");
  assert.match(out, /message="&lt;uses-feature android:name=&quot;x&quot;&gt; &amp; &apos;y&apos;"/);
  assert.doesNotMatch(out, /\u0007/);
  assert.match(out, /name="storeprobe [^"]+ a&amp;b"/);
});

test("junit with no findings still has one passing testcase", () => {
  assert.match(junit([], "app"), /tests="1" failures="0"[^]*<testcase classname="storeprobe" name="app"\/>/);
});
