import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { checkPages, findAccounts } from "../dist/checks/pages.js";
import { walk } from "../dist/project.js";
import { fixture, tempProject } from "./helpers.mjs";

const requested = [];
let server, base;

before(async () => {
  server = createServer(async (req, res) => {
    requested.push(req.url);
    if (req.url === "/moved") return res.writeHead(302, { location: `http://localhost:${server.address().port}/privacy.html` }).end();
    try {
      const body = await readFile(fixture(`pages${req.url}`));
      res.writeHead(200, { "content-type": "text/html" }).end(body);
    } catch {
      res.writeHead(404, { "content-type": "text/html" }).end("<h1>Not found</h1>");
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const ids = (found) => found.map((f) => f.rule.id);

test("good privacy, support and deletion pages pass without loading images", async () => {
  const found = await checkPages({
    privacy: `${base}/privacy.html`, support: `${base}/support.html`, deletion: `${base}/delete-account.html`,
  });
  assert.deepEqual(found, []);
  assert.ok(requested.includes("/privacy.html"));
  assert.ok(!requested.includes("/logo.png"));
});

test("a privacy policy that returns 404 fails", async () => {
  const [f] = await checkPages({ privacy: `${base}/gone.html` });
  assert.equal(f.rule.id, "pages-privacy-policy");
  assert.match(f.message, /returned 404, expected 200/);
});

test("an empty app shell is not a privacy policy", async () => {
  const [f] = await checkPages({ privacy: `${base}/empty-shell.html` });
  assert.equal(f.rule.id, "pages-privacy-policy");
  assert.match(f.message, /renders only 0 characters/);
});

test("a login wall is not a privacy policy", async () => {
  const [f] = await checkPages({ privacy: `${base}/login.html` });
  assert.equal(f.rule.id, "pages-privacy-policy");
  assert.match(f.message, /login form/);
});

test("a support page without contact info fails", async () => {
  const [f] = await checkPages({ support: `${base}/empty-shell.html` });
  assert.equal(f.rule.id, "pages-support-url");
  assert.match(f.message, /no email address/);
});

test("a deletion page that does not explain deletion fails", async () => {
  assert.deepEqual(ids(await checkPages({ deletion: `${base}/support.html` })), ["pages-account-deletion"]);
});

test("a redirect to another host is a warning", async () => {
  const found = await checkPages({ privacy: `${base}/moved` });
  assert.deepEqual(ids(found), ["pages-redirect"]);
  assert.match(found[0].message, /redirects to localhost:\d+/);
  assert.equal(found[0].rule.severity, "warn");
});

test("an app with sign-in needs a deletion URL", async () => {
  const dir = tempProject({ "package.json": `{\n  "dependencies": {\n    "@capacitor-firebase/authentication": "^7.0.0"\n  }\n}\n` });
  const [f] = await checkPages({}, findAccounts(walk(dir)));
  assert.equal(f.rule.id, "pages-account-deletion");
  assert.match(f.message, /no --deletion-url/);
  assert.equal(f.line, 3);
});

test("an app without sign-in needs no deletion URL", async () => {
  assert.equal(findAccounts(walk(fixture("android-good"))), undefined);
});
