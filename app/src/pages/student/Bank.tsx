import { useEffect, useRef, useState } from "react";
import PageShell from "../../components/PageShell";
import { useStore, store, COIN_NAME } from "../../lib/store";
import type { BankState } from "../../lib/store";
import { assets } from "../../lib/assets";
import {
  BANK_DEPOSIT_COST,
  BANK_DEPOSIT_DAYS,
  BANK_DEPOSIT_PAYOUT,
  BANK_FRUIT_LIMIT,
  BANK_FRUIT_MAX_PROFIT,
  BANK_WEEKLY_PROFIT_LIMIT,
} from "../../lib/economy";

const FRUIT_EMOJI: Record<string, string> = {
  apple: "🍎", banana: "🍌", orange: "🍊", grape: "🍇", strawberry: "🍓",
  watermelon: "🍉", peach: "🍑", pineapple: "🍍", cherry: "🍒",
};

const PREVIEW_BANK_STATE: BankState = {
  rules_version: 2,
  market_open: true,
  sat_date: "2026-08-29",
  server_now: "2026-08-29T04:00:00.000Z",
  weekly_profit: 0,
  weekly_profit_limit: BANK_WEEKLY_PROFIT_LIMIT,
  deposit: null,
  prices: [
    { fruit: "banana", label: "香蕉", fmin: 8, fmax: 12, price: 10 },
    { fruit: "orange", label: "橘子", fmin: 8, fmax: 12, price: 10 },
    { fruit: "apple", label: "蘋果", fmin: 8, fmax: 12, price: 10 },
    { fruit: "grape", label: "葡萄", fmin: 17, fmax: 23, price: 20 },
    { fruit: "strawberry", label: "草莓", fmin: 17, fmax: 23, price: 20 },
    { fruit: "pineapple", label: "鳳梨", fmin: 17, fmax: 23, price: 20 },
    { fruit: "watermelon", label: "西瓜", fmin: 25, fmax: 35, price: 30 },
    { fruit: "peach", label: "水蜜桃", fmin: 25, fmax: 35, price: 30 },
    { fruit: "cherry", label: "櫻桃", fmin: 25, fmax: 35, price: 30 },
  ],
  holdings: [],
};

/** 水果/老闆圖：有美術用美術，還沒畫好先用 emoji */
function FruitImg({ fruit, size = 72 }: { fruit: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const src = fruit === "boss" ? assets.bank.boss : assets.bank.fruits[fruit];
  if (broken || !src) return <span aria-hidden="true" style={{ fontSize: size * 0.72, lineHeight: 1 }}>{fruit === "boss" ? "🐻" : FRUIT_EMOJI[fruit] ?? "🍎"}</span>;
  return <img src={src} alt="" aria-hidden="true" onError={() => setBroken(true)} style={{ width: size, height: size }} className="object-contain drop-shadow-sm" />;
}

/** 倒數顯示 */
function fmtRemain(ms: number): string {
  if (ms <= 0) return "已到期";
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  if (d > 0) return `${d} 天 ${h} 小時 ${m} 分`;
  if (h > 0) return `${h} 小時 ${m} 分 ${s} 秒`;
  return `${m} 分 ${s} 秒`;
}

/** 下個開市的週六（本機顯示用；週六 20:00 前顯示今天） */
function nextSaturdayLabel(): string {
  const d = new Date();
  let add = (6 - d.getDay() + 7) % 7;
  if (add === 0 && d.getHours() >= 20) add = 7;
  const n = new Date(d.getTime() + add * 86400000);
  return `${n.getMonth() + 1}/${n.getDate()}（週六）`;
}

function shortDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date;
  return `${month}/${day}`;
}

function fruitRisk(price: number): string {
  if (price <= 10) return "安穩";
  if (price <= 20) return "成長";
  return "冒險";
}

