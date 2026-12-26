import { NextResponse } from "next/server";
import {
  relayCall,
  resolveCreds,
  setChatOverride,
  tgSendNow,
  getLastError,
  clearBlock,
  outboxStatus,
} from "@/lib/telegram";
import { currentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function allowed(req) {
  const url = new URL(req.url);
  const secret = process.env.CRON_SECRET || process.env.SESSION_SECRET || "";
  const bearer = (req.headers.get("authorization") || "").replace(
    /^Bearer\s+/i,
    "",
  );
  if (secret && (bearer === secret || url.searchParams.get("key") === secret))
    return true;
  try {
    const user = await currentUser();
    return !!user && user.role === "admin";
  } catch {
    return false;
  }
}

function extractChats(result) {
  const map = new Map();
  for (const u of result || []) {
    const c =
      (u.message && u.message.chat) ||
      (u.my_chat_member && u.my_chat_member.chat) ||
      (u.channel_post && u.channel_post.chat);
    if (!c || map.has(c.id)) continue;
    map.set(c.id, {
      id: c.id,
      type: c.type,
      name:
        c.title ||
        [c.first_name, c.last_name].filter(Boolean).join(" ") ||
        c.username ||
        "",
      username: c.username || null,
    });
  }
  return [...map.values()];
}

export async function GET(req) {
  if (!(await allowed(req)))
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const creds = await resolveCreds();

  if (url.searchParams.get("unwebhook") === "1")
    await relayCall("deleteWebhook", { drop_pending_updates: false });

  const me = await relayCall("getMe", {});
  const upd = await relayCall("getUpdates", { limit: 50, timeout: 0 });
  const chats = extractChats(upd.body && upd.body.result);

  const report = {
    bot:
      me.ok && me.body && me.body.result
        ? "@" + me.body.result.username
        : "ошибка: " + me.description,
    currentChat: creds.chat || "(пусто)",
    chatSource: creds.source,
    lastError: getLastError() || null,
    chats,
    outbox: await outboxStatus(),
    hint: "403/400 = бот не может писать в этот чат: открой бота и нажми Start (или разблокируй), для группы — добавь бота. Затем ?adopt=auto.",
  };

  const adopt = url.searchParams.get("adopt");
  if (adopt) {
    let id = adopt;
    if (adopt === "auto") {
      const priv = chats.find((c) => c.type === "private");
      if (!priv)
        return NextResponse.json(
          {
            ...report,
            adoptError: "Нет чатов: напиши боту /start и обнови страницу",
          },
          { status: 400 },
        );
      id = String(priv.id);
    }
    if (!/^-?\d+$/.test(id))
      return NextResponse.json(
        { ...report, adoptError: "Некорректный id" },
        { status: 400 },
      );
    report.adopted = await setChatOverride(id);
    clearBlock();
    report.test = (await tgSendNow(
      "✅ <b>Канал логов настроен</b>\nСюда будут приходить все события birthday-express",
    ))
      ? "отправлено"
      : "НЕ отправлено: " + getLastError();
    report.outbox = await outboxStatus();
  } else if (url.searchParams.get("test") === "1") {
    clearBlock();
    report.test = (await tgSendNow("🧪 <b>Тест</b>\nПроверка канала логов"))
      ? "отправлено"
      : "НЕ отправлено: " + getLastError();
  }

  return NextResponse.json(report);
}
