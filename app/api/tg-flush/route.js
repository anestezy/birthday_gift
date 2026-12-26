import { NextResponse } from 'next/server';
import { flush, outboxStatus } from '@/lib/telegram';
import { currentUser } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req) {
  const url = new URL(req.url);
  const secret = process.env.CRON_SECRET || process.env.SESSION_SECRET || '';
  const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let allowed = !!secret && (bearer === secret || url.searchParams.get('key') === secret);
  if (!allowed) {
    try {
      const user = await currentUser();
      allowed = !!user && user.role === 'admin';
    } catch {}
  }
  if (!allowed) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { sent } = await flush(50);
  return NextResponse.json({ ok: true, sent, pending: await outboxStatus() });
}