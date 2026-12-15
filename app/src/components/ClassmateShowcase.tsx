import { useState } from "react";
import { assets, type Rarity } from "../lib/assets";
import { getPetDisplayName, rarityMeta } from "../lib/catalog";
import {
  COLLECTION_EGG_LABEL_BY_RARITY,
  COLLECTION_EGG_TIER_BY_RARITY,
  getCollectionBookByPetName,
  getPetThumbnailPath,
  type CollectionBookId,
} from "../lib/collections";
import type { Classmate } from "../lib/store";

function RepresentativeArt({ name, framePath, bookId, rarity }: { name?: string; framePath?: string; bookId?: CollectionBookId; rarity?: Rarity }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const fullArt = name ? assets.pets.art[name] : undefined;
  const thumbnail = name ? getPetThumbnailPath(name, assets.pets.art) : undefined;
  const src = failedSrc === thumbnail ? fullArt : failedSrc === fullArt ? undefined : thumbnail ?? fullArt;
  const displayName = name ? getPetDisplayName(name) : "";
  const eggLabel = rarity ? COLLECTION_EGG_LABEL_BY_RARITY[rarity] : "";
  const eggTier = rarity ? COLLECTION_EGG_TIER_BY_RARITY[rarity] : undefined;
  const eggArt = rarity ? assets.eggs[rarity] : assets.eggs.n;
  const nameplateClass = `collection-frame-nameplate${eggTier ? ` collection-frame-nameplate--${eggTier}` : ""}`;
  const sceneClass = `collection-card-scene${eggTier ? ` collection-card-scene--${eggTier}` : ""}`;

  if (!src) {
    if (framePath) {
      return (
        <div className={`collection-frame-stage relative isolate w-full ${bookId ? `collection-frame--${bookId}` : ""}`}>
          <div className={`${sceneClass} absolute inset-x-[17%] top-[21%] z-[25] flex h-[43%] items-center justify-center overflow-hidden`}>
            <img
              src={eggArt}
              alt={`${displayName || "萌伴"}${eggLabel ? `，${eggLabel}等級` : ""}圖片載入失敗`}
              draggable={false}
              className="h-full w-full select-none object-contain opacity-75 drop-shadow-[0_8px_9px_rgba(0,0,0,.38)]"
            />
          </div>
          <img
            src={framePath}
            alt=""
            draggable={false}
            className="pointer-events-none absolute inset-0 z-20 h-full w-full select-none object-contain drop-shadow-[0_7px_8px_rgba(0,0,0,.45)]"
          />
          <div className={`${nameplateClass} truncate text-center text-[clamp(14px,2.4vw,18px)] font-black`}>
            {displayName || "萌伴載入中"}
          </div>
        </div>
      );
    }

    return (
      <div className="relative aspect-[3/5] w-full overflow-hidden rounded-xl bg-[radial-gradient(circle_at_50%_35%,#5b695e,#25342f_62%,#171e1c)] shadow-[inset_0_0_18px_rgba(0,0,0,.7)]">
        <img
          src={assets.eggs.n}
          alt="尚未設定代表萌伴"
          draggable={false}
          className="absolute inset-x-[19%] top-[24%] h-[42%] w-[62%] select-none object-contain opacity-80 drop-shadow-[0_8px_9px_rgba(0,0,0,.4)]"
        />
        <div className="absolute inset-x-[10%] bottom-[9%] rounded-full border border-[#d9ba78]/35 bg-[#171411]/80 px-2 py-1.5 text-center text-[10px] font-black text-[#dccdab]">
          尚未設定代表萌伴
        </div>
      </div>
    );
  }

  return (
    <div className={`collection-frame-stage relative isolate w-full ${bookId ? `collection-frame--${bookId}` : ""}`}>
      <div className={`${sceneClass} absolute inset-x-[12%] top-[13%] z-[25] flex h-[54%] items-center justify-center overflow-hidden p-1`}>
        <img
          src={src}
          alt={`${displayName}${eggLabel ? `，${eggLabel}等級` : ""}`}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(src)}
          className="h-full w-full object-contain drop-shadow-[0_9px_8px_rgba(34,19,13,.38)]"
        />
      </div>
      {framePath ? (
        <img
          src={framePath}
          alt=""
          draggable={false}
          className="pointer-events-none absolute inset-0 z-20 h-full w-full select-none object-contain drop-shadow-[0_7px_8px_rgba(0,0,0,.45)]"
        />
      ) : (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[4%] z-20 rounded-[18%] border-[3px] border-[#d3ad64]/65 shadow-[inset_0_0_20px_rgba(0,0,0,.5)]"
        />
      )}
      <div className={`${nameplateClass} truncate text-center text-[clamp(14px,2.4vw,18px)] font-black`} title={displayName}>
        {displayName}
      </div>
    </div>
  );
}

