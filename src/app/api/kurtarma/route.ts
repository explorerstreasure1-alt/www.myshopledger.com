import { NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { saasConfigured } from "@/lib/tenant";
import {
  dogrula,
  hashAnneAdi,
  hashJeton,
  hashPin,
  pinGecerliMi,
  telefonSon4,
  yeniJeton,
} from "@/lib/kurtarma";
import { GIZLI_NESNELER, KURTARMA_JETON_DK } from "@/lib/sector";

export const dynamic = "force-dynamic";

/**
 * Şifre kurtarma API'si (SaaS modu).
 *
 *  action=kaydet  (oturumlu): anne adı + telefon + gizli nesne + 6 haneli PIN
 *              kaydet/güncelle. Hassas alanlar hash'lenir; anne adının tamamı
 *              saklanmaz (yalnızca ilk iki harfin hash'i), PIN asla düz metin
 *              tutulmaz, telefondan yalnızca son 4 hane saklanır.
 *  action=dogrula (açık): e-posta + anne adının ilk iki harfi + telefonun son
 *              dört hanesi + gizli nesne + PIN. Dördü birden eşleşirse tek
 *              kullanımlık, 15 dk geçerli jeton döner. 5 başarısız deneme →
 *              15 dk hesap kilidi. Hesap varlığı sızdırılmaz (aynı mesaj).
 *  action=sifirla (açık): jeton + yeni şifre. Jeton geçerliyse şifre
 *              service-role ile güncellenir, jeton ve deneme sayaçları sıfırlanır.
 *
 * Yerel (Supabase'siz) modda bu akış yoktur → 503.
 */
export async function POST(request: Request) {
  if (!saasConfigured()) {
    return NextResponse.json({ error: "saas-gerekli" }, { status: 503 });
  }
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = String(body.action || "");

    if (action === "kaydet") return await kaydet(body);
    if (action === "durum") return await durum(body);
    if (action === "dogrula") return await dogrulaAction(body);
    if (action === "sifirla") return await sifirlaAction(body);
    return NextResponse.json({ error: "gecersiz-action" }, { status: 400 });
  } catch (e) {
    const msg = String((e as { message?: string })?.message || e);
    return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
  }
}

