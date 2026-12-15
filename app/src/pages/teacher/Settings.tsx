import { useState } from "react";
import { store, useStore } from "../../lib/store";
import Panel from "../../components/Panel";
import WorkflowFeedback, { useAction } from "../../components/WorkflowFeedback";

export default function Settings() {
  const s = useStore((s) => s);
  const cls = s.classes.find((c) => c.id === s.currentClassId)!;
  const [name, setName] = useState(cls.name);
  const [term, setTerm] = useState(cls.term ?? "");
  const action = useAction();
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Panel title="班級與學期設定">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void action.run(() =>
              store.updateClass(cls.id, {
                name: name.trim(),
                term: term.trim(),
                archived_at: cls.archived_at ?? null,
              }),
            );
          }}
          className="space-y-3"
        >
          <label>
            班級名稱
            <input
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="workflow-input"
            />
          </label>
          <label className="block">
            學期（例如：115 學年度上學期）
            <input
              maxLength={80}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="workflow-input"
            />
          </label>
          <button
            disabled={action.busy || !name.trim()}
            className="rounded-xl bg-teal px-5 text-white"
          >
            儲存設定
          </button>
        </form>
        <WorkflowFeedback notice={action.notice} />
      </Panel>
      <Panel title="學生登入資訊">
        <p>
          班級代碼：
          <strong className="select-all text-xl tracking-widest">
            {cls.login_code}
          </strong>
        </p>
        <p className="mt-3 text-sm">學生登入需要：班級代碼＋座號＋個別 PIN。</p>
      </Panel>
      <Panel title={cls.archived_at ? "恢復班級" : "學期結束：封存班級"}>
        <p className="mb-4">
          封存後保留所有成果，但會暫停學生登入與班級操作。需要時可恢復。
        </p>
        <button
          disabled={action.busy}
          className="rounded-xl border-2 border-tale px-5 font-bold text-tale"
          onClick={async () => {
            if (
              !window.confirm(
                cls.archived_at
                  ? "恢復班級並允許學生登入？"
                  : "封存目前班級並暫停學生登入？所有資料仍會保留。",
              )
            )
              return;
            await action.run(
              () =>
                store.updateClass(cls.id, {
                  name: cls.name,
                  term: cls.term ?? "",
                  archived_at: cls.archived_at
                    ? null
                    : new Date().toISOString(),
                }),
              cls.archived_at ? "班級已恢復" : "班級已封存",
            );
          }}
        >
          {cls.archived_at ? "恢復使用" : "封存此班級"}
        </button>
      </Panel>
    </div>
  );
}
