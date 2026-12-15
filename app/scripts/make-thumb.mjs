// 萌伴縮圖：npm run make-thumb -- public/assets/pets/test_cat.png
// 從主圖做出 320×320 透明 WebP，放在 public/assets/pets/thumbs/ 底下對應的位置
// （例：pets/magic/x.png → pets/thumbs/magic/x.webp）。
import { mkdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const input = process.argv[2];
const petsDir = resolve("public/assets/pets");
const source = input ? resolve(input) : "";
const rel = source ? relative(petsDir, source) : "";

if (!input || rel.startsWith("..") || rel.split(sep)[0] === "thumbs" || !/\.png$/i.test(source)) {
  console.log("❌ 請給萌伴主圖的路徑，要在 public/assets/pets/ 底下、是 .png，例如：npm run make-thumb -- public/assets/pets/test_cat.png");
  process.exitCode = 1;
} else {
  let sharp;
  try {
    sharp = (await import("sharp")).default;
  } catch {
    console.log("❌ 找不到做圖片的工具（sharp）。請先在 app 資料夾執行 npm ci，再試一次。");
    process.exit(1);
  }
  const output = join(petsDir, "thumbs", rel.replace(/\.png$/i, ".webp"));
  mkdirSync(dirname(output), { recursive: true });
  await sharp(source)
    .resize(320, 320, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 85, alphaQuality: 100 })
    .toFile(output);
  console.log(`✅ 縮圖做好了：${relative(process.cwd(), output).split(sep).join("/")}`);
}
