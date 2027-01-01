"use client";

import { useState } from "react";
import type { KayitGirdi } from "@/lib/types";
import { useT } from "@/lib/i18n";
import { toISODate } from "@/lib/format";
import { I } from "./ui-icon";
import { RowEditor } from "./NotebookPanel";

/**
 * GERİYE DÖNÜK EKLEME (şeffaf + düğmesi)
 * =====================================
 * Kullanıcı gün boyunca kayıt girer; gün bitince/ertesi gün gelince bir önceki
 * güne unuttuğu satırı eklemek istediğinde defterin altındaki "yeni satır"
 * editörü ekrandan uzak kalır. Bu bileşen, ekranın TAM ALT ORTASINA sabit,
 * şeffaf (buzlu cam) yuvarlak bir + düğmesi koyar: dokun → tarih + tutar +
 * açıklama ile hızlı kayıt modalı → kaydet. Defter ve toplamlar anında güncellenir.
 *
 * Tasarım ilkeleri:
 * - "Çok göze batmayacak": bg-white/50 + backdrop-blur + ince ring; içindekiler
 *   (modal'lar, toast) z-50 olduğu için bu düğme z-40'ta kalır, asla üstüne çıkmaz.
 * - Kayıt sonrası modal AÇIK kalır: tarih korunur, tutar/açıklama temizlenir →
 *   aynı güne arka arkaya birden çok satır girilebilir.
 * - Editör şablonu defterle ORTAK (RowEditor): alanlar ve çok dilli tutar girişi birebir aynı.
 */
export function GeriEkleFab({ onAdd }: { onAdd: (input: KayitGirdi) => Promise<void> }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [draft, setDraft] = useState<KayitGirdi>(() => ({
    tarih: toISODate(),
    aciklama: "",
    kategori: "Service",
    gelir: 0,
    gider: 0,
    odemeTipi: "Nakit",
  }));

  async function kaydet() {
    if (!draft.aciklama.trim() || (!draft.gelir && !draft.gider)) return;
    setPending(true);
    try {
      await onAdd(draft);
      // Ardışık giriş için: tarih kalsın, satır temizlensin (modal açık kalır).
      setDraft((d) => ({ ...d, aciklama: "", gelir: 0, gider: 0 }));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {/* Sabit + düğmesi: ekranın alt ortası, safe-area paylı, şeffaf cam efekti */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("fab_aria")}
        title={t("fab_t")}
        className="no-print fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-1/2 z-40 grid h-14 w-14 -translate-x-1/2 place-items-center rounded-full bg-white/50 text-slate-800 shadow-lg ring-1 ring-slate-900/20 backdrop-blur-md transition hover:bg-white/80 active:scale-95"
      >
        <I name="add" size={26} />
      </button>

      {open ? (
        <div
          className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("fab_t")}
            className="scroll-thin my-auto max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-[#faf8f4] p-4 shadow-2xl ring-1 ring-slate-900/10 xl:max-w-[1040px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center justify-between gap-2">
              <p className="font-hand text-2xl leading-none text-[var(--ink)]">{t("fab_t")}</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t("close")}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-black/5 sm:h-9 sm:w-9"
              >
                <I name="close" size={16} />
              </button>
            </div>
            <p className="mb-3 text-xs leading-relaxed text-slate-500">{t("fab_sub")}</p>
            <RowEditor
              value={draft}
              onChange={setDraft}
              onSave={() => void kaydet()}
              saving={pending}
              saveLabel={pending ? "…" : t("add")}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
