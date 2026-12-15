// LINE Messaging API webhook（Cloudflare Worker 透過 worker.ts 轉進來）
// 一班一官方帳號：每個班級的官方帳號都指到這裡，用 ?c=<class_id> 區分班級。
// 家長加好友即可使用（無需綁定）：輸入「公告」→ 回覆該班最新公告。
// 需要 Cloudflare 金鑰 SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY（上架腳本會自動上傳）
import {
  UpstreamError,
  upstreamJson,
  validClassId,
} from "../../server/line/upstream.js";

const SB_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

/** Supabase REST（service role，繞過 RLS，只在伺服器端使用） */
async function sb(path: string, init?: RequestInit): Promise<any> {
  return upstreamJson("database", `${SB_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      "Content-Type": "application/json",
      ...(init?.headers as Record<string, string>),
    },
  });
}

/** LINE 簽章驗證：HMAC-SHA256(base64) */
async function validSignature(
  secret: string,
  body: string,
  signature: string | null,
): Promise<boolean> {
  if (!signature) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  const b64 = btoa(String.fromCharCode(...new Uint8Array(sig)));
  if (b64.length !== signature.length) return false;
  let difference = 0;
  for (let i = 0; i < b64.length; i += 1)
    difference |= b64.charCodeAt(i) ^ signature.charCodeAt(i);
  return difference === 0;
}

/** 回覆訊息 */
async function reply(token: string, replyToken: string, text: string) {
  await upstreamJson("reply", "https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      replyToken,
      messages: [{ type: "text", text: text.slice(0, 4900) }],
    }),
  });
}

/** 這個班的公告文字 */
async function announcementsText(
  classId: string,
  journal = false,
): Promise<string> {
  const cls = (
    await sb(`classes?id=eq.${classId}&select=name,archived_at`)
  )?.[0];
  const name = cls?.name ?? "班級";
  if (cls?.archived_at) return `${name} 已封存，請向老師確認新學期的班級入口。`;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const scope = journal
    ? `kind=eq.journal&content_date=eq.${today}`
    : `kind=eq.board&and=(or(starts_on.is.null,starts_on.lte.${today}),or(ends_on.is.null,ends_on.gte.${today}))`;
  const anns: any[] =
    (await sb(
      `announcements?class_id=eq.${classId}&status=eq.published&${scope}&select=title,body,pinned&order=pinned.desc,created_at.desc&limit=20`,
    )) ?? [];
  if (journal)
    return anns.length
      ? `📒 ${name}｜${today} 今日聯絡簿\n\n${anns[0].title}\n${anns[0].body || ""}`
      : `📒 ${name}｜${today}\n老師尚未發布今天的聯絡簿，請稍後再查看。`;
  if (anns.length === 0) return `📢 ${name}\n今天沒有公告，很平靜的一天 🍂`;
  return (
    `📢 ${name} 班級布告欄\n\n` +
    anns
      .map(
        (a, i) =>
          `${a.pinned ? "📌 " : ""}${i + 1}. ${a.title}${a.body ? `\n${a.body}` : ""}`,
      )
      .join("\n\n")
  );
}

const HELP =
  "您好！輸入「今日聯絡簿」查看今天的共同作業與提醒；輸入「班級布告欄」或「公告」查看有效公告 🍁";

const normalizeKeyword = (value: string) => value.normalize("NFKC").trim().toLowerCase();

async function eventIdFor(ev: any): Promise<string> {
  if (typeof ev.webhookEventId === "string" && ev.webhookEventId.length > 0 && ev.webhookEventId.length <= 200) return ev.webhookEventId;
  // Compatibility for older payloads: reply tokens are immutable on redelivery.
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ev.type}\u0000${ev.replyToken}`));
  return `fallback:${[...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("")}`;
}

async function customReply(classId: string, normalized: string): Promise<string | null> {
  const rows = await sb(`line_keyword_replies?class_id=eq.${classId}&normalized_keyword=eq.${encodeURIComponent(normalized)}&is_enabled=eq.true&select=reply_text&limit=1`);
  if (!Array.isArray(rows)) throw new UpstreamError("database", "upstream_invalid_json");
  return typeof rows[0]?.reply_text === "string" ? rows[0].reply_text : null;
}

