import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(scriptDir, "..");
const repoRoot = resolve(appRoot, "..");
const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

async function importTypeScript(relativePath) {
  const filePath = resolve(appRoot, relativePath);
  const source = readFileSync(filePath, "utf8");
  const result = ts.transpileModule(source, {
    fileName: filePath,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2020,
      sourceMap: false,
    },
  });
  const errors = (result.diagnostics ?? []).filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
  check(errors.length === 0, `${relativePath} 無法轉譯：${errors.map((error) => error.messageText).join("；")}`);
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(result.outputText).toString("base64")}`;
  return import(moduleUrl);
}

function publicFile(publicPath) {
  return join(appRoot, "public", publicPath.replace(/^\/+/, ""));
}

const [collections, assetsModule, catalogModule] = await Promise.all([
  importTypeScript("src/lib/collections.ts"),
  importTypeScript("src/lib/assets.ts"),
  importTypeScript("src/lib/catalog.ts"),
]);

const {
  COLLECTION_BOOKS,
  COLLECTION_EGG_LABEL_BY_RARITY,
  COLLECTION_EGG_TIER_BY_RARITY,
  COLLECTION_PETS,
  COLLECTION_TOTAL,
  getCollectionProgress,
  toPetThumbnailPath,
} = collections;
const artByName = assetsModule.assets.pets.art;
const statsByName = catalogModule.petStats;
// ===== 新增寵物或圖鑑冊別時，改這兩行：冊別順序、各冊隻數 =====
const expectedIds = ["night-market", "desert", "magic", "masterpiece", "folklore"];
const expectedCounts = [10, 10, 10, 10, 10];
// ===========================================================
const expectedTotal = expectedCounts.reduce((sum, n) => sum + n, 0);
const expectedEggTiers = { n: "silver", r: "gold", sr: "rainbow", ssr: "rainbow" };
const expectedEggLabels = { n: "銀蛋", r: "金蛋", sr: "彩虹蛋", ssr: "彩虹蛋" };
const collectionBookSource = readFileSync(resolve(appRoot, "src/components/CollectionBook.tsx"), "utf8");
const classmateShowcaseSource = readFileSync(resolve(appRoot, "src/components/ClassmateShowcase.tsx"), "utf8");
const collectionCssSource = readFileSync(resolve(appRoot, "src/index.css"), "utf8");

check(COLLECTION_BOOKS.length === expectedIds.length, `應有 ${expectedIds.length} 冊，實際為 ${COLLECTION_BOOKS.length}`);
check(
  JSON.stringify(COLLECTION_BOOKS.map((book) => book.id)) === JSON.stringify(expectedIds),
  `冊別順序應為 ${expectedIds.join(", ")}`,
);
check(
  JSON.stringify(COLLECTION_BOOKS.map((book) => book.pets.length)) === JSON.stringify(expectedCounts),
  `各冊數量應為 ${expectedCounts.join("+")}`,
);
check(COLLECTION_TOTAL === expectedTotal, `圖鑑總數應為 ${expectedTotal}，實際為 ${COLLECTION_TOTAL}`);
check(JSON.stringify(COLLECTION_EGG_TIER_BY_RARITY) === JSON.stringify(expectedEggTiers), "圖鑑名牌顏色與銀／金／彩虹蛋分類不一致");
check(JSON.stringify(COLLECTION_EGG_LABEL_BY_RARITY) === JSON.stringify(expectedEggLabels), "圖鑑名牌等級名稱與轉蛋分類不一致");
check(!collectionBookSource.includes("rarityLabels"), "圖鑑不可重新顯示 SR／R／N 字母徽章");
check(collectionBookSource.split('collection-card-scene--${eggTier}').length - 1 === 1, "圖鑑已取得卡必須套用一次蛋別內景，未取得卡不可洩漏蛋別背景");
check(classmateShowcaseSource.includes('collection-card-scene--${eggTier}'), "班級展示牆未同步銀／金／彩虹蛋內景");
check(classmateShowcaseSource.includes("const eggArt = rarity ? assets.eggs[rarity] : assets.eggs.n;"), "班級展示牆圖片失敗時必須顯示實際蛋別素材");
check(collectionBookSource.includes("collection-illustrated-frame absolute inset-0 z-20"), "圖鑑畫框層級必須維持在內景下方");
check(collectionBookSource.includes('collection-card-scene--${eggTier} absolute inset-x-[14%] bottom-[24%] top-[14%] z-[25]'), "圖鑑蛋別內景必須位於畫框上、寵物下");
check(/\.collection-frame-nameplate\s*\{[\s\S]*?z-index:\s*30;/.test(collectionCssSource), "圖鑑姓名牌層級必須高於蛋別內景");
for (const tier of new Set(Object.values(expectedEggTiers))) {
  check(collectionCssSource.includes(`.collection-frame-nameplate--${tier}`), `圖鑑缺少 ${tier} 姓名牌樣式`);
  check(collectionCssSource.includes(`.collection-card-scene--${tier}`), `圖鑑缺少 ${tier} 內景背景樣式`);
}
const goldSceneBlock = collectionCssSource.match(/\.collection-card-scene--gold\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
check(Boolean(goldSceneBlock), "圖鑑缺少金蛋內景樣式區塊");
check(!goldSceneBlock.includes("conic-gradient") && !goldSceneBlock.includes("linear-gradient"), "金蛋燈光不可使用斜向或扇形光束");
check((goldSceneBlock.match(/at 50% 50%/g) ?? []).length >= 2, "金蛋主光與柔光都必須置於正中央");

const names = COLLECTION_PETS.map((pet) => pet.name);
const uniqueNames = new Set(names);
check(uniqueNames.size === names.length, `圖鑑有重複 DB 原名：${names.filter((name, index) => names.indexOf(name) !== index).join("、")}`);

// 轉蛋池以「最新」的 SQL 為準：建置檔之後，database/我的修改/ 裡檔名排最後、有重新定義 student_pull_gacha 的那一份。
const poolPattern = /\(\s*'([^']+)'\s*,\s*'(n|r|sr|ssr)'\s*\)/g;
const definesPool = /create\s+or\s+replace\s+function\s+(?:public\.)?student_pull_gacha\s*\(/i;
const myChangesDir = resolve(repoRoot, "database/我的修改");
const sqlFiles = [
  resolve(repoRoot, "database/建置資料庫.sql"),
  ...(existsSync(myChangesDir)
    ? readdirSync(myChangesDir).filter((name) => name.endsWith(".sql")).sort().map((name) => join(myChangesDir, name))
    : []),
];
let poolEntries = [];
for (const file of sqlFiles) {
  const sql = readFileSync(file, "utf8");
  if (definesPool.test(sql)) poolEntries = [...sql.matchAll(poolPattern)];
}
const poolRarityByName = new Map(poolEntries.map((entry) => [entry[1], entry[2]]));
check(poolRarityByName.size === expectedTotal, `最新轉蛋池應有 ${expectedTotal} 個唯一 DB 原名，實際為 ${poolRarityByName.size}`);

for (const pet of COLLECTION_PETS) {
  check(poolRarityByName.has(pet.name), `最新轉蛋池缺少圖鑑物種：${pet.name}`);
  check(poolRarityByName.get(pet.name) === pet.rarity, `${pet.name} 稀有度應為 ${poolRarityByName.get(pet.name)}，圖鑑卻是 ${pet.rarity}`);
  check(Boolean(artByName[pet.name]), `assets.pets.art 缺少：${pet.name}`);
  check(Boolean(statsByName[pet.name]), `petStats 缺少：${pet.name}`);

  const thumbnailPath = toPetThumbnailPath(artByName[pet.name]);
  check(Boolean(thumbnailPath), `無法推算 ${pet.name} 的縮圖路徑`);
  if (thumbnailPath) check(existsSync(publicFile(thumbnailPath)), `縮圖不存在：${thumbnailPath}`);
}

for (const poolName of poolRarityByName.keys()) {
  check(uniqueNames.has(poolName), `最新轉蛋池物種未被分冊：${poolName}`);
}

for (const book of COLLECTION_BOOKS) {
  check(existsSync(publicFile(book.badgePath)), `徽章不存在：${book.badgePath}`);
  check(existsSync(publicFile(book.cardFramePath)), `卡片畫框不存在：${book.cardFramePath}`);
  check(existsSync(publicFile(book.pageTexturePath)), `書頁底圖不存在：${book.pageTexturePath}`);
}

check(
  toPetThumbnailPath("/assets/pets/capybara.png") === "/assets/pets/thumbs/capybara.webp",
  "根目錄寵物縮圖路徑轉換錯誤",
);
check(
  toPetThumbnailPath("/assets/pets/magic/twin_radish.png") === "/assets/pets/thumbs/magic/twin_radish.webp",
  "巢狀寵物縮圖路徑轉換錯誤",
);

const emptyProgress = getCollectionProgress([]);
check(emptyProgress.collected === 0 && emptyProgress.completedBooks === 0, `空收藏進度應為 0／${expectedTotal}、0 冊完成`);
const fullProgress = getCollectionProgress(names);
check(
  fullProgress.collected === expectedTotal && fullProgress.completedBooks === expectedIds.length && fullProgress.isComplete,
  `全收藏應為 ${expectedTotal}／${expectedTotal}、${expectedIds.length} 冊完成`,
);
const duplicateProgress = getCollectionProgress([names[0], names[0], "不存在的舊物種"]);
check(duplicateProgress.collected === 1, "重複或未知物種不可增加圖鑑進度");

if (failures.length > 0) {
  console.error(`[FAIL] 收藏圖鑑驗證失敗（${failures.length} 項）`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`[OK] ${expectedIds.length} 冊圖鑑：${expectedCounts.join("+")}＝${expectedTotal}，DB 原名、稀有度、縮圖、徽章、卡片畫框與書頁底圖全部一致。`);
}
