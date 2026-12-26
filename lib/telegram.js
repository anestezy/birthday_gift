import https from "node:https";
import http from "node:http";
import * as nextServer from "next/server";
import { TZ } from "./data";
import { db } from "./db";

const TIMEOUT = 5000;
const PAUSE = 60 * 1000;
const PERMANENT_PAUSE = 10 * 60 * 1000;
const MAX_TRIES = 8;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let fails = 0;
let blockedUntil = 0;
let flushing = false;
let relayBroken = false;
let lastError = "";
let healAt = 0;
let legacyUntil = 0;
let chatCache = { value: null, until: 0 };

export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function nowStr() {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date());
}

const plain = (html) => html.replace(/<[^>]+>/g, "");

export async function resolveCreds() {
  const token = (process.env.TG_BOT_TOKEN || "").trim();
  let chat = (process.env.TG_CHAT_ID || "").trim();
  let source = "env";
  if (Date.now() > chatCache.until) {
    try {
      const { data } = await db()
        .from("app_settings")
        .select("value")
        .eq("key", "tg_chat_id")
        .maybeSingle();
      chatCache = {
        value: data && data.value ? data.value : null,
        until: Date.now() + 60000,
      };
    } catch {
      chatCache = { value: null, until: Date.now() + 15000 };
    }
  }
  if (chatCache.value) {
    chat = chatCache.value;
    source = "app_settings";
  }
  return { token, chat, source };
}

function apiBase() {
  return (process.env.TG_API_BASE || "https://api.telegram.org")
    .trim()
    .replace(/\/+$/, "");
}

export function bg(fn) {
  try {
    if (typeof nextServer.after === "function") {
      nextServer.after(fn);
      return;
    }
  } catch {}
  void fn();
}

function request(urlStr, payload, method = "POST") {
  return new Promise((resolve) => {
    try {
      const u = new URL(urlStr);
      const lib = u.protocol === "http:" ? http : https;
      const body = payload
        ? Buffer.from(JSON.stringify(payload), "utf8")
        : null;
      const headers = {};
      if (body) {
        headers["Content-Type"] = "application/json";
        headers["Content-Length"] = body.length;
      }
      const req = lib.request(
        {
          hostname: u.hostname,
          port: u.port || (u.protocol === "http:" ? 80 : 443),
          path: u.pathname + u.search,
          method,
          family: 4,
          headers,
        },
        (res) => {
          let d = "";
          res.on("data", (c) => {
            d += c;
          });
          res.on("end", () => {
            try {
              resolve(JSON.parse(d));
            } catch {
              resolve({ ok: false, description: "bad json" });
            }
          });
        },
      );
      req.setTimeout(TIMEOUT, () => req.destroy(new Error("timeout")));
      req.on("error", (e) => resolve({ ok: false, description: e.message }));
      if (body) req.write(body);
      req.end();
    } catch (e) {
      resolve({ ok: false, description: e.message });
    }
  });
}

