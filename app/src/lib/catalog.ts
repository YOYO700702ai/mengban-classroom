import type { Rarity } from "./assets";
import type { ShopItem } from "./store";

// 商城目前暫停販售；保留型別與匯出，重新上架時由這份清單統一管理。
export const shopCatalog: ShopItem[] = [];

// 道具類型對照（暫用 emoji 當圖示）
export const itemMeta: Record<string, { label: string; emoji: string }> = {
  food: { label: "飼料", emoji: "🍎" },
  toy: { label: "玩具", emoji: "🎾" },
  clean: { label: "清潔", emoji: "🫧" },
  ticket: { label: "轉蛋券", emoji: "🎟️" },
};

// 水果名稱對照（emoji 後備；正式圖在 assets.bank.fruits）
export const fruitMeta: Record<string, { label: string; emoji: string }> = {
  apple: { label: "蘋果", emoji: "🍎" },
  banana: { label: "香蕉", emoji: "🍌" },
  orange: { label: "橘子", emoji: "🍊" },
  grape: { label: "葡萄", emoji: "🍇" },
  strawberry: { label: "草莓", emoji: "🍓" },
  watermelon: { label: "西瓜", emoji: "🍉" },
  peach: { label: "水蜜桃", emoji: "🍑" },
  pineapple: { label: "鳳梨", emoji: "🍍" },
  cherry: { label: "櫻桃", emoji: "🍒" },
};

export const rarityMeta: Record<Rarity, { label: string; color: string }> = {
  n: { label: "N 普通", color: "#9ca3af" },
  r: { label: "R 稀有", color: "#3b82f6" },
  sr: { label: "SR 超稀有", color: "#8b5bd6" },
  ssr: { label: "SSR 傳說", color: "#f6b72a" },
};

// 寵物卡主題：蛋別＝稀有度（銀=n / 金=r / 彩虹=sr）。frame=金屬漸層邊框、bg=卡片漸層底
export const rarityCardTheme: Record<Rarity, { frame: string; bg: string }> = {
  n: {
    frame: "linear-gradient(150deg, #f8fafc 0%, #c7d2e0 28%, #8f9bad 52%, #e6ecf3 78%, #aab4c2 100%)",
    bg: "linear-gradient(165deg, #fafcfe 0%, #e3e9f0 55%, #cdd7e2 100%)",
  },
  r: {
    frame: "linear-gradient(150deg, #fff3c9 0%, #f4c95d 28%, #c98a1b 52%, #ffe9a8 78%, #f0b429 100%)",
    bg: "linear-gradient(165deg, #fffae6 0%, #ffedb8 55%, #f8d98c 100%)",
  },
  sr: {
    frame: "linear-gradient(150deg, #ffd1dc 0%, #ffe9a8 24%, #b8f0c8 48%, #a8d8ff 72%, #d9b8ff 100%)",
    bg: "linear-gradient(165deg, #f0e4ff 0%, #eed4ff 45%, #ffd9ec 100%)", // 淺紫 → 粉紅
  },
  ssr: {
    frame: "linear-gradient(150deg, #ffd1dc 0%, #ffe9a8 24%, #b8f0c8 48%, #a8d8ff 72%, #d9b8ff 100%)",
    bg: "linear-gradient(165deg, #f0e4ff 0%, #eed4ff 45%, #ffd9ec 100%)",
  },
};

