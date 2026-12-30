import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { isAdmin } from "@/lib/auth/admin";
import { authConfigured } from "@/lib/auth/guard";
import { authDb } from "@/lib/auth/db";
import { sunucuDili, sunucuT } from "@/lib/dil-sunucu";
import AdminPanel from "@/components/AdminPanel";

export const dynamic = "force-dynamic";

/**
 * Yönetici paneli — sunucu tarafında çift yetki kontrolü (talimat §8, §11):
 * 1) DB tabanlı oturum geçerli olmalı (silinmiş/süresi dolmuş oturum çalışmaz)
 * 2) users.role === 'admin' VE e-posta ADMIN_EMAIL ile eşleşmeli
 * Normal kullanıcı bu sayfaya giremez; auth yapılandırılmamışsa da erişim kapalıdır.
 */
export default async function AdminPage() {
  if (!authConfigured()) redirect("/giris");

  const session = await getSession();
  if (!session) redirect("/giris");
  if (!(session.role === "admin" && isAdmin(session.email))) redirect("/giris");

  // DB hatası (ör. Neon erişilemiyorsa) tüm render'ı KIRMAZ — anlaşılır bilgilendirme çizilir.
  // Metinler ziyaretçi dilinde (PHASE 4).
  const sunucuDil = sunucuDili(await headers());
  let users;
  try {
    users = await authDb.listUsers();
  } catch (err) {
    console.error("[admin] listUsers başarısız:", err);
    return (
      <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xl">
          <h1 className="text-xl font-extrabold text-slate-900">{sunucuT(sunucuDil, "hata_admin_t")}</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{sunucuT(sunucuDil, "hata_veri_b")}</p>
          <a href="/app" className="mt-4 inline-block min-h-11 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">
            {sunucuT(sunucuDil, "hesabim_back")}
          </a>
        </div>
      </div>
    );
  }
  return <AdminPanel users={users} currentUserId={session.userId} />;
}