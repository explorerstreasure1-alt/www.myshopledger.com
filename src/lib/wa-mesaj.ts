/** Müşteri WhatsApp mesajları: duruma göre otomatik şablon, seçili dilde, wa.me linki. */

import { getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

const VARSAYILAN_ULKE: CountryCode = "TR";

export type WaKind =
  | "alindi" | "azkaldi" | "hazir" | "teslim" | "yorum" | "bilgi"
  // Teknik servis
  | "servis_kabul" | "servis_ariza" | "servis_onay" | "servis_tamir" | "servis_teslim"
  // Terzi
  | "terzi_alindi" | "terzi_prova" | "terzi_teslim"
  // Ayakkabı tamircisi
  | "ayakkabi_alindi" | "ayakkabi_hazir" | "ayakkabi_teslim"
  // Kuru temizleme
  | "kt_alindi" | "kt_hazir" | "kt_teslim";

export type WaVars = {
  ad: string;
  hizmet: string;
  dukkan: string;
  kod: string;
  link: string;
  tarih: string;
};

const BOS_VARS: WaVars = { ad: "", hizmet: "", dukkan: "", kod: "", link: "", tarih: "" };

/**
 * Sektörel mesaj tiplerinin diğer dillerdeki karşılığı: tr/en özel metni yoksa
 * (de/fr/es/ar/ru) aynı anlamdaki genel şablon kullanılır — hiçbir dilde
 * İngilizce karışıklığı olmaz.
 */
const SEKTOR_GENEL: Partial<Record<WaKind, WaKind>> = {
  servis_kabul: "alindi", servis_ariza: "bilgi", servis_onay: "bilgi", servis_tamir: "hazir", servis_teslim: "teslim",
  terzi_alindi: "alindi", terzi_prova: "bilgi", terzi_teslim: "teslim",
  ayakkabi_alindi: "alindi", ayakkabi_hazir: "hazir", ayakkabi_teslim: "teslim",
  kt_alindi: "alindi", kt_hazir: "hazir", kt_teslim: "teslim",
};

/** Sektöre özel hazır mesajlar (tr/en varsayılanı; işletme özel metni bunları ezer). */
const SBLN_SEKTOR: Record<string, Partial<Record<WaKind, string>>> = {
  tr: {
    servis_kabul: "Merhaba {ad}, {hizmet} cihazınız servisimize kabul edilmiştir. Servis kayıt no: {kod}. Süreç boyunca bilgilendirileceksiniz. {dukkan}",
    servis_ariza: "Merhaba {ad}, {hizmet} cihazınızın arıza tespiti tamamlanmıştır. {dukkan}",
    servis_onay: "Merhaba {ad}, {hizmet} cihazınız için tespit edilen arıza ve önerilen işlem onayınıza sunulmuştur. Onayınızı bekliyoruz. {dukkan}",
    servis_tamir: "Merhaba {ad}, {hizmet} cihazınızın tamiri tamamlanmıştır. {dukkan}",
    servis_teslim: "Merhaba {ad}, {hizmet} cihazınız için ödeme tamamlandığında teslim alabilirsiniz. Bizi tercih ettiğiniz için teşekkürler. {dukkan}",
    terzi_alindi: "Merhaba {ad}, {hizmet} siparişiniz alınmıştır. Tamamlanınca size haber vereceğiz. {dukkan}",
    terzi_prova: "Merhaba {ad}, {hizmet} için prova bekliyoruz. Prova: {tarih}. {dukkan}",
    terzi_teslim: "Merhaba {ad}, {hizmet} işleminiz tamamlandı ve teslime hazırdır. Bizi tercih ettiğiniz için teşekkürler. {dukkan}",
    ayakkabi_alindi: "Merhaba {ad}, {hizmet} ayakkabı işleminiz alınmıştır. Tahmini teslim: {tarih}. {dukkan}",
    ayakkabi_hazir: "Merhaba {ad}, ayakkabı işleminiz hazır. Gelip alabilirsiniz. {dukkan}",
    ayakkabi_teslim: "Merhaba {ad}, {hizmet} işleminiz tamamlandı ve teslim edildi. Teşekkürler. {dukkan}",
    kt_alindi: "Merhaba {ad}, {hizmet} siparişiniz alınmıştır (sipariş no: {kod}). Hazır olduğunda haber vereceğiz. {dukkan}",
    kt_hazir: "Merhaba {ad}, {hizmet} siparişiniz hazır. Gelip alabilirsiniz. {dukkan}",
    kt_teslim: "Merhaba {ad}, {hizmet} siparişiniz tamamlandı ve teslim edildi. Bizi tercih ettiğiniz için teşekkürler. {dukkan}",
  },
  en: {
    servis_kabul: "Hello {ad}, your {hizmet} device has been accepted into our service. Service no: {kod}. We'll keep you updated. {dukkan}",
    servis_ariza: "Hello {ad}, the fault diagnosis of your {hizmet} device is complete. {dukkan}",
    servis_onay: "Hello {ad}, the identified fault and proposed work for your {hizmet} device are ready for your approval. We await your confirmation. {dukkan}",
    servis_tamir: "Hello {ad}, the repair of your {hizmet} device is complete. {dukkan}",
    servis_teslim: "Hello {ad}, you can collect your {hizmet} device once payment is settled. Thanks for choosing us. {dukkan}",
    terzi_alindi: "Hello {ad}, your {hizmet} order has been received. We'll let you know when it's done. {dukkan}",
    terzi_prova: "Hello {ad}, we're expecting you for the fitting of {hizmet}. Fitting: {tarih}. {dukkan}",
    terzi_teslim: "Hello {ad}, your {hizmet} job is completed and ready for delivery. Thanks for choosing us. {dukkan}",
    ayakkabi_alindi: "Hello {ad}, your shoe job ({hizmet}) has been received. Est. delivery: {tarih}. {dukkan}",
    ayakkabi_hazir: "Hello {ad}, your shoe job is ready. You can come pick it up. {dukkan}",
    ayakkabi_teslim: "Hello {ad}, your {hizmet} job is completed and delivered. Thanks. {dukkan}",
    kt_alindi: "Hello {ad}, your {hizmet} order has been received (order no: {kod}). We'll notify you when ready. {dukkan}",
    kt_hazir: "Hello {ad}, your {hizmet} order is ready. You can pick it up. {dukkan}",
    kt_teslim: "Hello {ad}, your {hizmet} order is completed and delivered. Thanks for choosing us. {dukkan}",
  },
};

/**
 * Dil varsayılanları — {ad} {hizmet} {dukkan} {kod} {link} yazılabilir.
 * Sektör tipleri (servis_*, terzi_*, ...) burada YOKTUR; SEKTOR_GENEL eşlemesi
 * ile anlamca eşleşen temel şablona düşer (her dilde anlamlı kalır).
 */
const SBLN: Record<string, Partial<Record<WaKind, string>>> = {
  tr: {
    alindi: "Merhaba {ad}, {hizmet} işleminiz alındı (işleme alındı). Bitince size haber vereceğiz. {dukkan}",
    azkaldi: "Merhaba {ad}, {hizmet} ürününüz tamamlanmak üzere. Birazdan hazır olacak. {dukkan}",
    hazir: "Merhaba {ad}, {hizmet} işleminiz hazır. Gelip alabilirsiniz. {dukkan}",
    teslim: "Merhaba {ad}, {hizmet} işleminiz tamamlandı / teslim edildi. Bizi tercih ettiğiniz için teşekkürler. {dukkan}",
    bilgi: "Merhaba {ad}, kaydınız: {hizmet}. {dukkan}",
    yorum: "Merhaba {ad}, {dukkan}'yı tercih ettiğiniz için teşekkürler. Memnun kaldıysanız kısa bir Google yorumu bizim için çok değerli: {link}",
  },
  en: {
    alindi: "Hello {ad}, your {hizmet} order is received (in progress). We'll let you know when it's done. {dukkan}",
    azkaldi: "Hello {ad}, your {hizmet} item is almost ready. It will be done very soon. {dukkan}",
    hazir: "Hello {ad}, your {hizmet} order is ready. You can come pick it up. {dukkan}",
    teslim: "Hello {ad}, your {hizmet} order is completed / delivered. Thanks for choosing us. {dukkan}",
    bilgi: "Hello {ad}, your record: {hizmet}. {dukkan}",
    yorum: "Hello {ad}, thanks for choosing {dukkan}. If you're happy, a short Google review means a lot to us: {link}",
  },
  de: {
    alindi: "Hallo {ad}, Ihr Auftrag ({hizmet}) ist eingegangen (in Arbeit). Wir melden uns, sobald er fertig ist. {dukkan}",
    azkaldi: "Hallo {ad}, Ihr Artikel ({hizmet}) ist fast fertig. Gleich geschafft. {dukkan}",
    hazir: "Hallo {ad}, Ihr Auftrag ({hizmet}) ist fertig. Sie können ihn abholen. {dukkan}",
    teslim: "Hallo {ad}, Ihr Auftrag ({hizmet}) ist abgeschlossen / abgeholt. Danke für Ihr Vertrauen. {dukkan}",
    bilgi: "Hallo {ad}, Ihr Eintrag: {hizmet}. {dukkan}",
    yorum: "Hallo {ad}, danke, dass Sie {dukkan} gewählt haben. Über eine kurze Google-Bewertung freuen wir uns sehr: {link}",
  },
  fr: {
    alindi: "Bonjour {ad}, votre commande ({hizmet}) est bien reçue (en cours). Nous vous préviendrons dès qu'elle sera prête. {dukkan}",
    azkaldi: "Bonjour {ad}, votre article ({hizmet}) est presque terminé. Encore un petit moment. {dukkan}",
    hazir: "Bonjour {ad}, votre commande ({hizmet}) est prête. Vous pouvez passer la récupérer. {dukkan}",
    teslim: "Bonjour {ad}, votre commande ({hizmet}) est terminée / livrée. Merci de votre confiance. {dukkan}",
    bilgi: "Bonjour {ad}, votre fiche : {hizmet}. {dukkan}",
    yorum: "Bonjour {ad}, merci d'avoir choisi {dukkan}. Un court avis Google nous aiderait énormément : {link}",
  },
  es: {
    alindi: "Hola {ad}, tu pedido ({hizmet}) está recibido (en proceso). Te avisaremos cuando esté listo. {dukkan}",
    azkaldi: "Hola {ad}, tu prenda ({hizmet}) está casi lista. Enseguida terminamos. {dukkan}",
    hazir: "Hola {ad}, tu pedido ({hizmet}) está listo. Puedes pasar a recogerlo. {dukkan}",
    teslim: "Hola {ad}, tu pedido ({hizmet}) está completado / entregado. Gracias por tu confianza. {dukkan}",
    bilgi: "Hola {ad}, tu registro: {hizmet}. {dukkan}",
    yorum: "Hola {ad}, gracias por elegir {dukkan}. Una breve reseña en Google nos ayuda mucho: {link}",
  },
  ar: {
    alindi: "مرحباً {ad}، تم استلام طلبك ({hizmet}) وهو قيد التنفيذ. سنخبرك عند الانتهاء. {dukkan}",
    azkaldi: "مرحباً {ad}، قطعتك ({hizmet}) على وشك الانتهاء. لحظات وتكون جاهزة. {dukkan}",
    hazir: "مرحباً {ad}، طلبك ({hizmet}) جاهز. يمكنك الحضور لاستلامه. {dukkan}",
    teslim: "مرحباً {ad}، طلبك ({hizmet}) مكتمل / تم تسليمه. شكراً لثقتك. {dukkan}",
    bilgi: "مرحباً {ad}، سجلك: {hizmet}. {dukkan}",
    yorum: "مرحباً {ad}، شكراً لاختيارك {dukkan}. تقييم قصير على Google يعني لنا الكثير: {link}",
  },
  ru: {
    alindi: "Здравствуйте, {ad}, ваш заказ ({hizmet}) принят (в работе). Сообщим, как будет готово. {dukkan}",
    azkaldi: "Здравствуйте, {ad}, ваша вещь ({hizmet}) почти готова. Осталось совсем немного. {dukkan}",
    hazir: "Здравствуйте, {ad}, ваш заказ ({hizmet}) готов. Можете забирать. {dukkan}",
    teslim: "Здравствуйте, {ad}, ваш заказ ({hizmet}) завершён / выдан. Спасибо за доверие. {dukkan}",
    bilgi: "Здравствуйте, {ad}, ваша запись: {hizmet}. {dukkan}",
    yorum: "Здравствуйте, {ad}, спасибо, что выбрали {dukkan}. Короткий отзыв в Google очень нам поможет: {link}",
  },
};

/** Şablondaki {değişken}leri değerlerle doldurur. */
export function waDoldur(sablon: string, v: Partial<WaVars>): string {
  const t = { ...BOS_VARS, ...v };
  return sablon
    .split("{ad}").join(t.ad || "—")
    .split("{hizmet}").join(t.hizmet || "—")
    .split("{dukkan}").join(t.dukkan || "")
    .split("{kod}").join(t.kod || "")
    .split("{link}").join(t.link || "")
    .split("{tarih}").join(t.tarih || "")
    .trim();
}

/**
 * Duruma göre mesajı kurar. Öncelik sırası:
 *  1) İşletme özel şablon haritası (sektör modülleri: { servis_kabul: "..." })
 *  2) Eski tip işletme özel metni (yalnızca alindi/hazir — geriye dönük uyum)
 *  3) Sektör varsayılanı (tr/en); diğer dillerde anlamca eşleşen genel şablon
 *  4) Dil varsayılanı
 */
export function waMesajKur(kind: WaKind, v: Partial<WaVars>, locale: string, ozel?: string | Record<string, string>): string {
  const dil = SBLN[locale] ?? SBLN.en;
  if (ozel && typeof ozel === "object") {
    const o = ozel[kind];
    if (o && String(o).trim()) return waDoldur(String(o), v);
  }
  if ((kind === "alindi" || kind === "hazir") && typeof ozel === "string" && ozel.trim()) {
    return waDoldur(ozel, v);
  }
  const sekt = SBLN_SEKTOR[locale]?.[kind];
  if (sekt) return waDoldur(sekt, v);
  const genel = SEKTOR_GENEL[kind];
  if (genel && dil[genel]) return waDoldur(dil[genel] as string, v);
  if (dil[kind]) return waDoldur(dil[kind] as string, v);
  // Güvenlik ağı: hiçbir eşleşme yoksa İngilizce temel şablon.
  return waDoldur((SBLN.en[kind] ?? SBLN.en.bilgi) as string, v);
}

/**
 * Yerel numarayı wa.me'nin istediği uluslararası biçime çevirir (E.164, artısız).
 * Önce libphonenumber ile doğrular (0552.../TR → 90552...); tanınmayan yazımlarda
 * eski sezgisel yedeğe düşer (00 öneki atılır, baştaki 0 ülke koduyla değişir).
 * Geçerli hiçbir şey yoksa "" döner.
 */
export function waNormalize(telefon: string, ulke: CountryCode = VARSAYILAN_ULKE): string {
  const ham = String(telefon ?? "").trim();
  if (!ham) return "";
  const dogrulanan = parsePhoneNumberFromString(ham, ulke);
  if (dogrulanan && dogrulanan.isValid()) return dogrulanan.number.replace(/\D/g, "");
  let d = ham.replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("00")) {
    d = d.slice(2);
  } else if (d.startsWith("0")) {
    let kod = "90";
    try {
      kod = getCountryCallingCode(ulke);
    } catch {
      /* yoksay */
    }
    d = kod + d.replace(/^0+/, "");
  }
  return d;
}

