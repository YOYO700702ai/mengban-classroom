import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(scriptDir, "..");
const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

function source(relativePath) {
  return readFileSync(resolve(appRoot, relativePath), "utf8");
}

async function importTypeScript(relativePath) {
  const filePath = resolve(appRoot, relativePath);
  const result = ts.transpileModule(source(relativePath), {
    fileName: filePath,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const errors = (result.diagnostics ?? []).filter(
    (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
  );
  check(errors.length === 0, `${relativePath} 無法轉譯`);
  return import(
    `data:text/javascript;base64,${Buffer.from(result.outputText).toString("base64")}`
  );
}

const catalog = await importTypeScript("src/lib/catalog.ts");
const mallSource = source("src/pages/student/Mall.tsx");
const itemsSource = source("src/pages/student/Items.tsx");
const homeSource = source("src/pages/student/Home.tsx");
const adventureSource = source("src/pages/student/Adventure.tsx");
const petHomeSource = source("src/pages/student/PetHome.tsx");
const appSource = source("src/App.tsx");

check(
  Array.isArray(catalog.shopCatalog) && catalog.shopCatalog.length === 0,
  "商城商品清單必須保持空白",
);
check(mallSource.includes("目前沒有上架商品"), "商城缺少空店面提示");
check(
  !mallSource.includes("buyItem") && !mallSource.includes("shopCatalog.map"),
  "商城不可保留商品購買控制",
);
check(!mallSource.includes("<button"), "空商城不可保留任何購買按鈕");
check(
  !/蘋果飼料|彈力球玩具|泡泡沐浴|轉蛋券 ×5/.test(mallSource),
  "商城頁仍含舊商品",
);
check(
  ["food", "toy", "clean", "ticket"].every((type) => catalog.itemMeta[type]),
  "既有道具名稱對照不可隨商品下架而刪除",
);
check(
  itemsSource.includes("itemMeta[it.itemId]"),
  "包包必須繼續使用既有道具名稱對照",
);

check(
  !/to:\s*["']\/student\/adventure/.test(homeSource),
  "首頁不應保留施工冒險的大入口",
);
check(
  !/to:\s*["']\/student\/mall/.test(homeSource),
  "首頁不應保留空商城的大入口",
);
check(
  ["/student/tasks", "/student/pets", "/student/ranking"].every((path) =>
    homeSource.includes(path),
  ),
  "首頁須保留任務、收藏及展示入口",
);
check(
  adventureSource.includes('statusLabel="施工中"') &&
    adventureSource.includes("sealed"),
  "寵物冒險直達頁必須顯示施工中封鎖畫面",
);
check(
  appSource.includes(
    '<Route path="adventure" element={<StudentAdventure />} />',
  ),
  "寵物冒險直達路由不可被移除",
);
check(
  !/to:\s*["']\/student\/pethome/.test(homeSource),
  "首頁不應保留施工寵物之家的大入口",
);
check(
  !/\{ to: "\/student\/tasks"[^}]*locked: true/.test(homeSource),
  "懸賞任務不可被施工封鎖",
);
check(
  !/\{ to: "\/student\/mall"[^}]*locked: true/.test(homeSource),
  "楓葉商城不可被施工封鎖",
);
check(
  petHomeSource.includes('statusLabel="施工中"') &&
    petHomeSource.includes("sealed"),
  "寵物之家直達頁必須顯示施工中封鎖畫面",
);
check(
  appSource.includes('<Route path="pethome" element={<StudentPetHome />} />'),
  "寵物之家直達路由不可被移除",
);
check(
  appSource.includes("/dev/closures-preview"),
  "缺少商城與冒險的本機驗收入口",
);

if (failures.length > 0) {
  console.error(`[FAIL] 商城／寵物冒險封鎖驗證失敗（${failures.length} 項）`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    "[OK] 商城無商品或購買控制；施工功能不佔首頁入口，冒險／寵物之家直達頁維持封鎖。",
  );
}
