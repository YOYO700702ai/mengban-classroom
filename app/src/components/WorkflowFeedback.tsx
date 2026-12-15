import { useRef, useState } from "react";
import { workflowError } from "../lib/workflow";

export function useAction() {
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({ text: "", error: false });
  const run = async (
    action: () => Promise<string | null | undefined>,
    success = "已儲存",
  ) => {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setNotice({ text: "", error: false });
    try {
      const error = await action();
      setNotice({ text: error || success, error: Boolean(error) });
      return !error;
    } catch (error) {
      setNotice({ text: workflowError(error), error: true });
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  return { busy, notice, run, setNotice };
}

export default function WorkflowFeedback({
  notice,
}: {
  notice: { text: string; error: boolean };
}) {
  return notice.text ? (
    <p
      role={notice.error ? "alert" : "status"}
      className={`my-3 rounded-xl border p-3 text-sm font-bold ${notice.error ? "border-danger/30 bg-danger/10 text-danger" : "border-teal/30 bg-teal/10 text-board"}`}
    >
      {notice.text}
    </p>
  ) : null;
}
