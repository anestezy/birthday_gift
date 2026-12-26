import { NextResponse } from "next/server";
import { flush, outboxStatus, clearBlock } from "@/lib/telegram";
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

export async function GET(req) {
  if (!(await allowed(req)))
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  clearBlock();
  const started = Date.now();
  let sent = 0;
  for (let i = 0; i < 6 && Date.now() - started < 20000; i++) {
    const r = await flush(10);
    sent += r.sent;
    if (!r.sent) break;
  }
  return NextResponse.json({ sent, outbox: await outboxStatus() });
}