async function sendDirect(text, token, chat) {
  const j = await request(`${apiBase()}/bot${token}/sendMessage`, {
    chat_id: chat,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
  if (!j.ok) console.error("[TG direct]", j.description);
  return !!j.ok;
}

async function pollFull(rid) {
  for (let i = 0; i < 12; i++) {
    await sleep(700);
    const { data: res, error } = await db().rpc("tg_result_full", { rid });
    if (error || !res) continue;
    if (res.timed_out || res.error_msg)
      return {
        ok: false,
        permanent: false,
        description: res.error_msg || "timeout",
      };
    if (res.status === null || res.status === undefined) continue;
    let body = {};
    try {
      body = JSON.parse(res.body || "{}");
    } catch {}
    if (res.status === 200 && body.ok)
      return { ok: true, status: 200, description: "", body };
    const permanent = [400, 401, 403, 404].includes(res.status);
    return {
      ok: false,
      permanent,
      status: res.status,
      description: body.description || "HTTP " + res.status,
      body,
    };
  }
  return {
    ok: false,
    permanent: false,
    description: "relay: ответ ещё не пришёл",
  };
}

async function pollStatus(rid) {
  for (let i = 0; i < 12; i++) {
    await sleep(700);
    const { data: st, error } = await db().rpc("tg_result", { rid });
    if (error) continue;
    if (st === null || st === undefined) continue;
    if (st === 200) return { ok: true, status: 200, description: "", body: {} };
    const permanent = [400, 401, 403, 404].includes(st);
    return {
      ok: false,
      permanent,
      status: st,
      description:
        "HTTP " +
        st +
        (st === 403
          ? " (бот не может писать в этот чат — выполни SQL и открой /api/tg-setup)"
          : ""),
    };
  }
  return {
    ok: false,
    permanent: false,
    description: "relay: ответ ещё не пришёл",
  };
}

export async function relayCall(method, payload) {
  const { token } = await resolveCreds();
  if (!token)
    return { ok: false, permanent: false, description: "нет TG_BOT_TOKEN" };
  if (Date.now() > legacyUntil) {
    const { data: rid, error } = await db().rpc("tg_call", {
      token,
      method,
      payload,
    });
    if (!error) {
      relayBroken = false;
      return pollFull(rid);
    }
    const missing = /Could not find the function|PGRST202|schema cache/i.test(
      error.message || "",
    );
    if (!missing) {
      if (!relayBroken)
        console.error(
          "[TG relay]",
          error.message,
          "— выполни SQL (tg_call + tg_result_full + app_settings)",
        );
      relayBroken = true;
      return {
        ok: false,
        permanent: false,
        description: "rpc: " + error.message,
      };
    }
    legacyUntil = Date.now() + 5 * 60 * 1000;
    console.warn(
      "[TG relay] tg_call нет в схеме — работаю через tg_send; выполни SQL и перезапусти сервер для полного режима",
    );
  }
  if (method !== "sendMessage") {
    return {
      ok: false,
      permanent: false,
      description: "для getMe/getUpdates нужен SQL (tg_call + tg_result_full)",
    };
  }
  const { data: rid, error } = await db().rpc("tg_send", { token, payload });
  if (error) {
    relayBroken = true;
    return {
      ok: false,
      permanent: false,
      description: "rpc tg_send: " + error.message,
    };
  }
  relayBroken = false;
  return pollStatus(rid);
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
    });
  }
  return [...map.values()];
}

export function clearBlock() {
  fails = 0;
  blockedUntil = 0;
  lastError = "";
}

export function getLastError() {
  return lastError;
}

