import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkMetadata } from "../dist/checks/metadata.js";
import { walk } from "../dist/project.js";
import { fixture, tempProject } from "./helpers.mjs";

const ids = (found) => found.map((f) => f.rule.id);
const dir = "fastlane/metadata/en-US";
const check = (files) => checkMetadata(walk(tempProject(files)));
// A keywords line of at least 80 characters, so only the rule under test can fire.
const pad = (s) => s + ",pad," + "x".repeat(Math.max(0, 80 - s.length - 5));
const keywordsOf = (keywords, extra = {}) => check({ [`${dir}/keywords.txt`]: pad(keywords), ...extra });

for (const rule of ["repeat", "plural", "unused"]) {
  const id = `metadata-ios-keyword-${rule}`;
  test(`${id}: the bad fixture fails with only this rule`, () => {
    const found = checkMetadata(walk(fixture(`${id}-bad`)));
    assert.deepEqual(ids(found), [id]);
    assert.equal(found[0].rule.severity, "warn");
    assert.match(found[0].file, /en-US\/keywords\.txt$/);
  });
  test(`${id}: the good fixture passes`, () => {
    assert.deepEqual(checkMetadata(walk(fixture(`${id}-good`))), []);
  });
}

test("repeat: the message names the keywords, whatever their case, spacing or file the word is in", () => {
  const [f] = checkMetadata(walk(fixture("metadata-ios-keyword-repeat-bad")));
  assert.equal(f.message, "already in name.txt or subtitle.txt: budget, plan every");
  const found = keywordsOf("  BUDGET  ,Dollar,tracker", {
    [`${dir}/name.txt`]: "Budget Buddy\n",
    [`${dir}/subtitle.txt`]: "plan every DOLLAR!\r\n",
  });
  assert.equal(found[0].message, "already in name.txt or subtitle.txt: budget, dollar");
});

test("repeat: a keyword that only contains a name word is not a repeat, and no name file means no check", () => {
  assert.deepEqual(keywordsOf("budgeting,buddies", { [`${dir}/name.txt`]: "Budget Buddy" }), []);
  assert.deepEqual(keywordsOf("budget"), []);
});

test("repeat: empty entries from stray commas are ignored", () => {
  assert.deepEqual(keywordsOf(",, ,tracker,,", { [`${dir}/name.txt`]: "Budget Buddy" }), []);
});

test("plural: meet/meets and the -es and -ies forms are caught", () => {
  const found = keywordsOf("meet,Meets,box,boxes,city,cities,Tracker, trackers");
  assert.deepEqual(ids(found), ["metadata-ios-keyword-plural"]);
  assert.equal(found[0].message, "both forms are listed: meet and meets, box and boxes, city and cities, tracker and trackers");
});

test("plural: gas/ga, class/clas and an -s word on its own are not plurals", () => {
  assert.deepEqual(keywordsOf("gas,ga,class,clas,news,bus,bu"), []);
});

test("plural: unrelated words and a lone singular or plural pass", () => {
  assert.deepEqual(keywordsOf("meets,box,cities,sheet"), []);
});

test("plural: the same word twice is not a plural pair", () => {
  assert.deepEqual(keywordsOf("meet,meet"), []);
});

test("unused: 79 characters fails, 80 passes, the trailing newline does not count, 100 passes", () => {
  const at = (n) => check({ [`${dir}/keywords.txt`]: "a".repeat(n) + "\n" });
  assert.deepEqual(ids(at(79)), ["metadata-ios-keyword-unused"]);
  assert.match(at(79)[0].message, /uses 79 of 100 characters/);
  assert.deepEqual(at(80), []);
  assert.deepEqual(at(100), []);
});

test("unused: an empty keywords.txt fails and a missing one is left alone", () => {
  assert.deepEqual(ids(check({ [`${dir}/keywords.txt`]: "" })), ["metadata-ios-keyword-unused"]);
  assert.deepEqual(check({ [`${dir}/name.txt`]: "Budget" }), []);
});

test("every locale is checked on its own", () => {
  const found = check({
    "fastlane/metadata/en-US/keywords.txt": "x".repeat(90),
    "fastlane/metadata/de-DE/keywords.txt": "kurz",
    "fastlane/metadata/de-DE/name.txt": "Kurz",
  });
  assert.deepEqual(ids(found).sort(), ["metadata-ios-keyword-repeat", "metadata-ios-keyword-unused"]);
  assert.ok(found.every((f) => f.file.includes("de-DE")));
});

test("non-latin names and keywords compare as words too", () => {
  assert.deepEqual(ids(keywordsOf("予算,tracker", { [`${dir}/name.txt`]: "予算 バディ" })), ["metadata-ios-keyword-repeat"]);
});

test("Play metadata has no keywords checks", () => {
  assert.deepEqual(check({ "fastlane/metadata/android/en-US/keywords.txt": "a" }), []);
});

test("cli: the bad fixture prints the warning, and explain knows the rule", () => {
  const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  const r = spawnSync(process.execPath, [cli, "check", fixture("metadata-ios-keyword-plural-bad")], { encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^warn   metadata-ios-keyword-plural +\S*fastlane\/metadata\/en-US\/keywords\.txt/m);
  const e = spawnSync(process.execPath, [cli, "explain", "metadata-ios-keyword-unused"], { encoding: "utf8" });
  assert.match(e.stdout, /checks: Keywords use most of the 100 characters/);
});
