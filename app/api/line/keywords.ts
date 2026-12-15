import { ControlError, bodyJson, classIdFrom, database, failure, integer, json, normalizeKeyword, record, requireOwner, reservedKeyword, rpc, text } from "../../server/line/control.js";
import { validClassId } from "../../server/line/upstream.js";

type KeywordRow = { id: string; keyword: string; normalized_keyword: string; reply_text: string; is_enabled: boolean };

async function readState(classId: string) {
  // Read revision on both sides so a concurrent save cannot label stale rows as the latest revision.
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = await database<Array<{ revision: number }>>(`line_keyword_sets?class_id=eq.${classId}&select=revision`);
    const rows = await database<KeywordRow[]>(`line_keyword_replies?class_id=eq.${classId}&select=id,keyword,normalized_keyword,reply_text,is_enabled&order=created_at.asc,id.asc`);
    const after = await database<Array<{ revision: number }>>(`line_keyword_sets?class_id=eq.${classId}&select=revision`);
    if (!Array.isArray(before) || !Array.isArray(after) || !Array.isArray(rows)) throw new ControlError(503, "database_invalid", "自訂回覆資料格式不完整。");
    const revision = after[0]?.revision ?? 0;
    if (integer(revision) === null) throw new ControlError(503, "database_invalid", "自訂回覆資料格式不完整。");
    if ((before[0]?.revision ?? 0) !== revision) continue;
    return { ok: true, revision, keywords: rows.map(row => ({ id: row.id, keyword: row.keyword, replyText: row.reply_text, enabled: row.is_enabled })) };
  }
  throw new ControlError(409, "revision_conflict", "另一個視窗正在更新自訂回覆，請重新載入後再試。");
}

function validate(value: unknown) {
  if (!Array.isArray(value) || value.length > 20) throw new ControlError(400, "keywords_invalid", "自訂回覆最多 20 條。");
  const ids = new Set<string>();
  const names = new Set<string>();
  return value.map(item => {
    const row = record(item);
    if (!row) throw new ControlError(400, "keywords_invalid", "自訂回覆格式不正確。");
    const id = text(row.id), keyword = text(row.keyword), replyText = text(row.replyText);
    const normalized = normalizeKeyword(keyword);
    if (!validClassId(id) || ids.has(id)) throw new ControlError(400, "keyword_id_invalid", "自訂回覆識別碼不正確或重複。");
    if (!keyword || keyword.length > 40 || !normalized || normalized.length > 160 || reservedKeyword(normalized)) throw new ControlError(400, "keyword_invalid", "關鍵字須為 1～40 字，且不能使用公告、布告欄、聯絡簿或說明等系統指令。");
    if (names.has(normalized)) throw new ControlError(400, "keyword_duplicate", "關鍵字不能重複（英文大小寫與全半形視為相同）。");
    if (!replyText || replyText.length > 4900 || typeof row.enabled !== "boolean") throw new ControlError(400, "reply_invalid", "回覆須為 1～4,900 字，並指定是否啟用。");
    ids.add(id); names.add(normalized);
    return { id, keyword, normalized_keyword: normalized, reply_text: replyText, is_enabled: row.enabled };
  });
}

export async function handler(req: Request): Promise<Response> {
  if (!["GET", "PUT"].includes(req.method)) return json({ ok: false, code: "method_not_allowed", error: "method not allowed" }, 405);
  try {
    const classId = classIdFrom(req);
    await requireOwner(req, classId);
    if (req.method === "PUT") {
      const body = await bodyJson(req);
      const expectedRevision = integer(body.expectedRevision);
      if (expectedRevision === null) throw new ControlError(400, "revision_required", "請先讀取目前的自訂回覆。");
      const replies = validate(body.keywords);
      const result = await rpc<{ ok?: boolean; revision?: number; code?: string }>("line_save_keyword_replies", { p_class_id: classId, p_expected_revision: expectedRevision, p_replies: replies });
      const conflict = result?.code === "LINE_KEYWORD_CONFLICT";
      if (!result?.ok) throw new ControlError(conflict ? 409 : 400, conflict ? "revision_conflict" : "keywords_save_failed", conflict ? "另一個視窗已修改自訂回覆，請重新載入後再編輯。" : "自訂回覆未儲存，請確認內容後重試。");
    }
    return json(await readState(classId));
  } catch (error) { return failure(error); }
}

export default { fetch: handler };
