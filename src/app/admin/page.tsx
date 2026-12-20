import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { isAdmin } from "@/lib/auth/admin";
import { authConfigured } from "@/lib/auth/guard";
import { authDb } from "@/lib/auth/db";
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

  const users = await authDb.listUsers();
  return <AdminPanel users={users} currentUserId={session.userId} />;
}