interface ClassmateShowcaseProps {
  classmates: readonly Classmate[];
}

/** 依座號排列的班級展示牆；不呈現幣量或競賽名次。 */
export default function ClassmateShowcase({ classmates }: ClassmateShowcaseProps) {
  const seatOrdered = [...classmates].sort((a, b) => a.seat - b.seat || a.name.localeCompare(b.name, "zh-Hant") || a.id.localeCompare(b.id));

  if (seatOrdered.length === 0) {
    return <p className="rounded-3xl border border-[#d2ac66]/55 bg-[linear-gradient(145deg,#263a34,#36241c)] py-12 text-center font-bold text-[#f4e5c2]/75 shadow-lg">班上還沒有同學</p>;
  }

  return (
    <section aria-label="依座號排列的班級萌伴展示牆" className="rounded-3xl border-2 border-[#c99e58]/60 bg-[radial-gradient(circle_at_50%_0%,rgba(115,148,121,.28),transparent_36%),linear-gradient(145deg,#2e211b,#172923_58%,#1d1716)] p-3 shadow-[0_16px_35px_rgba(45,26,16,.25),inset_0_0_0_1px_rgba(255,226,163,.12)] sm:p-5">
      <div className="mb-4 rounded-2xl border border-[#e4bd71]/45 bg-[linear-gradient(105deg,rgba(34,57,49,.93),rgba(73,43,27,.93))] px-4 py-3 text-center shadow-[0_5px_14px_rgba(0,0,0,.24),inset_0_1px_0_rgba(255,255,255,.08)]">
        <p className="text-sm font-black tracking-wide text-[#ffe4a1]">每個座位都有一位獨一無二的萌伴</p>
        <p className="mt-0.5 text-xs font-medium text-[#fff2d5]/65">按照座號欣賞，不比較楓葉幣多寡</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {seatOrdered.map(({ id, seat, name, rep }) => {
          const book = rep ? getCollectionBookByPetName(rep.name) : undefined;
          const accent = book?.palette.glow ?? (rep ? rarityMeta[rep.rarity].color : "#b9a88c");
          return (
            <article
              key={id}
              className="relative flex min-w-0 flex-col rounded-2xl border-2 bg-[linear-gradient(160deg,#38261d,#171b19)] p-2 shadow-[0_8px_18px_rgba(0,0,0,.28),inset_0_0_0_1px_rgba(255,240,198,.08)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_13px_27px_rgba(0,0,0,.4)]"
              style={{ borderColor: `${accent}b8` }}
            >
              <span className="absolute left-2 top-2 z-10 rounded-full border border-[#ffe5aa]/65 bg-[#251913]/92 px-2 py-1 text-[11px] font-black text-[#ffe7ac] shadow-[0_2px_6px_rgba(0,0,0,.4)]">
                {seat} 號
              </span>
              <RepresentativeArt name={rep?.name} framePath={book?.cardFramePath} bookId={book?.id} rarity={rep?.rarity} />
              <div className="mx-0.5 mt-1 min-w-0 rounded-xl border border-[#d6b36e]/25 bg-black/30 px-2 pb-1.5 pt-1.5 text-center">
                <h2 className="truncate text-sm font-black text-[#fff0c7]" title={name}>{name}</h2>
                <p className="mt-0.5 truncate text-[10px] font-bold text-[#e7d8b5]/55" title={book?.title ?? "尚未收錄系列"}>
                  {book?.title ?? (rep ? "萌伴展示" : "等待萌伴入住")}
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
