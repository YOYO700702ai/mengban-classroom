import { getCollectionProgress, type OwnedPetLike } from "../lib/collections";

interface CollectionBadgeShelfProps {
  ownedPets: readonly OwnedPetLike[];
}

/** 五冊圖鑑的成就架：進度直接由學生實際擁有的物種推算，不另外儲存可失真的徽章狀態。 */
export default function CollectionBadgeShelf({ ownedPets }: CollectionBadgeShelfProps) {
  const progress = getCollectionProgress(ownedPets);

  return (
    <section
      aria-labelledby="collection-badge-title"
      className="overflow-hidden rounded-3xl border-2 border-[#d0a45b]/70 bg-[linear-gradient(145deg,#251714,#50301d_52%,#1d1515)] p-1.5 shadow-[0_18px_38px_rgba(49,26,14,.28),inset_0_0_0_1px_rgba(255,229,170,.18)]"
    >
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-t-[20px] border-b border-[#e3ba6a]/40 bg-[linear-gradient(105deg,rgba(28,49,43,.96),rgba(67,42,29,.96))] px-5 py-4 shadow-[inset_0_-1px_0_rgba(255,238,189,.12)]">
        <div>
          <h2 id="collection-badge-title" className="text-lg font-black tracking-wide text-[#ffe6a7] drop-shadow-[0_2px_1px_rgba(0,0,0,.55)]">
            五冊收藏徽章
          </h2>
          <p className="mt-0.5 text-xs font-medium text-[#fff4d9]/75">集滿一冊，專屬徽章就會自動點亮</p>
        </div>
        <div className="rounded-full border border-[#f0cb78]/65 bg-[#251812]/75 px-3 py-1.5 text-sm font-black text-[#ffe7a5] shadow-[inset_0_1px_0_rgba(255,255,255,.12)]">
          已點亮 {progress.completedBooks}／{progress.books.length}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-b-[20px] bg-[radial-gradient(circle_at_50%_0%,rgba(241,183,95,.18),transparent_46%),linear-gradient(#382419,#211716)] p-3 sm:grid-cols-3 sm:p-4 lg:grid-cols-5">
        {progress.books.map(({ book, collected, total, isComplete }) => {
          const percent = Math.round((collected / total) * 100);
          const label = `${book.title}：已收集 ${collected}／${total}${isComplete ? "，徽章已點亮" : ""}`;

          return (
            <article
              key={book.id}
              aria-label={label}
              className={`group relative flex min-h-[184px] flex-col items-center overflow-hidden rounded-2xl border px-2.5 pb-3 pt-2 text-center transition duration-300 ${
                isComplete
                  ? "border-[#ffe08f]/80 shadow-[0_9px_24px_rgba(0,0,0,.32)]"
                  : "border-[#a58f70]/35 shadow-[0_7px_18px_rgba(0,0,0,.24)]"
              }`}
              style={{
                backgroundImage: `${
                  isComplete
                    ? "linear-gradient(180deg, rgba(28,20,21,.16), rgba(29,18,17,.76))"
                    : "linear-gradient(180deg, rgba(30,27,28,.67), rgba(25,20,19,.91))"
                }, url(${book.pageTexturePath})`,
                backgroundPosition: "center",
                backgroundSize: "cover",
                ...(isComplete
                  ? { boxShadow: `0 9px 26px ${book.palette.glow}55, inset 0 0 0 1px rgba(255,244,205,.22)` }
                  : {}),
              }}
            >
              {isComplete && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-4 top-2 h-16 rounded-full opacity-65 blur-xl"
                  style={{ backgroundColor: book.palette.glow }}
                />
              )}

              <div className="relative flex h-[98px] w-[98px] items-center justify-center">
                <img
                  src={book.badgePath}
                  alt=""
                  draggable={false}
                  className={`h-full w-full select-none object-contain transition duration-300 ${
                    isComplete
                      ? "scale-105 drop-shadow-[0_5px_8px_rgba(99,61,20,.28)]"
                      : "grayscale opacity-35 contrast-75"
                  }`}
                />
                {!isComplete && (
                  <span className="absolute bottom-0 rounded-full border border-[#dbc595]/50 bg-[#1f1a18]/88 px-2 py-0.5 text-[10px] font-black tracking-wider text-[#e6dcc5] shadow-sm">
                    待解鎖
                  </span>
                )}
                {isComplete && (
                  <span className="absolute -right-1 top-0 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-[#fff0b3] bg-[#5b351c] px-1 text-[10px] font-black text-[#ffe7a5] shadow">
                    完成
                  </span>
                )}
              </div>

              <h3 className={`mt-1 text-sm font-black drop-shadow-[0_1px_2px_rgba(0,0,0,.75)] ${isComplete ? "text-[#ffe8a8]" : "text-[#d6cebc]/70"}`}>{book.title}</h3>
              <p className={`mt-0.5 text-[11px] font-bold ${isComplete ? "text-[#fff6dd]/85" : "text-[#d7ccba]/55"}`}>
                {collected}／{total}
              </p>
              <div
                className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/35 ring-1 ring-white/10"
                role="progressbar"
                aria-label={`${book.title}收藏進度`}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={collected}
              >
                <div
                  className="h-full rounded-full shadow-[0_0_8px_currentColor] transition-[width] duration-500"
                  style={{ width: `${percent}%`, backgroundColor: isComplete ? book.palette.glow : "#9d8f78" }}
                />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
