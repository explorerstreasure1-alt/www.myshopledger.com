"use client";

/** Fiş/rapor sayfaları için sade yazdırma düğmesi (yazdırmada gizlenir). */
export function PrintBtn({ label }: { label: string }) {
  return (
    <button
      onClick={() => window.print()}
      className="no-print fixed bottom-4 right-4 z-50 inline-flex min-h-12 items-center gap-2 rounded-full bg-slate-900 px-5 py-3 text-sm font-bold text-white shadow-xl hover:bg-slate-700"
    >
      🖨 {label}
    </button>
  );
}
