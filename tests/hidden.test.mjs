// node --test tests/*.test.mjs
// LRS-11173: repo files that aren't pages (wrangler.jsonc, README.md, tests/...) must 404,
// while every page in the sitemap is still served.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { isHidden } from "../functions/_lib/hidden.js";
import { onRequest } from "../functions/_middleware.js";

const ROOT = new URL("..", import.meta.url).pathname;
// What a page may be made of. Anything else in the repo has to be hidden.
const PUBLIC_EXTS = new Set(["html", "css", "js", "svg", "png", "jpg", "jpeg", "webp", "gif", "ico", "mp4", "txt", "xml", "zip", "pdf", "woff2"]);

const fetchPath = async (path) => {
  let called = false;
  const page = new Response("<html></html>", { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
  const resp = await onRequest({
    request: new Request("https://checkandroll.app" + path),
    env: {},
    next: async () => { called = true; return page; },
    waitUntil: () => {},
  });
  return { status: resp.status, called };
};

const repoFiles = (dir = ROOT) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  if (e.name === ".git") return [];
  const full = join(dir, e.name);
  return e.isDirectory() ? repoFiles(full) : ["/" + relative(ROOT, full)];
});

const sitemapPaths = () => [...readFileSync(join(ROOT, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((m) => new URL(m[1]).pathname);

test("/wrangler.jsonc and /README.md are 404, not the file", async () => {
  for (const path of ["/wrangler.jsonc", "/README.md", "/readme.md", "/%52EADME.md", "/CNAME", "/tests/traffic.test.mjs", "/functions/_middleware.js"]) {
    const { status, called } = await fetchPath(path);
    assert.equal(status, 404, path);
    assert.equal(called, false, path + " reached the static file");
  }
});

test("every sitemap page is still served", async () => {
  const paths = sitemapPaths();
  assert.ok(paths.length >= 10, "sitemap read");
  for (const path of [...paths, "/index.html", "/404.html", "/site.css", "/analytics.js", "/llms.txt", "/robots.txt", "/sitemap.xml"]) {
    assert.equal(isHidden(path), false, path);
    assert.equal((await fetchPath(path)).status, 200, path);
  }
});

test("every repo file is either a page asset or hidden", () => {
  for (const file of repoFiles()) {
    const ext = file.includes(".") ? file.slice(file.lastIndexOf(".") + 1).toLowerCase() : "";
    assert.ok(isHidden(file) || PUBLIC_EXTS.has(ext), `${file} would be published; add it to functions/_lib/hidden.js`);
  }
});

test("hidden files go through the middleware (not excluded in _routes.json)", () => {
  const { exclude } = JSON.parse(readFileSync(join(ROOT, "_routes.json"), "utf8"));
  const excluded = (p) => exclude.some((rule) => (rule.endsWith("/*") ? p.startsWith(rule.slice(0, -1)) : p === rule));
  for (const file of repoFiles().filter(isHidden)) assert.equal(excluded(file), false, file);
});
