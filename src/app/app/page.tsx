import { redirect } from "next/navigation";
import { LedgerApp } from "@/components/LedgerApp";
import { getInitData } from "@/lib/data";
import { bellekVarsayilanlari } from "@/lib/file-store";
import { getAuthContext } from "@/lib/tenant";
import { getSession } from "@/lib/auth/session";
import { authConfigured } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

export default async function AppPage() {
  const ctx = await getAuthContext();

  if (ctx.mode === "local") {
    // Auth yapılandırılmışsa (DATABASE_URL + Neon) /app giriş zorunludur.
    // Yapılandırılmamışsa yerel mod davranışı korunur (mevcut çalışan uygulama bozulmaz).
    if (authConfigured()) {
      const session = await getSession();
      if (!session) redirect("/giris?next=/app");
    }
    // Son garanti: getInitData kendi içinde korumalıdır; yine de beklenmedik
    // bir hata olursa kullanıcıya production hata sayfası GÖSTERİLMEZ —
    // varsayılan verilerle çizim yapılır (salt-okunur Vercel FS senaryosu).
    let initial;
    try {
      initial = await getInitData();
    } catch (err) {
      console.error("[app] getInitData beklenmedik hata — varsayılan verilerle çiziliyor:", err);
      initial = bellekVarsayilanlari();
    }
    return <LedgerApp initial={initial} />;
  }

  redirect("/giris");
}