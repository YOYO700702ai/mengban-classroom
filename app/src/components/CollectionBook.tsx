import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { assets } from "../lib/assets";
import { getPetDisplayName } from "../lib/catalog";
import {
  COLLECTION_EGG_LABEL_BY_RARITY,
  COLLECTION_EGG_TIER_BY_RARITY,
  COLLECTION_BOOKS,
  getCollectionProgress,
  getPetThumbnailPath,
  type CollectionBookDefinition,
} from "../lib/collections";
import { isPageFlipSoundEnabled, playPageFlipSound, setPageFlipSoundEnabled } from "../lib/pageFlipSound";
import type { Pet } from "../lib/store";

const PETS_PER_PAGE = 6;
const FLIP_HALF_MS = 270;
const FLIP_TOTAL_MS = 610;

type FlipDirection = "next" | "previous";
type FlipPhase = "idle" | "out" | "reset" | "in";

interface FlipState {
  direction: FlipDirection;
  phase: FlipPhase;
}

interface PageLocation {
  bookIndex: number;
  pageIndex: number;
}

export interface CollectionBookProps {
  pets: readonly Pet[];
  onSetRepresentative?: (petId: string) => boolean | void | Promise<boolean | void>;
}

function usePrefersReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return reducedMotion;
}

function pageCount(book: CollectionBookDefinition) {
  return Math.max(1, Math.ceil(book.pets.length / PETS_PER_PAGE));
}

function petArtFallback(event: React.SyntheticEvent<HTMLImageElement>, fallback: string | undefined) {
  if (!fallback || event.currentTarget.dataset.fallbackUsed === "true") return;
  event.currentTarget.dataset.fallbackUsed = "true";
  event.currentTarget.src = fallback;
}

