import PageShell from "./PageShell";

export default function UnderConstruction({
  title,
  note,
  statusLabel = "建構中",
  sealed = false,
}: {
  title: string;
  note?: string;
  statusLabel?: string;
  sealed?: boolean;
}) {
  return (
    <PageShell title={title}>
      {sealed ? (
        <section className="relative overflow-hidden rounded-[28px] border border-[#714323]/25 bg-[#f4e5c8] px-5 py-14 text-center shadow-sm sm:py-20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-55"
            style={{
              backgroundImage:
                "radial-gradient(circle at 20% 18%, rgba(255,255,255,.75) 0 2px, transparent 3px), radial-gradient(circle at 78% 74%, rgba(112,66,28,.12) 0 2px, transparent 3px)",
              backgroundSize: "44px 44px, 58px 58px",
            }}
          />

          <div className="relative mx-auto w-full max-w-xl px-3 py-4 sm:px-10">
            <span aria-hidden="true" className="absolute bottom-0 left-[12%] top-0 w-6 rounded-md border-2 border-[#52280f] bg-[#75401f] shadow-lg sm:w-8" />
            <span aria-hidden="true" className="absolute bottom-0 right-[12%] top-0 w-6 rounded-md border-2 border-[#52280f] bg-[#75401f] shadow-lg sm:w-8" />
            <div className="relative flex flex-col gap-4 py-7">
              <span aria-hidden="true" className="mx-[3%] h-6 rounded border-2 border-[#592c12] bg-[#ad6731] shadow-md" />
              <div
                className="rounded-lg border-[3px] border-[#51270f] px-5 py-5 shadow-[inset_0_3px_0_rgba(255,218,155,.38),0_8px_16px_rgba(55,27,10,.35)]"
                style={{ background: "linear-gradient(180deg, #ca7e3b 0%, #914c22 50%, #673315 100%)" }}
              >
                <p className="text-3xl font-black tracking-[0.24em] text-[#fff2c7] sm:text-4xl">{statusLabel}</p>
              </div>
              <span aria-hidden="true" className="mx-[3%] h-6 rounded border-2 border-[#592c12] bg-[#ad6731] shadow-md" />
            </div>
          </div>

          {note && <p className="relative mx-auto mt-5 max-w-lg text-sm font-bold leading-6 text-[#684a34]/75 sm:text-base">{note}</p>}
        </section>
      ) : (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-ink/10 bg-white py-20 text-center shadow-sm">
          <span className="text-5xl">🚧</span>
          <p className="text-lg font-bold text-board">{statusLabel}</p>
          {note && <p className="text-sm text-ink/50">{note}</p>}
        </div>
      )}
    </PageShell>
  );
}
