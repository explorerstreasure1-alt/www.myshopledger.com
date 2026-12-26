import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { resolveDb } from "@/lib/tenant";
import { PrintBtn } from "@/components/PrintBtn";

export const dynamic = "force-dynamic";

/**
 * TEKNİK SERVİS KABUL FİŞİ — yazdırılabilir.
 * Yalnızca işin SAHİBİ açabilir (oturum + user_id doğrulaması; başkasının
 * fişi 404 döner). Sektör kontrolü YOKTUR: kullanıcı sektörünü değiştirse
 * bile eski işlerinin fişini açabilir (veriler korunur — talimat §6).
 */
export default async function FisTeknikServisPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect(`/giris?next=/fis/teknik-servis/${(await params).id}`);
  const { id } = await params;

  const { db, gate } = await resolveDb();
  if (gate) redirect("/giris");
  const is = await db!.getTeknikServis(id);
  if (!is) notFound();

  const ayarlar = await db!.getAyarlar();
  const para = ayarlar.paraBirimi || "USD";
  const fmt = (v: number) => `${v.toFixed(2)} ${para}`;
  const durumMetin = DURUM_TR[is.durum] ?? is.durum;

  return (
    <div className="min-h-dvh bg-slate-200 py-6 print:bg-white print:py-0">
      <div className="mx-auto max-w-[720px] rounded-none bg-white p-6 shadow-xl sm:rounded-2xl sm:p-10 print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        {/* Başlık */}
        <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">{ayarlar.isletmeAdi || "Teknik Servis"}</h1>
            <p className="mt-1 text-sm font-bold uppercase tracking-[0.2em] text-slate-500">Servis Kabul Fişi</p>
          </div>
          <div className="text-right text-xs text-slate-500">
            <p className="font-mono text-sm font-bold text-slate-800">#{is.id.slice(0, 8).toUpperCase()}</p>
            <p className="mt-1">Kabul: {is.kabulTarihi}</p>
            {is.teslimTarihi ? <p>Teslim: {is.teslimTarihi}</p> : null}
          </div>
        </div>

        {/* Müşteri + cihaz */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <section className="rounded-xl bg-slate-50 p-4 print:bg-white print:p-0 print:ring-0">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Müşteri</h2>
            <p className="mt-1 text-sm font-bold text-slate-900">{is.musteriAd} {is.musteriSoyad}</p>
            {is.musteriTelefon ? <p className="text-sm text-slate-600">{is.musteriTelefon}</p> : null}
          </section>
          <section className="rounded-xl bg-slate-50 p-4 print:bg-white print:p-0 print:ring-0">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Cihaz</h2>
            <p className="mt-1 text-sm font-bold text-slate-900">
              {[is.cihazMarka, is.cihazModel].filter(Boolean).join(" ") || "—"}
            </p>
            {is.seriNo ? <p className="text-sm text-slate-600">IMEI / Seri: <span className="font-mono">{is.seriNo}</span></p> : null}
          </section>
        </div>

        {/* Arıza + işlem */}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <section>
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Müşterinin Bildirdiği Arıza</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{is.arizaBildirim || "—"}</p>
          </section>
          <section>
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Arıza Tespiti</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{is.arizaTespit || "—"}</p>
          </section>
        </div>
        <section className="mt-4">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Yapılacak İşlem</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{is.yapilacakIslem || "—"}</p>
        </section>

        {/* Parçalar */}
        {is.parcalar.length ? (
          <section className="mt-5">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Kullanılan Yedek Parçalar</h2>
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-400">
                  <th className="py-1">Parça</th>
                  <th className="py-1 text-right">Maliyet</th>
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
            <p className="flex justify-between text-slate-600 sm:block"><span>İşçilik ücreti</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.iscilikUcreti)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>Malzeme / parça</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.malzemeUcreti)}</span></p>
            <p className="flex justify-between border-t border-slate-200 pt-1.5 text-slate-600 sm:block"><span className="font-bold text-slate-900">Toplam</span> <span className="float-right tabular-nums font-bold text-slate-900 sm:float-none">{fmt(is.toplamUcret)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>Kapora</span> <span className="float-right tabular-nums font-semibold text-slate-900 sm:float-none">{fmt(is.kapora)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>Kalan</span> <span className="float-right tabular-nums font-bold text-slate-900 sm:float-none">{fmt(is.kalan)}</span></p>
            <p className="flex justify-between text-slate-600 sm:block"><span>Durum</span> <span className="float-right font-semibold text-slate-900 sm:float-none">{durumMetin}</span></p>
          </div>
          {is.garantiGun > 0 || is.garantiNot ? (
            <p className="mt-2 border-t border-slate-200 pt-2 text-xs text-slate-600">
              <span className="font-bold">Garanti:</span> {is.garantiGun > 0 ? `${is.garantiGun} gün` : "—"}{is.garantiNot ? ` · ${is.garantiNot}` : ""}
            </p>
          ) : null}
          {is.not ? <p className="mt-1 text-xs text-slate-600"><span className="font-bold">Not:</span> {is.not}</p> : null}
        </section>

        {/* İmza */}
        <div className="mt-10 grid gap-8 text-xs text-slate-500 sm:grid-cols-2">
          <p className="border-t border-slate-400 pt-1">Müşteri imzası</p>
          <p className="border-t border-slate-400 pt-1">Teslim imzası / tarih</p>
        </div>
        <p className="mt-6 text-center text-[10px] text-slate-400">
          Bu fiş, cihazın servise kabul edildiğini ve yukarıdaki koşullarla işleme alındığını belgeler. · Shop Ledger
        </p>
      </div>
      <PrintBtn label="Fişi yazdır" />
    </div>
  );
}

const DURUM_TR: Record<string, string> = {
  alindi: "Servise alındı",
  incelemede: "İncelemede",
  parca_bekliyor: "Parça bekliyor",
  tamir_ediliyor: "Tamir ediliyor",
  tamir_tamamlandi: "Tamir tamamlandı",
  teslime_hazir: "Teslime hazır",
  teslim_edildi: "Teslim edildi",
};