export async function setChatOverride(id) {
  const value = String(id).trim();
  const { error } = await db()
    .from("app_settings")
    .upsert({ key: "tg_chat_id", value, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  chatCache = { value, until: Date.now() + 60000 };
  clearBlock();
  await db()
    .from("tg_outbox")
    .update({ sent: false, tries: 0 })
    .eq("sent", false);
  await db()
    .from("tg_outbox")
    .update({ sent: false, tries: 0 })
    .gte("tries", MAX_TRIES);
  return value;
}

async function autoHeal() {
  if (Date.now() < healAt) return false;
  healAt = Date.now() + 60000;
  const me = await relayCall("getMe", {});
  const botId = me.ok && me.body && me.body.result ? me.body.result.id : null;
  const upd = await relayCall("getUpdates", { limit: 50, timeout: 0 });
  if (!upd.ok) return false;
  const usable = extractChats(upd.body && upd.body.result).filter(
    (c) => c.id !== botId,
  );
  const target = usable.find((c) => c.type === "private") || usable[0];
  if (!target) return false;
  await setChatOverride(String(target.id));
  console.log(
    "[TG] авто-исправление: chat_id →",
    target.id,
    target.name || "(приватный чат из /start)",
  );
  return true;
}

async function send(text) {
  const { token, chat } = await resolveCreds();
  if (!token || !chat)
    return {
      ok: false,
      permanent: false,
      description: "нет TG_BOT_TOKEN / TG_CHAT_ID",
    };
  const payloadFor = (c) => ({
    chat_id: c,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
  let r;
  if (process.env.VERCEL) {
    r = (await sendDirect(text, token, chat))
      ? { ok: true }
      : await relayCall("sendMessage", payloadFor(chat));
  } else {
    r = await relayCall("sendMessage", payloadFor(chat));
    if (!r.ok && relayBroken)
      r = (await sendDirect(text, token, chat)) ? { ok: true } : r;
  }
  if (r.ok) {
    fails = 0;
    lastError = "";
    return r;
  }

  if (r.permanent) {
    const healed = await autoHeal();
    if (healed) {
      const c2 = await resolveCreds();
      const r2 = await relayCall("sendMessage", payloadFor(c2.chat));
      if (r2.ok) {
        fails = 0;
        lastError = "";
        return r2;
      }
      r = r2;
    }
    lastError = r.description || "unknown";
    blockedUntil = Date.now() + PERMANENT_PAUSE;
    console.error("[TG] постоянная ошибка:", lastError, "→ /api/tg-setup");
    bg(() => {
      void db()
        .from("app_settings")
        .upsert({
          key: "tg_last_error",
          value: lastError,
          updated_at: new Date().toISOString(),
        })
        .then(
          () => {},
          () => {},
        );
    });
    return r;
  }

  lastError = r.description || "unknown";
  fails++;
  if (fails >= 3) blockedUntil = Date.now() + PAUSE;
  return r;
}

export async function flush(limit = 25) {
  if (flushing || Date.now() < blockedUntil) return { sent: 0 };
  const { token, chat } = await resolveCreds();
  if (!token || !chat) return { sent: 0 };
  flushing = true;
  let sent = 0;
  try {
    const { data: pending, error } = await db()
      .from("tg_outbox")
      .select("id,text,tries")
      .eq("sent", false)
      .order("id")
      .limit(limit);
    if (error || !pending || !pending.length) return { sent: 0 };
    const ids = pending.map((p) => p.id);
    const { data: claimed, error: ce } = await db()
      .from("tg_outbox")
      .update({ sent: true })
      .in("id", ids)
      .eq("sent", false)
      .select("id,text,tries");
    if (ce || !claimed) return { sent: 0 };
    for (const row of claimed) {
      const r = await send(row.text);
      if (r.ok) {
        sent++;
        continue;
      }
      if (r.permanent) {
        await db().from("tg_outbox").update({ sent: false }).eq("id", row.id);
        break;
      }
      if (row.tries + 1 >= MAX_TRIES) {
        console.error(
          "[TG] отброшено после",
          MAX_TRIES,
          "попыток:",
          plain(row.text).slice(0, 120),
        );
      } else {
        await db()
          .from("tg_outbox")
          .update({ sent: false, tries: row.tries + 1 })
          .eq("id", row.id);
      }
      break;
    }
  } finally {
    flushing = false;
  }
  return { sent };
}

export function kickFlush() {
  bg(() => {
    void flush();
  });
}

export function tgLog(html) {
  const text = `🕐 <b>${nowStr()}</b>\n${html}`;
  bg(async () => {
    const { token, chat } = await resolveCreds();
    if (!token || !chat) {
      console.log("[TG→консоль]\n" + plain(text));
      return;
    }
    const { error } = await db().from("tg_outbox").insert({ text });
    if (error) {
      console.error(
        "[TG outbox]",
        error.message,
        "— выполни SQL для tg_outbox",
      );
      console.log("[TG→консоль]\n" + plain(text));
      return;
    }
    void flush();
  });
}

export async function tgSendNow(html) {
  const r = await send(`🕐 <b>${nowStr()}</b>\n${html}`);
  return r.ok;
}

export async function tgCheck() {
  const { token } = await resolveCreds();
  if (!token) return "нет TG_BOT_TOKEN";
  if (!process.env.VERCEL)
    return "relay через Supabase (pg_net) — диагностика: /api/tg-setup";
  const j = await request(`${apiBase()}/bot${token}/getMe`, null, "GET");
  return j.ok
    ? `ok (@${j.result.username})`
    : `direct недоступен, используется relay: ${j.description}`;
}

export async function outboxStatus() {
  const { count, error } = await db()
    .from("tg_outbox")
    .select("*", { count: "exact", head: true })
    .eq("sent", false);
  return error ? `ошибка: ${error.message}` : `${count} в очереди`;
}

export function tgStatus() {
  return {
    transport: process.env.VERCEL ? "direct + relay" : "relay через Supabase",
    consecutiveFails: fails,
    pausedForSec: Math.max(0, Math.round((blockedUntil - Date.now()) / 1000)),
    lastError,
  };
}