// 正式寵物的固定能力值；新增物種必須遵守「docs/寵物能力值配置規則.md」。目前只在寵物包包卡片顯示。
export const petStats: Record<string, { combat: number; charm: number; intelligence: number }> = {
  珍皮巴拉: { combat: 5, charm: 9, intelligence: 7 },
  章魚燒章魚: { combat: 1, charm: 6, intelligence: 9 },
  烤肉串豬: { combat: 3, charm: 8, intelligence: 5 },
  地瓜球鼠: { combat: 3, charm: 7, intelligence: 2 },
  棉花糖羊: { combat: 1, charm: 5, intelligence: 6 },
  西米鹿: { combat: 7, charm: 4, intelligence: 1 },
  香腸熊: { combat: 2, charm: 7, intelligence: 3 },
  眸排: { combat: 5, charm: 5, intelligence: 2 },
  草莓葫蘆: { combat: 1, charm: 9, intelligence: 2 },
  馬鈴薯: { combat: 5, charm: 4, intelligence: 3 },
  沙漠朱雀: { combat: 6, charm: 10, intelligence: 5 },
  荷魯鷹: { combat: 5, charm: 4, intelligence: 7 },
  阿努比斯: { combat: 4, charm: 4, intelligence: 8 },
  泰勒絲: { combat: 3, charm: 8, intelligence: 5 },
  毒尾蠍: { combat: 3, charm: 5, intelligence: 4 },
  汪汪箱: { combat: 2, charm: 7, intelligence: 3 },
  聖甲蟲: { combat: 5, charm: 4, intelligence: 3 },
  木木喵: { combat: 2, charm: 7, intelligence: 3 },
  kEY: { combat: 2, charm: 4, intelligence: 6 },
  舞刺球: { combat: 2, charm: 3, intelligence: 7 },
  愛心Two: { combat: 6, charm: 5, intelligence: 5 },
  熾焰龍: { combat: 3, charm: 4, intelligence: 5 },
  星月馬: { combat: 2, charm: 7, intelligence: 3 },
  雙生蘿: { combat: 7, charm: 7, intelligence: 7 },
  泡泡水獺: { combat: 4, charm: 3, intelligence: 5 },
  苔岩巨像: { combat: 3, charm: 4, intelligence: 5 },
  燭影幽靈: { combat: 3, charm: 5, intelligence: 4 },
  雷鳴獅: { combat: 2, charm: 4, intelligence: 6 },
  一張飛毯: { combat: 1, charm: 6, intelligence: 5 },
  魔鏡阿魔鏡: { combat: 4, charm: 5, intelligence: 7 },
  戴珍珠耳環的兔兔: { combat: 6, charm: 7, intelligence: 8 },
  梵谷鷹: { combat: 7, charm: 1, intelligence: 8 },
  睡蓮角鹿: { combat: 10, charm: 2, intelligence: 4 },
  浪尾錦鯉: { combat: 2, charm: 1, intelligence: 9 },
  點點彩雀: { combat: 6, charm: 2, intelligence: 4 },
  果果羊: { combat: 4, charm: 1, intelligence: 7 },
  麥浪狐狸: { combat: 1, charm: 10, intelligence: 1 },
  飛行手稿鳥: { combat: 1, charm: 9, intelligence: 2 },
  金紋穿山甲: { combat: 2, charm: 4, intelligence: 6 },
  積木小象: { combat: 1, charm: 4, intelligence: 7 },
  三尾狐: { combat: 3, charm: 6, intelligence: 3 },
  雪姬: { combat: 9, charm: 8, intelligence: 4 },
  嘎嘎: { combat: 4, charm: 4, intelligence: 4 },
  荷太郎: { combat: 4, charm: 5, intelligence: 3 },
  夜麻糬: { combat: 1, charm: 5, intelligence: 6 },
  座敷: { combat: 6, charm: 4, intelligence: 6 },
  燈豆: { combat: 5, charm: 4, intelligence: 3 },
  汐歌: { combat: 5, charm: 6, intelligence: 5 },
  霧帆: { combat: 7, charm: 2, intelligence: 3 },
  小蛇神: { combat: 4, charm: 5, intelligence: 3 },
};

// 資料庫物種名稱維持原值；只在前端使用較親切、適合卡片寬度的顯示名稱。
export const petDisplayNames: Record<string, string> = {
  戴珍珠耳環的兔兔: "珍珠兔兔",
  嘎嘎: "烏嘎嘎",
};

export const getPetDisplayName = (name: string) => petDisplayNames[name] ?? name;

// 轉蛋台上畫的機率只是裝飾；實際由 DB student_pull_gacha 從學生還沒擁有的萌伴裡平均抽一隻，前端不持有機率表
