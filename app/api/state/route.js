import { NextResponse } from 'next/server';
import { friendly } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { buildState } from '@/lib/game';
import { kickFlush } from '@/lib/telegram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: 'auth' }, { status: 401 });
    kickFlush();
    return NextResponse.json(await buildState(user));
  } catch (e) {
    console.error('[state]', e);
    return NextResponse.json({ error: friendly(e) }, { status: 500 });
  }
}