function CollectionPetCard({
  book,
  petDefinition,
  ownedPet,
  slotNumber,
  onSetRepresentative,
  isSettingRepresentative,
}: {
  book: CollectionBookDefinition;
  petDefinition: CollectionBookDefinition["pets"][number];
  ownedPet?: Pet;
  slotNumber: number;
  onSetRepresentative?: (petId: string) => void | Promise<void>;
  isSettingRepresentative: boolean;
}) {
  const fullArt = assets.pets.art[petDefinition.name];
  const thumbnail = getPetThumbnailPath(petDefinition.name, assets.pets.art) ?? fullArt;
  const slotLabel = `NO.${String(slotNumber).padStart(2, "0")}`;

  if (!ownedPet) {
    return (
      <article
        className="collection-pet-card collection-pet-card--missing flex min-w-0 flex-col text-center"
        aria-label={`圖鑑位置 ${slotNumber}，尚未取得`}
      >
        <div className={`collection-frame-stage collection-frame--${book.id} relative isolate w-full`}>
          <img
            src={book.cardFramePath}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className="collection-illustrated-frame collection-illustrated-frame--missing absolute inset-0 z-20 h-full w-full select-none object-contain"
          />
          <span className="absolute left-[14%] top-[9.5%] z-30 rounded-full border border-white/20 bg-[#17131c]/75 px-2 py-0.5 text-[9px] font-black tracking-wide text-[#f2d995] shadow-sm sm:text-[10px]" aria-hidden="true">
            {slotLabel}
          </span>
          <div className="absolute inset-x-[15%] bottom-[24%] top-[18%] z-[25] flex items-center justify-center overflow-hidden" aria-hidden="true">
            {thumbnail ? (
              <img
                src={thumbnail}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
                onError={(event) => petArtFallback(event, fullArt)}
                className="h-[90%] w-[90%] select-none object-contain drop-shadow-[0_7px_5px_rgba(20,14,18,.3)]"
                style={{ filter: "brightness(0) invert(1) sepia(0.45)", opacity: 0.38 }}
              />
            ) : (
              <span className="h-20 w-20 rounded-[45%_55%_50%_50%] bg-black/25" />
            )}
          </div>
          <div className="collection-frame-nameplate collection-pet-card__nameplate--missing">
            <p className="collection-pet-card__name w-full truncate">尚未相遇</p>
          </div>
        </div>
        <p className="mt-1 flex min-h-11 items-center justify-center rounded-full border border-[#e6c277]/25 bg-[#17131c]/65 px-2 text-[10px] font-bold tracking-wide text-[#eadba9]/70 sm:text-[11px]">等待相遇</p>
      </article>
    );
  }

  const displayName = getPetDisplayName(ownedPet.name);
  const eggTier = COLLECTION_EGG_TIER_BY_RARITY[petDefinition.rarity];

  return (
    <article
      className={`collection-pet-card collection-pet-card--owned flex min-w-0 flex-col rounded-[22px] text-center ${ownedPet.isRepresentative ? "is-representative" : ""}`}
      aria-label={`${displayName}，${COLLECTION_EGG_LABEL_BY_RARITY[petDefinition.rarity]}等級${ownedPet.isRepresentative ? "，目前的代表寵物" : ""}`}
    >
      <div className={`collection-frame-stage collection-frame--${book.id} relative isolate w-full`}>
        <img
          src={book.cardFramePath}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className="collection-illustrated-frame absolute inset-0 z-20 h-full w-full select-none object-contain"
        />
        {ownedPet.isRepresentative && (
          <span className="absolute right-[13%] top-[9.5%] z-30 rounded-full border border-[#ffe7a0]/55 bg-[#b64937] px-2 py-0.5 text-[9px] font-black text-white shadow-md sm:text-[10px]">代表</span>
        )}
        <div className={`collection-card-scene collection-card-scene--${eggTier} absolute inset-x-[14%] bottom-[24%] top-[14%] z-[25] flex items-center justify-center overflow-hidden px-1 pt-2`}>
          {thumbnail ? (
            <img
              src={thumbnail}
              alt={displayName}
              loading="lazy"
              decoding="async"
              draggable={false}
              onError={(event) => petArtFallback(event, fullArt)}
              className="collection-pet-card__art h-[94%] w-[94%] select-none object-contain drop-shadow-[0_9px_7px_rgba(22,14,18,.36)]"
            />
          ) : (
            <span className="rounded-full bg-[#221825]/70 px-3 py-2 text-xs font-bold text-white/70">圖片準備中</span>
          )}
        </div>
        <div className={`collection-frame-nameplate collection-frame-nameplate--${eggTier}`}>
          <p className="collection-pet-card__name w-full truncate" title={displayName}>{displayName}</p>
        </div>
      </div>
      {!ownedPet.isRepresentative && onSetRepresentative ? (
        <button
          type="button"
          onClick={() => void onSetRepresentative(ownedPet.id)}
          disabled={isSettingRepresentative}
          className="mt-1 min-h-11 w-full rounded-full border border-[#f6d57f]/45 bg-[linear-gradient(135deg,#4b2f2a,#211a24)] px-2 py-1 text-[11px] font-black tracking-wide text-[#ffe8a9] shadow-[0_7px_14px_rgba(22,12,15,.28)] transition hover:-translate-y-0.5 hover:border-[#ffe19a] hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffe19a] disabled:cursor-wait disabled:opacity-55 sm:text-xs"
        >
          {isSettingRepresentative ? "設定中…" : "設為代表"}
        </button>
      ) : (
        <p className="mt-1 flex min-h-11 items-center justify-center rounded-full border border-[#f5d98c]/30 bg-[#1a1720]/72 px-2 text-[10px] font-bold tracking-wide text-[#f7e6b5] sm:text-[11px]">
          {ownedPet.isRepresentative ? "目前的萌伴代表" : "已收進圖鑑"}
        </p>
      )}
    </article>
  );
}

