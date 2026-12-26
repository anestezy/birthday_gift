import https from "node:https";
import http from "node:http";
import nodeDns from "node:dns";
import { createClient } from "@supabase/supabase-js";
import { CHAPTERS, QUESTIONS } from "./data";
import fallbackConfig from "../supabase-url.json";

const FALLBACK_ORIGIN = (fallbackConfig && fallbackConfig.origin) || "";
let _db = null;
let _seeded = false;
let activeOrigin = null;
const dnsCache = new Map();

function isInvisible(c) {
  return (
    c <= 32 ||
    (c >= 0x2000 && c <= 0x200d) ||
    c === 0x00a0 ||
    c === 0x1680 ||
    c === 0x2028 ||
    c === 0x2029 ||
    c === 0x202f ||
    c === 0x205f ||
    c === 0x3000 ||
    c === 0xfeff ||
    c === 0x2060 ||
    c === 0x00ad
  );
}

function clean(v) {
  const s = String(v || "");
  let out = "";
  for (const ch of s) if (!isInvisible(ch.codePointAt(0))) out += ch;
  return out.replace(/^["']|["']$/g, "");
}

function cfg() {
  const url = clean(process.env.SUPABASE_URL);
  const key = clean(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY,
  );
  if (!url || !key) {
    throw new Error(
      "Не заданы SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY: локально — .env.local, на Vercel — Settings → Environment Variables, затем Redeploy.",
    );
  }
  let origin;
  try {
    origin = new URL(url).origin;
  } catch {
    throw new Error(
      "SUPABASE_URL некорректен: нужен вид https://<ref>.supabase.co (путь /rest/v1/ допускается и обрезается).",
    );
  }
  return { url: origin, key };
}

export function supabaseUrl() {
  return (process.env.SUPABASE_URL || "").trim();
}
export function supabaseUrlClean() {
  return clean(process.env.SUPABASE_URL);
}
export function urlInvisibleChars() {
  const s = String(process.env.SUPABASE_URL || "");
  let n = 0;
  for (const ch of s) if (isInvisible(ch.codePointAt(0))) n++;
  return n;
}
export function urlEscaped() {
  const s = supabaseUrl();
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0);
    out += c >= 32 && c <= 126 ? ch : "\\u" + c.toString(16).padStart(4, "0");
  }
  return out;
}
export function supabaseUrlNormalized() {
  try {
    return new URL(cfg().url).origin;
  } catch {
    return "(некорректный SUPABASE_URL)";
  }
}
export function originsInfo() {
  return {
    env: supabaseUrlNormalized(),
    committed: FALLBACK_ORIGIN || "(пусто)",
    active: activeOrigin || supabaseUrlNormalized(),
  };
}

async function doh(host) {
  const cached = dnsCache.get(host);
  if (cached && cached.until > Date.now()) return cached.ips;
  for (const provider of [
    "https://dns.google/resolve",
    "https://cloudflare-dns.com/dns-query",
  ]) {
    try {
      const r = await fetch(
        `${provider}?name=${encodeURIComponent(host)}&type=A`,
        {
          headers: { accept: "application/dns-json" },
          signal: AbortSignal.timeout(4000),
        },
      );
      const j = await r.json();
      if (j.Status === 3) {
        const e = new Error("NXDOMAIN " + host);
        e.nx = true;
        throw e;
      }
      const ips = (j.Answer || [])
        .filter((a) => a.type === 1)
        .map((a) => a.data);
      if (ips.length) {
        dnsCache.set(host, { ips, until: Date.now() + 300000 });
        return ips;
      }
    } catch (e) {
      if (e.nx) throw e;
    }
  }
  return null;
}

function smartLookup(hostname, options, cb) {
  nodeDns.lookup(hostname, { family: 4 }, (err, address, fam) => {
    if (!err) return cb(null, address, fam);
    doh(hostname)
      .then((ips) => {
        if (ips && ips.length) cb(null, ips[0], 4);
        else cb(err);
      })
      .catch((e) => cb(e.nx ? e : err));
  });
}

export async function dnsProbe() {
  const host = supabaseHost();
  const out = { host, system: null, doh: null, via: null };
  await new Promise((resolve) => {
    nodeDns.lookup(host, { family: 4 }, (err, address) => {
      out.system = err ? err.code || err.message : address;
      if (!err) out.via = "system";
      resolve();
    });
  });
  try {
    const ips = await doh(host);
    out.doh = ips && ips.length ? ips : "нет A-записи";
    if (!out.via && ips && ips.length) out.via = "doh";
  } catch (e) {
    out.doh = e.nx ? "NXDOMAIN (записи не существует)" : "ошибка: " + e.message;
  }
  return out;
}

