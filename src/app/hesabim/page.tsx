import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { authDb } from "@/lib/auth/db";
import { AccountPanel } from "@/components/AccountPanel";

export const dynamic = "force-dynamic";

/**
 * /hesabim — hesap kartı (profil + abonelik + işletme faaliyet alanı + çıkış).
 * Oturum zorunludur (middleware + sunucu kontrolü).
 */
export default async function HesabimPage() {
  const session = await getSession();
  if (!session) redirect("/giris?next=/hesabim");

  const user = await authDb.getUserById(session.userId).catch(() => null);
  if (!user || user.status !== "active") redirect("/giris?next=/hesabim");

  return <AccountPanel initialSector={user.sector ?? null} />;
}
