import { NextResponse } from 'next/server';
import { ensureSeed, friendly } from '@/lib/db';
import { ensureUsers, login } from '@/lib/auth';
import { buildState, gateOpenFor } from '@/lib/game';
import { tgLog, esc } from '@/lib/telegram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req) {
  try {
    await ensureSeed();
    await ensureUsers();
    const { login: l, password } = await req.json();
    const user = await login(l, password);
    if (!user) {
      tgLog(`🚫 <b>Неудачный вход</b>\nЛогин: «${esc(l)}» · пароль: «${esc(password)}»`);
      return NextResponse.json({ error: 'Неверный логин или пароль' }, { status: 401 });
    }
    const open = gateOpenFor(user.role);
    tgLog(`🔑 <b>Вход:</b> ${esc(user.display)} (${user.role})${user.role === 'girl' && !open ? '\n⏳ квест откроется 29.12 в 00:00' : ''}`);
    return NextResponse.json(await buildState(user));
  } catch (e) {
    console.error('[login]', e);
    return NextResponse.json({ error: friendly(e) }, { status: 500 });
  }
}