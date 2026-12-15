import { useState } from "react";
import { fixtureRequested } from "../../lib/supabase";
import LineFeatures from "../teacher/LineFeatures";
import { LINE_FIXTURE_CLASS, lineFixtureControls, resetLineFixture } from "./lineMessagingFixture";

export default function LineMessagingPreview() {
  const [generation, setGeneration] = useState(0);
  const [message, setMessage] = useState("群發、自訂回覆與額度全部使用記憶體假資料，不會送到 LINE。");
  if (!import.meta.env.DEV || !fixtureRequested) return <a className="m-6 inline-block rounded-xl bg-sun p-5" href="/dev/line-messaging-preview?fixture=workflow">開啟本機隔離驗收</a>;
  const button = "min-h-11 rounded-lg border border-ink/30 bg-white px-3 text-sm";
  return <main className="workflow-ui min-h-screen bg-paper p-3 sm:p-6">
    <section className="mx-auto mb-5 max-w-5xl rounded-xl border-2 border-dashed border-danger bg-sun/25 p-4">
      <h1 className="font-black text-danger">本機 LINE 互動測試，不連正式服務</h1>
      <p role="status" className="mt-1 text-sm">{message}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={button} onClick={() => { lineFixtureControls.failSendOnce = true; setMessage("下一次群發會模擬斷線，原公告可安全重試。"); }}>下次發送失敗</button>
        <button className={button} onClick={() => { lineFixtureControls.quotaDown = !lineFixtureControls.quotaDown; setMessage(lineFixtureControls.quotaDown ? "額度服務暫停，請按「更新額度」。" : "額度服務恢復，請按「更新額度」。"); }}>切換額度故障</button>
        <button className={button} onClick={() => { lineFixtureControls.conflictOnce = true; setMessage("下次儲存自訂回覆會遇到版本衝突。"); }}>下次儲存衝突</button>
        <button className={button} onClick={() => { lineFixtureControls.failResolveOnce = true; setMessage("下次人工核對結案會失敗，原公告會保留。"); }}>下次結案失敗</button>
        <button className={button} onClick={() => { resetLineFixture(); setGeneration(value => value + 1); setMessage("測試資料已重置。"); }}>重置測試資料</button>
      </div>
    </section>
    <LineFeatures key={generation} preview={{ classId: LINE_FIXTURE_CLASS, className: "本機測試班", lineConnected: true }} />
  </main>;
}
