import { redirect } from "next/navigation";
import { LedgerApp } from "@/components/LedgerApp";
import { getInitData } from "@/lib/data";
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
    const initial = await getInitData();
    return <LedgerApp initial={initial} />;
  }

  redirect("/giris");
}