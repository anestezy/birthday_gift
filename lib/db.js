import { createClient } from '@supabase/supabase-js';
import { CHAPTERS, QUESTIONS } from './data';

let _db = null;
let _seeded = false;

function cfg() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/^["']|["']$/g, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!url || !key) {
    throw new Error('В .env.local не заданы SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY. Заполни файл и перезапусти npm run dev.');
  }
  return { url, key };
}

const TRANSIENT = /fetch failed|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EPIPE|socket|network|aborted|timeout/i;

async function resilientFetch(url, options = {}) {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      return await fetch(url, { ...options, signal: AbortSignal.timeout(9000) });
    } catch (e) {
      last = e;
      const msg = String((e && e.message) || e);
      const transient = TRANSIENT.test(msg) || e?.name === 'AbortError' || e?.name === 'TimeoutError';
      if (!transient || i === 2) throw e;
      await new Promise(r => setTimeout(r, 400 * (i + 1)));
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
  if (msg.includes('42P01') || msg.includes('does not exist')) return 'Таблицы не созданы — выполни SQL из supabase.sql в Supabase → SQL Editor.';
  if (msg.includes('fetch failed') || msg.includes('ENOTFOUND') || msg.includes('ETIMEDOUT') || msg.includes('EAI_AGAIN')) return 'Не удалось подключиться к Supabase: проверь SUPABASE_URL (хост должен совпадать с дашбордом) и что проект не на паузе. Краткие сетевые сбои теперь ретраятся сами — нажми «Повторить».';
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