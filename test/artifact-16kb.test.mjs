import { test } from "node:test";
import assert from "node:assert/strict";
import { checkArtifact } from "../dist/checks/artifact.js";
import { zip } from "./helpers.mjs";

// A 64-bit little-endian ELF header with one PT_LOAD segment of the given alignment.
const elf = (align) => {
  const b = Buffer.alloc(120);
  b.write("\x7fELF", 0, "latin1");
  b[4] = 2;
  b[5] = 1;
  b.writeBigUInt64LE(64n, 0x20);
  b.writeUInt16LE(56, 0x36);
  b.writeUInt16LE(1, 0x38);
  b.writeUInt32LE(1, 64);
  b.writeBigUInt64LE(BigInt(align), 64 + 0x30);
  return b;
};
const has = (path) => checkArtifact(path).some((f) => f.rule.id === "artifact-16kb-page");

test("artifact-16kb-page fails on 4 KB aligned libraries and passes on 16 KB", () => {
  assert.ok(has(zip("bad.apk", { "lib/arm64-v8a/libnative.so": elf(0x1000) })));
  assert.ok(has(zip("bad.aab", { "base/lib/x86_64/libnative.so": elf(0x1000) })));
  assert.ok(!has(zip("good.apk", { "lib/arm64-v8a/libnative.so": elf(0x4000) })));
  assert.ok(!has(zip("armv7.apk", { "lib/armeabi-v7a/libnative.so": elf(0x1000) })), "32-bit ABIs are exempt");
});
