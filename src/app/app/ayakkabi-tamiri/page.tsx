import { redirect } from "next/navigation";
import { requireAppUser } from "@/lib/app-gate";
import { AyakkabiPaneli } from "@/components/AyakkabiPaneli";

export const dynamic = "force-dynamic";

/**
 * Ayakkabı tamiri çalışma alanı — yalnızca sektörü "ayakkabi" olan kullanıcıya.
 * Diğer sektörler panele yönlendirilir (§5: sektör iş alanları birbirine karışmaz).
 */
export default async function AyakkabiTamiriPage() {
  const user = await requireAppUser();
  if (user.sector !== "ayakkabi") redirect("/app");
  return <AyakkabiPaneli />;
}
