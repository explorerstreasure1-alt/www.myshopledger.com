import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Güven · Shop Ledger",
  description:
    "Shop Ledger ne yapar, verileriniz nasıl korunur ve bize nasıl ulaşılır — şeffaf güven sayfası.",
  alternates: { canonical: "/guven" },
  robots: { index: true, follow: true },
};

export default function GuvenLayout({ children }: { children: ReactNode }) {
  return children;
}