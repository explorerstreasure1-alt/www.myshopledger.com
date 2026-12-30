"use client";

import type { ReactNode } from "react";
import type { AyakkabiDurum, KtParcaDurum, KtSiparisDurum, ServisDurum } from "@/lib/sector";
import { toISODate } from "@/lib/format";

/**
 * Sektör modüllerinin ortak küçük UI parçaları.
 * Tüm sayfalar aynı rozet/hizalama dilini kullanır; mobil önceleikli.
 */

type TFn = (key: string) => string;

const SERVIS_ROZET: Record<ServisDurum, string> = {
  teslim_alindi: "bg-slate-100 text-slate-700 ring-slate-300",
  inceleme_bekliyor: "bg-sky-50 text-sky-800 ring-sky-300",
  ariza_tespit: "bg-amber-50 text-amber-800 ring-amber-300",
  musteri_onayi: "bg-violet-50 text-violet-800 ring-violet-300",
  tamir_ediliyor: "bg-blue-50 text-blue-800 ring-blue-300",
  parca_bekliyor: "bg-orange-50 text-orange-800 ring-orange-300",
  tamir_tamamlandi: "bg-emerald-50 text-emerald-800 ring-emerald-300",
  teslime_hazir: "bg-teal-50 text-teal-800 ring-teal-300",
  teslim_edildi: "bg-green-100 text-green-900 ring-green-400",
  iptal: "bg-rose-50 text-rose-800 ring-rose-300",
};

export function ServisDurumRozet({ durum, t }: { durum: ServisDurum; t: TFn }) {
  return (
    <span className={`inline-flex max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${SERVIS_ROZET[durum] ?? SERVIS_ROZET.teslim_alindi}`}>
      {t(`sk_durum_${durum}`)}
    </span>
  );
}

export function AyakkabiDurumRozet({ durum, t }: { durum: AyakkabiDurum; t: TFn }) {
  const renk =
    durum === "teslim" ? "bg-green-100 text-green-900 ring-green-400"
    : durum === "tamamlandi" ? "bg-emerald-50 text-emerald-800 ring-emerald-300"
    : durum === "hazirlaniyor" ? "bg-blue-50 text-blue-800 ring-blue-300"
    : durum === "iptal" ? "bg-rose-50 text-rose-800 ring-rose-300"
    : "bg-slate-100 text-slate-700 ring-slate-300";
  return (
    <span className={`inline-flex max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${renk}`}>
      {t(`sk_ayk_d_${durum}`)}
    </span>
  );
}

export function KtDurumRozet({ durum, tur, t }: { durum: KtSiparisDurum | KtParcaDurum; tur: "siparis" | "parca"; t: TFn }) {
  const onEk = tur === "parca" ? "pd" : "sd";
  const renk =
    durum === "teslim" ? "bg-green-100 text-green-900 ring-green-400"
    : durum === "hazir" ? "bg-teal-50 text-teal-800 ring-teal-300"
    : durum === "yikaniyor" || durum === "hazirlaniyor" ? "bg-blue-50 text-blue-800 ring-blue-300"
    : durum === "iptal" ? "bg-rose-50 text-rose-800 ring-rose-300"
    : "bg-slate-100 text-slate-700 ring-slate-300";
  return (
    <span className={`inline-flex max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${renk}`}>
      {t(`sk_${onEk}_${durum}`)}
    </span>
  );
}

/** Tahmini teslim geçmişse kaç gün gecikti (açık işlerde; değilse 0). */
export function gecikmiGun(tahminiTeslim: string | null): number {
  if (!tahminiTeslim) return 0;
  const bugun = toISODate();
  if (tahminiTeslim >= bugun) return 0;
  const a = new Date(tahminiTeslim).getTime();
  const b = new Date(bugun).getTime();
  return Math.max(0, Math.round((b - a) / 86400000));
}

/* ----------------------------- Form alanları ----------------------------- */

export function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      {children}
    </label>
  );
}

const inputSinifi =
  "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base outline-none focus:border-teal-600 sm:min-h-10 sm:text-sm";

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputSinifi} ${props.className ?? ""}`} />;
}

export function NumInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & { value?: number | string }) {
  return (
    <input
      {...props}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      dir="ltr"
      className={`${inputSinifi} text-end tabular-nums ${props.className ?? ""}`}
    />
  );
}

export function DateInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} type="date" className={`${inputSinifi} tabular-nums ${props.className ?? ""}`} />;
}

export function SelectInput(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputSinifi} ${props.className ?? ""}`} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${inputSinifi} min-h-20 resize-y ${props.className ?? ""}`} />;
}

/** Modal kabuğu: mobilde tam ekran alt sayfa, masaüstünde ortalanmış pencere. */
export function Modal({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[88dvh] sm:rounded-3xl ${wide ? "sm:max-w-3xl" : "sm:max-w-xl"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
          <h2 className="min-w-0 truncate text-base font-bold text-slate-900 sm:text-lg">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100"
          >
            ✕
          </button>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">{children}</div>
      </div>
    </div>
  );
}
