import { NextResponse } from 'next/server';
import { friendly } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { resetAdmin } from '@/lib/game';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST() {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: 'auth' }, { status: 401 });
    if (user.role !== 'admin') return NextResponse.json({ error: 'Только для админа' }, { status: 403 });
    return NextResponse.json(await resetAdmin(user));
  } catch (e) {
    console.error('[reset]', e);
    return NextResponse.json({ error: friendly(e) }, { status: 500 });
  }
}