/** Oturumlu kullanıcı kendi kurtarma bilgilerini kaydedar/günceller. */
async function kaydet(body: Record<string, unknown>) {
  const supa = await createClient();
  const { data: { user } } = await supa.auth.getUser();
  if (!user) return NextResponse.json({ error: "login-required" }, { status: 401 });

  const anneAdi = String(body.anneAdi || "").trim();
  const telefon = String(body.telefon || "").trim();
  const gizliNesne = String(body.gizliNesne || "").trim();
  const pin = String(body.pin || "");

  if (anneAdi.replace(/\s/g, "").length < 2) {
    return NextResponse.json({ error: "anne-adi-gerekli" }, { status: 400 });
  }
  if (telefonSon4(telefon).length < 4) {
    return NextResponse.json({ error: "telefon-gerekli" }, { status: 400 });
  }
  if (!(GIZLI_NESNELER as readonly string[]).includes(gizliNesne)) {
    return NextResponse.json({ error: "gizli-nesne-gerekli" }, { status: 400 });
  }
  if (!pinGecerliMi(pin)) {
    return NextResponse.json({ error: "pin-6-hane" }, { status: 400 });
  }

  const satir = {
    user_id: user.id,
    anne_ad_hash: hashAnneAdi(user.id, anneAdi),
    telefon_son4: telefonSon4(telefon),
    gizli_nesne: gizliNesne,
    pin_hash: hashPin(user.id, pin),
    deneme: 0,
    kilitliye_kadar: null,
    reset_token_hash: null,
    reset_token_expires: null,
    guncelleme_zamani: new Date().toISOString(),
  };
  const { error } = await supa.from("kurtarma_bilgileri").upsert(satir, { onConflict: "user_id" });
  if (error) {
    // Tablo henüz yoksa (migration öncesi) anlaşılır hata.
    const msg = String(error.message || "");
    if (msg.includes("does not exist") || msg.includes("PGRST205")) {
      return NextResponse.json({ error: "migration-gerekli", tablo: "kurtarma_bilgileri" }, { status: 503 });
    }
    return NextResponse.json({ error: msg.slice(0, 200) }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

/** Oturumlu kullanıcı: kurtarma bilgisi kayıtlı mı? (Ayarlar > Güvenlik durumu) */
async function durum(_body: Record<string, unknown>) {
  const supa = await createClient();
  const { data: { user } } = await supa.auth.getUser();
  if (!user) return NextResponse.json({ error: "login-required" }, { status: 401 });
  const { data, error } = await supa
    .from("kurtarma_bilgileri")
    .select("user_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (error) {
    const msg = String(error.message || "");
    if (msg.includes("does not exist") || msg.includes("PGRST205")) {
      return NextResponse.json({ kayitli: false, migrationGerekli: true });
    }
    return NextResponse.json({ error: msg.slice(0, 200) }, { status: 500 });
  }
  return NextResponse.json({ kayitli: !!data });
}

const GENEL_HATA = "Bilgiler eşleşmedi. Lütfen kontrol edip tekrar deneyin.";

/** Açık: e-posta + 4 doğrulama bilgisi → tek kullanımlık sıfırlama jetonu. */
async function dogrulaAction(body: Record<string, unknown>) {
  const email = String(body.email || "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "email-gerekli" }, { status: 400 });
  }

  const service = await createServiceClient();

  // E-posta → user id (profiles tablosu; hesap yoksa da aynı genel mesaj: varlık sızmasın).
  let userId: string | null = null;
  try {
    const { data } = await service.from("profiles").select("id").ilike("email", email).limit(1).maybeSingle();
    userId = data ? String((data as { id?: unknown }).id ?? "") || null : null;
  } catch {
    userId = null;
  }

  const girdi = {
    anneAdi: String(body.anneAdi || ""),
    telefon: String(body.telefon || ""),
    gizliNesne: String(body.gizliNesne || ""),
    pin: String(body.pin || ""),
  };

  if (!userId) {
    return NextResponse.json({ ok: false, mesaj: GENEL_HATA }, { status: 401 });
  }

  const { data: kayitRow } = await service
    .from("kurtarma_bilgileri")
    .select("*")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();

  if (!kayitRow) {
    return NextResponse.json({ ok: false, mesaj: GENEL_HATA }, { status: 401 });
  }

  const sonuc = dogrula(
    {
      anne_ad_hash: String(kayitRow.anne_ad_hash || ""),
      telefon_son4: String(kayitRow.telefon_son4 || ""),
      gizli_nesne: String(kayitRow.gizli_nesne || ""),
      pin_hash: String(kayitRow.pin_hash || ""),
      deneme: Number(kayitRow.deneme || 0),
      kilitliye_kadar: kayitRow.kilitliye_kadar ? String(kayitRow.kilitliye_kadar) : null,
    },
    girdi,
    userId,
  );

  // Sayaç/kilit durumunu kalıcılaştır.
  await service
    .from("kurtarma_bilgileri")
    .update({ deneme: sonuc.yeniDeneme, kilitliye_kadar: sonuc.yeniKilitliyeKadar, guncelleme_zamani: new Date().toISOString() })
    .eq("user_id", userId);

  if (!sonuc.ok) {
    return NextResponse.json({ ok: false, kilitli: sonuc.kilitli, kalanDeneme: sonuc.kalanDeneme, mesaj: sonuc.mesaj }, { status: sonuc.kilitli ? 429 : 401 });
  }

  // Başarılı: sayaç sıfırla + tek kullanımlık jeton üret.
  const jeton = yeniJeton();
  const expires = new Date(Date.now() + KURTARMA_JETON_DK * 60_000).toISOString();
  await service
    .from("kurtarma_bilgileri")
    .update({
      deneme: 0,
      kilitliye_kadar: null,
      reset_token_hash: hashJeton(jeton),
      reset_token_expires: expires,
      guncelleme_zamani: new Date().toISOString(),
    })
    .eq("user_id", userId);

  return NextResponse.json({ ok: true, jeton, expires });
}

/** Açık: jeton + yeni şifre → şifreyi değiştir (service role). */
async function sifirlaAction(body: Record<string, unknown>) {
  const jeton = String(body.jeton || "");
  const sifre = String(body.sifre || "");
  if (!jeton || jeton.length < 32) {
    return NextResponse.json({ error: "jeton-gerekli" }, { status: 400 });
  }
  if (sifre.length < 6) {
    return NextResponse.json({ error: "sifre-kisa" }, { status: 400 });
  }

  const service = await createServiceClient();
  const hash = hashJeton(jeton);

  const { data: row } = await service
    .from("kurtarma_bilgileri")
    .select("user_id, reset_token_expires")
    .eq("reset_token_hash", hash)
    .limit(1)
    .maybeSingle();

  if (!row?.user_id || !row.reset_token_expires || new Date(String(row.reset_token_expires)).getTime() <= Date.now()) {
    return NextResponse.json({ error: "jeton-gecersiz" }, { status: 401 });
  }

  const { error } = await service.auth.admin.updateUserById(String(row.user_id), { password: sifre });
  if (error) {
    return NextResponse.json({ error: String(error.message || "sifre-guncellenemedi").slice(0, 200) }, { status: 500 });
  }

  // Jetonu tüket + deneme sayaçlarını sıfırla (tek kullanımlık).
  await service
    .from("kurtarma_bilgileri")
    .update({
      reset_token_hash: null,
      reset_token_expires: null,
      deneme: 0,
      kilitliye_kadar: null,
      guncelleme_zamani: new Date().toISOString(),
    })
    .eq("user_id", String(row.user_id));

  return NextResponse.json({ ok: true });
}
