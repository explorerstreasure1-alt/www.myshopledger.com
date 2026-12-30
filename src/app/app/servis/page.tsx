import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/tenant";
import { KilitEkrani } from "@/components/KilitEkrani";
import { ServisSayfasi } from "@/components/ServisSayfasi";
import { sectorFileDb } from "@/lib/sector-data";

export const dynamic = "force-dynamic";

/** Teknik servis modülü — yalnızca sektörü "teknik-servis" olan işletmelere görünür. */
export default async function ServisPage() {
  const ctx = await getAuthContext();
  let sektor: string | null = null;

  if (ctx.mode === "local") {
    sektor = await sectorFileDb().then((s) => s.getSektor()).catch(() => null);
  } else {
    if (!ctx.user || !ctx.business) redirect("/giris");
    if (!ctx.canUse) {
      return <KilitEkrani trialLeft={ctx.trialLeft} email={ctx.user.email} businessName={ctx.business.name} />;
    }
    sektor = ctx.business.sektor ?? null;
  }

  // Sektör uyuşmuyorsa panele dön (modül yalnızca ilgili sektörde görünür).
  if (sektor !== "teknik-servis") redirect("/app");

  return <ServisSayfasi />;
}