export default function CollectionBook({ pets, onSetRepresentative }: CollectionBookProps) {
  const progress = useMemo(() => getCollectionProgress(pets), [pets]);
  const ownedByName = useMemo(() => {
    const result = new Map<string, Pet>();
    for (const pet of pets) {
      const current = result.get(pet.name);
      if (!current || pet.isRepresentative) result.set(pet.name, pet);
    }
    return result;
  }, [pets]);

  const reducedMotion = usePrefersReducedMotion();
  const [location, setLocation] = useState<PageLocation>({ bookIndex: 0, pageIndex: 0 });
  const [flip, setFlip] = useState<FlipState>({ direction: "next", phase: "idle" });
  const [isTurnLocked, setIsTurnLocked] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => isPageFlipSoundEnabled());
  const [announcement, setAnnouncement] = useState("已開啟夜市美食圖鑑第一頁");
  const [settingPetId, setSettingPetId] = useState<string | null>(null);
  const lockRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const frameRef = useRef<number | null>(null);

  const activeProgress = progress.books[location.bookIndex];
  const activeBook = activeProgress.book;
  const activePageCount = pageCount(activeBook);
  const visiblePets = activeBook.pets.slice(location.pageIndex * PETS_PER_PAGE, (location.pageIndex + 1) * PETS_PER_PAGE);
  const visiblePetsLayout = visiblePets.length === 4
    ? "mx-auto grid w-full max-w-[600px] grid-cols-2 gap-x-4 gap-y-4 xl:max-w-[840px] xl:grid-cols-4"
    : "grid grid-cols-2 gap-x-2.5 gap-y-4 sm:grid-cols-3 sm:gap-x-4 xl:grid-cols-6";
  const percentage = Math.round((progress.collected / progress.total) * 100);
  const activePercentage = Math.round((activeProgress.collected / activeProgress.total) * 100);

  useEffect(() => () => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
  }, []);

  const announceLocation = useCallback((target: PageLocation) => {
    const book = progress.books[target.bookIndex];
    setAnnouncement(`已翻到${book.book.title}，第 ${target.pageIndex + 1} 頁，本冊已收集 ${book.collected} 隻，共 ${book.total} 隻`);
  }, [progress.books]);

  const applyLocation = useCallback((target: PageLocation) => {
    setLocation(target);
    announceLocation(target);
  }, [announceLocation]);

  const turnTo = useCallback((target: PageLocation, direction: FlipDirection) => {
    if (lockRef.current || (target.bookIndex === location.bookIndex && target.pageIndex === location.pageIndex)) return;

    playPageFlipSound();

    if (reducedMotion) {
      lockRef.current = true;
      setIsTurnLocked(true);
      applyLocation(target);
      const reducedMotionLockTimer = window.setTimeout(() => {
        lockRef.current = false;
        setIsTurnLocked(false);
      }, 80);
      timersRef.current.push(reducedMotionLockTimer);
      return;
    }

    lockRef.current = true;
    setIsTurnLocked(true);
    setFlip({ direction, phase: "out" });

    const swapTimer = window.setTimeout(() => {
      applyLocation(target);
      setFlip({ direction, phase: "reset" });
      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = window.requestAnimationFrame(() => setFlip({ direction, phase: "in" }));
      });
    }, FLIP_HALF_MS);

    const finishTimer = window.setTimeout(() => {
      setFlip({ direction, phase: "idle" });
      lockRef.current = false;
      setIsTurnLocked(false);
    }, FLIP_TOTAL_MS);

    timersRef.current.push(swapTimer, finishTimer);
  }, [applyLocation, location.bookIndex, location.pageIndex, reducedMotion]);

  const previousLocation = useMemo<PageLocation | null>(() => {
    if (location.pageIndex > 0) return { bookIndex: location.bookIndex, pageIndex: location.pageIndex - 1 };
    if (location.bookIndex === 0) return null;
    const previousBookIndex = location.bookIndex - 1;
    return { bookIndex: previousBookIndex, pageIndex: pageCount(COLLECTION_BOOKS[previousBookIndex]) - 1 };
  }, [location.bookIndex, location.pageIndex]);

  const nextLocation = useMemo<PageLocation | null>(() => {
    if (location.pageIndex + 1 < activePageCount) return { bookIndex: location.bookIndex, pageIndex: location.pageIndex + 1 };
    if (location.bookIndex + 1 >= COLLECTION_BOOKS.length) return null;
    return { bookIndex: location.bookIndex + 1, pageIndex: 0 };
  }, [activePageCount, location.bookIndex, location.pageIndex]);

  const goPrevious = useCallback(() => {
    if (previousLocation) turnTo(previousLocation, "previous");
  }, [previousLocation, turnTo]);

  const goNext = useCallback(() => {
    if (nextLocation) turnTo(nextLocation, "next");
  }, [nextLocation, turnTo]);

  const handleKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goPrevious();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goNext();
    }
  };

  const toggleSound = () => {
    const nextValue = !soundEnabled;
    setPageFlipSoundEnabled(nextValue);
    setSoundEnabled(nextValue);
    setAnnouncement(`翻頁音效已${nextValue ? "開啟" : "關閉"}`);
  };

  const handleSetRepresentative = onSetRepresentative
    ? async (petId: string) => {
        if (settingPetId) return;
        setSettingPetId(petId);
        try {
          const updated = await onSetRepresentative(petId);
          setAnnouncement(updated === false ? "代表寵物設定失敗，請稍後再試" : "代表寵物已更新");
        } catch {
          setAnnouncement("代表寵物設定失敗，請稍後再試");
        } finally {
          setSettingPetId(null);
        }
      }
    : undefined;

  const pageTransform = flip.phase === "out"
    ? `rotateY(${flip.direction === "next" ? -78 : 78}deg)`
    : flip.phase === "reset"
      ? `rotateY(${flip.direction === "next" ? 78 : -78}deg)`
      : flip.phase === "in"
        ? "rotateY(0deg)"
        : "none";

  const pageStyle: CSSProperties = {
    backgroundColor: activeBook.palette.deep,
    backgroundImage: `linear-gradient(145deg, rgb(24 18 26 / 0.56), ${activeBook.palette.deep}c9), url(${activeBook.pageTexturePath})`,
    backgroundPosition: "center",
    backgroundSize: "cover",
    color: "#fff7df",
    transform: pageTransform,
    transformOrigin: flip.direction === "next" ? "left center" : "right center",
    transition: reducedMotion || flip.phase === "reset" || flip.phase === "idle"
      ? "none"
      : `transform ${FLIP_HALF_MS}ms cubic-bezier(.45,.05,.55,.95), opacity ${FLIP_HALF_MS}ms ease`,
    opacity: flip.phase === "out" || flip.phase === "reset" ? 0.42 : 1,
  };

  return (
    <div
      className="collection-book space-y-4"
      onKeyDown={handleKeyboard}
      tabIndex={0}
      aria-label="五大萌伴圖鑑，可使用鍵盤左右方向鍵翻頁"
      style={{ "--collection-accent": activeBook.palette.accent, "--collection-deep": activeBook.palette.deep } as CSSProperties}
    >
      <p className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>

      <section
        className="relative isolate overflow-hidden rounded-[26px] border border-[#e8c46d]/45 bg-[#39251f] p-4 text-white shadow-[0_16px_36px_rgba(40,22,18,.3)] sm:p-5"
        style={{
          backgroundImage: `linear-gradient(115deg, rgb(28 18 20 / 0.94) 0%, ${activeBook.palette.deep}df 52%, rgb(26 18 25 / 0.72) 100%), url(${activeBook.pageTexturePath})`,
          backgroundPosition: "center",
          backgroundSize: "cover",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <img
              src={activeBook.badgePath}
              alt=""
              draggable={false}
              className={`h-16 w-16 shrink-0 select-none object-contain drop-shadow-[0_8px_8px_rgba(0,0,0,.38)] sm:h-20 sm:w-20 ${activeProgress.isComplete ? "collection-book__badge--complete" : "grayscale-[0.22]"}`}
            />
            <div className="min-w-0">
              <p className="text-[11px] font-black tracking-[0.24em] text-[#f6d980] sm:text-xs">五冊收藏之旅</p>
              <p className="mt-1 text-2xl font-black tracking-wide text-white drop-shadow sm:text-3xl">已收集 {progress.collected}／{progress.total}</p>
              <p className="mt-1 text-xs font-bold text-white/70 sm:text-sm">已點亮 {progress.completedBooks}／{progress.books.length} 枚系列徽章</p>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={soundEnabled}
            className="min-h-11 rounded-full border border-[#f4d783]/45 bg-black/35 px-4 py-2 text-sm font-black text-[#ffe8a8] shadow-sm backdrop-blur-sm transition hover:border-[#ffe49a] hover:bg-black/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffe49a]"
          >
            翻頁音效：{soundEnabled ? "開" : "關"}
          </button>
        </div>
        <div
          className="mt-4 h-3 overflow-hidden rounded-full border border-white/15 bg-black/35 shadow-inner"
          role="progressbar"
          aria-label="總收藏進度"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.collected}
        >
          <div
            className="h-full rounded-full bg-[linear-gradient(90deg,#ef8739,#f8d46a,#6bd5a2)] shadow-[0_0_12px_rgba(248,206,93,.55)] transition-[width] duration-500"
            style={{ width: `${percentage}%` }}
          />
        </div>
      </section>

      <div className="collection-book__tabs -mx-1 flex gap-2 overflow-x-auto px-1 pb-2" role="tablist" aria-label="選擇圖鑑系列">
        {progress.books.map((bookProgress, bookIndex) => {
          const selected = bookIndex === location.bookIndex;
          return (
            <button
              key={bookProgress.book.id}
              id={`collection-tab-${bookProgress.book.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="collection-active-page"
              disabled={isTurnLocked}
              onClick={() => turnTo({ bookIndex, pageIndex: 0 }, bookIndex < location.bookIndex ? "previous" : "next")}
              className={`collection-book__tab relative min-h-[68px] min-w-[156px] flex-1 overflow-hidden rounded-2xl border px-3 py-2 text-left text-white shadow-[0_8px_18px_rgba(35,20,18,.22)] transition hover:-translate-y-0.5 hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffe49a] disabled:cursor-wait ${selected ? "is-active -translate-y-1 border-[#ffe197] ring-2 ring-[#ffe197]/45" : "border-white/15 opacity-80"} ${bookProgress.isComplete ? "is-complete" : ""}`}
              style={{
                backgroundImage: `linear-gradient(135deg, ${bookProgress.book.palette.deep}f2, rgb(25 17 24 / 0.72)), url(${bookProgress.book.pageTexturePath})`,
                backgroundPosition: "center",
                backgroundSize: "cover",
              }}
            >
              <span className="flex items-center gap-2">
                <img
                  src={bookProgress.book.badgePath}
                  alt=""
                  draggable={false}
                  className={`h-11 w-11 shrink-0 object-contain drop-shadow-[0_5px_5px_rgba(0,0,0,.35)] ${bookProgress.isComplete ? "collection-book__badge--complete" : "grayscale-[0.3] opacity-75"}`}
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-black">{bookProgress.book.title}</span>
                  <span className="block text-xs font-bold text-white/72">
                    {bookProgress.collected}／{bookProgress.total}{bookProgress.isComplete ? " · 已點亮" : ""}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <section
        className="collection-book__cover rounded-[30px] border border-[#e8c66f]/55 bg-[linear-gradient(135deg,#6e4429,#2b1c20_58%,#745032)] p-2 shadow-[0_22px_46px_rgba(48,27,22,.36),inset_0_1px_0_rgba(255,236,178,.36)] sm:p-3"
        aria-label={`${activeBook.title}圖鑑`}
      >
        <div className="relative overflow-hidden rounded-[25px] bg-[linear-gradient(135deg,#e6c777,#9b6a34)] p-[3px] shadow-inner" style={{ perspective: "1500px" }}>
          <section
            id="collection-active-page"
            role="tabpanel"
            aria-labelledby={`collection-tab-${activeBook.id}`}
            className={`collection-book-page collection-book__page collection-book__page--${flip.phase} collection-book__page--${flip.direction} relative min-h-[540px] overflow-hidden rounded-[22px] border border-white/15 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,.15)] sm:p-5 ${flip.phase !== "idle" ? `is-flipping is-turning-${flip.direction === "next" ? "next" : "prev"}` : ""}`}
            style={pageStyle}
          >
            <header className="mb-5 rounded-[22px] border border-[#f7de98]/30 bg-[#17131c]/72 p-3 shadow-[0_10px_24px_rgba(18,10,14,.28)] backdrop-blur-[2px] sm:p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <img
                    src={activeBook.badgePath}
                    alt=""
                    draggable={false}
                    className={`h-14 w-14 shrink-0 select-none object-contain drop-shadow-[0_6px_7px_rgba(0,0,0,.4)] sm:h-16 sm:w-16 ${activeProgress.isComplete ? "collection-book__badge--complete" : "grayscale-[0.2]"}`}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xl font-black tracking-wide text-white sm:text-2xl">{activeBook.title}</p>
                    <p className="mt-0.5 truncate text-xs font-bold text-[#f7e6bc]/70 sm:text-sm">{activeBook.subtitle}</p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-black text-[#ffe09a] sm:text-base">本冊 {activeProgress.collected}／{activeProgress.total}</p>
                  <p className="text-[11px] font-bold text-white/55">第 {location.pageIndex + 1}／{activePageCount} 頁</p>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <div
                  className="h-2.5 flex-1 overflow-hidden rounded-full border border-white/10 bg-black/45 shadow-inner"
                  role="progressbar"
                  aria-label={`${activeBook.title}進度`}
                  aria-valuemin={0}
                  aria-valuemax={activeProgress.total}
                  aria-valuenow={activeProgress.collected}
                >
                  <div
                    className="h-full rounded-full shadow-[0_0_10px_rgba(255,218,119,.55)] transition-[width] duration-500"
                    style={{ width: `${activePercentage}%`, background: `linear-gradient(90deg, ${activeBook.palette.accent}, ${activeBook.palette.glow})` }}
                  />
                </div>
                <p className="text-[11px] font-black text-[#ffe5a5] sm:text-xs">
                  {activeProgress.isComplete ? "徽章已點亮" : `還差 ${activeProgress.total - activeProgress.collected} 隻`}
                </p>
              </div>
            </header>

            <div className={visiblePetsLayout}>
              {visiblePets.map((petDefinition, index) => {
                const ownedPet = ownedByName.get(petDefinition.name);
                return (
                  <CollectionPetCard
                    key={petDefinition.name}
                    book={activeBook}
                    petDefinition={petDefinition}
                    ownedPet={ownedPet}
                    slotNumber={location.pageIndex * PETS_PER_PAGE + index + 1}
                    onSetRepresentative={handleSetRepresentative}
                    isSettingRepresentative={settingPetId === ownedPet?.id}
                  />
                );
              })}
            </div>

            <footer className="mt-5 flex items-center justify-between gap-2 rounded-[20px] border border-[#f5d68a]/25 bg-[#17131c]/68 p-2.5 shadow-[0_8px_18px_rgba(17,9,13,.22)] backdrop-blur-[2px] sm:p-3">
              <button
                type="button"
                onClick={goPrevious}
                disabled={!previousLocation || isTurnLocked}
                className="min-h-11 min-w-[104px] rounded-full border border-[#f4d37e]/40 bg-[#4b302a]/80 px-4 py-2 text-sm font-black text-[#ffe7a5] shadow-sm transition hover:border-[#ffe39c] hover:bg-[#5d3a31] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffe49a] disabled:cursor-not-allowed disabled:opacity-35"
              >
                上一頁
              </button>
              <span className="hidden text-center text-[11px] font-bold text-white/45 sm:inline">可使用鍵盤左右方向鍵</span>
              <button
                type="button"
                onClick={goNext}
                disabled={!nextLocation || isTurnLocked}
                className="min-h-11 min-w-[104px] rounded-full border border-[#f4d37e]/40 bg-[#4b302a]/80 px-4 py-2 text-sm font-black text-[#ffe7a5] shadow-sm transition hover:border-[#ffe39c] hover:bg-[#5d3a31] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffe49a] disabled:cursor-not-allowed disabled:opacity-35"
              >
                下一頁
              </button>
            </footer>
          </section>
        </div>
      </section>
    </div>
  );
}