function toHeaders(h) {
  if (!h) return {};
  if (typeof h.forEach === "function" && !Array.isArray(h)) {
    const o = {};
    h.forEach((v, k) => {
      o[k] = v;
    });
    return o;
  }
  return { ...h };
}

function once(url, options = {}) {
  return new Promise((resolve, reject) => {
    try {
      const u = new URL(url);
      const lib = u.protocol === "http:" ? http : https;
      const body = options.body ? Buffer.from(options.body) : null;
      const headers = toHeaders(options.headers);
      if (body) headers["Content-Length"] = body.length;
      const req = lib.request(
        {
          hostname: u.hostname,
          port: u.port || (u.protocol === "http:" ? 80 : 443),
          path: u.pathname + u.search,
          method: options.method || "GET",
          family: 4,
          lookup: smartLookup,
          headers,
        },
        (res) => {
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () =>
            resolve(
              new Response(Buffer.concat(chunks), {
                status: res.statusCode,
                headers: res.headers,
              }),
            ),
          );
        },
      );
      req.setTimeout(6000, () => req.destroy(new Error("timeout")));
      req.on("error", reject);
      if (body) req.write(body);
      req.end();
    } catch (e) {
      reject(e);
    }
  });
}

const TRANSIENT =
  /fetch failed|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EPIPE|socket|network|aborted|timeout/i;

async function resilientFetch(url, options = {}) {
  const base = new URL(url);
  const origins = [base.origin];
  if (FALLBACK_ORIGIN && FALLBACK_ORIGIN !== base.origin)
    origins.push(FALLBACK_ORIGIN);
  let last;
  for (const o of origins) {
    const u = o + base.pathname + base.search;
    for (let i = 0; i < 2; i++) {
      try {
        const res = await once(u, options);
        activeOrigin = o;
        return res;
      } catch (e) {
        last = e;
        const msg = String((e && e.message) || e);
        const dnsFail = e.nx || /ENOTFOUND|EAI_AGAIN|NXDOMAIN/i.test(msg);
        if (dnsFail) break;
        if (!TRANSIENT.test(msg) || i === 1) throw e;
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  }
  throw last;
}

export function db() {
  if (!_db) {
    const { url, key } = cfg();
    _db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: resilientFetch },
    });
  }
  return _db;
}

export function supabaseHost() {
  try {
    return new URL(cfg().url).host;
  } catch {
    return "(некорректный SUPABASE_URL)";
  }
}

export function friendly(e) {
  const msg = String((e && e.message) || e);
  if (msg.includes("Invalid path specified"))
    return "Двойной путь /rest/v1/: код обрезает путь сам — обнови сборку/перезапусти сервер.";
  if (msg.includes("NXDOMAIN") || msg.includes("ENOTFOUND"))
    return "Ни env-хост, ни закоммиченный supabase-url.json не резолвятся: выполни node scripts/sync-url.mjs (он возьмёт URL из твоего .env.local) и закоммить файл; если скрипт ругается NXDOMAIN — вставь URL кнопкой Copy из Overview проекта Supabase в .env.local.";
  if (msg.includes("42P01") || msg.includes("does not exist"))
    return "Таблицы не созданы — выполни SQL в Supabase → SQL Editor.";
  if (
    msg.includes("fetch failed") ||
    msg.includes("ETIMEDOUT") ||
    msg.includes("EAI_AGAIN") ||
    msg.includes("timeout")
  )
    return "Supabase не отвечает: проверь ключ и статус проекта. DNS-сбои обходятся через DoH автоматически.";
  if (msg.includes("Invalid API key") || msg.includes("JWSError"))
    return "Неверный ключ Supabase: скопируй service_role (или sb_secret_...) в SUPABASE_SERVICE_ROLE_KEY.";
  return msg;
}

export async function ensureSeed() {
  if (_seeded) return;
  const { count, error } = await db()
    .from("chapters")
    .select("chapter_no", { count: "exact", head: true });
  if (error) throw new Error(friendly(error));
  if (!count) {
    const c = await db()
      .from("chapters")
      .upsert(
        CHAPTERS.map((x) => ({
          chapter_no: x.no,
          country_name: x.country,
          word: x.word,
          accent: x.accent,
          flag: x.flag,
        })),
      );
    if (c.error) throw new Error(friendly(c.error));
    const q = await db()
      .from("questions")
      .upsert(
        QUESTIONS.map((x) => ({
          id: x.id,
          chapter_no: x.chapter || null,
          prompt: x.prompt,
          answer: { ...x.answer, hint: x.hint },
        })),
      );
    if (q.error) throw new Error(friendly(q.error));
  }
  _seeded = true;
}