async function handleWebhook(
  req: Request,
): Promise<Response> {
  const url = new URL(req.url);
  const classId = url.searchParams.get("c");

  if (req.method === "GET")
    return new Response("LINE webhook OK", { status: 200 });
  if (req.method !== "POST" || !validClassId(classId))
    return new Response("bad request", { status: 400 });
  if (!SB_URL || !SB_KEY)
    return new Response("server env missing", { status: 503 });
  if (!req.headers.get("x-line-signature"))
    return new Response("bad signature", { status: 401 });

  const body = await req.text();

  const ch = await sb(
    `line_channels?class_id=eq.${classId}&select=channel_secret,channel_token`,
  );
  if (!Array.isArray(ch))
    throw new UpstreamError("database", "upstream_invalid_json");
  const channel = ch?.[0];
  if (!channel) return new Response("channel not configured", { status: 404 });
  if (
    typeof channel.channel_secret !== "string" ||
    !channel.channel_secret ||
    typeof channel.channel_token !== "string" ||
    !channel.channel_token
  ) {
    return new Response("channel configuration incomplete", { status: 503 });
  }

  const ok = await validSignature(
    channel.channel_secret,
    body,
    req.headers.get("x-line-signature"),
  );
  if (!ok) return new Response("bad signature", { status: 401 });

  let events: any[] = [];
  try {
    const payload = JSON.parse(body);
    if (!Array.isArray(payload.events))
      return new Response("bad events", { status: 400 });
    events = payload.events;
  } catch {
    return new Response("bad json", { status: 400 });
  }

  if (events.length === 0) return new Response("ok", { status: 200 });
  // LINE groups/rooms are not authorized class channels. Never reply or look up rules for them.
  events = events.filter(ev => ev && typeof ev === "object" && ev.source?.type === "user" && ev.mode !== "standby"
    && typeof ev.replyToken === "string" && ev.replyToken.length > 0
    && (ev.type === "follow" || (ev.type === "message" && ev.message?.type === "text")));
  if (events.length === 0) return new Response("ok", { status: 200 });
  const classes = await sb(`classes?id=eq.${classId}&select=id,archived_at&limit=1`);
  if (!Array.isArray(classes)) throw new UpstreamError("database", "upstream_invalid_json");
  if (!classes[0] || classes[0].id !== classId || classes[0].archived_at) return new Response("ok", { status: 200 });

  let eventError: unknown;
  for (const ev of events) {
    let eventId: string | undefined;
    let leaseToken: string | undefined;
    try {
      const replyToken = ev.replyToken;
      eventId = await eventIdFor(ev);
      const claimed = await sb("rpc/line_claim_webhook_event", { method: "POST", body: JSON.stringify({ p_class_id: classId, p_event_id: eventId }) });
      if (claimed?.code === "LINE_EVENT_PROCESSED") continue;
      if (!claimed?.ok || !validClassId(claimed.leaseToken ?? null)) throw new UpstreamError("database", "upstream_http", 503);
      leaseToken = claimed.leaseToken;
      let message = HELP;
      if (ev.type === "follow") message = `歡迎加入班級官方帳號！🍁\n${HELP}`;
      else {
        const txt = normalizeKeyword(String(ev.message.text ?? ""));
        if (/^(今日聯絡簿|聯絡簿)$/.test(txt)) {
          message = await announcementsText(classId, true);
        } else if (/公告|布告欄/.test(txt)) {
          message = await announcementsText(classId);
        } else if (!["說明", "help"].includes(txt)) {
          message = (await customReply(classId, txt)) ?? HELP;
        }
      }
      try { await reply(channel.channel_token, replyToken, message); }
      catch (error) {
        // A reply token can be consumed only once. A 400 on an expired/consumed token
        // cannot be repaired by repeatedly requesting redelivery.
        if (!(error instanceof UpstreamError && error.stage === "reply" && error.upstreamStatus === 400)) throw error;
      }
      const finished = await sb("rpc/line_finish_webhook_event", { method: "POST", body: JSON.stringify({ p_class_id: classId, p_event_id: eventId, p_lease_token: leaseToken, p_processed: true }) });
      if (!finished?.ok) throw new UpstreamError("database", "upstream_http", 503);
    } catch (error) {
      // One failed event must not prevent the remaining batch from being handled.
      eventError ??= error;
      if (eventId && leaseToken) {
        try { await sb("rpc/line_finish_webhook_event", { method: "POST", body: JSON.stringify({ p_class_id: classId, p_event_id: eventId, p_lease_token: leaseToken, p_processed: false }) }); }
        catch { /* The bounded lease allows later redelivery to retry the same event. */ }
      }
    }
  }
  if (eventError) throw eventError;
  return new Response("ok", { status: 200 });
}

export async function handler(req: Request): Promise<Response> {
  try {
    return await handleWebhook(req);
  } catch (error) {
    // Per-event claims now make mixed-batch redelivery safe; completed events are skipped.
    const status =
      error instanceof UpstreamError && error.code === "upstream_timeout"
        ? 504
        : 502;
    return new Response("upstream unavailable", { status });
  }
}

export default { fetch: handler };
