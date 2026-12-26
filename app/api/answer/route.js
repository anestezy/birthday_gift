import { NextResponse } from "next/server";
import { friendly } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { submitAnswer } from "@/lib/game";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "auth" }, { status: 401 });
    const { answer, questionId, attemptId } = await req.json();
    const { status, body } = await submitAnswer(
      user,
      answer,
      questionId,
      attemptId,
    );
    return NextResponse.json(body, { status });
  } catch (e) {
    console.error("[answer]", e);
    return NextResponse.json({ error: friendly(e) }, { status: 500 });
  }
}
