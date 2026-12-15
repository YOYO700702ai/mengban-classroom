import { useState } from "react";
import PageShell from "../../components/PageShell";
import { useStore, type Pet } from "../../lib/store";
import { itemMeta, fruitMeta, getPetDisplayName, rarityCardTheme } from "../../lib/catalog";
import { COLLECTION_EGG_LABEL_BY_RARITY, getPetThumbnailPath } from "../../lib/collections";
import { assets } from "../../lib/assets";

/** 圖片＋emoji 後備的道具格 */
function ItemCard({ src, emoji, label, qty, tint }: { src?: string; emoji: string; label: string; qty: number; tint: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="relative flex aspect-square flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border-2 p-2" style={{ borderColor: tint, background: `${tint}14` }}>
      {src && !broken ? (
        <img src={src} alt={label} onError={() => setBroken(true)} className="h-[62%] w-[62%] object-contain drop-shadow-sm" />
      ) : (
        <span className="text-4xl leading-none">{emoji}</span>
      )}
      <span className="text-xs font-black text-ink">{label}</span>
      <span className="absolute right-1 top-1 rounded-full bg-tale px-1.5 text-[11px] font-black text-white shadow">×{qty}</span>
    </div>
  );
}

/** 萌伴格：抽到幾隻就顯示幾格，同一種也不合併。外框顏色跟著蛋別（銀／金／彩虹）。 */
function PetCard({ pet }: { pet: Pet }) {
  const fullArt: string | undefined = assets.pets.art[pet.name];
  const [src, setSrc] = useState<string | undefined>(getPetThumbnailPath(pet.name, assets.pets.art) ?? fullArt);
  const theme = rarityCardTheme[pet.rarity];
  const displayName = getPetDisplayName(pet.name);
  return (
    <div
      className="rounded-xl p-[3px] shadow-sm"
      style={{ background: theme.frame }}
      aria-label={`${displayName}，${COLLECTION_EGG_LABEL_BY_RARITY[pet.rarity]}等級${pet.isRepresentative ? "，目前的代表萌伴" : ""}`}
    >
      <div className="relative flex aspect-square flex-col items-center justify-center gap-1 overflow-hidden rounded-[9px] p-2" style={{ background: theme.bg }}>
        {src ? (
          <img
            src={src}
            alt=""
            draggable={false}
            onError={() => setSrc(src === fullArt ? undefined : fullArt)}
            className="h-[64%] w-[64%] object-contain drop-shadow-sm"
          />
        ) : (
          <span className="text-4xl leading-none">🐾</span>
        )}
        <span className="max-w-full truncate text-xs font-black text-ink">{displayName}</span>
        {pet.isRepresentative && (
          <span className="absolute left-1 top-1 rounded-full bg-tale px-1.5 text-[11px] font-black text-white shadow">★ 代表</span>
        )}
      </div>
    </div>
  );
}

export default function Items() {
  const pets = useStore((s) => s.pets);
  const inv = useStore((s) => s.inventory);
  const fruits = useStore((s) => s.fruits);
  const empty = pets.length === 0 && inv.length === 0 && fruits.length === 0;

  return (
    <PageShell title="包包">
      {empty ? (
        <p className="rounded-2xl border border-ink/10 bg-white p-8 text-center text-ink/50 shadow-sm">包包是空的，去抽萌伴、逛楓葉商城或水果攤吧！</p>
      ) : (
        <div className="flex flex-col gap-6">
          {/* 萌伴：一隻一格 */}
          {pets.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-black text-board">🐾 萌伴（{pets.length} 隻）</h2>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {pets.map((pet) => (
                  <PetCard key={pet.id} pet={pet} />
                ))}
              </div>
            </section>
          )}

          {/* 道具 */}
          {inv.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-black text-board">🎒 道具</h2>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {inv.map((it) => {
                  const m = itemMeta[it.itemId];
                  return <ItemCard key={it.itemId} emoji={m?.emoji ?? "📦"} label={m?.label ?? "道具"} qty={it.qty} tint="#f8c64a" />;
                })}
              </div>
            </section>
          )}

          {/* 水果庫存 */}
          {fruits.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-black text-board">🍎 水果庫存（水果攤交易）</h2>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {fruits.map((f) => {
                  const m = fruitMeta[f.fruit];
                  return <ItemCard key={f.fruit} src={assets.bank.fruits[f.fruit]} emoji={m?.emoji ?? "🍎"} label={m?.label ?? f.fruit} qty={f.qty} tint="#e07b53" />;
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </PageShell>
  );
}