/** Gönderen numarasından ISO ülke kodu (+90552... → "TR"). Bilinmezse "TR". */
export function waUlkeISO(gonderenNo: string, varsayilan: CountryCode = VARSAYILAN_ULKE): CountryCode {
  const p = parsePhoneNumberFromString(String(gonderenNo ?? "").trim());
  if (p && p.country) return p.country;
  return varsayilan;
}

/** Müşteri telefonundan wa.me sohbet linki (bulunamaz numaralara null). */
export function waLink(telefon: string, metin: string, ulke: CountryCode = VARSAYILAN_ULKE): string | null {
  const rakam = waNormalize(telefon, ulke);
  if (rakam.length < 10) return null;
  return `https://wa.me/${rakam}?text=${encodeURIComponent(metin.trim())}`;
}

/**
 * Gönderen-no güvencesi: kayıtlı işletme numarası varsa WhatsApp açılmadan
 * önce kullanıcıya onay sorar ("bu numaradan gidecek, WA'n bu numarayla açık mı?").
 * Numara kayıtlı değilse sürtünmesiz true döner. İptalde false (açılışı durdur).
 * Not: tarayıcı, cihazda hangi numarayla WA'nın açık olduğunu göremez; bu onay
 * kullanıcının göz kontrolünün yerini tutar.
 */
