import { useMemo, useState } from "react";
import ClassmateShowcase from "../../components/ClassmateShowcase";
import CollectionBadgeShelf from "../../components/CollectionBadgeShelf";
import CollectionBook from "../../components/CollectionBook";
import { assets } from "../../lib/assets";
import { COLLECTION_PETS, COLLECTION_TOTAL } from "../../lib/collections";
import type { Classmate, Pet } from "../../lib/store";

type PreviewSection = "book" | "badges" | "wall";

const COLLECTION_COUNTS = [0, 18, COLLECTION_TOTAL] as const;

const previewClassmates: Classmate[] = [
  { id: "student-10", seat: 10, name: "小晴", coins: 15, rep: { name: "雙生蘿", rarity: "sr", level: 2 } },
  { id: "student-2", seat: 2, name: "阿樂", coins: 860, rep: { name: "珍皮巴拉", rarity: "sr", level: 3 } },
  { id: "student-7", seat: 7, name: "子安", coins: 0, rep: null },
  { id: "student-1", seat: 1, name: "米米", coins: 240, rep: { name: "棉花糖羊", rarity: "n", level: 1 } },
  { id: "student-12", seat: 12, name: "恩恩", coins: 110, rep: { name: "嘎嘎", rarity: "n", level: 1 } },
  { id: "student-5", seat: 5, name: "小宇", coins: 520, rep: { name: "戴珍珠耳環的兔兔", rarity: "sr", level: 2 } },
  { id: "student-3", seat: 3, name: "可可", coins: 70, rep: { name: "泡泡水獺", rarity: "n", level: 1 } },
  { id: "student-18", seat: 18, name: "柏睿", coins: 980, rep: { name: "阿努比斯", rarity: "r", level: 4 } },
];

function createPreviewPets(count: number): Pet[] {
  return COLLECTION_PETS.slice(0, count).map((pet, index) => ({
    id: `preview-pet-${index}`,
    name: pet.name,
    rarity: pet.rarity,
    level: 1 + (index % 4),
    isRepresentative: index === 0,
  }));
}

export default function CollectionPreview() {
  const [section, setSection] = useState<PreviewSection>("book");
  const [collectionCount, setCollectionCount] = useState<number>(18);
  const [representativeId, setRepresentativeId] = useState("preview-pet-0");
  const pets = useMemo(
    () => createPreviewPets(collectionCount).map((pet) => ({ ...pet, isRepresentative: pet.id === representativeId })),
    [collectionCount, representativeId],
  );

  const setCollectionPreview = (count: number) => {
    setCollectionCount(count);
    setRepresentativeId(count > 0 ? "preview-pet-0" : "");
  };

  return (
    <main
      className="min-h-screen bg-[#2a2522] px-3 py-5 text-ink sm:px-6 sm:py-8"
      style={{
        backgroundImage: `linear-gradient(rgba(28,25,24,.32), rgba(36,24,22,.58)), url(${assets.bg.home})`,
        backgroundPosition: "center",
        backgroundSize: "cover",
        backgroundAttachment: "fixed",
      }}
    >
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="rounded-3xl border border-[#efd484]/45 bg-[linear-gradient(135deg,rgba(42,31,29,.94),rgba(27,37,33,.94))] p-4 text-white shadow-[0_16px_36px_rgba(27,16,15,.38)] backdrop-blur sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-black tracking-[0.22em] text-[#f3ce78]">本機功能預覽</p>
              <h1 className="mt-1 text-2xl font-black text-white sm:text-3xl">萌伴收藏系統</h1>
              <p className="mt-1 text-sm font-bold text-white/60">預設模擬已收集 18／{COLLECTION_TOTAL}；本頁不會修改正式學生資料。</p>
            </div>
            <div className="flex flex-wrap gap-2" aria-label="模擬收藏數量">
              {COLLECTION_COUNTS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setCollectionPreview(count)}
                  aria-pressed={collectionCount === count}
                  className={`min-h-11 rounded-full border px-4 py-2 text-sm font-black shadow-sm transition ${
                    collectionCount === count
                      ? "border-[#ffe099] bg-[#a34f35] text-white shadow-[0_0_16px_rgba(242,193,92,.26)]"
                      : "border-white/15 bg-black/25 text-white/65 hover:border-[#efd484]/45 hover:bg-black/40 hover:text-white"
                  }`}
                >
                  {count}／{COLLECTION_TOTAL}
                </button>
              ))}
            </div>
          </div>

          <nav className="mt-4 grid grid-cols-3 gap-2" aria-label="預覽區域">
            {([
              ["book", "五冊圖鑑"],
              ["badges", "個人徽章"],
              ["wall", "班級展示牆"],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                aria-pressed={section === id}
                className={`min-h-11 rounded-2xl px-2 py-2 text-sm font-black transition sm:text-base ${
                  section === id
                    ? "border border-[#f4d486]/55 bg-[linear-gradient(135deg,#8e4936,#4b2d2b)] text-[#fff0bd] shadow-md"
                    : "border border-white/10 bg-white/[0.07] text-white/55 hover:border-white/25 hover:bg-white/[0.12] hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        </header>

        {section === "book" && (
          <CollectionBook pets={pets} onSetRepresentative={(petId) => setRepresentativeId(petId)} />
        )}
        {section === "badges" && <CollectionBadgeShelf ownedPets={pets} />}
        {section === "wall" && <ClassmateShowcase classmates={previewClassmates} />}
      </div>
    </main>
  );
}
