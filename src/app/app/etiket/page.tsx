import { requireAppUser } from "@/lib/app-gate";
import { EtiketStudyosu } from "@/components/EtiketStudyosu";

export const dynamic = "force-dynamic";

/** Etiket stüdyosu — oturum + sektör geçidi (sunucu tarafı). */
export default async function EtiketPage() {
  await requireAppUser();
  return <EtiketStudyosu />;
}
