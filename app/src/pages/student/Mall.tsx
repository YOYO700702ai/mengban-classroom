import PageShell from "../../components/PageShell";

export default function Mall() {
  return (
    <PageShell title="楓葉商城">
      <section
        aria-label="目前沒有上架商品"
        className="relative overflow-hidden rounded-[28px] border border-[#76502f]/20 bg-[#f8eedc] px-5 py-12 text-center shadow-sm sm:px-10 sm:py-16"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-45"
          style={{
            backgroundImage:
              "radial-gradient(circle at 18% 20%, rgba(255,255,255,.9) 0 2px, transparent 3px), radial-gradient(circle at 82% 72%, rgba(122,77,36,.12) 0 2px, transparent 3px)",
            backgroundSize: "42px 42px, 54px 54px",
          }}
        />

        <div className="relative mx-auto flex max-w-xl flex-col items-center">
          <div className="w-full rounded-t-[22px] border-x-8 border-t-8 border-[#70401f] bg-[#fffaf0] px-5 pt-8">
            <div className="h-3 rounded-full bg-[#d8a763] shadow-[inset_0_2px_2px_rgba(91,48,18,.35)]" />
            <div className="h-20" />
            <div className="h-4 rounded-t-md bg-[#9b5c2b] shadow-[inset_0_3px_2px_rgba(255,224,164,.35),0_4px_0_#663719]" />
            <div className="h-16" />
            <div className="h-4 rounded-t-md bg-[#9b5c2b] shadow-[inset_0_3px_2px_rgba(255,224,164,.35),0_4px_0_#663719]" />
          </div>
          <div className="w-full rounded-b-[22px] border-x-8 border-b-8 border-[#70401f] bg-[#edc889] px-5 py-5 shadow-[0_14px_24px_rgba(91,48,18,.16)]">
            <p className="text-xl font-black tracking-[0.08em] text-[#523018] sm:text-2xl">目前沒有上架商品</p>
            <p className="mt-2 text-sm font-bold text-[#76563f]/75">商品已全部下架，有新商品時會再開放。</p>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
