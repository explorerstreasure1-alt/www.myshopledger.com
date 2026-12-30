/**
 * Veritabanı erişim hatası için kullanıcı dostu bilgilendirme kartı.
 * Fiş gibi sunucu tarafı render edilen sayfalarda DB çağrısı çökerse
 * "Server Components render" hatası yerine bunu gösterir (bkz. /fis/*).
 */
export function DbHataKarti({ baslik, yenileHref }: { baslik: string; yenileHref: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-6">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xl">
        <h1 className="text-xl font-extrabold text-slate-900">{baslik}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Veritabanına şu an ulaşılamıyor. Lütfen biraz sonra sayfayı yenileyin; sorun sürerse
          veritabanı bağlantısını kontrol edin.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <a href={yenileHref} className="min-h-11 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">
            Tekrar dene
          </a>
          <a href="/app" className="min-h-11 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300">
            Panele dön
          </a>
        </div>
      </div>
    </div>
  );
}