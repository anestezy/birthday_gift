import { NextResponse } from "next/server";
import { logout } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST() {
  try {
    await logout();
  } catch (e) {
    console.error("[logout]", e);
  }
  return NextResponse.json({ ok: true });
}
