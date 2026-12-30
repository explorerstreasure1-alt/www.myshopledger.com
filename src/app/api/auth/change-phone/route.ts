import { NextResponse } from "next/server";
import { verifyPassword } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { getSession } from "@/lib/auth/session";
import { authUnavailable, originAllowed, clientIp } from "@/lib/auth/guard";
import { normalizeTelefonE164 } from "@/lib/telefon";

export const dynamic = "force-dynamic";

/**
 * TELEFON DEĞİŞTİR (oturumdayken) — talimat PHASE 12 §5.
 * =========================================================
 * Güvenlik kuralları:
 *  - Oturum ZORUNLUDUR + MEVCUT ŞİFRE Argon2id ile doğrulanır: yalnızca
 *    numarasını girerek başkasının hesabına ele geçirme imkânsızdır.
 *  - Yeni numara E.164'e çözülmalı (uluslararası destek) ve BAŞKA bir hesaba
 *    bağlı OLMAMALI (app-kontrol + partial unique indeks + transaction).
 *  - "Numara kullanımda" GENEL döner: numaranın kime ait olduğu / hesabın
 *    varlığı public yanıtta ifşa edilmez.
 *  - Hesap geçmişi + abonelik/ödeme kayıtları AYNEN korunur (yalnızca
 *    telefon alanları güncellenir; kimlik/oturum/PIN değişmez).
 *  - Denetim kaydı + hafif rate limit (15 dk'da 10 deneme).
 */
export async function POST(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return unavailable;
  if (!originAllowed(req)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const { telefon, telefonUlke, password } = (await req.json()) as {
      telefon?: string;
      telefonUlke?: string;
      password?: string;
    };
    if (!telefon || !password) {
      return NextResponse.json({ error: "all_fields_required" }, { status: 400 });
    }

    // Hafif rate limit: kullanıcı başına 15 dakikada 10 deneme
    const rl = await authDb.rateLimitHit(`tel:${session.userId}`, "changeTel", 15);
    if (rl.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const user = await authDb.getUserById(session.userId);
    if (!user || user.status !== "active") {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    // Kimlik doğrulama: mevcut şifre (hesap ele geçirmeyi engeller)
    const ok = await verifyPassword(String(password), user.passwordHash);
    if (!ok) {
      await authDb.writeAuditLog(user.id, "change_phone_failed", "wrong_password", clientIp(req));
      return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
    }

    // E.164 normalizasyon + doğrulama (ülke seçimi yerel formatlar içindir)
    const ulke = String(telefonUlke ?? "").trim().toUpperCase();
    const e164 = normalizeTelefonE164(telefon, ulke || "TR");
    if (!e164) {
      return NextResponse.json({ error: "invalid_phone" }, { status: 400 });
    }

    // Benzersizlik: başka hesaba bağlıysa GENEL yanıt (varlık sızmaz)
    const sonuc = await authDb.updateTelefon(user.id, e164, e164);
    if ("phoneExists" in sonuc) {
      await authDb.writeAuditLog(user.id, "change_phone_blocked", "phone linked to another account (genel yanıt verildi)", clientIp(req));
      return NextResponse.json({ error: "phone_unavailable" }, { status: 409 });
    }

    await authDb.writeAuditLog(user.id, "phone_changed", "user-initiated change from /hesabim", clientIp(req));
    return NextResponse.json({ ok: true, telefon: e164 });
  } catch (err) {
    console.error("[auth/change-phone] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}