import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { resolveDb } from "@/lib/tenant";
import { PrintBtn } from "@/components/PrintBtn";

export const dynamic = "force-dynamic";

/**
 * AYAKKABI TAMİRİ İŞ KABUL FİŞİ — yazdırılabilir.
 * Yalnızca işin SAHİBİ açabilir (oturum + user_id; başkasının fişi 404).
 * Sektör kontroli YOKTUR (eski işlerin fişi sektör değişse de açılır — §6).
 */
export default async function FisAyakkabiPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect(`/giris?next=/fis/ayakkabi/${(await params).id}`);
  const { id } = await params;

  const { db, gate } = await resolveDb();
  if (gate) redirect("/giris");
  const is = await db!.getAyakkabi(id);
  if (!is) notFound();

  const ayarlar = await db!.getAyarlar();
  const para = ayarlar.paraBirimi || "USD";
  const fmt = (v: number) => `${v.toFixed(2)} ${para}`;
  const durumMetin = DURUM_TR[is.durum] ?? is.durum;
  // islem: bilinen anahtar ise Türkçe karşılığı, serbest metinse olduğu gibi
  const islemMetni = ISLEM_TR[is.islem] ?? is.islem;

  return (
    <div className="min-h-dvh bg-slate-200 py-6 print:bg-white print:py-0">
      <div className="mx-auto max-w-[720px] rounded-none bg-white p-6 shadow-xl sm:rounded-2xl sm:p-10 print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">{ayarlar.isletmeAdi || "Ayakkabı Tamiri"}</h1>
            <p className="mt-1 text-sm font-bold uppercase tracking-[0.2em] text-slate-500">İş Kabul Fişi</p>
          </div>
          <div className="text-right text-xs text-slate-500">
            <p className="font-mono text-sm font-bold text-slate-800">#{is.id.slice(0, 8).toUpperCase()}</p>
            <p className="mt-1">Kabul: {is.kabulTarihi}</p>
            {is.teslimTarihi ? <p>Teslim: {is.teslimTarihi}</p> : null}
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <section className="rounded-xl bg-slate-50 p-4 print:bg-white print:p-0 print:ring-0">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Müşteri</h2>
            <p className="mt-1 text-sm font-bold text-slate-900">{is.musteriAd} {is.musteriSoyad}</p>
            {is.musteriTelefon ? <p className="text-sm text-slate-600">{is.musteriTelefon}</p> : null}
          </section>
          <section className="rounded-xl bg-slate-50 p-4 print:bg-white print:p-0 print:ring-0">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Ayakkabı</h2>
            <p className="mt-1 text-sm font-bold text-slate-900">
              {[is.ayakkabiTur, is.marka].filter(Boolean).join(" ") || "—"}
            </p>
            {is.islem ? <p className="text-sm text-slate-600">İşlem: {islemMetni}</p> : null}
          </section>
        </div>

        {is.aciklama ? (
          <section className="mt-4">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Açıklama / Not</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{is.aciklama}</p>
          </section>
        ) : null}

        <section className="mt-5 rounded-xl border border-slate-300 p-4">
          <div className="grid gap-1.5 text-sm sm:grid-cols-2">
            <p className="flex justify-between text-slate-600 sm:block"><span>İşçilik ücreti</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.iscilikUcreti)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>Malzeme</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.malzemeUcreti)}</span></p>
            <p className="flex justify-between border-t border-slate-200 pt-1.5 text-slate-600 sm:block"><span className="font-bold text-slate-900">Toplam</span> <span className="float-right tabular-nums font-bold text-slate-900 sm:float-none">{fmt(is.toplamUcret)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>Ödenen</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.odenen)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>Kalan</span> <span className="float-right tabular-nums font-bold text-slate-900 sm:float-none">{fmt(is.kalan)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>Durum</span> <span className="float-right font-semibold text-slate-900 sm:float-none">{durumMetin}</span></p>
          </div>
          {is.not ? <p className="mt-2 border-t border-slate-200 pt-2 text-xs text-slate-600"><span className="font-bold">Not:</span> {is.not}</p> : null}
        </section>

        <div className="mt-10 grid gap-8 text-xs text-slate-500 sm:grid-cols-2">
          <p className="border-t border-slate-400 pt-1">Müşteri imzası</p>
          <p className="border-t border-slate-400 pt-1">Teslim imzası / tarih</p>
        </div>
        <p className="mt-6 text-center text-[10px] text-slate-400">
          Bu fiş, işin yukarıdaki koşullarla kabul edildiğini belgeler. · Shop Ledger
        </p>
      </div>
      <PrintBtn label="Fişi yazdır" />
    </div>
  );
}

const ISLEM_TR: Record<string, string> = {
  taban_degisimi: "Taban değişimi",
  dikis: "Dikiş",
  yapistirma: "Yapıştırma",
  boyama: "Boyama",
  bakim: "Bakım",
};

const DURUM_TR: Record<string, string> = {
  kabul: "Kabul edildi",
  islemde: "İşlemde",
  tamamlandi: "Tamamlandı",
  teslime_hazir: "Teslime hazır",
  teslim_edildi: "Teslim edildi",
};
