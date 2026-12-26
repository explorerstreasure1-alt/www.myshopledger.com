import { requireAppUser } from "@/lib/app-gate";
import { MusteriSayfasi } from "@/components/MusteriSayfasi";

export const dynamic = "force-dynamic";

/** Müşteri sayfası — oturum + sektör geçidi (sunucu tarafı). */
export default async function MusterilerPage() {
  await requireAppUser();
  return <MusteriSayfasi />;
}
