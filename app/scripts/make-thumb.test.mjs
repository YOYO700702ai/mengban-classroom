// 萌伴縮圖指令的測試（npm run test:setup 會一起跑）
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const script = join(dirname(fileURLToPath(import.meta.url)), "make-thumb.mjs");

async function fakeApp(rel) {
  const dir = mkdtempSync(join(tmpdir(), "mengban-thumb-"));
  const full = join(dir, rel);
  mkdirSync(dirname(full), { recursive: true });
  await sharp({ create: { width: 1254, height: 1254, channels: 4, background: { r: 200, g: 120, b: 80, alpha: 0 } } })
    .composite([{ input: Buffer.from('<svg width="600" height="600"><circle cx="300" cy="300" r="280" fill="#f80"/></svg>'), left: 327, top: 327 }])
    .png()
    .toFile(full);
  return dir;
}

const run = (cwd, arg) => spawnSync(process.execPath, [script, arg], { cwd, encoding: "utf8" });

test("makes a 320x320 transparent webp at the mirrored thumbs path", async () => {
  const dir = await fakeApp("public/assets/pets/magic/test_cat.png");
  const r = run(dir, "public/assets/pets/magic/test_cat.png");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = join(dir, "public/assets/pets/thumbs/magic/test_cat.webp");
  assert.ok(existsSync(out));
  const meta = await sharp(out).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.width, 320);
  assert.equal(meta.height, 320);
  assert.equal(meta.hasAlpha, true);
});

test("refuses images outside the pets folder", async () => {
  const dir = await fakeApp("public/assets/icons/x.png");
  const r = run(dir, "public/assets/icons/x.png");
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /pets/);
});
