import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { authDb } from "@/lib/auth/db";
import { abonelikKilitli } from "@/lib/abonelik";
import { GlobalBar } from "@/components/GlobalBar";
import { AnimatedLedgerBg } from "@/components/AnimatedLedgerBg";
import { SectorPicker } from "@/components/SectorPicker";
import { PwaInstallBanner } from "@/components/PwaInstallBanner";

export const dynamic = "force-dynamic";

/**
 * /secim — ilk giriş sektör seçim ekranı.
 * - Oturum yoksa girişe döner.
 * - Sektörü zaten seçilmişse doğrudan panele (/app) geçer (tekrar sorulmaz).
 * - Görsel kimlik: landing ile aynı — hareketli defter arka planı + dil seçici.
 */
export default async function SecimPage() {
  const session = await getSession();
  if (!session) redirect("/giris?next=/secim");

  const user = await authDb.getUserById(session.userId).catch(() => null);
  if (!user || user.status !== "active") redirect("/giris?next=/secim");
  // Abonelik kilidi: deneme bittiyse sektör ekranı yerine kilit ekranı (/app).
  if (abonelikKilitli(user)) redirect("/app");
  if (user.sector) redirect("/app");

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-gradient-to-b from-slate-50 to-slate-100 text-slate-900">
      <AnimatedLedgerBg />
      <div className="relative mx-auto max-w-2xl px-4 pt-4">
        <GlobalBar compact />
      </div>
      <div className="relative">
        <SectorPicker />
      </div>
      <PwaInstallBanner />
    </div>
  );
}
