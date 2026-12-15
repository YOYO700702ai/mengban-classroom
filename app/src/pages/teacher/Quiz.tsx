import { useEffect, useState } from "react";
import Panel from "../../components/Panel";
import Button from "../../components/Button";
import CoinBadge from "../../components/CoinBadge";
import { useStore, store, COIN_NAME } from "../../lib/store";
import type { QuizDraftQuestion } from "../../lib/store";
import WorkflowFeedback, { useAction } from "../../components/WorkflowFeedback";
import TeacherHelp from "../../components/TeacherHelp";

const LETTERS = ["A", "B", "C", "D"];
const emptyQ = (): QuizDraftQuestion => ({
  body: "",
  options: ["", ""],
  correct: 0,
});

type Tab = "list" | "create" | "collab";

export default function Quiz() {
  const classId = useStore((s) => s.currentClassId)!;
  const classes = useStore((s) => s.classes);
  const quizzes = useStore((s) => s.quizzes);
  const studentCount = useStore(
    (s) => s.students.filter((st) => st.active).length,
  );
  const teacherId = useStore((s) => s.teacher?.id);
  const inviteCode = useStore((s) => s.inviteCode);
  const coTeachers = useStore((s) => s.coTeachers);
  const role = classes.find((c) => c.id === classId)?.role ?? "owner";
  const isOwner = role === "owner";

  const [tab, setTab] = useState<Tab>("list");
  const draftKey = `quiz-draft:${teacherId}:${classId}`;
  const [saved] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(draftKey) || "null");
    } catch {
      return null;
    }
  });
  const action = useAction();
  const [editing, setEditing] = useState<string | null>(saved?.editing ?? null);
  const [requestId, setRequestId] = useState<string>(
    saved?.requestId ?? crypto.randomUUID(),
  );
  const [pendingForm, setPendingForm] = useState(Boolean(saved?.pendingForm));
  const [showArchived, setShowArchived] = useState(false);

  // ---- 出題器狀態 ----
  const [title, setTitle] = useState<string>(saved?.title ?? "");
  const [reward, setReward] = useState<number>(saved?.reward ?? 20);
  const [qs, setQs] = useState<QuizDraftQuestion[]>(saved?.qs ?? [emptyQ()]);
  const [targets, setTargets] = useState<string[]>(saved?.targets ?? [classId]);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  // 切換班級時，發布目標重設為目前班級
  useEffect(() => {
    sessionStorage.setItem(
      draftKey,
      JSON.stringify({
        title,
        reward,
        qs,
        targets,
        editing,
        requestId,
        pendingForm,
      }),
    );
  }, [draftKey, title, reward, qs, targets, editing, requestId, pendingForm]);

  const patchQ = (i: number, patch: Partial<QuizDraftQuestion>) =>
    setQs((prev) => prev.map((q, x) => (x === i ? { ...q, ...patch } : q)));
  const toggleTarget = (id: string) =>
    setTargets((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const publish = async () => {
    setOk("");
    if (!title.trim()) return setErr("請填題組標題");
    if (!Number.isInteger(reward) || reward < 1 || reward > 1000)
      return setErr("獎勵積分須為 1～1000 的整數");
    if (qs.length > 50) return setErr("每份題組最多 50 題");
    if (targets.length === 0) return setErr("至少勾選一個要發布的班級");
    for (let i = 0; i < qs.length; i++) {
      const q = qs[i];
      if (!q.body.trim()) return setErr(`第 ${i + 1} 題還沒填題目`);
      if (q.options.some((o) => !o.trim()))
        return setErr(`第 ${i + 1} 題有選項還沒填`);
      if (q.correct < 0 || q.correct >= q.options.length)
        return setErr(`第 ${i + 1} 題還沒選正確答案`);
    }
    const questions = qs.map((q) => ({
      ...q,
      body: q.body.trim(),
      options: q.options.map((o) => o.trim()),
    }));
    setPendingForm(true);
    const done = await action.run(
      () =>
        editing
          ? store.editQuiz(editing, title.trim(), reward, questions)
          : store.addQuiz(targets, title.trim(), reward, questions, requestId),
      "題組已儲存",
    );
    if (!done) return;
    const completed = editing
      ? "題組已更新；協作題組需導師重新審核。"
      : targets
          .map((id) => {
            const c = classes.find((c) => c.id === id);
            return `${c?.name ?? "班級"}：${c?.role === "owner" ? "已發布" : "待導師審核"}`;
          })
          .join("；");
    setTitle("");
    setReward(20);
    setQs([emptyQ()]);
    setTargets([classId]);
    setErr("");
    setOk(completed);
    setPendingForm(false);
    setEditing(null);
    setRequestId(crypto.randomUUID());
    setTab("list");
  };

  const tabs: { key: Tab; label: string; show: boolean }[] = [
    { key: "list", label: "📋 題庫列表", show: true },
    { key: "create", label: "✏️ 出題", show: true },
    { key: "collab", label: "🤝 協作管理", show: isOwner },
  ];

  return (
    <div className="mx-auto max-w-4xl">
      {/* 分頁列 */}
      <WorkflowFeedback notice={action.notice} />
      <div className="mb-4 flex flex-wrap gap-2">
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-xl px-4 py-2 font-bold transition ${tab === t.key ? "bg-tale text-white shadow" : "bg-white/80 text-ink hover:bg-sun/30"}`}
            >
              {t.label}
            </button>
          ))}
        {!isOwner && (
          <span className="ml-auto self-center rounded-full bg-sun/25 px-3 py-1 text-xs font-bold text-ink/60">
            協作老師：只顯示你出的題組，上架由導師審核
          </span>
        )}
      </div>

      {/* ===== 題庫列表 ===== */}
      {tab === "list" && (
        <Panel title="題庫列表">
          <label className="mb-3 flex items-center gap-2">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            顯示已封存題組（成果與待領獎勵保留）
          </label>
          {quizzes.length === 0 ? (
            <p className="py-8 text-center text-ink/50">
              還沒有題組，到「✏️ 出題」分頁出第一組吧
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {quizzes
                .filter((z) => showArchived || z.status === "open")
                .map((z) => {
                  const avg = z.attempts.length
                    ? Math.round(
                        (z.attempts.reduce(
                          (s, a) => s + a.correct / a.total,
                          0,
                        ) /
                          z.attempts.length) *
                          100,
                      )
                    : null;
                  const pending = z.approval === "pending";
                  return (
                    <li
                      key={z.id}
                      className={`rounded-xl border p-3 ${pending ? "border-sun bg-sun/10" : "border-ink/10 bg-white/70"}`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="flex-1 font-bold text-ink">{z.title}</p>
                        <span className="rounded-full bg-ink/8 px-2 py-0.5 text-[11px] font-bold text-ink/55">
                          ✏️ {z.creatorName}
                        </span>
                        {pending &&
                          (isOwner ? (
                            <button
                              disabled={action.busy}
                              onClick={() =>
                                action.run(
                                  () => store.approveQuiz(z.id),
                                  "題組已審核上架",
                                )
                              }
                              className="rounded-lg bg-teal px-2.5 py-1 text-xs font-bold text-white hover:brightness-105"
                            >
                              ✓ 審核上架
                            </button>
                          ) : (
                            <span className="rounded-full border border-sun bg-sun/20 px-2 py-0.5 text-[11px] font-bold text-tale">
                              ⏳ 待導師上架
                            </span>
                          ))}
                        {!pending && !isOwner && (
                          <span className="rounded-full border border-teal/40 bg-teal/10 px-2 py-0.5 text-[11px] font-bold text-teal">
                            ✓ 已上架
                          </span>
                        )}
                        <CoinBadge amount={z.reward} size="sm" />
                        {(["copy", "edit"] as const).map((mode) => (
                          <button
                            key={mode}
                            disabled={
                              action.busy ||
                              (mode === "edit" && z.attempts.length > 0)
                            }
                            className="rounded-lg border px-3 text-sm"
                            title={
                              mode === "edit" && z.attempts.length
                                ? "已有作答，請複製新題組"
                                : "帶入出題器"
                            }
                            onClick={() => {
                              if (
                                pendingForm &&
                                !window.confirm(
                                  "尚有結果未確認的發布；請先核對列表。確定另開內容？",
                                )
                              )
                                return;
                              setTitle(z.title);
                              setReward(z.reward);
                              setQs(
                                z.questions.map((q) => ({
                                  body: q.body,
                                  options: q.options,
                                  correct: q.correct,
                                })),
                              );
                              setTargets([classId]);
                              setEditing(mode === "edit" ? z.id : null);
                              setPendingForm(false);
                              setRequestId(crypto.randomUUID());
                              setTab("create");
                              setErr("");
                            }}
                          >
                            {mode === "copy" ? "複製" : "編輯"}
                          </button>
                        ))}
                        <button
                          disabled={action.busy}
                          onClick={() => {
                            void action.run(
                              () =>
                                store.archiveQuiz(z.id, z.status === "open"),
                              z.status === "open"
                                ? "已封存，作答紀錄與待領獎勵保留"
                                : "題組已重新開放",
                            );
                          }}
                          className="rounded-lg bg-danger/15 px-2 py-1 text-xs font-bold text-danger hover:bg-danger/25"
                        >
                          {z.status === "open" ? "封存" : "重新開放"}
                        </button>
                      </div>
                      <p className="mt-1 text-xs text-ink/50">
                        共 {z.questions.length} 題・已作答 {z.attempts.length}
                        {studentCount > 0 ? `/${studentCount}` : ""} 人
                        {avg !== null && <>・平均答對率 {avg}%</>}
                      </p>
                      {z.attempts.length > 0 && (
                        <button
                          onClick={() =>
                            setOpenId(openId === z.id ? null : z.id)
                          }
                          className="mt-1 text-xs font-bold text-teal hover:underline"
                        >
                          {openId === z.id ? "收起作答名單 ▲" : "看作答名單 ▼"}
                        </button>
                      )}
                      {openId === z.id && (
                        <ul className="mt-2 flex flex-col gap-1 rounded-lg bg-sun/10 p-2">
                          {z.attempts.map((a) => (
                            <li
                              key={a.id}
                              className="flex flex-wrap items-center gap-2 text-sm"
                            >
                              <span className="flex-1 font-bold text-ink">
                                {a.studentName}
                              </span>
                              <span className="text-ink/60">
                                答對 {a.correct}/{a.total}
                              </span>
                              <span className="font-bold text-teal">
                                {a.claimed ? "已領取" : "待領取"} {a.earned} 幣
                              </span>
                              <span className="text-xs text-ink/40">
                                {a.at}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
            </ul>
          )}
          {ok && (
            <p className="mt-3 text-center text-sm font-bold text-teal">{ok}</p>
          )}
        </Panel>
      )}

      {/* ===== 出題 ===== */}
      {tab === "create" && (
        <Panel title={editing ? "編輯題組" : "出新題組"}>
          <TeacherHelp title="草稿與發布說明">
            草稿自動保存在目前分頁，依老師及班級分開；關閉分頁後可能清除。發布採整批交易，任一班失敗就整批不建立。
          </TeacherHelp>
          <fieldset disabled={action.busy || pendingForm}>
            <input
              aria-label="題組標題"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="題組標題（必填，例：國語第三課小測驗）"
              className={`mb-2 w-full rounded-lg border-2 px-3 py-2 ${title.trim() ? "border-ink/20" : "border-danger/50"}`}
            />
            <div className="mb-3 flex items-center gap-2">
              <label className="text-sm font-bold text-ink/70">滿分獎勵</label>
              <input
                aria-label="滿分獎勵"
                type="number"
                min={1}
                max={1000}
                value={reward}
                onChange={(e) => setReward(Number(e.target.value))}
                className="w-20 rounded-lg border-2 border-ink/20 px-2 py-1"
              />
              <span className="text-xs text-ink/50">{COIN_NAME}</span>
            </div>

            {/* 發布班級（有多個班才顯示） */}
            {classes.length > 1 && !editing && (
              <div className="mb-3 rounded-xl border-2 border-teal/30 bg-teal/5 p-3">
                <p className="mb-2 text-sm font-bold text-board">
                  發布到哪些班級？（同一份題目，各班統計分開）
                </p>
                <div className="flex flex-wrap gap-2">
                  {classes
                    .filter((c) => !c.archived_at)
                    .map((c) => {
                      const on = targets.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          onClick={() => toggleTarget(c.id)}
                          className={`rounded-full border-2 px-3 py-1 text-sm font-bold transition ${
                            on
                              ? "border-teal bg-teal text-white"
                              : "border-ink/20 bg-white text-ink hover:bg-teal/10"
                          }`}
                        >
                          {on ? "✓ " : ""}
                          {c.name}
                          {c.role === "subject" ? "（協作）" : ""}
                        </button>
                      );
                    })}
                </div>
                <p className="mt-2 text-xs text-ink/50">
                  協作班級的題組需該班導師審核後學生才看得到。
                </p>
              </div>
            )}

            <p className="mb-3 rounded-lg bg-sun/15 px-3 py-1.5 text-xs text-ink/60">
              學生實得 ＝ 獎勵 ×
              答對率（四捨五入），系統自動批改；學生按「領取」後才入帳，每人限答一次，完成後仍可閱卷。
            </p>

            <div className="flex flex-col gap-4">
              {qs.map((q, i) => (
                <div
                  key={i}
                  className="rounded-xl border-2 border-ink/10 bg-white/70 p-3"
                >
                  <div className="mb-2 flex items-center gap-2">
                    <span className="rounded-full bg-tale px-2 py-0.5 text-xs font-black text-white">
                      第 {i + 1} 題
                    </span>
                    {qs.length > 1 && (
                      <button
                        onClick={() =>
                          setQs((prev) => prev.filter((_, x) => x !== i))
                        }
                        className="ml-auto text-xs font-bold text-danger hover:underline"
                      >
                        刪除這題
                      </button>
                    )}
                  </div>
                  <textarea
                    aria-label={`第 ${i + 1} 題題目`}
                    maxLength={2000}
                    value={q.body}
                    onChange={(e) => patchQ(i, { body: e.target.value })}
                    placeholder="題目內容"
                    rows={2}
                    className="mb-2 w-full rounded-lg border-2 border-ink/20 px-3 py-2 text-sm"
                  />
                  <div className="flex flex-col gap-1.5">
                    {q.options.map((opt, oi) => (
                      <div key={oi} className="flex items-center gap-2">
                        <button
                          onClick={() => patchQ(i, { correct: oi })}
                          title="設為正確答案"
                          aria-label={`第 ${i + 1} 題正解 ${LETTERS[oi]}`}
                          aria-pressed={q.correct === oi}
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black transition ${
                            q.correct === oi
                              ? "bg-teal text-white ring-2 ring-teal/40"
                              : "bg-ink/10 text-ink/50 hover:bg-teal/20"
                          }`}
                        >
                          {LETTERS[oi]}
                        </button>
                        <input
                          aria-label={`第 ${i + 1} 題選項 ${LETTERS[oi]}`}
                          maxLength={500}
                          value={opt}
                          onChange={(e) =>
                            patchQ(i, {
                              options: q.options.map((o, x) =>
                                x === oi ? e.target.value : o,
                              ),
                            })
                          }
                          placeholder={`選項 ${LETTERS[oi]}`}
                          className="min-w-0 flex-1 rounded-lg border-2 border-ink/20 px-3 py-1.5 text-sm"
                        />
                        {q.options.length > 2 && (
                          <button
                            onClick={() =>
                              patchQ(i, {
                                options: q.options.filter((_, x) => x !== oi),
                                correct:
                                  q.correct === oi
                                    ? 0
                                    : q.correct > oi
                                      ? q.correct - 1
                                      : q.correct,
                              })
                            }
                            className="shrink-0 text-ink/35 hover:text-danger"
                            title="刪除選項"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    {q.options.length < 4 ? (
                      <button
                        onClick={() =>
                          patchQ(i, { options: [...q.options, ""] })
                        }
                        className="text-xs font-bold text-teal hover:underline"
                      >
                        ＋ 新增選項（最多 4 個）
                      </button>
                    ) : (
                      <span className="text-xs text-ink/35">
                        已達 4 個選項上限
                      </span>
                    )}
                    <span className="text-xs text-ink/45">
                      正解：{LETTERS[q.correct]}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <button
              disabled={qs.length >= 50}
              onClick={() => setQs((prev) => [...prev, emptyQ()])}
              className="mt-3 w-full rounded-xl border-2 border-dashed border-teal/50 py-2 text-sm font-bold text-teal hover:bg-teal/10"
            >
              ＋ 新增題目
            </button>
          </fieldset>

          {err && (
            <p className="mt-2 text-sm font-bold text-danger">⚠️ {err}</p>
          )}
          <Button
            variant="primary"
            disabled={action.busy}
            className="mt-3 w-full"
            onClick={publish}
          >
            {action.busy
              ? "儲存中…"
              : pendingForm
                ? "重試同一份題組"
                : editing
                  ? "儲存修改"
                  : `發布題組（${qs.length} 題・${targets.length} 個班）`}
          </Button>
        </Panel>
      )}

      {/* ===== 協作管理（導師限定）===== */}
      {tab === "collab" && isOwner && (
        <div className="flex flex-col gap-5">
          <Panel title="班級邀請碼">
            <p className="mb-2 text-xs text-ink/60">
              把邀請碼給科任老師：他們註冊老師帳號後，按右上「🔑
              用邀請碼加入」輸入即可幫這個班出題。科任出的題組要你在「題庫列表」按「審核上架」，學生才看得到。
            </p>
            {inviteCode ? (
              <div className="flex items-center gap-2">
                <span className="flex-1 rounded-lg bg-sun/20 px-3 py-2 text-center text-xl font-black tracking-[0.3em] text-board">
                  {inviteCode}
                </span>
                <button
                  onClick={() => navigator.clipboard?.writeText(inviteCode)}
                  className="rounded-lg border-2 border-teal/40 px-3 py-2 text-sm font-bold text-teal hover:bg-teal/10"
                >
                  複製
                </button>
                <button
                  onClick={() => {
                    if (
                      window.confirm(
                        "重置後舊邀請碼立即失效（已加入的科任不受影響），確定嗎？",
                      )
                    )
                      void action.run(
                        () => store.regenInviteCode(classId),
                        "邀請碼已重置",
                      );
                  }}
                  className="rounded-lg border-2 border-ink/15 px-3 py-2 text-sm font-bold text-ink/50 hover:bg-ink/5"
                >
                  重置
                </button>
              </div>
            ) : (
              <button
                disabled={action.busy}
                onClick={() =>
                  action.run(
                    () => store.regenInviteCode(classId),
                    "邀請碼已產生",
                  )
                }
                className="w-full rounded-xl bg-teal py-2 font-bold text-white hover:brightness-105"
              >
                產生邀請碼
              </button>
            )}
          </Panel>

          <Panel title={`已加入的協作老師（${coTeachers.length}）`}>
            {coTeachers.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink/50">
                還沒有協作老師加入
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {coTeachers.map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center gap-2 rounded-xl border border-ink/10 bg-white/70 px-3 py-2"
                  >
                    <span className="font-bold text-ink">{t.name}</span>
                    {t.subject && (
                      <span className="rounded-full bg-teal/10 px-2 py-0.5 text-xs font-bold text-teal">
                        {t.subject}
                      </span>
                    )}
                    <span className="ml-auto text-xs text-ink/40">
                      加入於 {t.at}
                    </span>
                    <button
                      onClick={() => {
                        if (
                          window.confirm(
                            `確定移除「${t.name}」嗎？\n他將無法再為這個班出題；已出的題組保留、由你管理。`,
                          )
                        )
                          void action.run(
                            () => store.removeCoTeacher(t.id),
                            "協作老師已移除",
                          );
                      }}
                      className="rounded-lg bg-danger/15 px-2 py-1 text-xs font-bold text-danger hover:bg-danger/25"
                    >
                      移除
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
