import { NextResponse } from 'next/server';
import { db, friendly, supabaseHost } from '@/lib/db';
import { tgCheck, tgSendNow, tgStatus, outboxStatus, resolveCreds, getLastError } from '@/lib/telegram';
import { OPEN_AT_ISO } from '@/lib/data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const creds = await resolveCreds();
  const report = {
    env: {
      SUPABASE_URL: !!(process.env.SUPABASE_URL || '').trim(),
      SUPABASE_SERVICE_ROLE_KEY: !!(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim(),
      TG_BOT_TOKEN: !!(process.env.TG_BOT_TOKEN || '').trim(),
      TG_CHAT_ID: !!(process.env.TG_CHAT_ID || '').trim(),
    },
    supabaseHost: supabaseHost(),
    expectedHost: 'ysxgnqbvbtwbpcfqqkzm.supabase.co',
    openAt: OPEN_AT_ISO,
    serverNow: new Date().toISOString(),
    supabase: 'не проверено',
    tables: {},
    telegram: 'не проверено',
    tgQueue: tgStatus(),
    tgChat: { value: creds.chat || '(пусто)', source: creds.source },
    tgLastError: getLastError() || null,
    outbox: 'не проверено',
  };
  try {
    for (const t of ['chapters', 'questions', 'app_users', 'app_sessions', 'chapter_progress', 'question_attempts', 'tg_outbox', 'app_settings']) {
      const { count, error } = await db().from(t).select('*', { count: 'exact', head: true });
      report.tables[t] = error ? friendly(error) : `ok (${count} строк)`;
    }
    report.supabase = 'подключение ok';
  } catch (e) {
    report.supabase = friendly(e);
  }
  report.telegram = await tgCheck();
  report.outbox = await outboxStatus();
  if (new URL(req.url).searchParams.get('tg') === '1') {
    report.testMessage = (await tgSendNow('🧪 <b>Тестовое сообщение</b>\nЛоги birthday-express работают ✅')) ? 'отправлено' : ('НЕ отправлено: ' + getLastError());
  }
  return NextResponse.json(report, { status: 200 });
}