import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import { Link } from "react-router-dom";
import LineAccountBadge from "../../components/LineAccountBadge";
import { LineApiError, lineApi } from "../../lib/lineApi";
import { useStore } from "../../lib/store";
import { LineBroadcast, LineKeywords } from "./LineMessaging";

const MAX_IMAGE_BYTES = 1024 * 1024;

type ActionType = "none" | "message" | "uri";
type MenuAction = { label: string; type: ActionType; value: string };
type Notice = { kind: "success" | "error" | "info"; text: string } | null;
type ImageInfo = {
  width: number;
  height: number;
  bytes: number;
  mime: "image/png" | "image/jpeg";
};
type PreparedImage = {
  file: File;
  info: ImageInfo;
  objectUrl: string;
  optimized: boolean;
};
type MenuStatus = {
  ok: boolean;
  hasDefault: boolean;
  defaultId?: string | null;
  name?: string | null;
  chatBarText?: string | null;
  error?: string;
};
type PublishResponse = {
  ok: boolean;
  name?: string;
  chatBarText?: string;
  replacedExisting?: boolean;
  error?: string;
};

type PreviewState = {
  classId: string;
  className: string;
  lineConnected?: boolean;
};

const INITIAL_ACTIONS: MenuAction[] = [
  { label: "今日聯絡簿", type: "none", value: "" },
  { label: "班級布告欄", type: "none", value: "" },
  { label: "愛心校園", type: "none", value: "" },
];

