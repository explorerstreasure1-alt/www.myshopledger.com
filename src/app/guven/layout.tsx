import type { Metadata } from "next";
import type { ReactNode } from "react";
import { headers } from "next/headers";
import { sunucuDili, sunucuT } from "@/lib/dil-sunucu";

/**
 * Güven sayfası meta başlığı — tarayıcı dili (Accept-Language) üzerinden
 * yerelleştirilir (PHASE 4: sistem metinleri de arayüz dilinde kalır).
 */
export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const dil = sunucuDili(h);
  return {
    title: sunucuT(dil, "meta_guven_title"),
    description: sunucuT(dil, "meta_guven_desc"),
    alternates: { canonical: "/guven" },
    robots: { index: true, follow: true },
  };
}

export default function GuvenLayout({ children }: { children: ReactNode }) {
  return children;
}
