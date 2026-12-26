import { NextResponse } from "next/server";
import {
  db,
  friendly,
  supabaseHost,
  supabaseUrl,
  supabaseUrlClean,
  supabaseUrlNormalized,
  urlInvisibleChars,
  urlEscaped,
  dnsProbe,
} from "@/lib/db";
import {
  tgCheck,
  tgStatus,
  outboxStatus,
  resolveCreds,
  getLastError,
} from "@/lib/telegram";
import { OPEN_AT_ISO } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const creds = await resolveCreds();
  const raw = supabaseUrl();
  const norm = supabaseUrlNormalized();
  const report = {
    env: {
      SUPABASE_URL: !!raw,
      SUPABASE_SERVICE_ROLE_KEY: !!(
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.SUPABASE_SECRET_KEY ||
        ""
      ).trim(),
      TG_BOT_TOKEN: !!(process.env.TG_BOT_TOKEN || "").trim(),
      TG_CHAT_ID: !!(process.env.TG_CHAT_ID || "").trim(),
    },
    supabaseUrl: raw,
    urlEscaped: urlEscaped(),
    urlInvisibleChars: urlInvisibleChars(),
    supabaseUrlClean: supabaseUrlClean(),
    supabaseUrlNormalized: norm,
    supabaseHost: supabaseHost(),
    dns: null,
    openAt: OPEN_AT_ISO,
    serverNow: new Date().toISOString(),
    supabase: "не проверено",
    tables: {},
    telegram: "не проверено",
    tgQueue: tgStatus(),
    tgChat: { value: creds.chat || "(пусто)", source: creds.source },
    tgLastError: getLastError() || null,
    outbox: "не проверено",
    hint: "urlInvisibleChars>0 — значение содержало невидимые символы, код их вычистил. Если NXDOMAIN остаётся при 0 — вставь в SUPABASE_URL значение строки 1 локального .env.local ДОСЛОВНО (вместе с /rest/v1/, путь обрезается сам) и Redeploy. Если и локально NXDOMAIN — проект Paused/удалён: Restore project в дашборде Supabase.",
  };
  try {
    report.dns = await dnsProbe();
  } catch (e) {
    report.dns = { error: friendly(e) };
  }
  const names = [
    "chapters",
    "questions",
    "app_users",
    "app_sessions",
    "chapter_progress",
    "question_attempts",
    "tg_outbox",
    "app_settings",
  ];
  const results = await Promise.all(
    names.map(async (t) => {
      try {
        const { count, error } = await db()
          .from(t)
          .select("*", { count: "exact" })
          .limit(0);
        if (error) return [t, friendly(error)];
        return [t, `ok (${count === null ? "?" : count} строк)`];
      } catch (e) {
        return [t, friendly(e)];
      }
    }),
  );
  report.tables = Object.fromEntries(results);
  const bad = results.find(([, v]) => !String(v).startsWith("ok"));
  report.supabase = bad ? bad[1] : "подключение ok";
  try {
    report.telegram = await tgCheck();
  } catch (e) {
    report.telegram = friendly(e);
  }
  try {
    report.outbox = await outboxStatus();
  } catch (e) {
    report.outbox = friendly(e);
  }
  return NextResponse.json(report, { status: 200 });
}
