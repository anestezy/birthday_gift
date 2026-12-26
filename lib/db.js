import https from 'node:https';
import http from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { CHAPTERS, QUESTIONS } from './data';

let _db = null;
let _seeded = false;

function cfg() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/^["']|["']$/g, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!url || !key) {
    throw new Error('Не заданы SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY: локально — .env.local, на Vercel — Settings → Environment Variables, затем Redeploy.');
  }
  return { url, key };
}

function toHeaders(h) {
  if (!h) return {};
  if (typeof h.forEach === 'function' && !Array.isArray(h)) {
    const o = {};
    h.forEach((v, k) => { o[k] = v; });
    return o;
  }
  return { ...h };
}

function once(url, options = {}) {
  return new Promise((resolve, reject) => {
    try {
      const u = new URL(url);
      const lib = u.protocol === 'http:' ? http : https;
      const body = options.body ? Buffer.from(options.body) : null;
      const headers = toHeaders(options.headers);
      if (body) headers['Content-Length'] = body.length;
      const req = lib.request({
        hostname: u.hostname,
        port: u.port || (u.protocol === 'http:' ? 80 : 443),
        path: u.pathname + u.search,
        method: options.method || 'GET',
        family: 4,
        headers,
      }, res => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers: res.headers })));
      });
      req.setTimeout(6000, () => req.destroy(new Error('timeout')));
      req.on('error', reject);
      if (body) req.write(body);
      req.end();
    } catch (e) { reject(e); }
  });
}

const TRANSIENT = /fetch failed|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EPIPE|socket|network|aborted|timeout/i;

async function resilientFetch(url, options = {}) {
  let last;
  for (let i = 0; i < 2; i++) {
    try {
      return await once(url, options);
    } catch (e) {
      last = e;
      const msg = String((e && e.message) || e);
      if (!TRANSIENT.test(msg) || i === 1) throw e;
      await new Promise(r => setTimeout(r, 300));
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
  try { return new URL(cfg().url).host; } catch { return '(некорректный SUPABASE_URL)'; }
}

export function friendly(e) {
  const msg = String(e && e.message || e);
  if (msg.includes('42P01') || msg.includes('does not exist')) return 'Таблицы не созданы — выполни SQL в Supabase → SQL Editor.';
  if (msg.includes('fetch failed') || msg.includes('ENOTFOUND') || msg.includes('ETIMEDOUT') || msg.includes('EAI_AGAIN') || msg.includes('timeout')) return 'Supabase не отвечает: проверь SUPABASE_URL (хост как в дашборде), ключ и что проект не на паузе (Restore project).';
  if (msg.includes('Invalid API key') || msg.includes('JWSError')) return 'Неверный ключ Supabase: скопируй service_role (или sb_secret_...) в SUPABASE_SERVICE_ROLE_KEY.';
  return msg;
}

export async function ensureSeed() {
  if (_seeded) return;
  const { count, error } = await db().from('chapters').select('chapter_no', { count: 'exact', head: true });
  if (error) throw new Error(friendly(error));
  if (!count) {
    const c = await db().from('chapters').upsert(CHAPTERS.map(x => ({
      chapter_no: x.no, country_name: x.country, word: x.word, accent: x.accent, flag: x.flag,
    })));
    if (c.error) throw new Error(friendly(c.error));
    const q = await db().from('questions').upsert(QUESTIONS.map(x => ({
      id: x.id, chapter_no: x.chapter || null, prompt: x.prompt, answer: { ...x.answer, hint: x.hint },
    })));
    if (q.error) throw new Error(friendly(q.error));
  }
  _seeded = true;
}