import { NextResponse } from "next/server";
import { hashPassword } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { authUnavailable, originAllowed, clientIp } from "@/lib/auth/guard";
import { isAdmin } from "@/lib/auth/admin";
import { normalizeEmail } from "@/lib/auth/normalize";
import { GIZLI_SIMGE_IDLERI } from "@/lib/gizli-simgeler";
import { normalizeTelefonE164 } from "@/lib/telefon";

export const dynamic = "force-dynamic";

/**
 * KAYIT (talimat §1-§4)
 * =====================
 * - E-posta doğrulama YOKTUR: hesap doğrudan oluşturulur, kullanıcı hemen giriş yapabilir.
 * - Gizli simge ZORUNLUDUR: yalnızca çizim/ikon kablosundaki sabit icon_id kabul edilir
 *   (GIZLI_SIMGE_IDLERI). Metin/emoji/serbest değer reddedilir. Veritabanına icon_id yazılır.
 * - 6 haneli PIN sunucuda üretilir ve kullanıcı + PIN TEK transaction ile kaydedilir.
 *   Benzersizlik DB seviyesindedir (pin_unique_key UNIQUE indeks); çakışmada yeni PIN denenir.
 *   PIN üretimi başarısızsa HESAP OLUŞMAZ (fail-closed).
 * - Yanıt şablonu hesap varlığı sızmaz: yeni hesapta { ok, recoveryPin },
 *   mevcut e-postada { ok, recoveryPin: null } — aynı şekil, yalnızca PIN boş.
 *   recoveryPin YALNIZCA bu yanıtta bir kez görünür; DB'de Argon2id hash saklanır.
 */
export async function POST(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return unavailable;
  if (!originAllowed(req)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { ad, soyad, telefon, email, password, passwordConfirm, gizliIconId } = body || {};

    // ---- Form doğrulaması ----
    if (!ad || !soyad || !telefon || !email || !password || !passwordConfirm || !gizliIconId) {
      return NextResponse.json({ error: "all_fields_required" }, { status: 400 });
    }
    if (String(password).length > 128 || String(passwordConfirm).length > 128) {
      return NextResponse.json({ error: "password_too_long" }, { status: 400 });
    }
    if (password !== passwordConfirm) {
      return NextResponse.json({ error: "passwords_do_not_match" }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "password_too_short" }, { status: 400 });
    }
    // Gizli simge: yalnızca katalogdaki sabit icon_id'ler kabul edilir
    if (!GIZLI_SIMGE_IDLERI.has(String(gizliIconId))) {
      return NextResponse.json({ error: "invalid_secret_icon" }, { status: 400 });
    }
    // Normalizasyon: trim → NFC → lowercase (login/forgot ile BIREBİR aynı hat —
    // farklı normalizasyon "kayıt oldu ama girişte 401" kök nedenidir)
    const emailTrim = normalizeEmail(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim) || emailTrim.length > 200) {
      return NextResponse.json({ error: "invalid_email" }, { status: 400 });
    }

    // ---- TELEFON: E.164 normalize + doğrula (PHASE 5/12) ----
    // Uluslararası formatlar desteklenir ("+49...", "+1..."); yerel TR formatları
    // ("0552...", "(552)...") ülke seçimine/ağ varsayılanına göre çözülür.
    // Çözülemeyen numara REDDEDİLİR — boş/bozuk numara ile hesap açılmaz.
    const telefonUlke = String(body.telefonUlke ?? "").trim().toUpperCase();
    const telefonE164 = normalizeTelefonE164(telefon, telefonUlke || "TR");
    if (!telefonE164) {
      return NextResponse.json({ error: "invalid_phone" }, { status: 400 });
    }

    const ip = clientIp(req);

    // ---- Rate limit: e-posta başına + IP başına (60 dakikada sınırlı) ----
    const emailLimit = await authDb.rateLimitHit(emailTrim, "register", 60);
    if (emailLimit.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }
    const ipLimit = await authDb.rateLimitHit(`ip:${ip}`, "register", 60);
    if (ipLimit.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    // ---- Şifre hash'le (Argon2id) ----
    const passwordHash = await hashPassword(password);

    // ---- Kullanıcı + benzersiz PIN: TEK transaction, çakışmada yeni PIN (DB garantili) ----
    // E-posta zaten kayıtlıysa kullanıcı varlığı ifşa edilmez: yeni hesapla AYNI yanıt şablonu.
    const sonuc = await authDb.createUserWithPin({
      ad: String(ad).trim().slice(0, 100),
      soyad: String(soyad).trim().slice(0, 100),
      // Telefon E.164 olarak YAZILIR (standardizasyon — PHASE 5 §4): gösterim
      // dahil tüm yerler aynı biçimli numarayı görür, biçim tutarsızlığından
      // kaynaklı mükerrer hesap imkânsızlaşır.
      telefon: telefonE164,
      telefonE164,
      email: emailTrim,
      passwordHash,
      gizliIconId: String(gizliIconId),
      role: isAdmin(emailTrim) ? "admin" : "user",
    });

    // TELEFON çakışması (aynı numara başka hesapta): e-posta çakışmasıyla
    // AYNI genel şablon — hesap varlığı hangi alandan olduğu sızmaz; arayüz
    // kullanıcıyı giriş/kurtarma akışına yönlendirir (PHASE 12 §3 adım 7-8).
    if ("phoneExists" in sonuc) {
      await authDb.writeAuditLog(
        null,
        "register_blocked_existing_phone",
        "Yeniden kayıt denemesi: telefon numarası başka bir hesapta kayıtlı (numara ifşa edilmez)",
        ip
      ).catch(() => undefined);
      return NextResponse.json({ ok: true, recoveryPin: null }, { status: 200 });
    }

    if ("emailExists" in sonuc) {
      // Varlık ifşa EDİLMEZ (yanıt yeni hesapla aynı şablonda) — ama yönetici bu
      // denemesi görebilsin: "kayıt oldum sanıp yeni şifreyle giriş edip 401 alan"
      // kullanıcıları bu logla teşhis edilir (AdminPanel → denetim kayıtları).
      const mevcut = await authDb.getUserByEmail(emailTrim).catch(() => null);
      await authDb.writeAuditLog(
        mevcut?.id ?? null,
        "register_blocked_existing_email",
        "Yeniden kayıt denemesi: e-posta zaten kayıtlı; yeni şifreyle giriş 401 alır (beklenen davranış — şifre kurtarma akışına yönlendirin)",
        ip
      ).catch(() => undefined);
      return NextResponse.json({ ok: true, recoveryPin: null }, { status: 200 });
    }

    await authDb.writeAuditLog(sonuc.user.id, "user_registered", `role=${sonuc.user.role}`, ip);

    // ---- Yanıt ----
    // recoveryPin YALNIZCA bu yanıtta bir kez açık metin döner (DB'de hash saklanır).
    // Kayıt sonrası OTURUM AÇILMAZ — kullanıcı PIN'i kaydedip giriş sayfasına geçer.
    // Şablon, mevcut e-posta yanıtıyla ({ ok, recoveryPin: null } BİREBİR aynı şekil):
    // hesap varlığı yanıt şekli/uzunluğundan dahi sızmaz.
    return NextResponse.json({
      ok: true,
      recoveryPin: sonuc.pin,
    }, { status: 200 });
  } catch (err) {
    console.error("[auth/register] error:", err);
    // pin_generation_failed dahil: PIN'siz/eksik hesap YARATILMAZ, genel hata döner
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
