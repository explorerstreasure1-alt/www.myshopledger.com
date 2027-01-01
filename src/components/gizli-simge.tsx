"use client";

import { GIZLI_SIMGELER } from "@/lib/gizli-simgeler";
import { useT } from "@/lib/i18n";

/**
 * GİZLİ SİMGE ÇİZİMLERİ
 * =====================
 * Tüm semboller YALNIZCA çizimdir (SVG çizgi/grafik). Metin, emoji, harf ve
 * rakam İÇERMEZ. Her çizim 24x24 viewBox içinde, tek renkli (currentColor)
 * çizgi sanatıdır ve diğerlerinden görsel olarak ayırt edilebilir.
 *
 * Veritabanına hiçbir zaman bu görsel değil, sabit icon_id yazılır
 * (bkz. src/lib/gizli-simgeler.ts).
 */

type CizimProps = { className?: string };

function Svg({ className, children }: CizimProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

/** icon_id → çizim eşlemesi. Katalogdaki her kimliğin birebir çizimi vardır. */
export function GizliSimge({ id, className }: { id: string; className?: string }) {
  switch (id) {
    // ---------------- HAYVAN ÇİZİMLERİ ----------------
    case "kedi":
      return (
        <Svg className={className}>
          <path d="M6.2 8.2 L4.6 3 L9.6 5.9" />
          <path d="M17.8 8.2 L19.4 3 L14.4 5.9" />
          <circle cx="12" cy="13" r="7" />
          <circle cx="9.4" cy="12" r="0.45" fill="currentColor" stroke="none" />
          <circle cx="14.6" cy="12" r="0.45" fill="currentColor" stroke="none" />
          <path d="M11.1 14.8 L12.9 14.8 L12 16.2 Z" />
          <path d="M2.6 12.8 L6 13.3 M2.6 15.4 L6 15" />
          <path d="M21.4 12.8 L18 13.3 M21.4 15.4 L18 15" />
        </Svg>
      );
    case "balik":
      return (
        <Svg className={className}>
          <ellipse cx="10" cy="12" rx="7" ry="4.5" />
          <path d="M16.6 12 L21.4 8.4 L21.4 15.6 Z" />
          <circle cx="7" cy="10.8" r="0.5" fill="currentColor" stroke="none" />
          <path d="M10.5 7.9 C11.6 9.6 11.6 14.4 10.5 16.1" />
        </Svg>
      );
    case "kus":
      return (
        <Svg className={className}>
          <circle cx="11" cy="13" r="6" />
          <path d="M16.6 11.4 L21 12.6 L16.8 14.6" />
          <circle cx="13" cy="11" r="0.5" fill="currentColor" stroke="none" />
          <path d="M7.5 12.6 Q10.5 9.6 14 12.2" />
          <path d="M5.6 15.2 L2.2 17.6" />
          <path d="M9 18.8 L8.4 21.4 M13 18.8 L13.6 21.4" />
        </Svg>
      );
    case "kelebek":
      return (
        <Svg className={className}>
          <path d="M12 7.5 L12 17.5" />
          <path d="M12 7.5 L10.1 4.4 M12 7.5 L13.9 4.4" />
          <path d="M11.4 9.6 C9 6.2 4.2 6.6 4.2 10 C4.2 12.6 8 12.9 11.2 11.4" />
          <path d="M12.6 9.6 C15 6.2 19.8 6.6 19.8 10 C19.8 12.6 16 12.9 12.8 11.4" />
          <path d="M11.2 12.6 C8.6 12.6 5.6 14 6.1 16.6 C6.6 19 10 17.6 11.5 15" />
          <path d="M12.8 12.6 C15.4 12.6 18.4 14 17.9 16.6 C17.4 19 14 17.6 12.5 15" />
        </Svg>
      );
    case "kaplumbaga":
      return (
        <Svg className={className}>
          <path d="M4 15 C4 10 7.5 7.5 12 7.5 C16.5 7.5 20 10 20 15 Z" />
          <path d="M8 15 C8 11.6 9.6 9.9 12 9.9 C14.4 9.9 16 11.6 16 15" />
          <path d="M12 7.6 L12 9.9 M8.3 12.4 L15.7 12.4" />
          <circle cx="21.6" cy="13.4" r="1.3" />
          <path d="M7 15 L6 18 M12 15 L12 18 M17 15 L18 18" />
        </Svg>
      );
    case "baykus":
      return (
        <Svg className={className}>
          <path d="M5.5 19 C4.5 13 6 7.5 12 6 C18 7.5 19.5 13 18.5 19 C16 20.8 8 20.8 5.5 19 Z" />
          <path d="M7.6 7.6 L6.6 4.4 L9.7 6.1 M16.4 7.6 L17.4 4.4 L14.3 6.1" />
          <circle cx="9.5" cy="11" r="1.8" />
          <circle cx="14.5" cy="11" r="1.8" />
          <circle cx="9.5" cy="11" r="0.45" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="11" r="0.45" fill="currentColor" stroke="none" />
          <path d="M12 13.4 L11 15.2 L13 15.2 Z" />
        </Svg>
      );

    // ---------------- GEOMETRİK ŞEKİLLER ----------------
    case "ucgen":
      return (
        <Svg className={className}>
          <path d="M12 4.5 L20 19 L4 19 Z" />
        </Svg>
      );
    case "kare":
      return (
        <Svg className={className}>
          <rect x="5" y="5" width="14" height="14" rx="1" />
        </Svg>
      );
    case "daire":
      return (
        <Svg className={className}>
          <circle cx="12" cy="12" r="8" />
        </Svg>
      );
    case "altigen":
      return (
        <Svg className={className}>
          <path d="M12 3.5 L19.5 8 L19.5 16 L12 20.5 L4.5 16 L4.5 8 Z" />
        </Svg>
      );
    case "besgen":
      return (
        <Svg className={className}>
          <path d="M12 3.5 L20.5 9.8 L17.2 19.5 L6.8 19.5 L3.5 9.8 Z" />
        </Svg>
      );
    case "elmas":
      return (
        <Svg className={className}>
          <path d="M12 3.5 L19 12 L12 20.5 L5 12 Z" />
          <path d="M5 12 L19 12 M12 3.5 L9.2 12 L12 20.5 M12 3.5 L14.8 12 L12 20.5" />
        </Svg>
      );

    // ---------------- DOĞA SEMBOLLERİ ----------------
    case "agac":
      return (
        <Svg className={className}>
          <path d="M12 3 L16.5 9.5 L14 9.5 L18 15 L6 15 L10 9.5 L7.5 9.5 Z" />
          <path d="M12 15 L12 20.5" />
          <path d="M8.5 20.5 L15.5 20.5" />
        </Svg>
      );
    case "cicek":
      return (
        <Svg className={className}>
          <circle cx="12" cy="5.1" r="2.3" />
          <circle cx="15.8" cy="7.3" r="2.3" />
          <circle cx="15.8" cy="11.7" r="2.3" />
          <circle cx="12" cy="13.9" r="2.3" />
          <circle cx="8.2" cy="11.7" r="2.3" />
          <circle cx="8.2" cy="7.3" r="2.3" />
          <circle cx="12" cy="9.5" r="2.1" />
          <path d="M12 16.2 L12 21.5" />
          <path d="M12 19.2 C13.5 19 14.6 18 14.9 16.7" />
        </Svg>
      );
    case "yaprak":
      return (
        <Svg className={className}>
          <path d="M12 3.5 C16.5 7 18.5 12 12 20.5 C5.5 12 7.5 7 12 3.5 Z" />
          <path d="M12 6 L12 18.5" />
          <path d="M12 10 L9.3 8.2 M12 13 L14.7 11.2" />
        </Svg>
      );
    case "dag":
      return (
        <Svg className={className}>
          <path d="M3 18 L9 8 L12.5 13.5 L15.5 9 L21 18 Z" />
          <path d="M7.4 10.6 L9 8 L10.6 10.6" />
        </Svg>
      );
    case "damla":
      return (
        <Svg className={className}>
          <path d="M12 3.5 C12 3.5 5.5 10.8 5.5 14.8 A6.5 6.5 0 0 0 18.5 14.8 C18.5 10.8 12 3.5 12 3.5 Z" />
          <path d="M8.6 15 A3.4 3.4 0 0 0 11 18" />
        </Svg>
      );
    case "bulut":
      return (
        <Svg className={className}>
          <path d="M7 18 A4 4 0 0 1 6.6 10.1 A5.5 5.5 0 0 1 17.2 8.8 A4.6 4.6 0 0 1 17 18 Z" />
        </Svg>
      );

    // ---------------- NESNE ÇİZİMLERİ ----------------
    case "anahtar":
      return (
        <Svg className={className}>
          <circle cx="8" cy="8" r="3.5" />
          <path d="M10.5 10.5 L19.5 19.5" />
          <path d="M16.5 16.5 L18.5 14.5 M18.5 18.5 L20.5 16.5" />
        </Svg>
      );
    case "saat":
      return (
        <Svg className={className}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 12 L12 7 M12 12 L15.5 14.5" />
          <circle cx="12" cy="12" r="0.6" fill="currentColor" stroke="none" />
        </Svg>
      );
    case "kalem":
      return (
        <Svg className={className}>
          <path d="M4.5 19.5 L5.5 15.5 L16 5 L19 8 L8.5 18.5 Z" />
          <path d="M5.5 15.5 L8.5 18.5" />
          <path d="M14 7 L17 10" />
        </Svg>
      );
    case "kitap":
      return (
        <Svg className={className}>
          <path d="M12 6.5 C10.2 5 7.5 4.4 4.5 4.8 L4.5 17.8 C7.5 17.4 10.2 18 12 19.5 C13.8 18 16.5 17.4 19.5 17.8 L19.5 4.8 C16.5 4.4 13.8 5 12 6.5 Z" />
          <path d="M12 6.5 L12 19.5" />
        </Svg>
      );
    case "yuzuk":
      return (
        <Svg className={className}>
          <circle cx="12" cy="14.5" r="5.5" />
          <path d="M12 4 L14.3 7.2 L12 9.3 L9.7 7.2 Z" />
        </Svg>
      );
    case "bileklik":
      return (
        <Svg className={className}>
          <circle cx="12" cy="12" r="7" strokeDasharray="2.6 2.9" />
          <path d="M10.6 4.6 L13.4 4.6" />
        </Svg>
      );

    // ---------------- ASTRONOMİK SEMBOLLER ----------------
    case "gunes":
      return (
        <Svg className={className}>
          <circle cx="12" cy="12" r="4.3" />
          <path d="M12 2.8 L12 5.2 M12 18.8 L12 21.2 M2.8 12 L5.2 12 M18.8 12 L21.2 12" />
          <path d="M5.6 5.6 L7.3 7.3 M16.7 16.7 L18.4 18.4 M18.4 5.6 L16.7 7.3 M5.6 18.4 L7.3 16.7" />
        </Svg>
      );
    case "ay":
      return (
        <Svg className={className}>
          <path d="M21 12.8 A9 9 0 1 1 11.2 3 A7 7 0 0 0 21 12.8 Z" />
        </Svg>
      );
    case "yildiz":
      return (
        <Svg className={className}>
          <path d="M12 3.2 L14.6 9 L21 9.6 L16.1 13.9 L17.6 20.2 L12 16.8 L6.4 20.2 L7.9 13.9 L3 9.6 L9.4 9 Z" />
        </Svg>
      );
    case "gezegen":
      return (
        <Svg className={className}>
          <circle cx="12" cy="12" r="5" />
          <ellipse cx="12" cy="12" rx="9.5" ry="3.2" transform="rotate(-18 12 12)" />
        </Svg>
      );
    case "kuyruklu_yildiz":
      return (
        <Svg className={className}>
          <circle cx="16.5" cy="7.5" r="3.2" />
          <path d="M13.8 10.2 L5 19 M15.2 11.8 L9 18 M12.2 8.8 L4 14" />
        </Svg>
      );
    case "roket":
      return (
        <Svg className={className}>
          <path d="M12 3 C14.8 5.5 15.8 9.5 14.2 15.5 L9.8 15.5 C8.2 9.5 9.2 5.5 12 3 Z" />
          <circle cx="12" cy="9" r="1.6" />
          <path d="M9.8 13 L7 17.5 L10 16.5 M14.2 13 L17 17.5 L14 16.5" />
          <path d="M11 17.5 L12 20.5 L13 17.5" />
        </Svg>
      );

    // ---------------- SOYUT GRAFİK SEMBOLLER ----------------
    case "spiral":
      return (
        <Svg className={className}>
          <path d="M12 12 a1.4 1.4 0 0 1 2.8 0 a2.8 2.8 0 0 1 -5.6 0 a4.2 4.2 0 0 1 8.4 0 a5.6 5.6 0 0 1 -11.2 0 a7 7 0 0 1 14 0" />
        </Svg>
      );
    case "dalga":
      return (
        <Svg className={className}>
          <path d="M3 9.5 C5 7 7 7 9 9.5 C11 12 13 12 15 9.5 C17 7 19 7 21 9.5" />
          <path d="M3 15.5 C5 13 7 13 9 15.5 C11 18 13 18 15 15.5 C17 13 19 13 21 15.5" />
        </Svg>
      );
    case "zigzag":
      return (
        <Svg className={className}>
          <path d="M3 15.5 L7 8.5 L11 15.5 L15 8.5 L19 15.5" />
          <path d="M3 19.5 L21 19.5" strokeDasharray="1.5 2.5" />
        </Svg>
      );
    case "halka":
      return (
        <Svg className={className}>
          <circle cx="12" cy="12" r="2" />
          <circle cx="12" cy="12" r="5.5" />
          <circle cx="12" cy="12" r="9" />
        </Svg>
      );
    case "simsek":
      return (
        <Svg className={className}>
          <path d="M13 2.5 L5.5 13 L10.5 13 L9 21.5 L18.5 10 L12.5 10 Z" />
        </Svg>
      );
    case "nokta_izgara":
      return (
        <Svg className={className}>
          <g fill="currentColor" stroke="none">
            <circle cx="7" cy="7" r="1.15" />
            <circle cx="12" cy="7" r="1.15" />
            <circle cx="17" cy="7" r="1.15" />
            <circle cx="7" cy="12" r="1.15" />
            <circle cx="12" cy="12" r="1.15" />
            <circle cx="17" cy="12" r="1.15" />
            <circle cx="7" cy="17" r="1.15" />
            <circle cx="12" cy="17" r="1.15" />
            <circle cx="17" cy="17" r="1.15" />
          </g>
        </Svg>
      );

    default:
      // Bilinmeyen kimlik: boş kare çizimi (güvenli varsayılan — hiçbir veri sızdırmaz)
      return (
        <Svg className={className}>
          <rect x="5" y="5" width="14" height="14" rx="2" strokeDasharray="2 2.5" />
        </Svg>
      );
  }
}

/**
 * GİZLİ SİMGE SEÇİCİ (galeri)
 * ===========================
 * Kullanıcı galeriden bir sembol seçer; seçim görsel olarak belirginleşir
 * (koyu çerçeve + dolgulu arka plan + işaret). Seçim yapılmadan kayıt
 * tamamlanamaz (form doğrulaması kayıt ve kurtarma sayfalarında zorunlu).
 *
 * Görünür metin/emoji YOKTUR; erişilebilirlik için nötr "sembol N" etiketi
 * kullanılır (yalnızca ekran okuyucuya).
 */
export function GizliSimgeSecici({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const { t } = useT();
  return (
    <div
      role="group"
      aria-label={t("gs_galeri")}
      className="grid grid-cols-6 gap-1.5 sm:gap-2"
    >
      {GIZLI_SIMGELER.map((s, i) => {
        const secili = value === s.id;
        return (
          <button
            key={s.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(s.id)}
            aria-pressed={secili}
            aria-label={`${t("gs_secenek")} ${i + 1}`}
            title={undefined}
            className={`flex aspect-square items-center justify-center rounded-xl border transition ${
              secili
                ? "border-teal-600 bg-teal-50 text-teal-800 ring-2 ring-teal-500 shadow-sm"
                : "border-slate-200 bg-white text-slate-500 hover:border-teal-300 hover:bg-teal-50/60 hover:text-teal-700"
            } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
          >
            <GizliSimge id={s.id} className="size-6 sm:size-7" />
          </button>
        );
      })}
    </div>
  );
}
