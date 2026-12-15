import { NavLink, Outlet, Navigate, useNavigate } from "react-router-dom";
import { useStore, store, COIN_NAME } from "../../lib/store";
import CoinBadge from "../../components/CoinBadge";
import PicSlot from "../../components/PicSlot";
import { assets } from "../../lib/assets";

// 側欄底圖 793×1983（原始比例 0.4，勿再壓縮尺寸）。
// 內容用「佔整張圖的百分比」對位（實測框內緣：①x186-616/y178-280 ②x176-620/y390-860 ③x186-604/y975-1075）。
const navItems = [
  { to: "/student/tasks", label: "任務與回顧", emoji: "📋" },
  { to: "/student/profile", label: "個人頁面", emoji: "🙂" },
  { to: "/student/pets", label: "萌伴圖鑑", emoji: "📖" },
  { to: "/student/items", label: "包包", emoji: "🎒" },
  { to: "/student/ranking", label: "班級展示牆", emoji: "🖼️" },
  { to: "/student/bank", label: "楓葉銀行", emoji: "🏦" },
  { to: "/student/home", label: "回首頁", emoji: "🏠", end: true },
];

export default function StudentLayout() {
  const nav = useNavigate();
  const ready = useStore((s) => s.ready);
  const me = useStore((s) => s.me);
  const rep = useStore((s) => s.pets.find((p) => p.isRepresentative));
  const studentError = useStore((s) => s.studentError);

  if (!ready)
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6efe0] text-ink/50">
        載入中…
      </div>
    );
  if (!me) return <Navigate to="/student/login" replace />;

  return (
    <div
      className="workflow-ui art-bg flex min-h-screen min-w-0 flex-col bg-[#f6efe0] lg:h-screen lg:flex-row lg:overflow-hidden"
      style={{ backgroundImage: `url(${assets.bg.home})` }}
    >
      <header className="border-b-2 border-tale/20 bg-paper/95 p-3 lg:hidden">
        <div className="flex items-center gap-3">
          {rep && (
            <img
              src={assets.pets.art[rep.name]}
              alt={rep.name}
              className="h-14 w-14 object-contain"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-black text-board">
              {me.seat} 號 · {me.name}
            </p>
            <p className="text-sm">
              {me.coins} {COIN_NAME}
            </p>
          </div>
          <button
            onClick={() => {
              void store.logoutStudent();
              nav("/student/login");
            }}
            className="rounded-lg border px-3"
          >
            登出
          </button>
        </div>
        <nav aria-label="學生主要功能" className="mt-3 grid grid-cols-4 gap-2">
          {[
            ["home", "首頁"],
            ["tasks", "做任務"],
            ["pets", "圖鑑"],
            ["ranking", "展示牆"],
          ].map(([path, label]) => (
            <NavLink
              key={path}
              to={`/student/${path}`}
              className={({ isActive }) =>
                `flex min-h-11 items-center justify-center rounded-xl px-2 text-sm font-bold ${isActive ? "bg-tale text-white" : "bg-white text-board"}`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <details className="mt-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold">
            更多功能
          </summary>
          <nav className="flex flex-wrap gap-3">
            {navItems
              .filter((x) =>
                [
                  "/student/profile",
                  "/student/items",
                  "/student/bank",
                ].includes(x.to),
              )
              .map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className="flex min-h-11 items-center rounded-lg bg-white px-3"
                >
                  {item.label}
                </NavLink>
              ))}
          </nav>
        </details>
      </header>
      {/* 寬度不寫死：由「視窗高 × 圖的比例」自動決定，整張圖永遠完整、不溢出不裁切 */}
      <aside className="hidden h-full shrink-0 items-center px-4 py-3 lg:flex">
        <div className="relative h-full aspect-[793/1983] shrink-0 overflow-hidden rounded-[24px] shadow-[0_10px_26px_rgba(110,70,20,.28)]">
          {/* 整張圖完整顯示：不 cover、不裁切，內容定位也跟著這個比例容器走 */}
          <img
            src={assets.home.sidebar}
            alt=""
            draggable={false}
            className="absolute inset-0 h-full w-full select-none object-contain"
          />

          {/* ① 名牌框：座號 . 姓名 */}
          <div
            className="absolute flex items-center justify-center px-2 text-center"
            style={{ left: "23%", top: "9%", width: "54.5%", height: "5.1%" }}
          >
            <span className="truncate text-[clamp(1rem,3.3vh,1.6rem)] font-black leading-none text-board">
              {me.seat ? `${me.seat} . ` : ""}
              {me.name}
            </span>
          </div>

          {/* ② 寵物方框：代表寵物 */}
          <div
            className="absolute overflow-hidden rounded-xl"
            style={{
              left: "22.2%",
              top: "19.7%",
              width: "56%",
              height: "23.7%",
            }}
          >
            <PicSlot
              fill
              label="代表寵物圖"
              src={rep ? assets.pets.art[rep.name] : undefined}
            />
          </div>
          {/* ③ 楓葉幣框 */}
          <div
            className="absolute flex items-center justify-center gap-1.5"
            style={{
              left: "23.5%",
              top: "49.2%",
              width: "52.7%",
              height: "5%",
            }}
          >
            <CoinBadge amount={me.coins} size="md" />
            <span className="text-[clamp(0.7rem,1.7vh,0.9rem)] font-bold text-ink/60">
              {COIN_NAME}
            </span>
          </div>

          {/* ④ 材質區：導覽按鈕平均分配、登出釘底（內縮到木框內側，不遮兩側藤蔓） */}
          <div
            className="absolute flex flex-col"
            style={{ left: "13%", right: "13%", top: "57.5%", bottom: "3.5%" }}
          >
            <nav className="flex flex-1 flex-col gap-2">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex min-h-0 flex-1 items-center gap-2 rounded-xl px-3 text-[clamp(0.85rem,2.2vh,1.2rem)] font-bold shadow-sm transition ${
                      isActive
                        ? "bg-tale text-white"
                        : "bg-white/86 text-ink hover:bg-white"
                    }`
                  }
                >
                  <span className="leading-none">{item.emoji}</span>
                  <span className="truncate">{item.label}</span>
                </NavLink>
              ))}
            </nav>
            <button
              onClick={() => {
                store.logoutStudent();
                nav("/");
              }}
              className="mt-2 rounded-xl border border-ink/15 bg-white/72 px-3 py-2 text-[clamp(0.8rem,2vh,1rem)] font-bold text-ink/55 shadow-sm hover:bg-white"
            >
              登出
            </button>
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col p-3 sm:p-6 lg:overflow-auto lg:py-8 lg:pl-10 lg:pr-10">
        {studentError && (
          <p role="alert" className="mb-3 rounded-xl bg-paper p-3 text-danger">
            {studentError}{" "}
            <button
              className="underline"
              onClick={() => store.refreshStudent()}
            >
              重新載入
            </button>
          </p>
        )}
        <Outlet key={me.id} />
      </main>
    </div>
  );
}
