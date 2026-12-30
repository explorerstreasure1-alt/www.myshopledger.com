import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { resolveDb } from "@/lib/tenant";
import { PrintBtn } from "@/components/PrintBtn";
import { DbHataKarti } from "@/components/DbHataKarti";
import { fisDiliCoz, FIS, AY_DURUM_FIS, AY_ISLEM_FIS } from "@/lib/fis-dil";
import { sunucuDili, sunucuT } from "@/lib/dil-sunucu";
import type { AyakkabiIsi, Ayarlar } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * AYAKKABI TAMİRİ İŞ KABUL FİŞİ — yazdırılabilir, YERELLEŞTİRİLMİŞ (GLOBAL).
 * ===========================================================================
 * Dil, işletme sahibinin tarayıcısının Accept-Language başlığından çözülür
 * (tr → Türkçe fiş, diğer diller → İngilizce fiş; bkz. src/lib/fis-dil.ts).
 * Yalnızca işin SAHİBİ açabilir (oturum + user_id; başkasının fişi 404).
 * Sektör kontrolü YOKTUR (eski işlerin fişi sektör değişse de açılır — §6).
 */
export default async function FisAyakkabiPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect(`/giris?next=/fis/ayakkabi/${(await params).id}`);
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
  let is: AyakkabiIsi | null = null;
  let ayarlar: Ayarlar | null = null;
  let dbHata = false;
  try {
    is = await db!.getAyakkabi(id);
    ayarlar = await db!.getAyarlar();
  } catch (err) {
    dbHata = true;
    console.error("[fis/ayakkabi] veri hatası:", (err as Error)?.message);
  }
  if (dbHata || !ayarlar)
    return <DbHataKarti dil={sunucuDil} baslik={sunucuT(sunucuDil, "hata_fis_t")} yenileHref={`/fis/ayakkabi/${id}`} />;
  if (!is) notFound();

  const dil = fisDiliCoz(h.get("accept-language"));
  const m = FIS[dil];
  const durumMetin = AY_DURUM_FIS[dil][is.durum] ?? AY_DURUM_FIS.en[is.durum] ?? is.durum;
  // islem: bilinen anahtar → fiş dili etiketi; serbest metin → aynen
  const islemMetni = AY_ISLEM_FIS[dil][is.islem] ?? AY_ISLEM_FIS.en[is.islem] ?? is.islem;

  const para = ayarlar.paraBirimi || "USD";
  const fmt = (v: number) => `${v.toFixed(2)} ${para}`;

  return (
    <div className="min-h-dvh bg-slate-200 py-6 print:bg-white print:py-0">
      <div className="mx-auto max-w-[720px] rounded-none bg-white p-6 shadow-xl sm:rounded-2xl sm:p-10 print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">{ayarlar.isletmeAdi || m.is_title}</h1>
            <p className="mt-1 text-sm font-bold uppercase tracking-[0.2em] text-slate-500">{m.is_title}</p>
          </div>
          <div className="text-right text-xs text-slate-500">
            <p className="font-mono text-sm font-bold text-slate-800">#{is.id.slice(0, 8).toUpperCase()}</p>
            <p className="mt-1">{m.kabul}: {is.kabulTarihi}</p>
            {is.teslimTarihi ? <p>{m.teslim}: {is.teslimTarihi}</p> : null}
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <section className="rounded-xl bg-slate-50 p-4 print:bg-white print:p-0 print:ring-0">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{m.musteri}</h2>
            <p className="mt-1 text-sm font-bold text-slate-900">{is.musteriAd} {is.musteriSoyad}</p>
            {is.musteriTelefon ? <p className="text-sm text-slate-600">{is.musteriTelefon}</p> : null}
          </section>
          <section className="rounded-xl bg-slate-50 p-4 print:bg-white print:p-0 print:ring-0">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{m.ayakkabi}</h2>
            <p className="mt-1 text-sm font-bold text-slate-900">
              {[is.ayakkabiTur, is.marka].filter(Boolean).join(" ") || "—"}
            </p>
            {is.islem ? <p className="text-sm text-slate-600">{m.islem}: {islemMetni}</p> : null}
          </section>
        </div>

        {is.aciklama ? (
          <section className="mt-4">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{m.aciklama}</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{is.aciklama}</p>
          </section>
        ) : null}

        <section className="mt-5 rounded-xl border border-slate-300 p-4">
          <div className="grid gap-1.5 text-sm sm:grid-cols-2">
            <p className="flex justify-between text-slate-600 sm:block"><span>{m.iscilik}</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.iscilikUcreti)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>{m.malzeme_ay}</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.malzemeUcreti)}</span></p>
            <p className="flex justify-between border-t border-slate-200 pt-1.5 text-slate-600 sm:block"><span className="font-bold text-slate-900">{m.toplam}</span> <span className="float-right tabular-nums font-bold text-slate-900 sm:float-none">{fmt(is.toplamUcret)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>{m.odenen}</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.odenen)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>{m.kalan}</span> <span className="float-right tabular-nums font-bold text-slate-900 sm:float-none">{fmt(is.kalan)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>{m.durum}</span> <span className="float-right font-semibold text-slate-900 sm:float-none">{durumMetin}</span></p>
          </div>
          {is.not ? <p className="mt-2 border-t border-slate-200 pt-2 text-xs text-slate-600"><span className="font-bold">{m.not}:</span> {is.not}</p> : null}
        </section>

        <div className="mt-10 grid gap-8 text-xs text-slate-500 sm:grid-cols-2">
          <p className="border-t border-slate-400 pt-1">{m.imza_musteri}</p>
          <p className="border-t border-slate-400 pt-1">{m.imza_teslim}</p>
        </div>
        <p className="mt-6 text-center text-[10px] text-slate-400">
          {m.footer_ay} · {m.app}
        </p>
      </div>
      <PrintBtn label={dil === "tr" ? "Fişi yazdır" : "Print slip"} />
    </div>
  );
}
