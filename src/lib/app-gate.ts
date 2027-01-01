import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { authDb } from "@/lib/auth/db";
import { abonelikKilitli } from "@/lib/abonelik";

/**
 * /app alt sayfaları için ortak sunucu geçidi:
 *  1. Oturum geçerli mi? (DB doğrulamalı — çerez varlığı yetmez)
 *  2. Kullanıcı aktif mi?
 *  3. Abonelik kilidi: deneme bittiyse ve plan pro değilse → /app (KilitEkrani orada)
 *  4. Sektör seçilmiş mi? (edilmemişse /secim'e yönlendir)
 * Başarılıysa users satırını döner; başarısızda redirect() atar (return edilmez).
 */
export async function requireAppUser() {
  const session = await getSession();
  if (!session) redirect("/giris?next=/app");
  const user = await authDb.getUserById(session.userId).catch(() => null);
  if (!user || user.status !== "active") redirect("/giris?next=/app");
  if (abonelikKilitli(user)) redirect("/app");
  if (!user.sector) redirect("/secim");
  return user;
}
