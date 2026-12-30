/* Defterdar - en küçük service worker: önbellek YOK (bayat uygulama riski yok).
   Yalnızca "telefona kur" ölçütünü karşılar, ağ isteklerine dokunmaz.
   NOT: Boş "fetch" dinleyicisi BİLEREK YOK — tarayıcılar no-op fetch handler'a
   "navigasyon sırasında gereksiz yük" uyarısı basar. Chrome 108+ (mobil) /
   112+ (masaüstü) itibaren kurulum ölçütlerinde service worker zorunluluğu
   kaldırıldı; manifest + HTTPS yeterli. install/activate kalır (zararsız). */
self.addEventListener("install", () => {
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});