export default function Bank({ preview = false }: { preview?: boolean }) {
  const liveMe = useStore((s) => s.me);
  const me = preview ? { coins: 240 } : liveMe!;
  const [bs, setBs] = useState<BankState | null>(preview ? PREVIEW_BANK_STATE : null);
  const [loading, setLoading] = useState(!preview);
  const [busy, setBusy] = useState<string | null>(null); // 防連點：'deposit' | 'claim' | fruit key
  const [askDeposit, setAskDeposit] = useState(false); // 定存購買確認彈窗
  const [showPriceRanges, setShowPriceRanges] = useState(false);
  const [showInventory, setShowInventory] = useState(false);
  const [toast, setToast] = useState("");
  const [tick, setTick] = useState(0); // 倒數計時
  const serverOffset = useRef(0); // 伺服器時間 - 本機時間

  const say = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(""), 2600);
  };

  const load = async () => {
    const s = await store.bankState();
    if (s) {
      serverOffset.current = new Date(s.server_now).getTime() - Date.now();
      setBs(s);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!preview) void load();
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [preview]);

  const act = async (key: string, fn: () => Promise<string | null>, okMsg: string) => {
    if (busy) return;
    if (preview) {
      say("預覽模式不會改動學生資料");
      return;
    }
    setBusy(key);
    const e = await fn();
    setBusy(null);
    if (e) return say(`⚠️ ${e}`);
    say(okMsg);
    await load();
  };

  const serverNow = Date.now() + serverOffset.current;
  void tick; // 每秒重繪讓倒數走動

  if (loading) return <PageShell title="楓葉銀行"><p className="py-16 text-center text-ink/50">載入中…</p></PageShell>;
  if (!bs) return <PageShell title="楓葉銀行"><p className="py-16 text-center text-ink/50">讀取失敗，請重新整理</p></PageShell>;

  const dep = bs.deposit;
  const rulesReady = bs.rules_version === 2;
  const marketOpen = rulesReady && bs.market_open;
  const depRemain = dep ? new Date(dep.matures_at).getTime() - serverNow : 0;
  const depReady = dep ? depRemain <= 0 : false;
  const depDays = dep ? Math.max(1, Math.round((new Date(dep.matures_at).getTime() - new Date(dep.created_at).getTime()) / 86400000)) : BANK_DEPOSIT_DAYS;
  const depCost = dep?.cost ?? BANK_DEPOSIT_COST;
  const depPayout = dep?.payout ?? BANK_DEPOSIT_PAYOUT;
  const legacyDeposit = Boolean(dep && (dep.cost !== BANK_DEPOSIT_COST || dep.payout !== BANK_DEPOSIT_PAYOUT || depDays !== BANK_DEPOSIT_DAYS));
  const holdingOf = (fruit: string) => bs.holdings.find((h) => h.fruit === fruit);
  const totalFruitQty = bs.holdings.reduce((sum, h) => sum + h.qty, 0);
  const previousCycleActive = bs.holdings.some((h) => h.qty > 0 && h.bought_market_saturday !== bs.sat_date);

  return (
    <PageShell title="楓葉銀行" wide>
      {!rulesReady && (
        <div role="status" className="rounded-xl border-2 border-sun bg-sun/15 px-4 py-3 text-sm font-black text-board">
          銀行新規則正在更新，暫停購買定存與水果交易；既有定存仍可照原條件領回。
        </div>
      )}
      <div className="grid items-start gap-5 min-[1200px]:grid-cols-[minmax(300px,0.76fr)_minmax(520px,1.42fr)] min-[1200px]:items-end">
        {/* ===== 定存契約 ===== */}
        <section aria-labelledby="deposit-title" className="relative isolate aspect-[1122/1402] overflow-hidden rounded-lg shadow-[0_16px_35px_rgba(78,42,18,.3)]">
          <img src={assets.bank.depositContract} alt="楓葉銀行定存契約板" draggable={false} className="absolute inset-0 h-full w-full select-none object-cover" />
          <div className="absolute inset-x-[15%] bottom-[18%] top-[18%] z-10 flex flex-col text-center text-[#4c2c1b]">
            <div>
              <p className="text-[clamp(.62rem,1vw,.78rem)] font-black text-[#8b3f2f]">楓葉銀行</p>
              <h2 id="deposit-title" className="text-[clamp(1.2rem,2vw,1.75rem)] font-black">定存契約</h2>
            </div>

            <div className="mt-[4%] grid grid-cols-[1fr_auto_1fr] items-center border-y border-[#8c663e]/35 py-[3%]">
              <div>
                <p className="text-[clamp(.58rem,1vw,.72rem)] font-bold text-[#79583d]">存入</p>
                <p className="text-[clamp(1.25rem,2vw,1.7rem)] font-black text-[#a94d3e]">{depCost}</p>
              </div>
              <span className="px-2 text-[clamp(.75rem,1.2vw,1rem)] font-black text-[#8c663e]">{depDays} 天後</span>
              <div>
                <p className="text-[clamp(.58rem,1vw,.72rem)] font-bold text-[#79583d]">領回</p>
                <p className="text-[clamp(1.25rem,2vw,1.7rem)] font-black text-[#247a70]">{depPayout}</p>
              </div>
            </div>

            <div className="flex flex-1 flex-col items-center justify-center px-1">
              {dep ? (
                <>
                  <p className="text-[clamp(.9rem,1.5vw,1.15rem)] font-black">{depReady ? "契約已到期" : "契約生效中"}</p>
                  <p className="mt-1 text-[clamp(.64rem,1vw,.82rem)] font-bold leading-relaxed text-[#76543b]">
                    {depReady ? `可領回 ${dep.payout} ${COIN_NAME}` : `尚餘 ${fmtRemain(depRemain)}`}
                  </p>
                  {legacyDeposit && <p className="mt-1 text-[clamp(.58rem,.9vw,.72rem)] font-black text-[#9c4438]">舊約照原條件履行</p>}
                  <button
                    onClick={() => act("claim", () => store.claimDeposit(), `🎉 領回 ${dep.payout} ${COIN_NAME}！`)}
                    disabled={!depReady || busy !== null}
                    className="mt-[6%] min-h-10 w-full rounded-md bg-[#247a70] px-3 py-2 text-sm font-black text-white shadow-[0_4px_0_#14534d] transition hover:brightness-105 active:translate-y-0.5 active:shadow-[0_2px_0_#14534d] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {busy === "claim" ? "領取中…" : depReady ? `領取 ${dep.payout}` : "尚未到期"}
                  </button>
                </>
              ) : (
                <>
                  <p className="text-[clamp(.84rem,1.35vw,1.05rem)] font-black">目前沒有定存契約</p>
                  <p className="mt-1 text-[clamp(.62rem,1vw,.78rem)] font-bold leading-relaxed text-[#76543b]">
                    你有 {me.coins} {COIN_NAME}，同時只能持有一張
                  </p>
                  <button
                    onClick={() => setAskDeposit(true)}
                    disabled={!rulesReady || me.coins < BANK_DEPOSIT_COST || busy !== null}
                    className="mt-[6%] min-h-10 w-full rounded-md bg-[#9c4438] px-3 py-2 text-sm font-black text-white shadow-[0_4px_0_#682b25] transition hover:brightness-105 active:translate-y-0.5 active:shadow-[0_2px_0_#682b25] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {busy === "deposit" ? "購買中…" : `簽下契約 · ${BANK_DEPOSIT_COST}`}
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        {/* ===== 水果攤 ===== */}
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-[#6b3a1e] bg-[#fff2c9]/95 px-3 py-2 text-[#4b2919] shadow-[0_3px_0_rgba(77,38,16,.5)]">
            <div className="flex min-w-0 basis-full items-center gap-2 sm:basis-auto sm:flex-1">
              <span className={`h-3 w-3 shrink-0 rounded-full ring-2 ring-white ${marketOpen ? "bg-[#37b879]" : "bg-[#c84f42]"}`} title={marketOpen ? "營業中" : "休市中"} />
              <p className="text-sm font-black leading-snug">
                {marketOpen ? `今日開市 · 每週合計最多 ${BANK_FRUIT_LIMIT} 個 · 下週六起結算` : rulesReady ? `休市中 · 下次開市 ${nextSaturdayLabel()}` : "交易暫停，等待銀行規則更新完成"}
              </p>
            </div>
            <p className="shrink-0 rounded-full bg-[#247a70]/10 px-3 py-1 text-xs font-black text-[#247a70]">
              本週正獲利 {bs.weekly_profit}/{bs.weekly_profit_limit ?? BANK_WEEKLY_PROFIT_LIMIT}
            </p>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => setShowInventory(true)}
                className="rounded-md border border-[#247a70] bg-[#247a70] px-3 py-2 text-sm font-black text-white shadow-[0_3px_0_#14534d] transition hover:bg-[#2d8d81] active:translate-y-px active:shadow-none"
              >
                你的庫存
              </button>
              <button
                type="button"
                onClick={() => setShowPriceRanges(true)}
                className="rounded-md border border-[#6d3c20] bg-[#6b3a1e] px-3 py-2 text-sm font-black text-[#fff2c9] shadow-[0_3px_0_#3f2112] transition hover:bg-[#7c4527] active:translate-y-px active:shadow-none"
              >
                查看水果價格區間
              </button>
            </div>
          </div>

          <section aria-labelledby="fruit-stall-title" className="relative isolate overflow-hidden rounded-lg shadow-[0_16px_35px_rgba(78,42,18,.3)] max-[639px]:aspect-[3/5] min-[640px]:max-[1199px]:aspect-square min-[1200px]:aspect-[3/2]">
          <img src={assets.bank.fruitStall} alt="楓葉水果攤" draggable={false} className="absolute inset-0 h-full w-full select-none object-cover" />

          <h2 id="fruit-stall-title" className="sr-only">楓葉水果攤</h2>
          <div className="absolute z-10 grid gap-1.5 max-[639px]:bottom-[4%] max-[639px]:left-[5%] max-[639px]:right-[5%] max-[639px]:top-[43%] max-[639px]:grid-cols-2 min-[640px]:max-[1199px]:bottom-[5%] min-[640px]:max-[1199px]:left-[14%] min-[640px]:max-[1199px]:right-[5%] min-[640px]:max-[1199px]:top-[51%] min-[640px]:max-[1199px]:grid-cols-3 min-[1200px]:bottom-[5%] min-[1200px]:left-[17%] min-[1200px]:right-[8%] min-[1200px]:top-[48.5%] min-[1200px]:grid-cols-3">
            {bs.prices.map((p) => {
              const h = holdingOf(p.fruit);
              const qty = h?.qty ?? 0;
              const settlementKnown = Boolean(h?.can_settle && typeof h.settlement_price === "number");
              const gain = settlementKnown && h?.settlement_price != null ? h.settlement_price * qty - h.total_cost : null;
              const kBuy = `buy-${p.fruit}`;
              const kSell = `sell-${p.fruit}`;
              return (
                <div key={p.fruit} className="flex min-h-0 flex-col justify-center rounded-md border-2 border-[#6b3a1e] bg-[#fff2c9]/95 px-2 py-1 text-[#4b2919] shadow-[0_3px_0_rgba(77,38,16,.72)] sm:px-1.5 sm:py-0.5">
                  <div className="flex min-w-0 items-center gap-1 leading-none">
                    <span className="inline-flex shrink-0 min-[1200px]:hidden"><FruitImg fruit={p.fruit} size={20} /></span>
                    <span className="hidden shrink-0 min-[1200px]:inline-flex"><FruitImg fruit={p.fruit} size={28} /></span>
                    <p className="min-w-0 flex-1 whitespace-nowrap text-[clamp(.72rem,.95vw,.92rem)] font-black">{p.label}</p>
                    <p className="shrink-0 text-[clamp(.72rem,1.05vw,1rem)] font-black text-[#a33d2f]">買 {p.price}</p>
                  </div>

                  <div className="mt-0.5 flex min-w-0 items-center justify-between gap-1">
                    <p className={`min-w-0 flex-1 text-[.68rem] font-bold leading-tight sm:text-[clamp(.58rem,.72vw,.68rem)] ${gain == null || gain >= 0 ? "text-[#167464]" : "text-[#b13e35]"}`}>
                      {settlementKnown && h?.settlement_price != null && gain != null
                        ? `結算 ${h.settlement_price} · ${gain >= 0 ? `賺 ${gain}` : `虧 ${-gain}`}`
                        : qty > 0 && h
                          ? `持有 ${qty} · ${shortDate(h.settles_on)} 起`
                          : `持有 0 · 總 ${totalFruitQty}/${BANK_FRUIT_LIMIT}`}
                    </p>

                    {marketOpen && (settlementKnown && h?.settlement_price != null ? (
                      <button
                        title={`結算 ${p.label}`}
                        aria-label={`結算 ${p.label}`}
                        onClick={() => act(kSell, () => store.sellFruit(p.fruit, 1), `💰 結算 ${p.label} ×1（+${h.settlement_price}）`)}
                        disabled={busy !== null}
                        className="min-h-10 min-w-12 shrink-0 rounded-md border border-[#164f49] bg-[#237f74] px-2 text-xs font-black text-white shadow-[0_2px_0_#164f49] transition hover:bg-[#2b9184] active:translate-y-px active:shadow-none disabled:cursor-not-allowed disabled:bg-[#879b8d] disabled:shadow-none"
                      >
                        {busy === kSell ? "…" : "結算"}
                      </button>
                    ) : (
                      <button
                        title={`買入 ${p.label}`}
                        aria-label={`買入 ${p.label}`}
                        onClick={() => act(kBuy, () => store.buyFruit(p.fruit, 1), `🛒 買入 ${p.label} ×1（-${p.price}）`)}
                        disabled={totalFruitQty >= BANK_FRUIT_LIMIT || previousCycleActive || me.coins < p.price || busy !== null}
                        className="min-h-10 min-w-12 shrink-0 rounded-md border border-[#64251e] bg-[#b64637] px-2 text-xs font-black text-white shadow-[0_2px_0_#64251e] transition hover:bg-[#c85140] active:translate-y-px active:shadow-none disabled:cursor-not-allowed disabled:bg-[#a98a78] disabled:shadow-none"
                      >
                        {busy === kBuy ? "…" : "買入"}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          </section>
        </div>
      </div>

      {/* 水果價格區間 */}
      {showPriceRanges && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowPriceRanges(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="fruit-price-title" className="w-full max-w-lg overflow-hidden rounded-lg border-4 border-[#6b3a1e] bg-[#fff8e7] shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between bg-[#6b3a1e] px-4 py-3 text-[#fff2c9]">
              <div>
                <h3 id="fruit-price-title" className="text-lg font-black">水果價格區間</h3>
                <p className="text-xs font-bold text-[#f6dca8]">本週買入，下週六起按固定結果結算</p>
              </div>
              <button type="button" onClick={() => setShowPriceRanges(false)} aria-label="關閉價格區間" className="grid h-9 w-9 place-items-center rounded-md border border-[#f6dca8]/60 bg-[#fff2c9] text-xl font-black text-[#6b3a1e] hover:bg-white">×</button>
            </div>

            <div className="max-h-[65vh] overflow-auto p-3">
              <p className="mb-3 rounded-lg bg-[#f2d89f]/55 px-3 py-2 text-xs font-bold leading-relaxed text-[#6b3a1e]">
                下跌／持平／上漲機率為 25%／50%／25%。同班同水果同一期結果相同；{BANK_FRUIT_LIMIT} 個水果合計最高獲利 {BANK_FRUIT_MAX_PROFIT}。
              </p>
              <table className="w-full border-collapse text-center text-sm text-[#4b2919]">
                <thead>
                  <tr className="bg-[#f2d89f] text-xs font-black">
                    <th className="rounded-l-md px-2 py-2 text-left">水果</th>
                    <th className="px-2 py-2">類型</th>
                    <th className="px-2 py-2">買入</th>
                    <th className="rounded-r-md px-2 py-2">下週可能結算</th>
                  </tr>
                </thead>
                <tbody>
                  {bs.prices.map((p) => (
                    <tr key={p.fruit} className="border-b border-[#c99d63]/45 last:border-0">
                      <td className="px-2 py-2 text-left font-black">{FRUIT_EMOJI[p.fruit]} {p.label}</td>
                      <td className="px-2 py-2 font-bold text-[#76543b]">{fruitRisk(p.price)}</td>
                      <td className="px-2 py-2 font-black text-[#a33d2f]">{p.price}</td>
                      <td className="px-2 py-2 font-bold text-[#247a70]">{p.fmin}／{p.price}／{p.fmax}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 你的水果庫存 */}
      {showInventory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowInventory(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="fruit-inventory-title" className="w-full max-w-md overflow-hidden rounded-lg border-4 border-[#247a70] bg-[#fff8e7] shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between bg-[#247a70] px-4 py-3 text-white">
              <div>
                <h3 id="fruit-inventory-title" className="text-lg font-black">你的庫存</h3>
                <p className="text-xs font-bold text-[#d9fff7]">每週合計最多 {BANK_FRUIT_LIMIT} 個；到下週六才能結算</p>
              </div>
              <button type="button" onClick={() => setShowInventory(false)} aria-label="關閉你的庫存" className="grid h-9 w-9 place-items-center rounded-md border border-white/70 bg-white text-xl font-black text-[#247a70] hover:bg-[#effffb]">×</button>
            </div>

            <div className="max-h-[65vh] overflow-auto p-3">
              {bs.holdings.some((h) => h.qty > 0) ? (
                <table className="w-full border-collapse text-center text-sm text-[#4b2919]">
                  <thead>
                    <tr className="bg-[#ccece5] text-xs font-black">
                      <th className="rounded-l-md px-2 py-2 text-left">水果</th>
                      <th className="px-2 py-2">庫存</th>
                      <th className="px-2 py-2">買入均價</th>
                      <th className="rounded-r-md px-2 py-2">結算</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bs.holdings.filter((h) => h.qty > 0).map((h) => {
                      const price = bs.prices.find((p) => p.fruit === h.fruit);
                      const average = (h.total_cost / h.qty).toFixed(1).replace(/\.0$/, "");
                      return (
                        <tr key={h.fruit} className="border-b border-[#77b8aa]/35 last:border-0">
                          <td className="px-2 py-3 text-left font-black">{FRUIT_EMOJI[h.fruit]} {price?.label ?? h.fruit}</td>
                          <td className="px-2 py-3 font-black text-[#247a70]">{h.qty}</td>
                          <td className="px-2 py-3 font-black text-[#a33d2f]">{average}</td>
                          <td className="px-2 py-3 font-black text-[#76543b]">{h.can_settle && h.settlement_price != null ? `${h.settlement_price}（可領）` : `${shortDate(h.settles_on)} 起`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="py-10 text-center font-bold text-[#76543b]">目前沒有水果庫存</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 定存購買確認彈窗 */}
      {askDeposit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" onClick={() => setAskDeposit(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="deposit-confirm-title" className="w-full max-w-xs rounded-3xl bg-paper p-6 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <p className="text-4xl">📜</p>
            <p id="deposit-confirm-title" className="mt-2 text-lg font-black text-board">購買定存單</p>
            <div className="mt-3 flex items-center justify-center gap-3 text-xl font-black">
              <span className="text-danger">-{BANK_DEPOSIT_COST}</span>
              <span className="text-ink/35">→ {BANK_DEPOSIT_DAYS} 天後 →</span>
              <span className="text-teal">+{BANK_DEPOSIT_PAYOUT}</span>
            </div>
            <p className="mt-2 text-xs text-ink/50">固定獲利 {BANK_DEPOSIT_PAYOUT - BANK_DEPOSIT_COST}，同時只能持有一張；期間不能提前領回。</p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                onClick={() => {
                  setAskDeposit(false);
                  act("deposit", () => store.buyDeposit(), `📜 定存單購買成功！${BANK_DEPOSIT_DAYS} 天後回來領 ${BANK_DEPOSIT_PAYOUT}`);
                }}
                className="rounded-xl bg-tale py-2.5 font-black text-white shadow hover:brightness-105"
              >
                確定購買（{BANK_DEPOSIT_COST} {COIN_NAME}）
              </button>
              <button onClick={() => setAskDeposit(false)} className="py-1 text-sm font-bold text-ink/45 hover:text-ink/70">
                再想想
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 提示 */}
      {toast && (
        <div role="status" aria-live="polite" className="fixed inset-x-0 bottom-8 z-50 flex justify-center">
          <span className="rounded-full bg-ink/85 px-5 py-2.5 text-sm font-bold text-white shadow-lg">{toast}</span>
        </div>
      )}
    </PageShell>
  );
}
