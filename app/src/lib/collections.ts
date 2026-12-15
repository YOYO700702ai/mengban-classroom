import type { Rarity } from "./assets";

export type CollectionBookId = "night-market" | "desert" | "magic" | "masterpiece" | "folklore";

export type CollectionEggTier = "silver" | "gold" | "rainbow";

/** 圖鑑名牌沿用轉蛋分類：N＝銀蛋、R＝金蛋、SR／SSR＝彩虹蛋。 */
export const COLLECTION_EGG_TIER_BY_RARITY = {
  n: "silver",
  r: "gold",
  sr: "rainbow",
  ssr: "rainbow",
} as const satisfies Record<Rarity, CollectionEggTier>;

export const COLLECTION_EGG_LABEL_BY_RARITY = {
  n: "銀蛋",
  r: "金蛋",
  sr: "彩虹蛋",
  ssr: "彩虹蛋",
} as const satisfies Record<Rarity, string>;

export interface CollectionPetDefinition {
  /** 資料庫 pets.species 的原始名稱；不可換成顯示別名。 */
  name: string;
  rarity: Rarity;
}

export interface CollectionBookDefinition {
  id: CollectionBookId;
  title: string;
  subtitle: string;
  badgePath: string;
  cardFramePath: string;
  pageTexturePath: string;
  palette: {
    accent: string;
    deep: string;
    paper: string;
    glow: string;
  };
  pets: readonly CollectionPetDefinition[];
}

/**
 * 五冊內容會直接影響徽章完成條件；擴充既有冊別前要先確認，避免未預期地讓已點亮徽章倒退。
 * name 一律維持資料庫物種原名，顯示時再交給 catalog.getPetDisplayName。
 */
export const COLLECTION_BOOKS = [
  {
    id: "night-market",
    title: "夜市美食",
    subtitle: "燈火下的香甜萌伴",
    badgePath: "/assets/collections/badge-night-market.png",
    cardFramePath: "/assets/collections/frames/frame-night-market-deluxe-v4.webp",
    pageTexturePath: "/assets/collections/pages/page-night-market.webp",
    palette: { accent: "#e88b32", deep: "#7d3d25", paper: "#fff2cd", glow: "#ffd36d" },
    pets: [
      { name: "珍皮巴拉", rarity: "sr" },
      { name: "章魚燒章魚", rarity: "r" },
      { name: "烤肉串豬", rarity: "r" },
      { name: "地瓜球鼠", rarity: "n" },
      { name: "棉花糖羊", rarity: "n" },
      { name: "西米鹿", rarity: "n" },
      { name: "香腸熊", rarity: "n" },
      { name: "眸排", rarity: "n" },
      { name: "草莓葫蘆", rarity: "n" },
      { name: "馬鈴薯", rarity: "n" },
    ],
  },
  {
    id: "desert",
    title: "沙漠秘境",
    subtitle: "黃金沙海的神祕旅伴",
    badgePath: "/assets/collections/badge-desert.png",
    cardFramePath: "/assets/collections/frames/frame-desert.webp",
    pageTexturePath: "/assets/collections/pages/page-desert.webp",
    palette: { accent: "#d5a23b", deep: "#78512a", paper: "#fff0bd", glow: "#ffe08a" },
    pets: [
      { name: "沙漠朱雀", rarity: "sr" },
      { name: "荷魯鷹", rarity: "r" },
      { name: "阿努比斯", rarity: "r" },
      { name: "泰勒絲", rarity: "r" },
      { name: "毒尾蠍", rarity: "n" },
      { name: "汪汪箱", rarity: "n" },
      { name: "聖甲蟲", rarity: "n" },
      { name: "木木喵", rarity: "n" },
      { name: "kEY", rarity: "n" },
      { name: "舞刺球", rarity: "n" },
    ],
  },
  {
    id: "magic",
    title: "魔法世界",
    subtitle: "閃耀咒光裡的奇幻朋友",
    badgePath: "/assets/collections/badge-magic.png",
    cardFramePath: "/assets/collections/frames/frame-magic.webp",
    pageTexturePath: "/assets/collections/pages/page-magic.webp",
    palette: { accent: "#8c67c7", deep: "#4b3b83", paper: "#f3e9ff", glow: "#d8b7ff" },
    pets: [
      { name: "雙生蘿", rarity: "sr" },
      { name: "愛心Two", rarity: "r" },
      { name: "魔鏡阿魔鏡", rarity: "r" },
      { name: "熾焰龍", rarity: "n" },
      { name: "星月馬", rarity: "n" },
      { name: "泡泡水獺", rarity: "n" },
      { name: "苔岩巨像", rarity: "n" },
      { name: "燭影幽靈", rarity: "n" },
      { name: "雷鳴獅", rarity: "n" },
      { name: "一張飛毯", rarity: "n" },
    ],
  },
  {
    id: "masterpiece",
    title: "名畫奇遇",
    subtitle: "從經典畫布走出的萌伴",
    badgePath: "/assets/collections/badge-masterpiece.png",
    cardFramePath: "/assets/collections/frames/frame-masterpiece.webp",
    pageTexturePath: "/assets/collections/pages/page-masterpiece.webp",
    palette: { accent: "#4f8a76", deep: "#315e59", paper: "#edf4d9", glow: "#bddc91" },
    pets: [
      { name: "戴珍珠耳環的兔兔", rarity: "sr" },
      { name: "梵谷鷹", rarity: "r" },
      { name: "睡蓮角鹿", rarity: "r" },
      { name: "浪尾錦鯉", rarity: "n" },
      { name: "點點彩雀", rarity: "n" },
      { name: "果果羊", rarity: "n" },
      { name: "麥浪狐狸", rarity: "n" },
      { name: "飛行手稿鳥", rarity: "n" },
      { name: "金紋穿山甲", rarity: "n" },
      { name: "積木小象", rarity: "n" },
    ],
  },
  {
    id: "folklore",
    title: "民間傳說",
    subtitle: "故事深處悄悄現身的夥伴",
    badgePath: "/assets/collections/badge-folklore.png",
    cardFramePath: "/assets/collections/frames/frame-folklore.webp",
    pageTexturePath: "/assets/collections/pages/page-folklore.webp",
    palette: { accent: "#517394", deep: "#33435f", paper: "#e8f0ef", glow: "#a9cfcc" },
    pets: [
      { name: "雪姬", rarity: "sr" },
      { name: "座敷", rarity: "r" },
      { name: "汐歌", rarity: "r" },
      { name: "三尾狐", rarity: "n" },
      { name: "嘎嘎", rarity: "n" },
      { name: "荷太郎", rarity: "n" },
      { name: "夜麻糬", rarity: "n" },
      { name: "燈豆", rarity: "n" },
      { name: "霧帆", rarity: "n" },
      { name: "小蛇神", rarity: "n" },
    ],
  },
] as const satisfies readonly CollectionBookDefinition[];

