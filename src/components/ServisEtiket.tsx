"use client";

import { useEffect, useRef, useState } from "react";
import { jsPDF } from "jspdf";
import { useT } from "@/lib/i18n";
import { maskeleSeri, type ServisKaydi } from "@/lib/sector";
import {
  ETIKET_BOSLUK_MM,
  ETIKET_GENIS_MM,
  ETIKET_YUKSEK_MM,
  portAc,
  portBilgi,
  portIste,
  portKapat,
  kayitliPortlar,
  seriDestekliMi,
  servisEtiketCanvasCiz,
  tsplGonder,
  tsplKur,
  type SeriPort,
} from "@/lib/etiket-baski";
import { Modal } from "./sektor-ui";

/**
 * Teknik servis etiketi (60×40mm — mevcut yazıcı altyapısıyla uyumlu).
 * IMEI/seri VARSAYLAN maskeli; kullanıcı açıkça isterse tam gösterilir.
 * Mevcut Phomemo/TSPL davranışı korunur: Bağlan → Yazıcıya gönder;
 * alternatif olarak PNG/PDF indirilebilir.
 */
export function ServisEtiket({
  servis,
  dukkanAdi,
  open,
  onClose,
}: {
  servis: ServisKaydi | null;
  dukkanAdi: string;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [onizleme, setOnizleme] = useState<string>("");
  const [imeiTam, setImeiTam] = useState(false);
  const [port, setPort] = useState<SeriPort | null>(null);
  const [durum, setDurum] = useState("");
  const [mesgul, setMesgul] = useState(false);
  const seriVar = typeof navigator !== "undefined" && seriDestekliMi();

  useEffect(() => {
    if (!open || !servis) return;
    let canli = true;
    void (async () => {
      const c = await servisEtiketCanvasCiz({
        dukkan: dukkanAdi || "SERVICE",
        servisNo: servis.servisNo,
        musteriAd: [servis.musteriAd, servis.musteriSoyad].filter(Boolean).join(" "),
        cihaz: [servis.cihazTuru, servis.marka, servis.model].filter(Boolean).join(" "),
        ariza: servis.arizaBildirim || servis.arizaAciklama || "-",
        kabulTarihi: servis.olusturmaZamani.slice(0, 10),
        tahminiTeslim: servis.tahminiTeslim ?? "",
        imeiMaskeli: maskeleSeri(servis.imei || servis.seriNo),
        imeiTam,
        imeiTamDeger: servis.imei || servis.seriNo,
        qrIcerik: `SVCS|${servis.servisNo}|${maskeleSeri(servis.imei || servis.seriNo) || "-"}`,
      });
      canvasRef.current = c;
      if (canli) setOnizleme(c.toDataURL("image/png"));
    })();
    return () => {
      canli = false;
    };
  }, [open, servis, dukkanAdi, imeiTam]);

  async function baglan() {
    if (port) {
      await portKapat(port);
      setPort(null);
      setDurum("");
      return;
    }
    const kayitli = await kayitliPortlar();
    const p = kayitli.length === 1 ? kayitli[0] : await portIste();
    if (!p) return;
    const ok = await portAc(p, 115200);
    if (!ok) {
      setDurum(t("bt_failed"));
      return;
    }
    const b = await portBilgi(p);
    setPort(p);
    setDurum(`${t("bt_connected")} (${b.usb ? "USB" : "COM"})`);
  }

  async function simdiYazdir() {
    const c = canvasRef.current;
    if (!c) return;
    if (!port) {
      setDurum(t("bt_need"));
      return;
    }
    setMesgul(true);
    try {
      const ok = await tsplGonder(port, tsplKur(c, 1, 2, ETIKET_BOSLUK_MM, ETIKET_GENIS_MM, ETIKET_YUKSEK_MM));
      if (ok) setDurum(t("bt_done"));
      else {
        setDurum(t("bt_failed"));
        await portKapat(port);
        setPort(null);
      }
    } finally {
      setMesgul(false);
    }
  }

  function pngIndir() {
    const c = canvasRef.current;
    if (!c || !servis) return;
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = `servis_${servis.servisNo}.png`;
    a.click();
  }

  function pdfIndir() {
    const c = canvasRef.current;
    if (!c || !servis) return;
    const pdf = new jsPDF({ unit: "mm", format: [ETIKET_GENIS_MM, ETIKET_YUKSEK_MM], orientation: "l", compress: true });
    pdf.addImage(c.toDataURL("image/png"), "PNG", 0, 0, ETIKET_GENIS_MM, ETIKET_YUKSEK_MM);
    pdf.save(`servis_${servis.servisNo}.pdf`);
  }

  return (
    <Modal open={open && !!servis} onClose={onClose} title={t("sk_svs_etiket")}>
      {servis ? (
        <div className="grid gap-3">
          <div className="flex justify-center overflow-x-auto rounded-2xl bg-slate-100 p-3">
            {onizleme ? (
              <img src={onizleme} alt={servis.servisNo} className="h-auto w-[300px] max-w-full rounded-lg shadow-md sm:w-[360px]" style={{ imageRendering: "pixelated" }} />
            ) : (
              <div className="grid h-40 w-[300px] place-items-center text-sm text-slate-400">…</div>
            )}
          </div>

          <label className="flex min-h-11 items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200">
            <input
              type="checkbox"
              checked={imeiTam}
              onChange={(e) => setImeiTam(e.target.checked)}
              className="h-5 w-5 accent-teal-700"
            />
            {t("sk_svs_etiket_imeiTam")}
            <span className="ml-auto text-xs text-slate-400">{imeiTam ? servis.imei || servis.seriNo : maskeleSeri(servis.imei || servis.seriNo) || "—"}</span>
          </label>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {seriVar ? (
              <>
                <button type="button" onClick={() => void baglan()} className={`min-h-11 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ${port ? "bg-emerald-50 text-emerald-800 ring-emerald-300" : "bg-white text-slate-700 ring-slate-300"}`}>
                  {port ? t("bt_disconnect") : t("et_baglan")}
                </button>
                <button
                  type="button"
                  disabled={!port || mesgul}
                  onClick={() => void simdiYazdir()}
                  className="min-h-11 rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
                >
                  {mesgul ? t("bt_printing") : t("bt_print")}
                </button>
              </>
            ) : (
              <p className="col-span-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">{t("bt_noserial")}</p>
            )}
            <button type="button" onClick={pngIndir} className="min-h-11 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300">{t("et_png")}</button>
            <button type="button" onClick={pdfIndir} className="min-h-11 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300">{t("et_pdf")}</button>
          </div>

          {durum ? <p className="text-center text-xs text-slate-500">{durum}</p> : null}
          <p className="text-center text-[11px] text-slate-400">{servis.servisNo} · {ETIKET_GENIS_MM}×{ETIKET_YUKSEK_MM} mm · 203 DPI</p>
        </div>
      ) : null}
    </Modal>
  );
}
