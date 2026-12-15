import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// 從環境變數讀取（見 app/.env.example）。沒設定時為 null，App 會退回本機模式。
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const fixtureRequested =
  import.meta.env.DEV &&
  ["127.0.0.1", "localhost"].includes(location.hostname) &&
  ["workflow", "student"].includes(
    new URLSearchParams(location.search).get("fixture") ?? "",
  );
export const hasSupabase = Boolean(url && anon) || fixtureRequested;

export const supabase: SupabaseClient | null =
  !fixtureRequested && url && anon ? createClient(url, anon) : null;
