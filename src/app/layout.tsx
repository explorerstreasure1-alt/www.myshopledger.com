import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Caveat, DM_Sans, Literata, Noto_Naskh_Arabic, Noto_Sans } from "next/font/google";
import { PwaKayit } from "@/components/PwaKayit";
import { DilTespiti } from "@/components/DilTespiti";
import "./globals.css";

const caveat = Caveat({
  subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"],
  variable: "--font-caveat",
});

const literata = Literata({
  subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"],
  variable: "--font-literata",
});

const dmSans = DM_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-dm",
});

/**
 * Yabancı alfabe yedeği.
 * DM Sans / Literata / Caveat yalnızca Latin + Kiril içerir; Arap harfleri hiç yok.
 * Noto Sans (Kiril) + Noto Naskh Arabic (Arap) font yığınlarının sonuna eklenir —
 * böylece Rus/Arap/Fars metinleri tarayıcının rastgele sistem fontuna düşmek
 * yerine okunaklı bir yazı tipiyle çizilir.
 */
const notoSans = Noto_Sans({
  subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"],
  variable: "--font-noto",
});

const notoArabic = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  variable: "--font-noto-ar",
});

export const metadata: Metadata = {
  title: "Shop Ledger — Global Small Business Accounting",
  description: "Global small business accounting: ledger, day/month close, Z-report, Excel/Word/PDF, backup. 12 languages, RTL, Pro themes.",
  manifest: "/manifest.webmanifest",
  applicationName: "Shop Ledger",
  other: { google: "notranslate" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Shop Ledger",
  },
  icons: {
    icon: [
      { url: "/images/logo-16.png", sizes: "16x16", type: "image/png" },
      { url: "/images/logo-32.png", sizes: "32x32", type: "image/png" },
      { url: "/images/logo-48.png", sizes: "48x48", type: "image/png" },
      { url: "/images/logo-64.png", sizes: "64x64", type: "image/png" },
      { url: "/images/logo-128.png", sizes: "128x128", type: "image/png" },
      { url: "/images/logo.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/images/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    other: [
      { rel: "icon", type: "image/png", sizes: "192x192", url: "/images/logo-192.png" },
      { rel: "icon", type: "image/png", sizes: "512x512", url: "/images/logo-512.png" },
      { rel: "mask-icon", color: "#16324f", url: "/images/logo-maskable-512.png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#f4f4f2",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="notebook" translate="no" className={`${caveat.variable} ${literata.variable} ${dmSans.variable} ${notoSans.variable} ${notoArabic.variable}`}>
      <body className="font-ui antialiased notranslate">
        {/* PWA: service worker'ı her sayfada kayit eder (onbelleksiz — veri diske kopyalanmaz). */}
        <PwaKayit />
        {/* Akıllı dil tespiti (PHASE 2/3): kayıtlı tercih yoksa + tarayıcı dili
            desteklenmiyorsa IP ülke sinyalini kullanır. Görünmez, engellemez. */}
        <DilTespiti />
        {children}
      </body>
    </html>
  );
}
