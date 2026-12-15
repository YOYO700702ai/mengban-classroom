import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(resolve(appRoot, path), "utf8");
const page = read("src/pages/teacher/LineFeatures.tsx");
const routes = read("src/App.tsx");
const nav = read("src/pages/teacher/TeacherLayout.tsx");
const setup = read("src/pages/teacher/Line.tsx");

assert.match(nav, /\[["']line-control["'],\s*["']LINE 控制["']\]/);
assert.ok(
  nav.includes("to={`/teacher/${path}`}"),
  "navigation expands the teacher route prefix",
);
assert.match(routes, /path="line-control" element=\{<TeacherLineFeatures/);
assert.match(
  routes,
  /path="linefn"\s+element=\{<Navigate to="\.\.\/line-control" replace \/>\}/,
);
assert.match(setup, /to="\/teacher\/line-control"[\s\S]*前往 LINE 控制/);

assert.match(page, /accept="image\/png,image\/jpeg"/);
assert.match(page, /MAX_IMAGE_BYTES = 1024 \* 1024/);
assert.match(page, /size\.width < 800 \|\| size\.width > 2500/);
assert.match(page, /size\.height < 250/);
assert.match(page, /size\.width \/ size\.height < 1\.45/);
assert.match(page, /canvas\.toBlob\(resolve, "image\/jpeg", quality\)/);
assert.match(page, /compressed\.size <= MAX_IMAGE_BYTES/);
assert.match(page, /圖片已自動壓縮，可預覽後發布/);
assert.match(page, /\/api\/line\/rich-menu\?c=/);
assert.match(page, /form\.append\("image", file\)/);
assert.match(
  page,
  /form\.append\("expectedDefaultId", status\?\.defaultId \?\? ""\)/,
);
assert.match(page, /window\.confirm/);
assert.match(page, /imageRequestRef/);

for (const label of ["今日聯絡簿", "班級布告欄", "愛心校園"])
  assert.match(page, new RegExp(label));
assert.equal(
  (
    page
      .match(/const INITIAL_ACTIONS[\s\S]*?\];/)?.[0]
      .match(/type:\s*"none"/g) ?? []
  ).length,
  3,
  "three tiles start without guessed actions",
);
assert.match(page, /純裝飾格請選「暫不設定」/);
assert.match(page, /LineBroadcast/);
assert.match(page, /LineKeywords/);
assert.doesNotMatch(page, /家長怎麼使用|圖片與隱私提醒|使用說明/);
assert.doesNotMatch(setup, /CODEX_LINE_SETUP_PROMPT|GuideLink|先看看提示詞/);
assert.match(read("src/pages/teacher/LineHelp.tsx"), /Navigate to="\/teacher\/line"/);
assert.doesNotMatch(page, /channel_token|channel_secret|clipboard\.read/i);

console.log(
  "LINE control UI smoke: route, upload validation, three blank actions and publish confirmation passed.",
);