export function waGonderenOnay(gonderenNo: string, soru: string): boolean {
  const g = String(gonderenNo ?? "").trim();
  if (!g) return true;
  try {
    if (typeof window === "undefined") return true;
    return window.confirm(soru);
  } catch {
    return true;
  }
}

/** Ziyaret kodu: TZ-XXXX-01 (etiketle aynı formül). */
export function ziyaretKodu(musteriId: string, siraNo: number): string {
  return `TZ-${musteriId.replace(/-/g, "").slice(0, 4).toUpperCase()}-${String(siraNo).padStart(2, "0")}`;
}

/**
 * Cihaz aynası: sunucu (bayat Supabase önbelleği) bu alanları boş döndürse bile
 * son kaydedilen değerler bu cihazda kaybolmaz. Sunucu dolu bir değer verirse
 * sunucu kazanır; ayna sadece boşlukları doldurur.
 */
const YEREL_AYAR_KEY = "tailor-yerel-ayar-v1";

export type YerelAyar = {
  isletmeAdi: string;
  whatsappIsletme: string;
  waSablonAlindi: string;
  waSablonHazir: string;
  googleYorumLink: string;
};

const BOS_YEREL: YerelAyar = {
  isletmeAdi: "",
  whatsappIsletme: "",
  waSablonAlindi: "",
  waSablonHazir: "",
  googleYorumLink: "",
};

