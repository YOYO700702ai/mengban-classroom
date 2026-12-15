import { useState } from "react";
import { activeFixture } from "./workflowFixture";
export default function WorkflowTestBar() {
  const [message, setMessage] = useState(
    "隔離驗收模式：所有學生與操作都是假資料，不連線到正式資料庫。",
  );
  return (
    <div className="workflow-ui border-b-2 border-dashed border-teal bg-sun/25 p-2 text-sm">
      <p role="status">{message}</p>
      <div className="mt-1 flex flex-wrap gap-2">
        <button
          className="rounded border px-2"
          onClick={() => {
            if (activeFixture) activeFixture.controls.failNextMutation = true;
            setMessage("下一次送出將模擬失敗，之後可重試。");
          }}
        >
          模擬下次送出失敗
        </button>
        <button
          className="rounded border px-2"
          onClick={() => {
            if (activeFixture) activeFixture.controls.failNextRead = true;
            setMessage("下一次載入將模擬斷線。");
          }}
        >
          模擬下次載入失敗
        </button>
        <button
          className="rounded border px-2"
          onClick={() => {
            if (activeFixture) activeFixture.controls.mutationDelay = 2000;
            setMessage("送出延遲 2 秒，用於檢查重複點擊。");
          }}
        >
          模擬慢速送出
        </button>
      </div>
    </div>
  );
}
