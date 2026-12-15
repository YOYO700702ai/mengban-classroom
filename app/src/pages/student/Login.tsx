import { useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { store, useStore } from "../../lib/store";
import AuthShell from "../../components/AuthShell";

export default function StudentLogin() {
  const [params] = useSearchParams();
  const s = useStore((s) => s);
  const [code, setCode] = useState(
    params.get("class")?.slice(0, 8).toUpperCase() ?? "",
  );
  const [seat, setSeat] = useState("");
  const [pin, setPin] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  if (s.me) return <Navigate to="/student/home" replace />;
  return (
    <AuthShell
      title="開始今天的小冒險"
      intro="做任務、累積楓葉幣，和全班一起收藏萌伴。"
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          try {
            const ok = await store.studentLogin(
              code.trim(),
              Number(seat),
              pin,
              remember,
            );
            if (ok) setPin("");
          } finally {
            setBusy(false);
          }
        }}
        className="space-y-4"
      >
        <label className="block font-bold">
          班級代碼
          <input
            required
            aria-label="班級代碼"
            autoCapitalize="characters"
            autoComplete="off"
            value={code}
            maxLength={8}
            minLength={8}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="老師登入卡上的 8 碼"
            className="workflow-input"
          />
        </label>
        <label className="block font-bold">
          座號
          <input
            required
            aria-label="座號"
            type="number"
            inputMode="numeric"
            min={1}
            max={999}
            value={seat}
            onChange={(e) => setSeat(e.target.value)}
            className="workflow-input"
          />
        </label>
        <label className="block font-bold">
          PIN
          <input
            required
            aria-label="PIN"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            pattern="[0-9]{4,8}"
            minLength={4}
            maxLength={8}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            className="workflow-input"
          />
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="mt-1"
          />
          <span>
            這是我的私人設備，記住登入 30 天<br />
            <span className="text-ink/60">
              教室／共用電腦請勿勾選。預設只保留這個分頁，最長 8 小時。
            </span>
          </span>
        </label>
        {s.studentError && (
          <p role="alert" className="rounded-xl bg-danger/10 p-3 text-danger">
            {s.studentError}
          </p>
        )}
        <button
          disabled={busy}
          className="w-full rounded-xl bg-teal py-3 font-black text-white"
        >
          {busy ? "正在登入…" : "進入萌伴物語"}
        </button>
        <p className="text-sm text-ink/70">
          忘記 PIN？請老師在「學生名冊 →
          編輯／PIN」協助重設。系統更新後首次使用需重新登入，原 PIN 不變。
        </p>
      </form>
    </AuthShell>
  );
}
