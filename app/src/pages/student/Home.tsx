import { useNavigate } from "react-router-dom";
import { useStore } from "../../lib/store";
import { assets } from "../../lib/assets";

// 外框用 .gold-frame（金屬立體邊，見 index.css），內層 .gold-frame-inner 裁圓角
const panels = [
  { to: "/student/tasks", label: "懸賞任務", art: assets.home.tiles.bounty },
  {
    to: "/student/pets",
    label: "萌伴圖鑑",
    art: assets.pets.art["珍皮巴拉"],
    caption: true,
  },
  {
    to: "/student/ranking",
    label: "班級展示牆",
    art: assets.pets.art["棉花糖羊"],
    caption: true,
  },
];

export default function Home() {
  const nav = useNavigate();
  const me = useStore((s) => s.me);
  const petCount = useStore((s) => s.pets.length);
  // 直式由右往左：最舊在前（排最右），置頂者再提到最右（stable sort）
  const announcements = useStore((s) =>
    [...s.classAnnouncements]
      .reverse()
      .sort((a, b) => Number(b.pinned) - Number(a.pinned)),
  );

  return (
    <div className="mx-auto my-auto flex w-full max-w-[1040px] flex-col gap-6 py-2">
      {!petCount && (
        <section className="rounded-2xl border-2 border-tale/25 bg-paper/95 p-4">
          <h1 className="text-xl font-black text-board">一起迎接第一隻萌伴</h1>
          <p className="my-2">
            做任務 → 老師核准 → 領取楓葉幣 → 集滿 100 幣抽萌伴。現在已累積{" "}
            {Math.min(me?.coins ?? 0, 100)}／100 幣。
          </p>
          <progress
            aria-label="第一隻萌伴進度"
            max={100}
            value={Math.min(me?.coins ?? 0, 100)}
            className="w-full accent-teal"
          />
          <button
            className="mt-3 rounded-xl bg-teal px-4 text-white"
            onClick={() =>
              nav((me?.coins ?? 0) >= 100 ? "/student/gacha" : "/student/tasks")
            }
          >
            {(me?.coins ?? 0) >= 100 ? "迎接第一隻萌伴" : "去看看今天的任務"}
          </button>
        </section>
      )}
      {/* 上排：今日公告 + 轉蛋機（兩大版面） */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="gold-frame aspect-[1000/640]">
          <div className="gold-frame-inner">
            <img
              className="absolute inset-0 h-full w-full object-cover"
              src={assets.home.announce}
              alt="今日公告"
            />
            {/* 直式書寫、由右往左（writing-mode: vertical-rl），像真的黑板 */}
            <div
              className="absolute flex flex-col gap-4 overflow-auto text-paper"
              style={{
                left: "8%",
                top: "13%",
                width: "72%",
                height: "74%",
                writingMode: "vertical-rl",
              }}
            >
              {announcements.length === 0 ? (
                <p className="tracking-[0.35em] text-paper/75">
                  今天還沒有公告
                </p>
              ) : (
                announcements.map((a) => (
                  <div key={a.id} className="flex flex-col gap-2">
                    <p className="text-lg font-bold tracking-[0.25em]">
                      {a.pinned && (
                        <span className="mb-1 rounded bg-sun px-0.5 py-1.5 text-[10px] tracking-normal text-ink">
                          置頂
                        </span>
                      )}
                      {a.title}
                    </p>
                    {a.body && (
                      <p className="text-sm tracking-[0.2em] text-paper/85">
                        {a.body}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        <button
          onClick={() => nav("/student/gacha")}
          className="gold-frame aspect-[1000/640] transition hover:-translate-y-1 hover:brightness-105"
          aria-label="轉蛋機"
        >
          <div className="gold-frame-inner">
            <img
              className="absolute inset-0 h-full w-full object-cover"
              src={assets.home.gacha}
              alt=""
            />
          </div>
        </button>
      </div>

      {/* 下排：四個版面 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {panels.map((p) => {
          const locked = false;
          return (
            <button
              key={p.to}
              type="button"
              disabled={locked}
              onClick={locked ? undefined : () => nav(p.to)}
              className={`gold-frame aspect-square transition ${locked ? "cursor-not-allowed" : "hover:-translate-y-1 hover:brightness-105"}`}
              aria-label={locked ? `${p.label}，施工中` : p.label}
            >
              <div className="gold-frame-inner">
                <img
                  className={`h-full w-full ${p.caption ? "object-contain bg-paper/90 p-6 pb-14" : "object-cover"}`}
                  src={p.art}
                  alt=""
                />
                {p.caption && (
                  <span className="absolute inset-x-2 bottom-3 rounded-xl bg-paper/95 py-2 text-lg font-black text-board">
                    {p.label}
                  </span>
                )}
                {locked && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 z-20 flex items-center justify-center bg-[#29170d]/35 px-[10%]"
                  >
                    <div className="relative w-full py-[18%]">
                      <span className="absolute left-[8%] top-0 h-full w-[9%] rounded-sm border border-[#4a250f] bg-[#75401f] shadow-md" />
                      <span className="absolute right-[8%] top-0 h-full w-[9%] rounded-sm border border-[#4a250f] bg-[#75401f] shadow-md" />
                      <div className="relative flex flex-col gap-2">
                        <span className="mx-[2%] h-3 rounded-sm border border-[#5a2e15] bg-[#ad6731] shadow-md" />
                        <span
                          className="flex min-h-12 items-center justify-center rounded-md border-2 border-[#51270f] px-2 py-2 text-[clamp(1rem,2.3vw,1.6rem)] font-black tracking-[0.2em] text-[#fff2c7] shadow-[inset_0_2px_0_rgba(255,218,155,.38),0_4px_8px_rgba(35,17,8,.45)]"
                          style={{
                            background:
                              "linear-gradient(180deg, #c77b38 0%, #8f4c22 48%, #673315 100%)",
                          }}
                        >
                          施工中
                        </span>
                        <span className="mx-[2%] h-3 rounded-sm border border-[#5a2e15] bg-[#ad6731] shadow-md" />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