export const COLLECTION_PETS: readonly CollectionPetDefinition[] = (
  COLLECTION_BOOKS as readonly CollectionBookDefinition[]
).flatMap((book) => book.pets);
export const COLLECTION_PET_NAMES: readonly string[] = COLLECTION_PETS.map((pet) => pet.name);
export const COLLECTION_TOTAL = COLLECTION_PETS.length;

export interface CollectionBookProgress {
  book: CollectionBookDefinition;
  collected: number;
  total: number;
  isComplete: boolean;
  missingNames: string[];
}

export interface CollectionProgress {
  collected: number;
  total: number;
  isComplete: boolean;
  completedBooks: number;
  books: CollectionBookProgress[];
}

export type OwnedPetLike = string | { name: string };

const ownedName = (pet: OwnedPetLike) => (typeof pet === "string" ? pet : pet.name);

/** 以唯一的資料庫物種名稱計算總進度與五冊進度；未知或重複物種不列入 50 隻。 */
export function getCollectionProgress(ownedPets: readonly OwnedPetLike[]): CollectionProgress {
  const ownedNames = new Set(ownedPets.map(ownedName));
  const books = COLLECTION_BOOKS.map((book): CollectionBookProgress => {
    const missingNames = book.pets.filter((pet) => !ownedNames.has(pet.name)).map((pet) => pet.name);
    const total = book.pets.length;
    const collected = total - missingNames.length;
    return { book, collected, total, isComplete: collected === total, missingNames };
  });
  const collected = books.reduce((sum, book) => sum + book.collected, 0);
  const completedBooks = books.filter((book) => book.isComplete).length;

  return {
    collected,
    total: COLLECTION_TOTAL,
    isComplete: collected === COLLECTION_TOTAL,
    completedBooks,
    books,
  };
}

/** 將正式透明 PNG 路徑換成鏡像的輕量 WebP 縮圖；非寵物 PNG 路徑原樣回傳。 */
export function toPetThumbnailPath(artPath: string | undefined): string | undefined {
  if (!artPath) return undefined;
  const match = artPath.match(/^\/assets\/pets\/(.+)\.png([?#].*)?$/i);
  if (!match) return artPath;
  return `/assets/pets/thumbs/${match[1]}.webp${match[2] ?? ""}`;
}

/** 依資料庫物種原名從既有美術表取得縮圖路徑。 */
export function getPetThumbnailPath(
  petName: string,
  artByName: Readonly<Record<string, string>>,
): string | undefined {
  return toPetThumbnailPath(artByName[petName]);
}

export function getCollectionBookByPetName(petName: string): CollectionBookDefinition | undefined {
  return COLLECTION_BOOKS.find((book) => book.pets.some((pet) => pet.name === petName));
}
