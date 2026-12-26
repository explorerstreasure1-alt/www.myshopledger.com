import { redirect } from "next/navigation";
import { requireAppUser } from "@/lib/app-gate";
import { TeknikServisPaneli } from "@/components/TeknikServisPaneli";

export const dynamic = "force-dynamic";

/**
 * Teknik servis çalışma alanı — yalnızca sektörü "teknik_servis" olan kullanıcıya.
 * Diğer sektörler panele yönlendirilir (§5: sektör iş alanları birbirine karışmaz).
 */
export default async function TeknikServisPage() {
  const user = await requireAppUser();
  if (user.sector !== "teknik_servis") redirect("/app");
  return <TeknikServisPaneli />;
}
