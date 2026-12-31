// The launch video end cards carry the site's own QR code, and /get (where it points) must exist.
// node --test tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const qrPattern = (path) => read(path).match(/class="qrline"[^>]*\sd="([^"]+)"/)?.[1];

test("each video end card carries the same QR pattern as the site's QR code", () => {
  const site = qrPattern("images/checkandroll-qr.svg");
  assert.ok(site, "site QR pattern found");
  for (const size of ["1920x1080", "1080x1920"]) {
    assert.equal(qrPattern(`images/video/endcard-${size}.svg`), site, size);
  }
});

test("/get, where the QR code points, forwards to the App Store listing", () => {
  const rule = read("_redirects").split("\n").map((l) => l.trim().split(/\s+/)).find(([from]) => from === "/get");
  assert.deepEqual(rule, ["/get", "https://apps.apple.com/app/id6825395980", "302"]);
});
