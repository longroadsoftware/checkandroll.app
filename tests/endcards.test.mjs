// The launch end cards, followed the way a viewer does: load the home page, play the video it
// serves, scan the QR code on its last frame, and open the address the code gives.
// The site runs on Cloudflare's own dev server, so _redirects, _routes.json, functions/ and the
// static files are resolved together, as they are in production.
// Setup, once: npm install --prefix tests. Run: node --test tests/*.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpeg from "ffmpeg-static";
import jsqr from "jsqr";
import { PNG } from "pngjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const WRANGLER = fileURLToPath(new URL("node_modules/wrangler/bin/wrangler.js", import.meta.url));
const QR_URL = "https://checkandroll.app/get";
const APP_STORE = "https://apps.apple.com/app/id6825395980";
const CARDS = ["1920x1080", "1080x1920"];

let site, server, tmp;

const freePort = () => new Promise((resolve, reject) => {
  const s = createServer().once("error", reject).listen(0, "127.0.0.1", () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});

// Another program can take the free port before the site does, so a start gets three tries.
async function startSite(triesLeft = 3) {
  const port = await freePort();
  let log = "";
  server = spawn(process.execPath, [WRANGLER, "pages", "dev", ".", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", tmp],
    { cwd: ROOT, env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, stdio: ["ignore", "pipe", "pipe"] });
  for (const out of [server.stdout, server.stderr]) out.on("data", (d) => { log += d; });
  const deadline = Date.now() + 45_000;
  while (!log.includes("Ready on")) {
    if (server.exitCode !== null && log.includes("Address already in use") && triesLeft > 1) return startSite(triesLeft - 1);
    assert.ok(server.exitCode === null && Date.now() < deadline, `the local site did not start:\n${log}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  site = `http://127.0.0.1:${port}`;
}

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), "endcards-"));
  await startSite();
});

after(async () => {
  if (server && server.exitCode === null) {
    const gone = new Promise((r) => server.once("exit", r));
    server.kill();
    await gone;
  }
  rmSync(tmp, { recursive: true, force: true });
});

const png = (path) => PNG.sync.read(readFileSync(path));
const scan = ({ data, width, height }) => jsqr(new Uint8ClampedArray(data), width, height)?.data;
const get = (path) => fetch(site + path, { redirect: "manual" });

// Mean difference per colour channel, 0 (same picture) to 255.
function difference(a, b) {
  assert.deepEqual([a.width, a.height], [b.width, b.height]);
  let sum = 0;
  for (let i = 0; i < a.data.length; i++) if (i % 4 !== 3) sum += Math.abs(a.data[i] - b.data[i]);
  return sum / (a.width * a.height * 3);
}

test("scanning either end card opens the App Store listing", async () => {
  for (const size of CARDS) {
    const card = await get(`/images/video/endcard-${size}.png`);
    assert.equal(card.status, 200, size);
    const scanned = scan(PNG.sync.read(Buffer.from(await card.arrayBuffer())));
    assert.equal(scanned, QR_URL, `${size} QR code`);
    const answer = await get(new URL(scanned).pathname);
    assert.equal(answer.status, 302, `${size}: /get status`);
    assert.equal(answer.headers.get("location"), APP_STORE, `${size}: /get target`);
  }
});

test("each end card SVG carries the same QR pattern as the site's QR code", () => {
  const pattern = (path) => readFileSync(join(ROOT, path), "utf8").match(/class="qrline"[^>]*\sd="([^"]+)"/)?.[1];
  const want = pattern("images/checkandroll-qr.svg");
  assert.ok(want, "site QR pattern found");
  for (const size of CARDS) assert.equal(pattern(`images/video/endcard-${size}.svg`), want, size);
});

test("every home page video plays to the end and closes on the end card, whose code opens the App Store", async () => {
  const home = await get("/");
  assert.equal(home.status, 200);
  const sources = [...(await home.text()).matchAll(/<source\s[^>]*src="([^"]+\.mp4)"/g)].map((m) => m[1]);
  assert.equal(sources.length, 2, "the home page offers two sizes");

  for (const [i, src] of sources.entries()) {
    const resp = await get(src);
    assert.equal(resp.status, 200, src);
    assert.match(resp.headers.get("content-type"), /^video\/mp4/, src);
    const video = join(tmp, `${i}.mp4`);
    writeFileSync(video, Buffer.from(await resp.arrayBuffer()));

    // Decode every frame: a cut-off or damaged file stops here.
    const played = spawnSync(ffmpeg, ["-hide_banner", "-xerror", "-i", video, "-f", "null", "-"], { encoding: "utf8" });
    assert.equal(played.status, 0, `${src} does not play:\n${played.stderr.slice(-600)}`);
    assert.match(played.stderr, /Video: h264/, src);
    const [h, m, s] = played.stderr.match(/Duration: (\d+):(\d+):([\d.]+)/).slice(1).map(Number);
    const seconds = h * 3600 + m * 60 + s;
    assert.ok(seconds >= 28 && seconds <= 32, `${src} is ${seconds}s; the page says "a 30-second look"`);

    const lastFrame = join(tmp, `${i}-last.png`);
    execFileSync(ffmpeg, ["-v", "error", "-sseof", "-1", "-i", video, "-update", "1", lastFrame]);
    const last = png(lastFrame);
    const scanned = scan(last);
    assert.equal(scanned, QR_URL, `${src}: QR code on the last frame`);
    const answer = await get(new URL(scanned).pathname);
    assert.deepEqual([answer.status, answer.headers.get("location")], [302, APP_STORE], src);

    const card = join(tmp, `${i}-card.png`);
    execFileSync(ffmpeg, ["-v", "error", "-i", join(ROOT, "images/video/endcard-1920x1080.png"), "-vf", `scale=${last.width}:${last.height}`, card]);
    const off = difference(last, png(card));
    assert.ok(off < 6, `${src}: the last frame is not the end card (difference ${off.toFixed(1)})`);
  }
});
