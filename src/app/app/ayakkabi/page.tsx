import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/tenant";
import { KilitEkrani } from "@/components/KilitEkrani";
import { AyakkabiSayfasi } from "@/components/AyakkabiSayfasi";
import { sectorFileDb } from "@/lib/sector-data";

export const dynamic = "force-dynamic";

/** Ayakkabı tamircisi modülü — yalnızca sektörü "ayakkabi" olan işletmelere görünür. */
export default async function AyakkabiPage() {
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

  if (sektor !== "ayakkabi") redirect("/app");

  return <AyakkabiSayfasi />;
}
