import { useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { store, useStore } from "../../lib/store";
import { supabase } from "../../lib/supabase";
import AuthShell from "../../components/AuthShell";
import WorkflowFeedback, { useAction } from "../../components/WorkflowFeedback";

export default function TeacherLogin() {
  const [params] = useSearchParams();
  const s = useStore((s) => s);
  const [mode, setMode] = useState<"signin" | "signup" | "reset" | "recovery">(
    params.get("mode") === "recovery" ? "recovery" : "signin",
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const action = useAction();
  const candidate = params.get("next") ?? "";
  const next = /^\/teacher\/[a-z/-]+$/.test(candidate)
    ? candidate
    : "/teacher/today";
  if (s.ready && s.teacher && mode !== "recovery")
    return <Navigate to={next} replace />;
  const submit = async () => {
    await action.run(
      async () => {
        if (!supabase) return "登入服務未設定";
        if (mode === "reset") {
          const { error } = await supabase.auth.resetPasswordForEmail(
            email.trim(),
            {
              redirectTo: `${window.location.origin}/teacher/login?mode=recovery`,
            },
          );
          return error ? "寄送未完成，請稍後再試。" : null;
        }
        if (mode === "recovery") {
          const { error } = await supabase.auth.updateUser({ password });
          if (error) return "重設連結已失效，請重新索取重設信。";
          setPassword("");
          setMode("signin");
          return null;
        }
        const error =
          mode === "signup"
            ? await store.signUp(email.trim(), password, name.trim())
            : await store.signIn(email.trim(), password);
        if (error === "CONFIRM_EMAIL") {
          setPassword("");
          return "帳號已建立，請查收 Email 驗證信，驗證後再登入。";
        }
        return error
          ? "登入未完成，請確認資料；未註冊請使用「建立帳號」，忘記密碼可寄重設信。"
          : null;
      },
      mode === "reset" ? "若這個信箱有帳號，將收到密碼重設信。" : "已完成",
    );
  };
  return (
    <AuthShell
      title="老師，歡迎回來"
      intro="從今日班級開始，讓每一次回饋都被好好記錄。"
    >
      <div className="mb-5 flex flex-wrap gap-2">
        {(
          [
            ["signin", "登入"],
            ["signup", "建立帳號"],
            ["reset", "忘記密碼"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            aria-pressed={mode === value}
            onClick={() => {
              setMode(value);
              setPassword("");
              action.setNotice({ text: "", error: false });
            }}
            className={`rounded-xl px-3 ${mode === value ? "bg-tale text-white" : "border border-tale/30"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-4"
      >
        {mode === "signup" && (
          <label className="block font-bold">
            老師稱呼
            <input
              required
              maxLength={50}
              value={name}
              autoComplete="name"
              onChange={(e) => setName(e.target.value)}
              className="workflow-input"
            />
          </label>
        )}
        {mode !== "recovery" && (
          <label className="block font-bold">
            Email
            <input
              required
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="workflow-input"
            />
          </label>
        )}
        {mode !== "reset" && (
          <label className="block font-bold">
            {mode === "recovery" ? "新密碼" : "密碼"}
            <input
              required
              type="password"
              minLength={mode === "signin" ? 1 : 8}
              autoComplete={
                mode === "signin" ? "current-password" : "new-password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="workflow-input"
            />
            {mode !== "signin" && (
              <span className="text-sm font-normal">請設定至少 8 個字元。</span>
            )}
          </label>
        )}
        <WorkflowFeedback notice={action.notice} />
        <button
          disabled={action.busy}
          className="w-full rounded-xl bg-teal py-3 font-bold text-white"
        >
          {action.busy
            ? "處理中…"
            : mode === "signup"
              ? "建立老師帳號"
              : mode === "reset"
                ? "寄送重設信"
                : mode === "recovery"
                  ? "儲存新密碼"
                  : "登入今日班級"}
        </button>
      </form>
    </AuthShell>
  );
}
