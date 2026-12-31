// The launch video end cards carry the site's own QR code, and /get (where it points) must exist.
// node --test tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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

// The pre-launch spot closed on a six-second "Coming soon for iPhone and iPad" card.
test("the home page videos are not the pre-launch cut that says Coming soon", () => {
  const preLaunch = [
    "2e8ebfcc650f839530e42a3a271023f7a2f31a86da459d84fec623e880a60d3b",
    "cbc1cb745e4c329d75e0670e3ab1d2b3335011b05cb3856febc5f7111cce416e",
  ];
  for (const size of ["1080p", "720p"]) {
    const file = readFileSync(new URL(`../video/did-you-check-${size}.mp4`, import.meta.url));
    assert.ok(!preLaunch.includes(createHash("sha256").update(file).digest("hex")), size);
  }
});
