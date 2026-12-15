import { useState } from "react";
import PageShell from "../../components/PageShell";
import CoinBadge from "../../components/CoinBadge";
import { useStore, store, COIN_NAME } from "../../lib/store";
import type { ClassQuiz, QuizScore } from "../../lib/store";
import { isPastDue } from "../../lib/workflow";
import WorkflowFeedback, { useAction } from "../../components/WorkflowFeedback";

const LETTERS = ["A", "B", "C", "D"];

export default function StudentTasks() {
  const myReports = useStore((s) => s.myReports);
  const myQuizAttempts = useStore((s) => s.myQuizAttempts);
  const paid = useStore((s) => s.myRewardGranted);
  const [history, setHistory] = useState(false);
  const action = useAction();
  const [busyId, setBusyId] = useState<string | null>(null); // 防連點
  // 已領取（claimed）的任務從版面消失
  const tasks = useStore((s) => s.classTasks).filter((t) =>
    history
      ? myReports[t.id] === "claimed"
      : myReports[t.id] !== "claimed" &&
        (t.status === "open" || myReports[t.id] === "approved"),
  );
  // 題組：領取獎勵後才消失；已作答未領取的會顯示成績卡
  const quizzes = useStore((s) => s.classQuizzes).filter((q) =>
    history ? myQuizAttempts[q.id]?.claimed : !myQuizAttempts[q.id]?.claimed,
  );

  // 答題視窗
  const [activeQuiz, setActiveQuiz] = useState<ClassQuiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  // 閱卷視窗（交卷後、或按「看考卷」）
  const [review, setReview] = useState<{
    quiz: ClassQuiz;
    score: QuizScore;
  } | null>(null);

  const claim = async (taskId: string) => {
    if (busyId) return;
    setBusyId(taskId);
    await action.run(() => store.claimTask(taskId), "獎勵已領取");
    setBusyId(null);
  };

  const openQuiz = (q: ClassQuiz) => {
    setActiveQuiz(q);
    setAnswers({});
  };

  const submit = async () => {
    if (!activeQuiz || submitting) return;
    setSubmitting(true);
    const r = await store.submitQuiz(activeQuiz.id, answers);
    setSubmitting(false);
    if (r) {
      setReview({ quiz: activeQuiz, score: r }); // 交卷後直接進閱卷
      setActiveQuiz(null);
    }
  };

  const openReview = async (q: ClassQuiz) => {
    if (busyId) return;
    setBusyId(q.id);
    const r = await store.quizReview(q.id);
    setBusyId(null);
    if (r) setReview({ quiz: q, score: r });
  };

  const claimQuiz = async (quizId: string) => {
    if (busyId) return;
    setBusyId(quizId);
    const ok = await store.claimQuiz(quizId);
    setBusyId(null);
    if (ok) setReview(null); // 領完考卷消失
  };

  const allAnswered = activeQuiz
    ? activeQuiz.questions.every((q) => answers[q.id] !== undefined)
    : false;
  const empty = tasks.length === 0 && quizzes.length === 0;

  return (
    <PageShell title="任務與學習回顧">
      <div className="mb-4 flex gap-2">
        <button
          aria-pressed={!history}
          onClick={() => setHistory(false)}
          className={`rounded-xl px-4 ${!history ? "bg-tale text-white" : "bg-paper border"}`}
        >
          待完成／待領取
        </button>
        <button
          aria-pressed={history}
          onClick={() => setHistory(true)}
          className={`rounded-xl px-4 ${history ? "bg-tale text-white" : "bg-paper border"}`}
        >
          完成回顧
        </button>
      </div>
      <WorkflowFeedback notice={action.notice} />
      {empty ? (
        <div className="mx-auto max-w-md rounded-3xl border-[3px] border-dashed border-[#caa46a] bg-[#fff7e6]/70 p-10 text-center shadow-sm">
          <p className="text-4xl">📜</p>
          <p className="mt-2 font-bold text-ink/55">
            {history
              ? "完成並領取後，紀錄會留在這裡。"
              : "目前沒有待完成或待領取任務。"}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {/* 題庫任務卡（答題） */}
          {quizzes.map((z) => {
            const att = myQuizAttempts[z.id]; // undefined＝還沒作答；有值＝已作答未領取
            return (
              <article
                key={z.id}
                className="relative flex flex-col gap-2 rounded-2xl border-[3px] border-[#5f9ea0] bg-gradient-to-b from-[#f0fbf9] to-[#d9f0ec] p-5 pt-7 shadow-[0_10px_22px_rgba(40,110,100,.2)] transition hover:-translate-y-0.5"
              >
                <span className="absolute left-1/2 top-3 h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-teal shadow ring-2 ring-white/80" />
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-teal px-2.5 py-0.5 text-xs font-black tracking-wider text-white shadow-sm">
                    答題
                  </span>
                  <span className="flex items-center rounded-full bg-sun/25 px-2 py-0.5 ring-1 ring-sun/50">
                    <CoinBadge amount={z.reward} size="sm" />
                  </span>
                </div>
                <h3 className="text-lg font-black leading-snug text-ink">
                  {z.title}
                </h3>
                {att ? (
                  <p className="text-sm font-bold text-board">
                    已作答：答對 {att.correct}/{att.total} 題
                  </p>
                ) : (
                  <p className="text-sm text-ink/60">
                    共 {z.questions.length} 題選擇題，依答對率獲得{COIN_NAME}
                  </p>
                )}
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-dashed border-ink/15 pt-3">
                  {att ? (
                    <>
                      <button
                        onClick={() => openReview(z)}
                        disabled={busyId === z.id}
                        className="rounded-full border-2 border-teal/50 bg-white/80 px-3 py-1.5 text-xs font-black text-teal hover:bg-teal/10 disabled:opacity-50"
                      >
                        📖 看考卷
                      </button>
                      {!att.claimed && (
                        <button
                          onClick={() => claimQuiz(z.id)}
                          disabled={busyId === z.id}
                          className="animate-pulse rounded-full bg-teal px-3.5 py-1.5 text-xs font-black text-white shadow-sm transition hover:animate-none hover:brightness-105 disabled:opacity-50"
                        >
                          {busyId === z.id
                            ? "處理中…"
                            : `🎁 領取 +${att.earned}`}
                        </button>
                      )}
                      {att.claimed && (
                        <span className="text-sm font-bold text-teal">
                          已領取 {att.earned} 幣
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="text-xs text-ink/45">每人限答一次</span>
                      <button
                        onClick={() => openQuiz(z)}
                        className="rounded-full bg-teal px-3.5 py-1.5 text-xs font-black text-white shadow-sm transition hover:brightness-105"
                      >
                        ✏️ 開始答題
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}

          {/* 一般懸賞任務卡 */}
          {tasks.map((t) => {
            const status = myReports[t.id]; // undefined / pending / approved / rejected
            return (
              <article
                key={t.id}
                className="relative flex flex-col gap-2 rounded-2xl border-[3px] border-[#c39a5e] bg-gradient-to-b from-[#fff8ea] to-[#fbe7c2] p-5 pt-7 shadow-[0_10px_22px_rgba(120,80,30,.2)] transition hover:-translate-y-0.5"
              >
                <span className="absolute left-1/2 top-3 h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-danger shadow ring-2 ring-white/80" />
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-tale px-2.5 py-0.5 text-xs font-black tracking-wider text-white shadow-sm">
                    懸賞
                  </span>
                  <span className="flex items-center rounded-full bg-sun/25 px-2 py-0.5 ring-1 ring-sun/50">
                    <CoinBadge amount={t.reward} size="sm" />
                  </span>
                </div>
                <h3 className="text-lg font-black leading-snug text-ink">
                  {t.title}
                </h3>
                {t.desc && <p className="text-sm text-ink/60">{t.desc}</p>}
                <div className="mt-auto flex items-center justify-between border-t border-dashed border-ink/15 pt-3">
                  <span className="text-xs text-ink/45">截止 {t.due}</span>
                  {status === "claimed" ? (
                    <span className="text-sm font-bold text-teal">
                      已完成・已領取
                    </span>
                  ) : status === "approved" ? (
                    <button
                      onClick={() => claim(t.id)}
                      disabled={busyId === t.id}
                      className="animate-pulse rounded-full bg-teal px-3.5 py-1.5 text-xs font-black text-white shadow-sm transition hover:animate-none hover:brightness-105 disabled:opacity-50"
                    >
                      {busyId === t.id
                        ? "領取中…"
                        : paid[t.id]
                          ? "確認完成（獎勵已入帳）"
                          : `🎁 領取賞金 +${t.reward}`}
                    </button>
                  ) : status === "pending" ? (
                    <span className="-rotate-2 rounded-full border-2 border-sun bg-sun/15 px-3.5 py-1.5 text-xs font-black text-tale">
                      ⏳ 待老師審核
                    </span>
                  ) : (
                    <button
                      disabled={
                        action.busy || isPastDue(t.dueOn) || t.status !== "open"
                      }
                      onClick={() =>
                        action.run(
                          () => store.reportTask(t.id),
                          "已回報，等待老師審核",
                        )
                      }
                      className="rounded-full bg-tale px-3.5 py-1.5 text-xs font-black text-white shadow-sm transition hover:brightness-105"
                    >
                      {isPastDue(t.dueOn)
                        ? "已截止，請請老師協助"
                        : status === "rejected"
                          ? "被退回，再回報"
                          : "我完成了"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 答題視窗 */}
      {activeQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-3xl bg-paper shadow-2xl">
            <div className="flex items-center gap-2 border-b border-ink/10 px-6 py-4">
              <h3 className="flex-1 text-lg font-black text-board">
                ✏️ {activeQuiz.title}
              </h3>
              <button
                onClick={() => setActiveQuiz(null)}
                className="text-sm font-bold text-ink/40 hover:text-ink/70"
              >
                ✕ 放棄
              </button>
            </div>
            <div className="flex flex-1 flex-col gap-5 overflow-auto px-6 py-4">
              {activeQuiz.questions.map((q, i) => (
                <div key={q.id}>
                  <p className="mb-2 font-black text-ink">
                    {i + 1}. {q.body}
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {q.options.map((opt, oi) => {
                      const on = answers[q.id] === oi;
                      return (
                        <button
                          key={oi}
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, [q.id]: oi }))
                          }
                          className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left text-sm font-bold transition ${
                            on
                              ? "border-teal bg-teal/15 text-board"
                              : "border-ink/15 bg-white/70 text-ink hover:bg-sun/15"
                          }`}
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black ${on ? "bg-teal text-white" : "bg-ink/10 text-ink/50"}`}
                          >
                            {LETTERS[oi]}
                          </span>
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-ink/10 px-6 py-4">
              <button
                onClick={submit}
                disabled={!allAnswered || submitting}
                className="w-full rounded-xl bg-teal py-2.5 font-black text-white shadow hover:brightness-105 disabled:opacity-40"
              >
                {submitting
                  ? "交卷中…"
                  : allAnswered
                    ? "交卷"
                    : `還有 ${activeQuiz.questions.filter((q) => answers[q.id] === undefined).length} 題沒作答`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 閱卷視窗：逐題對錯＋正解，領取後考卷消失 */}
      {review && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-3xl bg-paper shadow-2xl">
            <div className="border-b border-ink/10 px-6 py-4 text-center">
              <p className="text-3xl">
                {review.score.correct === review.score.total
                  ? "🏆"
                  : review.score.correct > 0
                    ? "🎉"
                    : "💪"}
              </p>
              <h3 className="mt-1 text-lg font-black text-board">
                {review.quiz.title}：答對 {review.score.correct} /{" "}
                {review.score.total} 題
              </h3>
              <p className="text-sm text-ink/60">
                看看下面的閱卷，哪裡對哪裡錯！
              </p>
            </div>
            <div className="flex flex-1 flex-col gap-5 overflow-auto px-6 py-4">
              {review.quiz.questions.map((q, i) => {
                const r = review.score.review.find((x) => x.q === q.id);
                const isRight = r && r.your === r.correct;
                return (
                  <div key={q.id}>
                    <p className="mb-2 font-black text-ink">
                      <span
                        className={`mr-1.5 rounded-full px-2 py-0.5 text-xs text-white ${isRight ? "bg-teal" : "bg-danger"}`}
                      >
                        {isRight ? "✓ 答對" : "✗ 答錯"}
                      </span>
                      {i + 1}. {q.body}
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {q.options.map((opt, oi) => {
                        const isCorrect = r?.correct === oi;
                        const isYourWrong = r?.your === oi && !isCorrect;
                        return (
                          <div
                            key={oi}
                            className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-bold ${
                              isCorrect
                                ? "border-teal bg-teal/15 text-board"
                                : isYourWrong
                                  ? "border-danger bg-danger/10 text-danger"
                                  : "border-ink/10 bg-white/60 text-ink/60"
                            }`}
                          >
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                                isCorrect
                                  ? "bg-teal text-white"
                                  : isYourWrong
                                    ? "bg-danger text-white"
                                    : "bg-ink/10 text-ink/50"
                              }`}
                            >
                              {LETTERS[oi]}
                            </span>
                            <span className="flex-1">{opt}</span>
                            {isCorrect && (
                              <span className="shrink-0 text-xs font-black text-teal">
                                ✓ 正確答案
                              </span>
                            )}
                            {isYourWrong && (
                              <span className="shrink-0 text-xs font-black text-danger">
                                你的答案
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-col gap-2 border-t border-ink/10 px-6 py-4">
              {!myQuizAttempts[review.quiz.id]?.claimed && (
                <button
                  onClick={() => claimQuiz(review.quiz.id)}
                  disabled={busyId === review.quiz.id}
                  className="w-full rounded-xl bg-tale py-2.5 font-black text-white shadow hover:brightness-105 disabled:opacity-50"
                >
                  {busyId === review.quiz.id
                    ? "領取中…"
                    : `🎁 領取 ${review.score.earned} ${COIN_NAME}（保留學習回顧）`}
                </button>
              )}
              <button
                onClick={() => setReview(null)}
                className="text-sm font-bold text-ink/45 hover:text-ink/70"
              >
                關閉閱卷
              </button>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
