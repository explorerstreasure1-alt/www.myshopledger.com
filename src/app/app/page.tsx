import { redirect } from "next/navigation";
import { LedgerApp } from "@/components/LedgerApp";
import { KilitEkrani } from "@/components/KilitEkrani";
import { getSession } from "@/lib/auth/session";
import { authDb } from "@/lib/auth/db";
import { createScopedDb } from "@/lib/user-data";
import { abonelikKilitli, trialGunKalan } from "@/lib/abonelik";
import { hasDatabase } from "@/db";

export const dynamic = "force-dynamic";

/**
 * ANA PANEL (/app) — çok kullanıcılı SaaS geçidi.
 * ==============================================
 * Sırayla zorunlu kontroller (hepsi SUNUCU tarafında):
 *  1. Oturum geçeri → yoksa /giris?next=/app (TEST 1 ve TEST 7)
 *  2. Kullanıcı DB'de aktif mi → değilse girişe dön (silinmiş/pasif hesap)
 *  3. Kullanıcı sektörünü seçmiş mi → seçmemişse /secim (ilk giriş akışı)
 *  4. Veriler OTURUMUN KULLANICISI kapsamında yüklenir (kiracı izolasyonu).
 *
 * "Yerel masaüstü modu" muafiyeti kaldırıldı: DATABASE_URL yapılandırılmamışsa
 * panel AÇILMAZ — kurulum gerekli bilgilendirmesi gösterilir (fail-closed).
 */
export default async function AppPage() {
  const session = await getSession();
  if (!session) redirect("/giris?next=/app");

  if (!hasDatabase) {
    return (
      <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xl">
          <h1 className="text-xl font-extrabold text-slate-900">Veritabanı gerekli</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Çok kullanıcılı çalışma için PostgreSQL bağlantısı zorunludur. Sunucu yöneticisi
            <code className="mx-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs">DATABASE_URL</code>
            ortam değişkenini yapılandırmalıdır.
          </p>
        </div>
      </div>
    );
  }

  let user;
  try {
    user = await authDb.getUserById(session.userId);
  } catch (err) {
    console.error("[app] kullanıcı okunamadı:", err);
    user = null;
  }
  if (!user || user.status !== "active") redirect("/giris?next=/app");

  // Abonelik kilidi: ücretsiz deneme bitti ve plan pro değilse → kilit ekranı.
  // (Ödeme akışı açık kalır: KilitEkrani Polar'a götürür; /hesabim kilitliyken de erişilebilir.)
  if (abonelikKilitli(user)) {
    return (
      <KilitEkrani
        trialLeft={trialGunKalan(user)}
        email={user.email}
        businessName={[user.ad, user.soyad].filter(Boolean).join(" ").trim() || "My Shop"}
      />
    );
  }

  // Sektör seçimi tamamlanmamışsa önce sektör ekranı (TEST: yeni kullanıcı akışı)
  if (!user.sector) redirect("/secim");

  let initial;
  try {
    const db = await createScopedDb(user.id, user.sector);
    initial = await db.getInitData();
  } catch (err) {
    console.error("[app] veri yüklenemedi:", err);
    return (
      <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xl">
          <h1 className="text-xl font-extrabold text-slate-900">Veriler yüklenemedi</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Veritabanına şu an ulaşılamıyor. Lütfen biraz sonra sayfayı yenileyin; sorun sürerse
            veritabanı bağlantısını kontrol edin.
          </p>
          <a href="/cikis" className="mt-4 inline-block min-h-11 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">
            Çıkış yap
          </a>
        </div>
      </div>
    );
  }

  // Deneme sayacı gerçek veriyle iletilir: ProBanner son günlerde çıkar (gun <= 4),
  // Ayarlar > Abonelik bölümü denemenin ilk günlerinde gizlenir (satış kokmasın).
  const gun = trialGunKalan(user);
  return (
    <LedgerApp
      initial={initial}
      sub={{ plan: user.plan, gun, email: user.email }}
      trial={user.plan === "pro" ? undefined : { gun, email: user.email }}
      sector={user.sector}
    />
  );
}