export function yerelAyarOku(): YerelAyar {
  try {
    if (typeof localStorage === "undefined") return { ...BOS_YEREL };
    const raw = localStorage.getItem(YEREL_AYAR_KEY);
    if (!raw) return { ...BOS_YEREL };
    const j = JSON.parse(raw) as Partial<YerelAyar>;
    return {
      isletmeAdi: typeof j.isletmeAdi === "string" ? j.isletmeAdi : "",
      whatsappIsletme: typeof j.whatsappIsletme === "string" ? j.whatsappIsletme : "",
      waSablonAlindi: typeof j.waSablonAlindi === "string" ? j.waSablonAlindi : "",
      waSablonHazir: typeof j.waSablonHazir === "string" ? j.waSablonHazir : "",
      googleYorumLink: typeof j.googleYorumLink === "string" ? j.googleYorumLink : "",
    };
  } catch {
    return { ...BOS_YEREL };
  }
}

export function yerelAyarYaz(v: Partial<YerelAyar>): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(YEREL_AYAR_KEY, JSON.stringify({ ...yerelAyarOku(), ...v }));
  } catch {
    /* kota dolarsa yoksay */
  }
}

/** Sunucu değeri boşsa cihazdaki son değeri doldur (sunucu doluysa dokunma). */
export function yerelAyarDoldur<T extends Partial<YerelAyar>>(a: T): T {
  const y = yerelAyarOku();
  const out: Record<string, unknown> = { ...a };
  (Object.keys(BOS_YEREL) as (keyof YerelAyar)[]).forEach((k) => {
    if (!out[k]) out[k] = y[k];
  });
  return out as T;
}
