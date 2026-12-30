import { redirect } from "next/navigation";
import { LedgerApp } from "@/components/LedgerApp";
import { KilitEkrani } from "@/components/KilitEkrani";
import { SektorSecimEkrani } from "@/components/SektorSecimEkrani";
import { getInitData } from "@/lib/data";
import { getAuthContext } from "@/lib/tenant";
import { createClient } from "@/lib/supabase/server";
import { tenantDb } from "@/lib/data-tenant";
import { blobAyarOku } from "@/lib/blob-ayar";
import { sectorFileDb } from "@/lib/sector-data";
import { sektorMu } from "@/lib/sector";

export const dynamic = "force-dynamic";

export default async function AppPage() {
  const ctx = await getAuthContext();

  // Tek-kullanıcı modu (Supabase bağlı değil): eski davranış
  if (ctx.mode === "local") {
    const initial = await getInitData();
    // Yerel modda sektör ayarlar dosyasında saklanır (yoksa ilk girişte sorulur).
    const sektor = await sectorFileDb().then((s) => s.getSektor()).catch(() => null);
    if (!sektorMu(sektor)) return <SektorSecimEkrani />;
    return <LedgerApp initial={initial} sektor={sektor} />;
  }

  if (!ctx.user || !ctx.business) redirect("/giris");

  // Trial bitti + free plan → full kilit
  if (!ctx.canUse) {
    return <KilitEkrani trialLeft={ctx.trialLeft} email={ctx.user.email} businessName={ctx.business.name} />;
  }

  const supa = await createClient();
  const db = tenantDb(supa, ctx.business.id, ctx.business.name);
  const initial = await db.getInitData();
  // Hesap mührü: bu Google hesabının Vercel'deki kayıtlı ayarı varsa ilk açılışa işle.
  const muhur = await blobAyarOku(ctx.business.id);
  if (muhur) {
    initial.ayarlar = {
      ...initial.ayarlar,
      whatsappIsletme: muhur.whatsappIsletme,
      waSablonAlindi: muhur.waSablonAlindi,
      waSablonHazir: muhur.waSablonHazir,
      googleYorumLink: muhur.googleYorumLink,
    };
  }

  // İlk giriş: sektör seçilmemişse dört kartlık seçim ekranı (kayıtlar korunur).
  const sektor = ctx.business.sektor ?? null;
  if (!sektorMu(sektor)) return <SektorSecimEkrani />;

  const trial =
    ctx.business.plan === "pro"
      ? undefined
      : { gun: ctx.trialLeft, email: ctx.user.email };
  const sub = { plan: ctx.business.plan, gun: ctx.trialLeft, email: ctx.user.email };
  return <LedgerApp initial={initial} sektor={sektor} trial={trial} sub={sub} />;
}
