import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { resolveDb } from "@/lib/tenant";
import { PrintBtn } from "@/components/PrintBtn";
import { DbHataKarti } from "@/components/DbHataKarti";
import { fisDiliCoz, FIS, TS_DURUM_FIS } from "@/lib/fis-dil";
import { sunucuDili, sunucuT } from "@/lib/dil-sunucu";
import type { Ayarlar, TeknikServisIsi } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * TEKNİK SERVİS KABUL FİŞİ — yazdırılabilir, YERELLEŞTİRİLMİŞ (GLOBAL).
 * =====================================================================
 * Dil, işletme sahibinin tarayıcısının Accept-Language başlığından çözülür
 * (tr → Türkçe fiş, diğer diller → İngilizce fiş; bkz. src/lib/fis-dil.ts).
 * Yalnızca işin SAHİBİ açabilir (oturum + user_id; başkasının fişi 404).
 * Sektör kontrolü YOKTUR: kullanıcı sektörünü değiştirse bile eski işlerinin
 * fişini açabilir (veriler korunur — talimat §6).
 */
export default async function FisTeknikServisPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect(`/giris?next=/fis/teknik-servis/${(await params).id}`);
  const { id } = await params;

  const { db, gate } = await resolveDb();
  if (gate) redirect("/giris");

  // Sunucu dili accept-language'den (hata kartları da yabancı arayüzde
  // Türkçe sizmasın — PHASE 4)
  const h = await headers();
  const sunucuDil = sunucuDili(h);

  // DB çağrıları guard'lı: Neon kesintisi/tablo eksikğinde sayfa ÇÖKMEZ
  // ("Server Components render" hatası olmaz), anlaşılır kart gösterilir.
  // notFound/redirect try DIŞINDA — Next.js kontrol akışı hataları yutulmamalı.
  let is: TeknikServisIsi | null = null;
  let ayarlar: Ayarlar | null = null;
  let dbHata = false;
  try {
    is = await db!.getTeknikServis(id);
    ayarlar = await db!.getAyarlar();
  } catch (err) {
    dbHata = true;
    console.error("[fis/teknik-servis] veri hatası:", (err as Error)?.message);
  }
  if (dbHata || !ayarlar)
    return <DbHataKarti dil={sunucuDil} baslik={sunucuT(sunucuDil, "hata_fis_t")} yenileHref={`/fis/teknik-servis/${id}`} />;
  if (!is) notFound();

  const dil = fisDiliCoz(h.get("accept-language"));
  const m = FIS[dil];
  const durumMetin = TS_DURUM_FIS[dil][is.durum] ?? TS_DURUM_FIS.en[is.durum] ?? is.durum;

  const para = ayarlar.paraBirimi || "USD";
  const fmt = (v: number) => `${v.toFixed(2)} ${para}`;

  return (
    <div className="min-h-dvh bg-slate-200 py-6 print:bg-white print:py-0">
      <div className="mx-auto max-w-[720px] rounded-none bg-white p-6 shadow-xl sm:rounded-2xl sm:p-10 print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        {/* Başlık */}
        <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">{ayarlar.isletmeAdi || m.servis_title}</h1>
            <p className="mt-1 text-sm font-bold uppercase tracking-[0.2em] text-slate-500">{m.servis_title}</p>
          </div>
          <div className="text-right text-xs text-slate-500">
            <p className="font-mono text-sm font-bold text-slate-800">#{is.id.slice(0, 8).toUpperCase()}</p>
            <p className="mt-1">{m.kabul}: {is.kabulTarihi}</p>
            {is.teslimTarihi ? <p>{m.teslim}: {is.teslimTarihi}</p> : null}
          </div>
        </div>

        {/* Müşteri + cihaz */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <section className="rounded-xl bg-slate-50 p-4 print:bg-white print:p-0 print:ring-0">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{m.musteri}</h2>
            <p className="mt-1 text-sm font-bold text-slate-900">{is.musteriAd} {is.musteriSoyad}</p>
            {is.musteriTelefon ? <p className="text-sm text-slate-600">{is.musteriTelefon}</p> : null}
          </section>
          <section className="rounded-xl bg-slate-50 p-4 print:bg-white print:p-0 print:ring-0">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{m.cihaz}</h2>
            <p className="mt-1 text-sm font-bold text-slate-900">
              {[is.cihazMarka, is.cihazModel].filter(Boolean).join(" ") || "—"}
            </p>
            {is.seriNo ? <p className="text-sm text-slate-600">{m.seri}: <span className="font-mono">{is.seriNo}</span></p> : null}
          </section>
        </div>

        {/* Arıza + işlem */}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <section>
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{m.ariza_bildirim}</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{is.arizaBildirim || "—"}</p>
          </section>
          <section>
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{m.ariza_tespit}</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{is.arizaTespit || "—"}</p>
          </section>
        </div>
        <section className="mt-4">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{m.yapilacak_islem}</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{is.yapilacakIslem || "—"}</p>
        </section>

        {/* Parçalar */}
        {is.parcalar.length ? (
          <section className="mt-5">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{m.parcalar}</h2>
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-400">
                  <th className="py-1">{m.parca}</th>
                  <th className="py-1 text-right">{m.maliyet}</th>
                </tr>
              </thead>
              <tbody>
                {is.parcalar.map((p, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-1.5 text-slate-800">{p.ad || "—"}</td>
                    <td className="py-1.5 text-right tabular-nums text-slate-800">{fmt(p.maliyet)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}

        {/* Ücret özeti */}
        <section className="mt-5 rounded-xl border border-slate-300 p-4">
          <div className="grid gap-1.5 text-sm sm:grid-cols-2">
            <p className="flex justify-between text-slate-600 sm:block"><span>{m.iscilik}</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.iscilikUcreti)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>{m.malzeme}</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.malzemeUcreti)}</span></p>
            <p className="flex justify-between border-t border-slate-200 pt-1.5 text-slate-600 sm:block"><span className="font-bold text-slate-900">{m.toplam}</span> <span className="float-right tabular-nums font-bold text-slate-900 sm:float-none">{fmt(is.toplamUcret)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>{m.kapora}</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.kapora)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>{m.kalan}</span> <span className="float-right tabular-nums font-bold text-slate-900 sm:float-none">{fmt(is.kalan)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>{m.durum}</span> <span className="float-right font-semibold text-slate-900 sm:float-none">{durumMetin}</span></p>
          </div>
          {is.garantiGun > 0 || is.garantiNot ? (
            <p className="mt-2 border-t border-slate-200 pt-2 text-xs text-slate-600">
              <span className="font-bold">{m.garanti}:</span> {is.garantiGun > 0 ? `${is.garantiGun} ${m.gun}` : "—"}{is.garantiNot ? ` · ${is.garantiNot}` : ""}
            </p>
          ) : null}
          {is.not ? <p className="mt-1 text-xs text-slate-600"><span className="font-bold">{m.not}:</span> {is.not}</p> : null}
        </section>

        {/* İmza */}
        <div className="mt-10 grid gap-8 text-xs text-slate-500 sm:grid-cols-2">
          <p className="border-t border-slate-400 pt-1">{m.imza_musteri}</p>
          <p className="border-t border-slate-400 pt-1">{m.imza_teslim}</p>
        </div>
        <p className="mt-6 text-center text-[10px] text-slate-400">
          {m.footer_ts} · {m.app}
        </p>
      </div>
      <PrintBtn label={dil === "tr" ? "Fişi yazdır" : "Print slip"} />
    </div>
  );
}
