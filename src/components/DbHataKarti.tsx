import { sunucuT, type SunucuDil } from "@/lib/dil-sunucu";

/**
 * Veritabanı erişim hatası için kullanıcı dostu bilgilendirme kartı.
 * Fiş gibi sunucu tarafı render edilen sayfalarda DB çağrısı çökerse
 * "Server Components render" hatası yerine bunu gösterir (bkz. /fis/*).
 * Metinler sayfanın çözdüğü dilde render edilir (PHASE 4): yabancı arayüzde
 * Türkçe sızma olmaz. Yenile = aynı sayfaya link (sunucu bileşeni, JS yok).
 */
export function DbHataKarti({ dil, baslik, yenileHref }: { dil: SunucuDil; baslik?: string; yenileHref: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-6">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xl">
        <h1 className="text-xl font-extrabold text-slate-900">{baslik ?? sunucuT(dil, "hata_veri_t")}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{sunucuT(dil, "hata_veri_b")}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <a href={yenileHref} className="min-h-11 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">
            {sunucuT(dil, "hata_tekrar")}
          </a>
          <a href="/app" className="min-h-11 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300">
            {sunucuT(dil, "hesabim_back")}
          </a>
        </div>
      </div>
    </div>
  );
}