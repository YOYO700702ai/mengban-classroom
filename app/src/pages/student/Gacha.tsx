import { useState } from "react";
import PicSlot from "../../components/PicSlot";
import GachaReveal from "../../components/GachaReveal";
import { useStore, store, COIN_NAME } from "../../lib/store";
import { assets } from "../../lib/assets";
import type { Rarity } from "../../lib/assets";
import { getPetDisplayName } from "../../lib/catalog";

const COST = 100;
const TICKETS_PER_MULTI = 5; // 五連抽耗 5 張券

// 蛋別＝稀有度：銀=n、金=r、彩虹=sr（ssr 併入彩虹作保險）
const eggMeta: Record<Rarity, { egg: string; color: string }> = {
  n: { egg: "銀蛋", color: "#aab4c2" },
  r: { egg: "金蛋", color: "#f0b429" },
  sr: { egg: "彩虹蛋", color: "#a855f7" },
  ssr: { egg: "彩虹蛋", color: "#a855f7" },
};

type Pull = { name: string; rarity: Rarity };

function preloadPet(src?: string): Promise<void> {
  if (!src) return Promise.resolve();
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      if (typeof image.decode === "function") {
        void image.decode().catch(() => undefined).then(() => resolve());
      } else {
        resolve();
      }
    };
    image.onerror = () => resolve();
    image.src = src;
  });
}

export default function Gacha() {
  const me = useStore((s) => s.me!);
  const tickets = useStore((s) => s.inventory.find((i) => i.itemId === "ticket")?.qty ?? 0);
  const [result, setResult] = useState<Pull | null>(null);
  const [resultsMulti, setResultsMulti] = useState<Pull[] | null>(null);
  const [askTicket, setAskTicket] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [toast, setToast] = useState("");

  const say = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2200);
  };

  const singlePull = async () => {
    if (rolling) return;
    if (me.coins < COST) return say("楓葉幣不足，去完成任務再來吧！");
    setAskTicket(false);
    setResult(null);
    setResultsMulti(null);
    setRolling(true);
    const r = await store.pullGacha();
    if (r && r !== "all") await preloadPet(assets.pets.art[r.name]);
    setRolling(false);
    if (r === "all") say("太厲害了！你已經收服所有寵物囉 🎉");
    else if (r) setResult(r);
    else say("抽卡結果讀取失敗，請到萌伴圖鑑確認");
  };

  const fivePull = async () => {
    if (rolling) return;
    setAskTicket(false);
    setResult(null);
    setResultsMulti(null);
    setRolling(true);
    const rs = await store.pullGachaFive();
    if (rs && rs !== "all") await Promise.all(rs.map((r) => preloadPet(assets.pets.art[r.name])));
    setRolling(false);
    if (rs === "all") say("太厲害了！你已經收服所有寵物囉 🎉");
    else if (rs) setResultsMulti(rs);
    else say("五連抽失敗，轉蛋券可能不足");
  };

  // 按下機台上的「單抽」鈕：有 5 張以上轉蛋券先問要不要五連抽
  const press = () => {
    if (rolling) return;
    if (tickets >= TICKETS_PER_MULTI) setAskTicket(true);
    else singlePull();
  };

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col items-center">
      {/* 整面轉蛋機美術，套金屬框；標題/機率/價格都畫在圖裡 */}
      <div className="gold-frame aspect-[16/9] w-full">
        <div className="gold-frame-inner">
          <img src={assets.home.gachaStage} alt="轉蛋機" className="absolute inset-0 h-full w-full object-cover" />

          {/* 透明單抽鈕，對準手繪版紅色「單抽」鈕（實測中心約 x1280/y860） */}
          <button
            onClick={press}
            aria-label="單抽"
            className="absolute rounded-full transition hover:bg-white/10"
            style={{ left: "60%", top: "68.5%", width: "13.5%", height: "22.5%" }}
          />

          {/* 轉蛋券數量標籤 */}
          {tickets > 0 && (
            <span className="absolute left-[3%] top-[4%] rounded-full bg-white/85 px-3 py-1 text-sm font-black text-ink shadow">
              🎟️ 轉蛋券 ×{tickets}
            </span>
          )}

          {rolling && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/20">
              <span className="rounded-full bg-black/50 px-5 py-2 text-lg font-black text-white">轉動中…</span>
            </div>
          )}

          {toast && (
            <div className="absolute inset-x-0 bottom-[6%] flex justify-center">
              <span className="rounded-full bg-ink/80 px-5 py-2 text-sm font-bold text-white shadow-lg">{toast}</span>
            </div>
          )}
        </div>
      </div>

      {/* 詢問：要不要用轉蛋券五連抽 */}
      {askTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" onClick={() => setAskTicket(false)}>
          <div className="w-full max-w-sm rounded-3xl bg-paper p-6 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <p className="text-3xl">🎟️</p>
            <p className="mt-2 text-lg font-black text-board">你有 {tickets} 張轉蛋券</p>
            <p className="mt-1 text-sm text-ink/60">要使用 {TICKETS_PER_MULTI} 張轉蛋券進行五連抽嗎？</p>
            <div className="mt-5 flex flex-col gap-2">
              <button onClick={fivePull} className="rounded-xl bg-tale py-2.5 font-black text-white shadow hover:brightness-105">
                🎉 用轉蛋券五連抽
              </button>
              <button
                onClick={singlePull}
                disabled={me.coins < COST}
                className="rounded-xl bg-white py-2.5 font-black text-ink shadow ring-1 ring-ink/15 hover:bg-sun/20 disabled:opacity-40"
              >
                用 {COST} {COIN_NAME}單抽
              </button>
              <button onClick={() => setAskTicket(false)} className="py-1 text-sm font-bold text-ink/45 hover:text-ink/70">
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 單抽結果：全螢幕抽卡揭曉（蓄力→爆發→現身） */}
      {result && <GachaReveal name={result.name} rarity={result.rarity} src={assets.pets.art[result.name]} onClose={() => setResult(null)} />}

      {/* 五連抽結果 */}
      {resultsMulti && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" onClick={() => setResultsMulti(null)}>
          <div
            className="w-full max-w-2xl rounded-3xl p-6 text-center shadow-2xl"
            style={{ background: "linear-gradient(160deg, #fff9ec 0%, #ffedc8 55%, #ffe0b3 100%)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-lg font-black text-board">🎉 五連抽結果！</p>
            <div className="mt-4 grid grid-cols-5 gap-3">
              {resultsMulti.map((r, i) => (
                <div key={i} className="flex flex-col items-center gap-1">
                  <div className="w-full rounded-xl border-[4px] p-0.5" style={{ borderColor: eggMeta[r.rarity].color }}>
                    <PicSlot label="寵物圖" h={72} src={assets.pets.art[r.name]} />
                  </div>
                  <span className="text-[11px] font-black" style={{ color: eggMeta[r.rarity].color }}>{eggMeta[r.rarity].egg}</span>
                  <span className="text-xs font-bold text-ink">{getPetDisplayName(r.name)}</span>
                </div>
              ))}
            </div>
            <button onClick={() => setResultsMulti(null)} className="mt-5 w-full rounded-xl bg-tale py-2.5 font-black text-white shadow hover:brightness-105">
              全部收下
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
