import { NextResponse } from "next/server";
import { endSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  // Oturum DB kaydını sil + çerezi temizle (artık gerçekten sonlanıyor)
  await endSession(res);
  return res;
}