import { test } from "node:test";
import assert from "node:assert/strict";
import { checkMetadata, imageSize } from "../dist/checks/metadata.js";
import { walk } from "../dist/project.js";
import { tempProject } from "./helpers.mjs";

const png = (w, h) => {
  const b = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(b);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};
const jpeg = (w, h) => {
  const b = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
  b.writeUInt16BE(h, 13);
  b.writeUInt16BE(w, 15);
  return b;
};
const check = (files) => checkMetadata(walk(tempProject(files)));
const ids = (found) => found.map((f) => f.rule.id);

test("text within the limits passes, with or without a trailing newline", () => {
  assert.deepEqual(check({
    "fastlane/metadata/en-US/name.txt": "a".repeat(30) + "\n",
    "fastlane/metadata/android/en-US/short_description.txt": "a".repeat(80),
  }), []);
});

test("text over the limits fails per platform", () => {
  const found = check({
    "fastlane/metadata/en-US/subtitle.txt": "a".repeat(31),
    "fastlane/metadata/en-US/keywords.txt": "a".repeat(101),
    "fastlane/metadata/android/en-US/title.txt": "a".repeat(31),
    "fastlane/metadata/android/en-US/full_description.txt": "a".repeat(4001),
  });
  assert.deepEqual(ids(found).sort(), ["metadata-ios-length", "metadata-ios-length", "metadata-play-length", "metadata-play-length"]);
  assert.ok(found.some((f) => /subtitle is 31 characters, the limit is 30/.test(f.message)));
});

test("android metadata is not read as an iOS locale", () => {
  assert.deepEqual(check({ "fastlane/metadata/android/en-US/name.txt": "a".repeat(99) }), []);
});

test("imageSize reads PNG and JPEG headers", () => {
  const dir = tempProject({ "a.png": png(1290, 2796), "b.jpg": jpeg(750, 1334), "c.txt": "x" });
  assert.deepEqual(imageSize(`${dir}/a.png`), [1290, 2796]);
  assert.deepEqual(imageSize(`${dir}/b.jpg`), [750, 1334]);
  assert.equal(imageSize(`${dir}/c.txt`), undefined);
});

test("iOS screenshot sizes: accepted, landscape accepted, odd size flagged", () => {
  const found = check({
    "fastlane/screenshots/en-US/a.png": png(1290, 2796),
    "fastlane/screenshots/en-US/b.jpg": jpeg(2796, 1290),
    "fastlane/screenshots/en-US/c.png": png(1000, 2000),
  });
  assert.deepEqual(ids(found), ["metadata-ios-screenshot-size"]);
  assert.match(found[0].file, /c\.png$/);
});

test("Play screenshot sizes: phone limits and aspect ratio", () => {
  const dir = "fastlane/metadata/android/en-US/images/phoneScreenshots";
  const found = check({
    [`${dir}/ok.png`]: png(1080, 1920),
    [`${dir}/small.png`]: png(300, 600),
    [`${dir}/tall.png`]: png(1000, 2500),
    [`${dir}/phone.png`]: png(1080, 2340),
  });
  assert.deepEqual(ids(found), ["metadata-play-screenshot-size", "metadata-play-screenshot-size", "metadata-play-screenshot-size"]);
});

test("a project without fastlane folders has no findings", () => {
  assert.deepEqual(check({ "icon.png": png(1, 1), "name.txt": "a".repeat(500) }), []);
});
