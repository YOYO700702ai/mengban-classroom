import { useEffect, useState } from "react";
import Panel from "../../components/Panel";
import { store, useStore, type Student } from "../../lib/store";
import { previewRoster, type ImportRow } from "../../lib/workflow";
import WorkflowFeedback, { useAction } from "../../components/WorkflowFeedback";

type Card = { id: string; name: string; seat: number; pin?: string };
type Prepared = ImportRow & { pin: string };
const makePin = () =>
  String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
export default function Students() {
  const s = useStore((s) => s);
  const classId = s.currentClassId!;
  const cls = s.classes.find((c) => c.id === classId)!;
  const [name, setName] = useState("");
  const [seat, setSeat] = useState("");
  const [bulk, setBulk] = useState("");
  const [rows, setRows] = useState<Prepared[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [editName, setEditName] = useState("");
  const [editSeat, setEditSeat] = useState("");
  const [newPin, setNewPin] = useState("");
  const [pins, setPins] = useState<Record<string, string | null>>({});
  const [pinsReady, setPinsReady] = useState(false);
  const [pinsError, setPinsError] = useState(false);
  const [pinsRefresh, setPinsRefresh] = useState(0);
  const [showPins, setShowPins] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setPins({});
    setPinsReady(false);
    setPinsError(false);
    if (!s.classLoading && !s.classError && s.teacher) {
      store
        .getStudentPins(classId)
        .then((result) => {
          if (!cancelled) {
            setPins(result);
            setPinsReady(true);
          }
        })
        .catch(() => {
          if (!cancelled) setPinsError(true);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [
    classId,
    s.teacher?.id,
    s.classLoadedAt,
    s.classLoading,
    s.classError,
    pinsRefresh,
  ]);
  const action = useAction();
  const editAction = useAction();
  const students = s.students
    .filter((st) => showInactive || st.active)
    .sort((a, b) => a.seat - b.seat);
  const prepare = (text: string) =>
    setRows(
      previewRoster(
        text,
        s.students.map((st) => st.seat),
      ).map((r) => ({ ...r, pin: makePin() })),
    );
  const importRows = async () => {
    const valid = rows.filter((r) => !r.error);
    if (!valid.length) return;
    await action.run(async () => {
      const failures: Prepared[] = rows.filter((r) => r.error);
      const created: Card[] = [];
      for (const row of valid) {
        const error = await store.addStudent(
          classId,
          row.name,
          row.seat,
          row.pin,
          row.id,
        );
        if (error) failures.push({ ...row, error });
        else
          created.push({
            id: row.id,
            name: row.name,
            seat: row.seat,
            pin: row.pin,
          });
      }
      setRows(failures);
      setBulk(failures.map((r) => r.raw).join("\n"));
      setName("");
      setSeat("");
      setCards((prev) => [
        ...prev.filter((c) => !created.some((n) => n.id === c.id)),
        ...created,
      ]);
      if (created.length) setSelected(created.map((c) => c.id));
      return failures.length
        ? `成功 ${created.length} 位，${failures.length} 列未完成；失敗列與原操作識別已保留，請修正或重試。`
        : null;
    }, `已新增 ${valid.length} 位學生。PIN 可直接在名冊查看，也能列印登入卡。`);
    setPinsRefresh((value) => value + 1);
  };
  const openCards = () => {
    setCards((prev) =>
      selected.map(
        (id) =>
          (pinsReady ? undefined : prev.find((c) => c.id === id)) ??
          (() => {
            const st = s.students.find((st) => st.id === id)!;
            return {
              id,
              name: st.name,
              seat: st.seat,
              pin: pins[id] ?? undefined,
            };
          })(),
      ),
    );
    sessionStorage.setItem(`cards-opened:${classId}`, "yes");
    setCardsOpen(true);
  };
  const edit = (st: Student) => {
    setEditing(st);
    setEditName(st.name);
    setEditSeat(String(st.seat));
    setNewPin("");
    editAction.setNotice({ text: "", error: false });
  };
  const saveEdit = async () => {
    if (
      !editing ||
      !editName.trim() ||
      !Number.isInteger(Number(editSeat)) ||
      Number(editSeat) < 1 ||
      Number(editSeat) > 999
    )
      return;
    const ok = await editAction.run(
      () =>
        store.updateStudent(editing.id, {
          name: editName.trim(),
          seat: Number(editSeat),
          ...(newPin ? { pin: newPin } : {}),
        }),
      newPin ? "資料與 PIN 已更新，舊登入已失效" : "學生資料已更新",
    );
    if (ok) {
      if (newPin) {
        setCards((prev) => [
          ...prev.filter((c) => c.id !== editing.id),
          {
            id: editing.id,
            name: editName.trim(),
            seat: Number(editSeat),
            pin: newPin,
          },
        ]);
        setSelected([editing.id]);
      } else
        setCards((prev) =>
          prev.map((c) =>
            c.id === editing.id
              ? { ...c, name: editName.trim(), seat: Number(editSeat) }
              : c,
          ),
        );
      setEditing(null);
      setNewPin("");
    }
  };
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel
          title={`學生名冊（在班 ${s.students.filter((st) => st.active).length} 人）`}
        >
          <p className="mb-3 text-sm">
            PIN 直接看，不必修改。要發登入卡，請勾選學生。
          </p>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm no-print">
            <button
              type="button"
              className="rounded-lg border px-3"
              aria-pressed={showPins}
              onClick={() => setShowPins((value) => !value)}
            >
              {showPins ? "隱藏 PIN（投影用）" : "顯示 PIN"}
            </button>
            <button
              type="button"
              className="rounded-lg border px-3"
              onClick={() => setPinsRefresh((value) => value + 1)}
            >
              重新讀取 PIN
            </button>
            <span>僅此班導師可見，請勿投影或公開名冊。</span>
          </div>
          {pinsError && (
            <p role="alert" className="mb-3 text-sm text-danger">
              PIN 暫時讀取失敗，請按「重新讀取 PIN」；不需要重設。
            </p>
          )}
          {pinsReady && students.some((st) => pins[st.id] == null) && (
            <p className="mb-3 rounded-xl bg-sun/20 p-3 text-sm">
              舊版未保存可查看的 PIN。學生用原 PIN 登入一次後，這裡就會顯示；原
              PIN 不會改變。
            </p>
          )}
          <fieldset disabled={action.busy || editAction.busy}>
            <div className="mb-3 flex flex-wrap gap-2">
              <button
                className="rounded-lg border px-3"
                onClick={() =>
                  setSelected(
                    selected.length === students.length
                      ? []
                      : students.map((st) => st.id),
                  )
                }
              >
                {selected.length === students.length ? "取消全選" : "全選"}
              </button>
              <button
                disabled={!selected.length || !pinsReady}
                onClick={openCards}
                className="rounded-lg bg-teal px-3 text-white"
              >
                查看／列印 {selected.length} 張登入卡
              </button>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={showInactive}
                  onChange={(e) => setShowInactive(e.target.checked)}
                />
                顯示停用
              </label>
            </div>
            <ul className="divide-y divide-ink/10">
              {students.map((st) => (
                <li
                  key={st.id}
                  className="flex flex-wrap items-center gap-2 py-3"
                >
                  <label className="flex min-w-0 basis-full items-center gap-2 sm:min-w-40 sm:flex-1 sm:basis-auto">
                    <input
                      type="checkbox"
                      checked={selected.includes(st.id)}
                      onChange={() =>
                        setSelected((prev) =>
                          prev.includes(st.id)
                            ? prev.filter((id) => id !== st.id)
                            : [...prev, st.id],
                        )
                      }
                    />
                    <span className="break-words font-bold">
                      {st.seat} 號 {st.name}
                      {!st.active ? "（停用）" : ""}
                    </span>
                  </label>
                  <span className="text-sm">{st.coins} 幣</span>
                  <div
                    data-pin-display
                    className="no-print min-w-24 rounded-lg bg-white/80 px-3 py-2 text-sm"
                  >
                    <span>PIN：</span>
                    {showPins ? (
                      <strong className="font-mono tracking-wider">
                        {pins[st.id] ??
                          (pinsError
                            ? "讀取失敗"
                            : pinsReady
                              ? "待原 PIN 登入"
                              : "讀取中…")}
                      </strong>
                    ) : (
                      <span>已隱藏</span>
                    )}
                  </div>
                  <button
                    className="rounded-lg border px-3 text-sm"
                    onClick={() => edit(st)}
                  >
                    編輯資料
                  </button>
                  <button
                    className="rounded-lg border px-3 text-sm"
                    onClick={() => {
                      if (
                        window.confirm(
                          st.active
                            ? `停用 ${st.seat} 號學生？會登出其工作階段，所有成果保留。`
                            : `恢復 ${st.seat} 號學生登入？`,
                        )
                      )
                        void action.run(
                          () =>
                            store.updateStudent(st.id, { active: !st.active }),
                          st.active ? "學生已停用，資料保留" : "學生已恢復",
                        );
                    }}
                  >
                    {st.active ? "停用" : "恢復"}
                  </button>
                </li>
              ))}
            </ul>
          </fieldset>
          {!students.length && (
            <p className="py-4 text-ink/60">
              尚無學生，可從新增或批次匯入開始。
            </p>
          )}
          <WorkflowFeedback notice={action.notice} />
          {cards.some((c) => c.pin) && (
            <p className="mt-3 rounded-xl bg-sun/20 p-3 text-sm">
              登入卡已準備好。之後回到名冊，也能再次查看 PIN 或列印。
            </p>
          )}
        </Panel>
        <div className="space-y-5">
          <Panel title="新增一位學生">
            <fieldset disabled={action.busy}>
              <label>
                姓名
                <input
                  value={name}
                  maxLength={50}
                  onChange={(e) => setName(e.target.value)}
                  className="workflow-input"
                />
              </label>
              <label className="mt-3 block">
                座號（留空自動接續）
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={seat}
                  onChange={(e) => setSeat(e.target.value)}
                  className="workflow-input"
                />
              </label>
              <button
                disabled={!name.trim()}
                className="mt-3 w-full rounded-xl bg-teal px-4 text-white"
                onClick={() => {
                  const text = `${name.trim()},${seat}`;
                  setBulk(text);
                  prepare(text);
                }}
              >
                預覽新增
              </button>
            </fieldset>
          </Panel>
          <Panel title="批次匯入名冊">
            <fieldset disabled={action.busy}>
              <label>
                每行：姓名,座號
                <textarea
                  rows={7}
                  value={bulk}
                  onChange={(e) => {
                    setBulk(e.target.value);
                    setRows([]);
                  }}
                  placeholder={"例：\n示範同學,1\n另一位同學,2"}
                  className="workflow-input"
                />
              </label>
              <button
                disabled={!bulk.trim()}
                className="mt-3 w-full rounded-xl border border-tale px-4"
                onClick={() => prepare(bulk)}
              >
                檢查並預覽
              </button>
            </fieldset>
            <p className="mt-3 text-xs text-ink/60">
              支援逗號、全形逗號或 Tab。先檢查座號；不會覆寫既有學生。
            </p>
          </Panel>
        </div>
      </div>
      {rows.length > 0 && (
        <Panel title="匯入預覽">
          <ul className="divide-y divide-ink/10">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-3">
                <span className="flex-1 break-words">
                  {r.seat} 號 {r.name}
                </span>
                <span className={r.error ? "text-danger" : "text-teal"}>
                  {r.error || "可新增"}
                </span>
                {r.error && (
                  <button
                    disabled={action.busy}
                    onClick={() =>
                      setRows((prev) =>
                        prev.map((x) =>
                          x.id === r.id ? { ...x, error: "" } : x,
                        ),
                      )
                    }
                    className="rounded-lg border px-3 text-sm"
                  >
                    保留原識別重試
                  </button>
                )}
              </li>
            ))}
          </ul>
          <button
            disabled={action.busy || rows.every((r) => r.error)}
            onClick={importRows}
            className="mt-3 rounded-xl bg-teal px-5 text-white"
          >
            {action.busy
              ? "匯入中，請稍候…"
              : `確認新增 ${rows.filter((r) => !r.error).length} 位`}
          </button>
        </Panel>
      )}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-student-title"
            className="w-full max-w-md rounded-2xl bg-paper p-5"
          >
            <h2 id="edit-student-title" className="text-xl font-black">
              編輯學生資料
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveEdit();
              }}
              className="mt-4 space-y-3"
            >
              <label className="block">
                姓名
                <input
                  required
                  maxLength={50}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="workflow-input"
                />
              </label>
              <label className="block">
                座號
                <input
                  required
                  type="number"
                  min={1}
                  max={999}
                  value={editSeat}
                  onChange={(e) => setEditSeat(e.target.value)}
                  className="workflow-input"
                />
              </label>
              <label className="block">
                新 PIN（不修改請留空）
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]{4,8}"
                  minLength={4}
                  maxLength={8}
                  autoComplete="new-password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  className="workflow-input"
                />
              </label>
              <button
                type="button"
                className="rounded-lg border px-3"
                onClick={() => setNewPin(makePin())}
              >
                產生新的六位 PIN
              </button>
              <p className="text-sm">
                只要查看 PIN，回名冊即可。只有確定要換 PIN 才填這裡；儲存會讓舊
                PIN 失效並登出舊登入。
              </p>
              <WorkflowFeedback notice={editAction.notice} />
              <div className="flex gap-2">
                <button
                  disabled={editAction.busy}
                  className="rounded-xl bg-teal px-5 text-white"
                >
                  儲存
                </button>
                <button
                  type="button"
                  disabled={editAction.busy}
                  className="rounded-xl border px-5"
                  onClick={() => {
                    setEditing(null);
                    setNewPin("");
                  }}
                >
                  取消
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {cardsOpen && (
        <div className="login-cards fixed inset-0 z-50 overflow-y-auto bg-paper p-4 sm:p-8">
          <div className="no-print mx-auto mb-5 flex max-w-5xl flex-wrap items-center gap-3">
            <h2 className="text-xl font-black">
              登入卡（含私人登入資訊，請個別交給學生）
            </h2>
            <button
              className="rounded-xl bg-teal px-4 text-white"
              onClick={() => window.print()}
            >
              列印登入卡
            </button>
            <button
              className="rounded-xl border px-4"
              onClick={() => setCardsOpen(false)}
            >
              返回名冊
            </button>
          </div>
          <div className="mx-auto grid max-w-5xl gap-4 sm:grid-cols-2">
            {cards
              .filter((c) => selected.includes(c.id))
              .map((c) => (
                <article
                  key={c.id}
                  className="login-card rounded-2xl border-2 border-tale/40 bg-white p-5"
                >
                  <h3 className="text-xl font-black text-board">
                    萌伴物語 · {cls.name}
                  </h3>
                  <p className="my-3 text-lg">
                    {c.seat} 號 · {c.name}
                  </p>
                  <p>
                    班級代碼：<strong>{cls.login_code}</strong>
                  </p>
                  <p>
                    座號：<strong>{c.seat}</strong>
                  </p>
                  <p>
                    PIN：
                    <strong>
                      {c.pin || "沿用原 PIN（舊版未保存，登入一次後可查看）"}
                    </strong>
                  </p>
                  <p className="mt-3 break-all text-sm">
                    {window.location.origin}/student/login?class=
                    {cls.login_code}
                  </p>
                  <p className="mt-3 text-sm text-ink/65">
                    自己的 PIN 不告訴別人。共用電腦使用完請登出。
                  </p>
                </article>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