const formatBytes = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(0)} KB`;

function validUri(value: string) {
  try {
    const url = new URL(value.trim());
    return ["http:", "https:", "line:", "tel:"].includes(url.protocol);
  } catch {
    return false;
  }
}

function actionError(action: MenuAction) {
  const value = action.value.trim();
  if (action.type === "none") return null;
  if (!action.label.trim() || action.label.trim().length > 20)
    return "無障礙名稱需為 1～20 個字。";
  if (action.type === "message" && (!value || value.length > 300))
    return "傳送文字需為 1～300 個字。";
  if (
    action.type === "uri" &&
    (!value || value.length > 1000 || !validUri(value))
  )
    return "請填入 http、https、line 或 tel 開頭的有效連結。";
  return null;
}

function jpegBlob(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  );
}

async function prepareImage(
  file: File,
  objectUrl: string,
): Promise<PreparedImage> {
  if (!(["image/png", "image/jpeg"] as string[]).includes(file.type))
    throw new Error("只支援 PNG 或 JPEG 圖片。");
  if (file.size < 1 || file.size > 20 * MAX_IMAGE_BYTES)
    throw new Error("原始圖片需小於或等於 20 MB。");

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("無法讀取這張圖片，請改用有效的 PNG 或 JPEG。"));
    image.src = objectUrl;
  });
  const size = { width: image.naturalWidth, height: image.naturalHeight };
  if (size.width < 800 || size.width > 2500)
    throw new Error("圖片寬度需介於 800～2500 px。");
  if (size.height < 250) throw new Error("圖片高度至少需 250 px。");
  if (size.width / size.height < 1.45)
    throw new Error("圖片寬高比至少需 1.45。三格橫式建議使用 2500×843 px。");
  if (file.size <= MAX_IMAGE_BYTES) {
    return {
      file,
      info: { ...size, bytes: file.size, mime: file.type as ImageInfo["mime"] },
      objectUrl,
      optimized: false,
    };
  }

  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context)
    throw new Error("這台裝置無法處理圖片，請改用 1 MB 以下的檔案。");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(image, 0, 0, size.width, size.height);

  let compressed: Blob | null = null;
  for (const quality of [0.9, 0.82, 0.74, 0.66, 0.58, 0.5, 0.42, 0.34]) {
    compressed = await jpegBlob(canvas, quality);
    if (compressed && compressed.size <= MAX_IMAGE_BYTES) break;
  }
  if (!compressed || compressed.size > MAX_IMAGE_BYTES)
    throw new Error("自動壓縮後仍超過 1 MB，請改用較簡潔或較小的圖片。");
  const outputName = file.name.replace(/\.[^.]+$/, "") + "-line.jpg";
  const output = new File([compressed], outputName, { type: "image/jpeg" });
  URL.revokeObjectURL(objectUrl);
  const optimizedUrl = URL.createObjectURL(output);
  return {
    file: output,
    info: { ...size, bytes: output.size, mime: "image/jpeg" },
    objectUrl: optimizedUrl,
    optimized: true,
  };
}

export default function LineFeatures({ preview }: { preview?: PreviewState }) {
  const liveClassId = useStore((state) => state.currentClassId);
  const liveClass = useStore((state) =>
    state.classes.find((item) => item.id === state.currentClassId),
  );
  const liveConnected = useStore((state) => state.lineConnected);
  const classId = preview?.classId ?? liveClassId ?? "";
  const className = preview?.className ?? liveClass?.name ?? "目前班級";
  const lineConnected = preview?.lineConnected ?? liveConnected;
  const role = preview ? "owner" : (liveClass?.role ?? "owner");
  const interactiveFixture = import.meta.env.DEV && ["localhost", "127.0.0.1"].includes(location.hostname)
    && location.pathname === "/dev/line-messaging-preview" && new URLSearchParams(location.search).get("fixture") === "workflow";

  const inputRef = useRef<HTMLInputElement>(null);
  const activeClassRef = useRef(classId);
  const statusRequestRef = useRef(0);
  const imageRequestRef = useRef(0);
  activeClassRef.current = classId;
  const [tab, setTab] = useState<"menu" | "broadcast" | "keywords">("menu");
  const [file, setFile] = useState<File | null>(null);
  const [imageInfo, setImageInfo] = useState<ImageInfo | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [actions, setActions] = useState<MenuAction[]>(INITIAL_ACTIONS);
  const [menuName, setMenuName] = useState(`${className}三格選單`);
  const [chatBarText, setChatBarText] = useState("班級選單");
  const [notice, setNotice] = useState<Notice>(null);
  const [status, setStatus] = useState<MenuStatus | null>(
    preview ? { ok: true, hasDefault: false } : null,
  );
  const [statusLoading, setStatusLoading] = useState(false);
  const [preparingImage, setPreparingImage] = useState(false);
  const [publishing, setPublishing] = useState(false);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  useEffect(
    () => () => {
      imageRequestRef.current += 1;
    },
    [],
  );

  useEffect(() => {
    statusRequestRef.current += 1;
    imageRequestRef.current += 1;
    setFile(null);
    setImageInfo(null);
    setPreviewUrl(null);
    setNotice(null);
    setPreparingImage(false);
    setActions(INITIAL_ACTIONS);
    setMenuName(`${className}三格選單`);
  }, [classId, className]);

  const loadStatus = useCallback(async () => {
    if (preview || !lineConnected || !classId) return;
    const requestId = ++statusRequestRef.current;
    setStatusLoading(true);
    setStatus(null);
    try {
      const result = await lineApi<MenuStatus>(
        `/api/line/rich-menu?c=${encodeURIComponent(classId)}`,
      );
      if (
        requestId !== statusRequestRef.current ||
        classId !== activeClassRef.current
      )
        return;
      setStatus(result);
    } catch {
      if (
        requestId !== statusRequestRef.current ||
        classId !== activeClassRef.current
      )
        return;
      setStatus({
        ok: false,
        hasDefault: false,
        error: "暫時無法讀取 LINE 目前的圖文選單，請稍後重試。",
      });
    } finally {
      if (
        requestId === statusRequestRef.current &&
        classId === activeClassRef.current
      )
        setStatusLoading(false);
    }
  }, [classId, lineConnected, preview]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const validationErrors = useMemo(() => actions.map(actionError), [actions]);
  const activeActions = actions.filter((action) => action.type !== "none");
  const statusReady = Boolean(preview || status?.ok === true);
  const readyToPublish = Boolean(
    file &&
    imageInfo &&
    activeActions.length > 0 &&
    validationErrors.every((error) => !error) &&
    menuName.trim() &&
    menuName.trim().length <= 300 &&
    chatBarText.trim() &&
    chatBarText.trim().length <= 14 &&
    statusReady &&
    !preparingImage,
  );

  const chooseFile = async (selected: File | null) => {
    if (!selected || publishing) return;
    const requestId = ++imageRequestRef.current;
    const objectUrl = URL.createObjectURL(selected);
    setFile(null);
    setImageInfo(null);
    setPreviewUrl(null);
    setPreparingImage(true);
    setNotice({ kind: "info", text: "正在檢查圖片並準備 LINE 可用版本…" });
    try {
      const prepared = await prepareImage(selected, objectUrl);
      if (requestId !== imageRequestRef.current) {
        URL.revokeObjectURL(prepared.objectUrl);
        return;
      }
      setFile(prepared.file);
      setImageInfo(prepared.info);
      setPreviewUrl(prepared.objectUrl);
      setPreparingImage(false);
      setNotice({
        kind: "success",
        text: prepared.optimized
          ? "圖片已自動壓縮，可預覽後發布。"
          : "圖片可用，尚未發布。",
      });
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      if (requestId !== imageRequestRef.current) return;
      setPreparingImage(false);
      setFile(null);
      setImageInfo(null);
      setPreviewUrl(null);
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "圖片無法讀取。",
      });
    }
  };

  const dropFile = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (publishing) return;
    void chooseFile(event.dataTransfer.files?.[0] ?? null);
  };

  const updateAction = (index: number, patch: Partial<MenuAction>) => {
    if (publishing) return;
    setActions((current) =>
      current.map((action, actionIndex) =>
        actionIndex === index ? { ...action, ...patch } : action,
      ),
    );
    setNotice(null);
  };

  const publish = async () => {
    if (!file || !readyToPublish || !classId || preview) {
      if (preview)
        setNotice({
          kind: "info",
          text: "預覽頁不會連到 LINE，也不會送出任何資料。",
        });
      return;
    }
    const replacing = Boolean(status?.hasDefault);
    const confirmed = window.confirm(
      replacing
        ? `這會把「${className}」LINE 官方帳號目前的預設圖文選單，切換成這張新選單。確定發布嗎？`
        : `這會把這張圖文選單發布到「${className}」連動的 LINE 官方帳號，並設為預設。確定發布嗎？`,
    );
    if (!confirmed) return;

    setPublishing(true);
    const targetClassId = classId;
    setNotice({
      kind: "info",
      text: "正在發布到 LINE…",
    });
    try {
      const form = new FormData();
      form.append("image", file);
      form.append("menuName", menuName.trim());
      form.append("chatBarText", chatBarText.trim());
      form.append("expectedDefaultId", status?.defaultId ?? "");
      form.append(
        "actions",
        JSON.stringify(
          actions.map((action) => ({
            label: action.label.trim(),
            type: action.type,
            value: action.value.trim(),
          })),
        ),
      );
      await lineApi<PublishResponse>(
        `/api/line/rich-menu?c=${encodeURIComponent(targetClassId)}`,
        { method: "POST", body: form },
      );
      if (targetClassId !== activeClassRef.current) return;
      setNotice({
        kind: "success",
        text: "已設為 LINE 預設選單。",
      });
      await loadStatus();
    } catch (error) {
      if (targetClassId !== activeClassRef.current) return;
      if (
        error instanceof LineApiError &&
        ["request_timeout", "network_error", "invalid_response"].includes(
          error.code,
        )
      ) {
        setNotice({
          kind: "error",
          text: "發布結果待確認，請重新查詢 LINE 選單狀態。",
        });
      } else {
        setNotice({
          kind: "error",
          text:
            error instanceof LineApiError
              ? error.message
              : "發布失敗，請稍後重試。",
        });
      }
    } finally {
      setPublishing(false);
    }
  };

  if (role !== "owner") {
    return (
      <p className="mx-auto mt-16 max-w-md rounded-2xl bg-white/80 p-6 text-center text-ink/55">
        LINE 控制由導師管理，協作老師不需要操作這一頁。
      </p>
    );
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <div>
        <p className="text-xs font-black uppercase tracking-[0.24em] text-teal">
          LINE Control
        </p>
        <h1 className="mt-1 text-2xl font-black text-board">LINE 控制</h1>
        <p className="mt-1 text-sm text-ink/55">
          目前班級：<b className="text-ink/75">{className}</b>
        </p>
      </div>

      {preview ? (
        <div className="rounded-2xl border border-teal/20 bg-white p-4 text-sm text-ink/65 shadow-sm">
          {interactiveFixture ? "本機測試：假帳號與假資料，操作不會送到 LINE。" : "預覽模式，無法發送。"}
        </div>
      ) : (
        <LineAccountBadge />
      )}

      <div className="flex flex-wrap gap-2 border-b border-ink/10" aria-label="LINE 控制分頁">
        {([["menu", "圖文選單"], ["broadcast", "主動公告"], ["keywords", "自訂回覆"]] as const).map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} disabled={publishing || (!lineConnected && !preview)} onClick={() => setTab(id)}
            className={`min-h-11 rounded-t-xl px-4 py-2 text-sm font-black disabled:opacity-40 ${tab === id ? "bg-board text-white" : "bg-white/70 text-ink/55"}`}>
            {label}
          </button>
        ))}
      </div>

      <div hidden={tab !== "menu"}>
        <>
          {!lineConnected && !preview ? (
            <div className="rounded-2xl border border-sun/60 bg-white p-6 text-center shadow-sm">
              <p className="font-black text-board">請先完成 LINE 連動</p>
              <Link
                to="/teacher/line"
                className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-tale px-5 py-2 font-black text-white"
              >
                前往連動 LINE
              </Link>
            </div>
          ) : (
            <>
              <section className="rounded-2xl border border-ink/10 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-black text-board">
                      1. 上傳三格選單圖片
                    </h2>
                    <p className="mt-1 text-sm text-ink/55">
                      PNG／JPEG，建議 2500×843 px；超過 1 MB 自動壓縮。
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-ink/5 px-3 py-2 text-xs font-bold text-ink/55">
                    {statusLoading
                      ? "正在讀取 LINE 狀態…"
                      : status?.ok === false
                        ? "暫時無法確認 LINE 選單狀態"
                        : status?.hasDefault
                          ? `LINE 目前已有預設選單${status.name ? `：${status.name}` : ""}`
                          : "LINE 目前沒有 API 預設選單"}
                    {status?.ok === false && (
                      <button
                        type="button"
                        onClick={() => void loadStatus()}
                        className="min-h-9 rounded-lg border border-ink/15 bg-white px-3 text-xs font-black text-tale"
                      >
                        重新查詢
                      </button>
                    )}
                  </div>
                </div>

                <input
                  ref={inputRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  disabled={publishing}
                  className="hidden"
                  onClick={(event) => {
                    event.currentTarget.value = "";
                  }}
                  onChange={(event) =>
                    void chooseFile(event.target.files?.[0] ?? null)
                  }
                />
                <div
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={dropFile}
                  className="mt-4 rounded-2xl border-2 border-dashed border-teal/35 bg-teal/5 p-5 text-center"
                >
                  <button
                    type="button"
                    disabled={publishing}
                    onClick={() => inputRef.current?.click()}
                    className="min-h-11 rounded-xl bg-teal px-5 py-2 font-black text-white shadow-sm hover:brightness-95 disabled:cursor-wait disabled:opacity-50"
                  >
                    {preparingImage ? "圖片處理中…可改選" : "選擇選單圖檔"}
                  </button>
                  <p className="mt-2 text-xs text-ink/45">
                    可拖曳圖片到這裡。
                  </p>
                  <button
                    type="button"
                    disabled={publishing || preparingImage}
                    className="mt-3 min-h-11 rounded-xl border border-teal/40 px-4 font-bold text-teal"
                    onClick={async () => {
                      const requestedClass = classId;
                      try {
                        const response = await fetch(
                          "/assets/line/chalkboard-three-panel.jpg",
                        );
                        if (!response.ok) throw new Error("image unavailable");
                        const blob = await response.blob();
                        if (activeClassRef.current !== requestedClass) return;
                        await chooseFile(
                          new File([blob], "chalkboard-three-panel.jpg", {
                            type: "image/jpeg",
                          }),
                        );
                      } catch {
                        if (activeClassRef.current === requestedClass)
                          setNotice({
                            kind: "error",
                            text: "範本圖片載入失敗，請重試或上傳自己的圖檔。",
                          });
                      }
                    }}
                  >
                    使用黑板粉筆三格範本圖
                  </button>
                  {file && imageInfo && (
                    <p className="mt-3 text-sm font-bold text-teal">
                      {file.name} · {imageInfo.width}×{imageInfo.height} px ·{" "}
                      {formatBytes(imageInfo.bytes)}
                    </p>
                  )}
                </div>

                <div className="mt-5 overflow-hidden rounded-2xl border-4 border-[#70523b] bg-[#173b32] shadow-inner">
                  <div
                    className="relative w-full"
                    style={{
                      aspectRatio: imageInfo
                        ? `${imageInfo.width} / ${imageInfo.height}`
                        : "2500 / 843",
                    }}
                  >
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="三格 LINE 圖文選單預覽"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center px-6 text-center text-sm font-bold text-white/65">
                        <span className="sm:hidden">三格選單預覽</span>
                        <span className="hidden sm:inline">
                          選擇圖片後，這裡會顯示三格切分位置。
                        </span>
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-0 grid grid-cols-3">
                      {actions.map((action, index) => (
                        <div
                          key={index}
                          className={`flex items-end border-white/70 pb-2 ${index > 0 ? "border-l-2" : ""}`}
                        >
                          <span className="mx-auto rounded-full bg-black/65 px-2.5 py-1 text-[10px] font-bold text-white sm:text-xs">
                            {index + 1} ·{" "}
                            {action.type === "none"
                              ? "未設定"
                              : action.label || "未命名"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-ink/10 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-black text-board">
                  2. 設定三格點擊動作
                </h2>
                <p className="mt-1 text-sm text-ink/55">
                  純裝飾格請選「暫不設定」。
                </p>
                <button
                  type="button"
                  disabled={publishing}
                  className="mt-3 rounded-xl border border-teal px-4 py-2 font-bold text-teal"
                  onClick={() => {
                    setActions([
                      {
                        label: "今日聯絡簿",
                        type: "message",
                        value: "今日聯絡簿",
                      },
                      {
                        label: "班級布告欄",
                        type: "message",
                        value: "班級布告欄",
                      },
                      { label: "愛心校園", type: "none", value: "" },
                    ]);
                    setNotice({
                      kind: "info",
                      text: "已套用常用動作，尚未發布。",
                    });
                  }}
                >
                  套用班級常用選單動作
                </button>
                <div className="mt-4 grid gap-4 lg:grid-cols-3">
                  {actions.map((action, index) => {
                    const error = validationErrors[index];
                    return (
                      <div
                        key={index}
                        className="rounded-2xl border border-ink/10 bg-paper/45 p-4"
                      >
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-board text-xs font-black text-white">
                            {index + 1}
                          </span>
                          <input
                            value={action.label}
                            maxLength={20}
                            disabled={publishing}
                            onChange={(event) =>
                              updateAction(index, { label: event.target.value })
                            }
                            aria-label={`第 ${index + 1} 格無障礙名稱`}
                            className="min-w-0 flex-1 rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm font-bold text-ink disabled:cursor-wait disabled:opacity-60"
                          />
                        </div>
                        <label
                          className="mt-3 block text-xs font-bold text-ink/55"
                          htmlFor={`action-type-${index}`}
                        >
                          點擊後
                        </label>
                        <select
                          id={`action-type-${index}`}
                          value={action.type}
                          disabled={publishing}
                          onChange={(event) =>
                            updateAction(index, {
                              type: event.target.value as ActionType,
                              value: "",
                            })
                          }
                          className="mt-1 min-h-11 w-full rounded-xl border-2 border-ink/10 bg-white px-3 text-sm font-bold text-ink disabled:cursor-wait disabled:opacity-60"
                        >
                          <option value="none">暫不設定／純裝飾</option>
                          <option value="message">傳送文字到聊天室</option>
                          <option value="uri">開啟連結</option>
                        </select>
                        {action.type !== "none" && (
                          <>
                            <label
                              className="mt-3 block text-xs font-bold text-ink/55"
                              htmlFor={`action-value-${index}`}
                            >
                              {action.type === "message"
                                ? "要傳送的文字"
                                : "要開啟的網址"}
                            </label>
                            <input
                              id={`action-value-${index}`}
                              value={action.value}
                              maxLength={action.type === "message" ? 300 : 1000}
                              disabled={publishing}
                              onChange={(event) =>
                                updateAction(index, {
                                  value: event.target.value,
                                })
                              }
                              placeholder={
                                action.type === "message"
                                  ? "例如：公告"
                                  : "https://…"
                              }
                              className={`mt-1 min-h-11 w-full rounded-xl border-2 bg-white px-3 text-sm text-ink disabled:cursor-wait disabled:opacity-60 ${error ? "border-danger/55" : "border-ink/10"}`}
                            />
                          </>
                        )}
                        {error && (
                          <p className="mt-2 text-xs font-bold text-danger">
                            {error}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-2xl border border-ink/10 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-black text-board">3. 確認並發布</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-bold text-ink/65">
                    選單管理名稱
                    <input
                      value={menuName}
                      maxLength={300}
                      disabled={publishing}
                      onChange={(event) => setMenuName(event.target.value)}
                      className="mt-1 min-h-11 w-full rounded-xl border-2 border-ink/10 px-3 text-ink disabled:cursor-wait disabled:opacity-60"
                    />
                  </label>
                  <label className="text-sm font-bold text-ink/65">
                    聊天室下方按鈕文字
                    <input
                      value={chatBarText}
                      maxLength={14}
                      disabled={publishing}
                      onChange={(event) => setChatBarText(event.target.value)}
                      className="mt-1 min-h-11 w-full rounded-xl border-2 border-ink/10 px-3 text-ink disabled:cursor-wait disabled:opacity-60"
                    />
                  </label>
                </div>
                <div className="mt-4 rounded-xl bg-sun/15 px-4 py-3 text-sm leading-relaxed text-ink/65">
                  發布後立即替換目前預設選單。
                </div>
                {notice && (
                  <p
                    className={`mt-4 rounded-xl px-4 py-3 text-sm font-bold ${notice.kind === "success" ? "bg-teal/10 text-teal" : notice.kind === "error" ? "bg-danger/10 text-danger" : "bg-tale/10 text-tale"}`}
                    role="status"
                  >
                    {notice.text}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={!readyToPublish || publishing}
                    onClick={() => void publish()}
                    className="min-h-12 rounded-xl bg-tale px-6 py-3 font-black text-white shadow-sm transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    {publishing
                      ? "正在發布…"
                      : status?.hasDefault
                        ? "確認並更換 LINE 選單"
                        : "確認並發布到 LINE"}
                  </button>
                  {preparingImage ? (
                    <span className="text-xs text-ink/45">
                      圖片處理完成後才能發布。
                    </span>
                  ) : !statusReady ? (
                    <span className="text-xs text-ink/45">
                      請先更新 LINE 選單狀態。
                    </span>
                  ) : !file ? (
                    <span className="text-xs text-ink/45">
                      請先選擇符合規格的圖片。
                    </span>
                  ) : activeActions.length === 0 ? (
                    <span className="text-xs text-ink/45">
                      至少設定一格點擊動作。
                    </span>
                  ) : null}
                </div>
              </section>
            </>
          )}
        </>
      </div>
      {(lineConnected || preview) && <>
        <div hidden={tab !== "broadcast"}><LineBroadcast key={`broadcast:${classId}`} classId={classId} className={className} preview={Boolean(preview) && !interactiveFixture} /></div>
        <div hidden={tab !== "keywords"}><LineKeywords key={`keywords:${classId}`} classId={classId} className={className} preview={Boolean(preview) && !interactiveFixture} /></div>
      </>}
    </div>
  );
}
