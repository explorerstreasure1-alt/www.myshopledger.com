"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { jsPDF } from "jspdf";
import type { Musteri, TeknikServisIsi, Ziyaret } from "@/lib/types";
import { formatDate, formatMoneyLocale, toISODate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { maskAd, maskSoyad, maskSoyadKisa } from "@/lib/gizlilik";
import { waMesajKur, ziyaretKodu } from "@/lib/wa-mesaj";
import {
  etiketCanvasCiz,
  teknikServisEtiketCanvasCiz,
  TS_ETIKET_GENIS_MM,
  TS_ETIKET_YUKSEK_MM,
  kayitliPortlar,
  portAc,
  portBilgi,
  portIste,
  portKapat,
  seriDestekliMi,
  tsplGonder,
  tsplKur,
  type EtiketAlan,
  type SeriPort,
  type TeknikServisEtiketAlan,
} from "@/lib/etiket-baski";
import { GlobalBar } from "./GlobalBar";
import { I } from "./ui-icon";

const SABLONLAR: Array<{ w: number; h: number }> = [
  { w: 40, h: 60 },
  { w: 60, h: 40 },
  { w: 30, h: 30 },
  { w: 40, h: 30 },
  { w: 80, h: 50 },
  { w: 50, h: 25 },
  { w: 35, h: 22 },
  { w: 90, h: 25 },
  { w: 102, h: 152 },
];

/**
 * TEKNİK SERVİS ETİKETİ ŞABLONLARI
 * 100×150 mm DİKEY (varsayılan — telefon/tablet/elektronik servis etiketi)
 * + 60×40 mm yatay (küçük etiket ihtiyacı). Gerçek ölçü korunur: canvas
 * 203 DPI'da gerçek milimetre Boyutlarıyla çizilir, TSPL SIZE + PDF sayfa
 * boyutu birebir aynı mm değerleridir (sayfa ölçeklendirmesi olmaz).
 */
const SABLONLAR_SERVIS: Array<{ w: number; h: number }> = [
  { w: TS_ETIKET_GENIS_MM, h: TS_ETIKET_YUKSEK_MM },
  { w: 60, h: 40 },
];

/** Etikette gösterilecek/gizlenecek alanlar (kullanıcı tercihi — cihazda saklanır). */
const TS_GOSTER_VARSAYILAN: Record<string, boolean> = {
  renk: true,
  seriNo: true,
  ariza: true,
  islem: true,
  aksesuar: true,
  ucret: true,
  garanti: true,
  qr: true,
};

/** Önizleme üstü dokunmatik alanlar (% konum). */
function zonlar(t: (k: string) => string): Array<{ id: string; l: number; t: number; w: number; h: number; baslik: string }> {
  return [
    { id: "dukkan", l: 2, t: 2, w: 56, h: 8, baslik: t("set_shop") },
    { id: "slogan", l: 2, t: 10, w: 56, h: 9, baslik: t("et_slogan") },
    { id: "adSoyad", l: 31, t: 21, w: 65, h: 15, baslik: t("mus_name") },
    { id: "telefon", l: 31, t: 40, w: 65, h: 12, baslik: t("mus_phone") },
    { id: "siparisNo", l: 31, t: 56, w: 32, h: 11, baslik: t("et_no") },
    { id: "kod", l: 64, t: 56, w: 32, h: 11, baslik: t("et_kod") },
    { id: "sira", l: 31, t: 69, w: 65, h: 13, baslik: t("et_sira") },
    { id: "tarih", l: 39, t: 82, w: 57, h: 11, baslik: t("et_tarih") },
    { id: "qr", l: 2, t: 28, w: 27, h: 44, baslik: t("et_qr") },
  ];
}

/**
 * Servis etiketi zonları — yalnızca konumu SABİT alanlar (üst başlık, kayıt no,
 * müşteri, telefon, cihaz). Arıza/işlem/aksesuar gibi koşullu bölümler gizlenince
 * alt akış yukarı kaydığı için onlar sol panelden düzenlenir.
 * Konumlar 100×150 mm çizimin milimetre yerleşiminden %'ye çevrilmiştir (mm/1.5).
 */
function zonlarServis(t: (k: string) => string): Array<{ id: string; l: number; t: number; w: number; h: number; baslik: string }> {
  return [
    { id: "dukkan", l: 4, t: 1.5, w: 92, h: 4.5, baslik: t("set_shop") },
    { id: "kayitNo", l: 4, t: 10, w: 62, h: 5.5, baslik: t("et_kayitNo") },
    { id: "adSoyad", l: 4, t: 27.5, w: 92, h: 4, baslik: t("mus_name") },
    { id: "telefon", l: 4, t: 31.8, w: 92, h: 3.2, baslik: t("mus_phone") },
    { id: "cihaz", l: 4, t: 38.8, w: 92, h: 3.4, baslik: t("et_cihazKisa") },
  ];
}

/** Taban canvas'ı hedef ölçüye ortalanarak ölçekle (mevcut 60×40 akışıyla birebir). */
function olcekle(taban: HTMLCanvasElement, hedefW: number, hedefH: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(8, hedefW);
  c.height = Math.max(8, hedefH);
  const x = c.getContext("2d");
  if (x) {
    x.fillStyle = "#000";
    x.fillRect(0, 0, c.width, c.height);
    const o = Math.min(c.width / taban.width, c.height / taban.height);
    const dw = taban.width * o;
    const dh = taban.height * o;
    x.drawImage(taban, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
  }
  return c;
}

type Mod = "musteri" | "servis";

/** Etiket Stüdyosu: iki mod — Müşteri etiketi (mevcut akış) + Teknik Servis etiketi (otomatik doldurulur). */
export function EtiketStudyosu() {
  const { t, locale, intl, currency } = useT();
  const fm = (v: number) => formatMoneyLocale(v, intl, currency);

  /* ---------------- Ortak durum ---------------- */
  const [mod, setMod] = useState<Mod>("musteri");
  const [kopya, setKopya] = useState("1");
  const [yogunluk, setYogunluk] = useState("2");
  const [bosluk, setBosluk] = useState("3");
  const [baud, setBaud] = useState("115200");
  const [port, setPort] = useState<SeriPort | null>(null);
  const [durum, setDurum] = useState("");
  const [mesgul, setMesgul] = useState(false);
  // Web Serial desteği mount SONRASI okunur: sunucu "navigator yok" diye false basar;
  // istemcide ilk render'da (hydration) da false kalmalı, aksi hâlde React #418
  // uyuşma hatası ("Bağlan" düğmesi server'da yok, client'ta var). Effect sonra açar.
  const [seriVar, setSeriVar] = useState(false);
  useEffect(() => {
    setSeriVar(seriDestekliMi());
  }, []);
  const [onizleme, setOnizleme] = useState("");
  const [vurgu, setVurgu] = useState<string | null>(null);
  const [duzenId, setDuzenId] = useState<string | null>(null);
  const [yak, setYak] = useState(100);
  const [acikUyum, setAcikUyum] = useState(true);
  const [acikKilavuz, setAcikKilavuz] = useState(true);

  /* ---------------- Müşteri modu (mevcut akış — dokunulmadı) ---------------- */
  const [sablon, setSablon] = useState(0);
  const [ozelW, setOzelW] = useState("60");
  const [ozelH, setOzelH] = useState("40");
  const [boyut, setBoyut] = useState({ w: 60, h: 40 });
  const [bilgi, setBilgi] = useState<{ musteri: Musteri; ziyaret: Ziyaret; siraNo: number; dukkan: string } | null>(null);
  const [alan, setAlan] = useState<EtiketAlan | null>(null);
  const [qrOzel, setQrOzel] = useState("");
  const [kayitBilgi, setKayitBilgi] = useState("");

  /** Etiket başlığı varsayılanı: kullanıcı Kaydet'e basar, bu cihazda kalır, her açılışta hazır gelir. */
  const [varsayilan] = useState<{ dukkan: string; dukkanAlt: string } | null>(() => {
    try {
      if (typeof window === "undefined") return null;
      const ham = window.localStorage.getItem("etiket-varsayilan-v1");
      if (!ham) return null;
      const j = JSON.parse(ham) as { dukkan?: string; dukkanAlt?: string };
      if (!j.dukkan && !j.dukkanAlt) return null;
      return { dukkan: j.dukkan ?? "", dukkanAlt: j.dukkanAlt ?? "" };
    } catch {
      return null;
    }
  });

  /* ---------------- Servis modu (YENİ — teknik servis entegrasyonu) ---------------- */
  const [tsSablon, setTsSablon] = useState(0);
  const [tsBoyut, setTsBoyut] = useState({ w: TS_ETIKET_GENIS_MM, h: TS_ETIKET_YUKSEK_MM });
  const [tsIsler, setTsIsler] = useState<TeknikServisIsi[]>([]);
  const [tsYukleniyor, setTsYukleniyor] = useState(false);
  const [tsArama, setTsArama] = useState("");
  const [tsSadeceBasilmayan, setTsSadeceBasilmayan] = useState(false);
  const [tsSeciliId, setTsSeciliId] = useState<string | null>(null);
  const [tsAlan, setTsAlan] = useState<TeknikServisEtiketAlan | null>(null);
  const [ayarlarAdi, setAyarlarAdi] = useState("");
  /** Alan görünürlük tercihleri (cihazda saklanır). */
  const [tsGoster, setTsGoster] = useState<Record<string, boolean>>(() => {
    try {
      if (typeof window === "undefined") return { ...TS_GOSTER_VARSAYILAN };
      const ham = window.localStorage.getItem("etiket-ts-goster-v1");
      if (!ham) return { ...TS_GOSTER_VARSAYILAN };
      return { ...TS_GOSTER_VARSAYILAN, ...(JSON.parse(ham) as Record<string, boolean>) };
    } catch {
      return { ...TS_GOSTER_VARSAYILAN };
    }
  });
  /** Basıldı takibi: kayıt id → tarih (cihazda; tekrar basılabilmek için engellemez, yalnızca rozet). */
  const [basildi, setBasildi] = useState<Record<string, string>>(() => {
    try {
      if (typeof window === "undefined") return {};
      const ham = window.localStorage.getItem("etiket-basildi-v1");
      return ham ? (JSON.parse(ham) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });

  const alanRef = useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>>({});
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const aktifBoyut = mod === "servis" ? tsBoyut : boyut;

  /* ---------------- URL parametreleri: ?m=&z=&n= (müşteri) + ?ts= (servis kaydı) ---------------- */
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const tsParam = q.get("ts");
    if (tsParam) {
      // Teknik servis entegrasyonu: kayıt doğrudan seçilir, etiket OTOMATIK doldurulur.
      // NOT: setState burada bilerek effect içinde — sunucu "musteri" modu ile SSR yapar;
      // hydration sırasında window okunursa React #418 uyuşma hatası oluşur. Tek seferlik
      // mount başlatması, React tarafından tek render'a gruplanır.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMod("servis");
      setTsSeciliId(tsParam);
      return;
    }
    const m = q.get("m");
    const z = q.get("z") || "";
    const n = Number(q.get("n") || 1) || 1;
    if (!m) return;
    (async () => {
      try {
        const [dm, da] = await Promise.all([
          fetch(`/api/musteriler/${m}`).then((r) => r.json()),
          fetch("/api/ayarlar").then((r) => r.json()),
        ]);
        if (!dm.musteri) return;
        const zs: Ziyaret[] = (dm.musteri.ziyaretler ?? []).slice().sort((x: Ziyaret, y: Ziyaret) => x.tarih.localeCompare(y.tarih));
        // Ziyareti yoksa boş etiket: bugünün tarihi, 1 sıra, borçsuz varsayılan satır.
        const zj: Ziyaret = zs.find((x) => x.id === z) ?? zs[zs.length - 1] ?? {
          id: "",
          musteriId: dm.musteri.id,
          hizmet: "",
          tutar: 0,
          tarih: toISODate(),
          not: "",
          durum: "hazirlaniyor",
          odenen: 0,
          olusturmaZamani: new Date().toISOString(),
        };
        const sira = (zj.id ? zs.findIndex((x) => x.id === zj.id) + 1 : 1) || n;
        setBilgi({ musteri: dm.musteri, ziyaret: zj, siraNo: sira, dukkan: da.ayarlar?.isletmeAdi ?? "" });
      } catch {
        /* yoksay */
      }
    })();
  }, []);

  /* ---------------- Müşteri modu: ziyaret verisi gelince düzenlenebilir alanı kur (mevcut) ---------------- */
  useEffect(() => {
    if (!bilgi) {
      setAlan(null);
      return;
    }
    const dk = bilgi.ziyaret.durum;
    setQrOzel("");
    setAlan({
      // Etikette isim yıldızlı (TAN** G*****), numara tam görünür.
      adSoyad: `${maskAd(bilgi.musteri.ad)} ${maskSoyad(bilgi.musteri.soyad)}`.trim().toUpperCase() || "—",
      telefon: bilgi.musteri.telefon,
      siparisNo: `#${bilgi.siraNo}`,
      kod: ziyaretKodu(bilgi.musteri.id, bilgi.siraNo),
      sira: String(bilgi.siraNo).padStart(4, "0"),
      tarih: bilgi.ziyaret.tarih.split("-").reverse().join("."),
      durum: dk === "teslim" ? t("mus_delivered") : dk === "hazir" ? t("mus_ready") : t("mus_processing"),
      durumRenk: "#4a9b6f",
      // Kaydedilmiş başlık varsa o gelir (tekrar yazmaya gerek yok), yoksa Ayarlar'daki işletme adı.
      dukkan: varsayilan?.dukkan || bilgi.dukkan,
      dukkanAlt: varsayilan?.dukkanAlt || t("etiket_service"),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bilgi]);

  /* ---------------- Servis modu: kayıt listesi + işletme adı ---------------- */
  useEffect(() => {
    if (mod !== "servis" || tsIsler.length) return;
    let iptal = false;
    (async () => {
      setTsYukleniyor(true);
      try {
        const [islerRes, ayarRes] = await Promise.all([
          fetch("/api/teknik-servis", { cache: "no-store" }).then((r) => r.json()),
          fetch("/api/ayarlar").then((r) => r.json()),
        ]);
        if (iptal) return;
        setTsIsler((islerRes as { isler?: TeknikServisIsi[] }).isler ?? []);
        setAyarlarAdi(((ayarRes as { ayarlar?: { isletmeAdi?: string } }).ayarlar?.isletmeAdi) ?? "");
      } catch {
        /* yoksay */
      } finally {
        if (!iptal) setTsYukleniyor(false);
      }
    })();
    return () => {
      iptal = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mod]);

  /* ---------------- Servis modu: seçili kaydı etiket alanına OTOMATIK doldur ----------------
   * Aynı veri kaynağı (/api/teknik-servis → teknik_servis_isleri tablosu). Kullanıcı
   * bilgileri ikinci kez GİRMEZ; sadece seçer. İsim KVKK gereği maskeli, telefon tam. */
  useEffect(() => {
    // Seçim yoksa tsAlan başlangıç değeri (null) zaten geçerli; senkron sıfırlamaya gerek yok.
    // Seçim yalnızca geçerli bir kayıt id'sine değişir (liste tıklaması / ?ts= parametresi).
    if (mod !== "servis" || !tsSeciliId) return;
    const is = tsIsler.find((x) => x.id === tsSeciliId);
    if (!is) return;
    const kayitNo = `#${is.id.slice(0, 8).toUpperCase()}`;
    setTsAlan({
      dukkan: varsayilan?.dukkan || ayarlarAdi,
      altBaslik: t("et_servisEtiketiAlt"),
      kayitNo,
      adSoyad: `${maskAd(is.musteriAd)} ${maskSoyad(is.musteriSoyad)}`.trim().toUpperCase() || "—",
      telefon: is.musteriTelefon,
      cihaz: [is.cihazMarka, is.cihazModel].filter(Boolean).join(" "),
      renk: is.cihazRengi ?? "",
      seriNo: is.seriNo,
      ariza: [is.arizaBildirim, is.arizaTespit].filter(Boolean).join(" · "),
      islem: is.yapilacakIslem,
      aksesuar: is.aksesuar ?? "",
      kabulTarihi: is.kabulTarihi,
      tahminiTeslim: is.teslimTarihi ?? "",
      ucretSatiri: `${t("ts_toplam")}: ${fm(is.toplamUcret)} · ${t("ts_kalan")}: ${fm(is.kalan)}`,
      durum: t(`ts_durum_${is.durum}`),
      garanti: is.garantiGun > 0 ? `${t("ts_garanti")}: ${is.garantiGun} ${t("ts_gun")}` : "",
      qrIcerik: ["TS", is.id, kayitNo, is.musteriTelefon, `${is.cihazMarka} ${is.cihazModel}`.trim()].join("|"),
      // Not: goster haritası BURAYA gömülmez — görünürlük anahtarları canvas efektine
      // ayrı geçirilir; böylece bir anahtarı değiştirince kullanıcının satır içi
      // düzenlemeleri (ad, arıza, ücret...) kaybolmaz.
      etiketler: {
        musteri: t("et_musteriKisa"),
        cihaz: t("et_cihazKisa"),
        ariza: t("et_arizaKisa"),
        islem: t("et_islemKisa"),
        aksesuar: t("et_aksesuarKisa"),
        kabul: t("et_kabulOnEk"),
        tahminiTeslim: t("et_tahminiTeslim"),
        imei: t("et_imeiOnEk"),
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // DEPS NOTU: `t` bilerek DIŞARIDA — useT her render'da yeni bir fonksiyon kimliği
    // döndürür; t bağımlılık olsaydı effect her render'da çalışıp setTsAlan'ı tetikler,
    // React "Maximum update depth exceeded" ile sonsuz döngüye girer ve kullanıcı
    // düzenlemeleri anında üzerine yazılırdı. Dil değişimi STABİL `locale` string'i
    // ile yakalanır (t o render'ın güncel closure'ı ile okunur). intl/currency de
    // string olduğu için stabil kimliklidir.
  }, [mod, tsSeciliId, tsIsler, varsayilan, ayarlarAdi, locale, intl, currency]);

  /** QR: özel yazıldıysa o, yoksa güncel alanlardan otomatik. */
  function qrEfektif(): string {
    if (qrOzel.trim()) return qrOzel.trim();
    if (!bilgi || !alan) return "-";
    return [
      "SHOP",
      alan.kod,
      `ORDER:${bilgi.siraNo}`,
      `CUST:${bilgi.musteri.id.replace(/-/g, "").slice(0, 8)}`,
      `VID:${bilgi.ziyaret.id.replace(/-/g, "").slice(0, 8)}`,
      `NAME:${alan.adSoyad.replace(/\|/g, "/")}`,
      `PHONE:${alan.telefon.replace(/\D/g, "")}`,
      `SERVICE:${bilgi.ziyaret.hizmet.replace(/\|/g, "/")}`,
      `TS:${Date.now()}`,
    ].join("|");
  }

  /** Etiket üstüne dokununca yerinde düzenleyici aç + soldaki kutuyu vurgula. */
  function odakla(id: string) {
    setVurgu(id);
    setDuzenId(id);
    setTimeout(() => setVurgu((v) => (v === id ? null : v)), 2500);
  }

  /** Önizleme üstündeki değer (input ilk açılışında seçili gelir, direkt sil-yaz). */
  function duzenDeger(id: string): string {
    if (mod === "servis") {
      if (!tsAlan) return "";
      if (id === "dukkan") return tsAlan.dukkan;
      if (id === "kayitNo") return tsAlan.kayitNo;
      if (id === "adSoyad") return tsAlan.adSoyad;
      if (id === "telefon") return tsAlan.telefon;
      if (id === "cihaz") return tsAlan.cihaz;
      return "";
    }
    if (!alan) return "";
    if (id === "qr") return qrOzel;
    if (id === "dukkan") return alan.dukkan;
    if (id === "slogan") return alan.dukkanAlt;
    if (id === "adSoyad") return alan.adSoyad;
    if (id === "telefon") return alan.telefon;
    if (id === "siparisNo") return alan.siparisNo;
    if (id === "kod") return alan.kod;
    if (id === "sira") return alan.sira;
    if (id === "tarih") return alan.tarih;
    return "";
  }

  /** Önizleme üstünden yazınca alanı + QR'ı anında güncelle (otomatik önizleme). */
  function duzenYaz(id: string, v: string) {
    if (mod === "servis") {
      if (!tsAlan) return;
      setTsAlan((a) => {
        if (!a) return a;
        if (id === "dukkan") return { ...a, dukkan: v };
        if (id === "kayitNo") return { ...a, kayitNo: v };
        if (id === "adSoyad") return { ...a, adSoyad: v };
        if (id === "telefon") return { ...a, telefon: v };
        if (id === "cihaz") return { ...a, cihaz: v };
        return a;
      });
      return;
    }
    if (id === "qr") {
      setQrOzel(v);
      return;
    }
    if (!alan) return;
    if (id === "dukkan") alanYaz("dukkan", v);
    else if (id === "slogan") alanYaz("dukkanAlt", v);
    else if (id === "adSoyad") alanYaz("adSoyad", v);
    else if (id === "telefon") alanYaz("telefon", v);
    else if (id === "siparisNo") alanYaz("siparisNo", v);
    else if (id === "kod") alanYaz("kod", v);
    else if (id === "sira") alanYaz("sira", v);
    else if (id === "tarih") alanYaz("tarih", v);
  }

  function alanYaz<K extends keyof EtiketAlan>(k: K, v: EtiketAlan[K]) {
    setAlan((a) => (a ? { ...a, [k]: v } : a));
  }

  /** Servis etiketi alan düzenleme (sol panel kutuları). */
  function tsAlanYaz<K extends keyof TeknikServisEtiketAlan>(k: K, v: TeknikServisEtiketAlan[K]) {
    setTsAlan((a) => (a ? { ...a, [k]: v } : a));
  }

  /** Alan görünürlüğü değiştir + cihazda sakla. */
  function tsGosterDegis(k: string, v: boolean) {
    setTsGoster((g) => {
      const yeni = { ...g, [k]: v };
      try {
        window.localStorage.setItem("etiket-ts-goster-v1", JSON.stringify(yeni));
      } catch {
        /* yoksay */
      }
      return yeni;
    });
  }

  /** Başlığı bu cihaza kaydet: sonraki etiketler hazır gelir, tekrar yazmaya gerek yok. */
  function baslikKaydet() {
    if (!alan) return;
    try {
      window.localStorage.setItem("etiket-varsayilan-v1", JSON.stringify({ dukkan: alan.dukkan, dukkanAlt: alan.dukkanAlt }));
      setKayitBilgi(t("toast_settingsSaved"));
      setTimeout(() => setKayitBilgi(""), 2500);
    } catch {
      /* yoksay */
    }
  }

  /** Basıldı işaretlemesi (cihazda; tekrar bastırma engellenmez, yalnızca "henüz basılmadı" rozeti). */
  function isaretleBasildi(id: string | null) {
    if (!id) return;
    setBasildi((b) => {
      const yeni = { ...b, [id]: new Date().toISOString() };
      try {
        window.localStorage.setItem("etiket-basildi-v1", JSON.stringify(yeni));
      } catch {
        /* yoksay */
      }
      return yeni;
    });
  }

  const girisKls = "w-full min-w-0 min-h-11 rounded-lg bg-white/10 px-2 py-1.5 text-sm text-slate-900 outline-none sm:min-h-0";

  function kutu(id: string, etiket: string, icerik: ReactNode) {
    return (
      <label className={`block rounded-lg px-2 py-1 ring-1 ${vurgu === id ? "bg-slate-200/20 ring-slate-300" : "ring-transparent"}`}>
        <span className="text-[11px] text-amber-100/60">{etiket}</span>
        {icerik}
      </label>
    );
  }

  /* ---------------- Önizleme çizimi (mod'a göre taban canvas) ---------------- */
  useEffect(() => {
    let canli = true;
    if (mod === "servis") {
      if (!tsAlan) {
        setOnizleme("");
        return;
      }
      (async () => {
        try {
          const taban = await teknikServisEtiketCanvasCiz({ ...tsAlan, goster: tsGoster });
          const W = Math.round((tsBoyut.w * 203) / 25.4);
          const H = Math.round((tsBoyut.h * 203) / 25.4);
          const c = olcekle(taban, W, H);
          canvasRef.current = c;
          if (canli) setOnizleme(c.toDataURL("image/png"));
        } catch {
          /* yoksay */
        }
      })();
      return () => {
        canli = false;
      };
    }
    if (!alan) {
      setOnizleme("");
      return;
    }
    const qr = qrEfektif();
    (async () => {
      try {
        const taban = await etiketCanvasCiz({ ...alan, qrIcerik: qr });
        const W = Math.round((boyut.w * 203) / 25.4);
        const H = Math.round((boyut.h * 203) / 25.4);
        const c = olcekle(taban, W, H);
        canvasRef.current = c;
        if (canli) setOnizleme(c.toDataURL("image/png"));
      } catch {
        /* yoksay */
      }
    })();
    return () => {
      canli = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mod, alan, boyut, qrOzel, bilgi, tsAlan, tsBoyut, tsGoster]);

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
    const ok = await portAc(p, Number(baud) || 115200);
    if (!ok) {
      setDurum(t("bt_failed"));
      return;
    }
    const b = await portBilgi(p);
    setPort(p);
    setDurum(`${t("bt_connected")} (${b.usb ? "USB" : "COM"})`);
  }

  function hazirCanvas(): HTMLCanvasElement | null {
    return canvasRef.current;
  }

  async function simdiYazdir() {
    const c = hazirCanvas();
    if (!c) return;
    if (!port) {
      setDurum(t("bt_need"));
      return;
    }
    setMesgul(true);
    try {
      const ok = await tsplGonder(
        port,
        tsplKur(c, Math.max(1, Number(kopya) || 1), Number(yogunluk) || 2, Number(bosluk) || 3, aktifBoyut.w, aktifBoyut.h),
      );
      if (ok) {
        setDurum(t("bt_done"));
        if (mod === "servis") isaretleBasildi(tsSeciliId);
      } else {
        setDurum(t("bt_failed"));
        await portKapat(port);
        setPort(null);
      }
    } finally {
      setMesgul(false);
    }
  }

  function pngIndir() {
    const c = hazirCanvas();
    if (!c) return;
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = mod === "servis" ? `etiket_servis_${(tsAlan?.kayitNo ?? "kayit").replace("#", "")}_${aktifBoyut.w}x${aktifBoyut.h}mm.png` : `etiket_${aktifBoyut.w}x${aktifBoyut.h}mm.png`;
    a.click();
    if (mod === "servis") isaretleBasildi(tsSeciliId);
  }

  function pdfIndir() {
    const c = hazirCanvas();
    if (!c) return;
    const yatay = aktifBoyut.w >= aktifBoyut.h;
    // Gerçek ölçü: PDF sayfa boyutu = etiket mm (ölçekleme YOK — yazıcı/kağıt boyutu birebir).
    const pdf = new jsPDF({ unit: "mm", format: [aktifBoyut.w, aktifBoyut.h], orientation: yatay ? "l" : "p", compress: true });
    pdf.addImage(c.toDataURL("image/png"), "PNG", 0, 0, aktifBoyut.w, aktifBoyut.h);
    pdf.save(mod === "servis" ? `etiket_servis_${(tsAlan?.kayitNo ?? "kayit").replace("#", "")}.pdf` : `etiket_${aktifBoyut.w}x${aktifBoyut.h}mm.pdf`);
    if (mod === "servis") isaretleBasildi(tsSeciliId);
  }

  function sablonSec(i: number) {
    setSablon(i);
    setBoyut({ w: SABLONLAR[i].w, h: SABLONLAR[i].h });
  }

  function sablonSecServis(i: number) {
    setTsSablon(i);
    setTsBoyut({ w: SABLONLAR_SERVIS[i].w, h: SABLONLAR_SERVIS[i].h });
  }

  /** Yön seçimi: aktif modun şablonlarında o yöndeki ilke gider (kare: w==h, dikey: h>w, yatay: w>h). */
  function yonSec(yon: "kare" | "dikey" | "yatay") {
    const servis = mod === "servis";
    const liste = servis ? SABLONLAR_SERVIS : SABLONLAR;
    const idx = liste.findIndex((s) => (yon === "kare" ? s.w === s.h : yon === "dikey" ? s.h > s.w : s.w > s.h));
    if (idx >= 0) {
      if (servis) sablonSecServis(idx);
      else sablonSec(idx);
    }
  }

  function yonAktif(): "kare" | "dikey" | "yatay" {
    if (aktifBoyut.w === aktifBoyut.h) return "kare";
    return aktifBoyut.h > aktifBoyut.w ? "dikey" : "yatay";
  }

  function ozelUygula() {
    const w = Math.max(10, Math.min(200, Number(ozelW) || 60));
    const h = Math.max(10, Math.min(200, Number(ozelH) || 40));
    if (mod === "servis") {
      setTsSablon(-1);
      setTsBoyut({ w, h });
    } else {
      setSablon(-1);
      setBoyut({ w, h });
    }
  }

  /* ---------------- Servis kayıt listesi (arama + basılmadı filtresi) ---------------- */
  const tsFiltreli = useMemo(() => {
    let liste = tsIsler;
    if (tsSadeceBasilmayan) liste = liste.filter((x) => !basildi[x.id]);
    const a = tsArama.trim().toLocaleLowerCase("tr");
    if (a) {
      liste = liste.filter((x) =>
        `${x.musteriAd} ${x.musteriSoyad} ${x.cihazMarka} ${x.cihazModel} ${x.seriNo}`.toLocaleLowerCase("tr").includes(a)
      );
    }
    return liste;
  }, [tsIsler, tsArama, tsSadeceBasilmayan, basildi]);

  return (
    <div className="desk-app min-h-screen text-amber-50">
      <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col px-3 py-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-auto">
            <GlobalBar compact />
          </div>
        </div>

        <header className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-black/25 px-3 py-2 backdrop-blur-md">
          <a href="/app/musteriler" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-lg hover:bg-white/20" title={t("mus_back")}>
            ‹
          </a>
          <img src="/images/logo.svg" alt="Shop Ledger" className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-slate-200/40" />
          <p className="mr-auto text-sm font-bold">
            Shop Ledger <span className="font-normal text-amber-100/60">· {t("et_studio")}</span>
          </p>
          <button type="button" onClick={pngIndir} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold ring-1 ring-slate-900/10 hover:bg-white/20">
            ↓ {t("et_png")}
          </button>
          <button type="button" onClick={pdfIndir} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold ring-1 ring-slate-900/10 hover:bg-white/20">
            ↓ {t("et_pdf")}
          </button>
          <span className="ml-auto inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-xs tabular-nums ring-1 ring-slate-900/10">
            <span className="min-w-9 text-center">%{yak}</span>
            <button type="button" onClick={() => setYak((v) => Math.max(50, v - 10))} className="grid h-11 w-11 place-items-center rounded-md hover:bg-white/20 sm:h-8 sm:w-8" title="−">
              <I name="zoomOut" size={13} />
            </button>
            <button type="button" onClick={() => setYak((v) => Math.min(200, v + 10))} className="grid h-11 w-11 place-items-center rounded-md hover:bg-white/20 sm:h-8 sm:w-8" title="+">
              <I name="zoomIn" size={13} />
            </button>
            <button type="button" onClick={() => setYak(100)} className="grid h-11 w-11 place-items-center rounded-md hover:bg-white/20 sm:h-8 sm:w-8" title="100%">
              <I name="rotate" size={12} />
            </button>
          </span>
          {seriVar ? (
            <button type="button" onClick={() => void baglan()} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white">
              <I name="usb" size={13} /> {port ? t("bt_disconnect") : `${t("et_baglan")}`}
              <span className={`h-2 w-2 rounded-full ${port ? "bg-emerald-400" : "bg-slate-400"}`} />
            </button>
          ) : null}
          <button type="button" disabled={mesgul} onClick={() => void simdiYazdir()} className="rounded-lg bg-[#9a6b2f] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
            🖨 {t("et_simdi")}
          </button>
        </header>

        <div className="grid flex-1 items-start gap-3 lg:grid-cols-[230px_minmax(0,1fr)_300px]">
          <aside className="rounded-2xl bg-black/25 p-3 backdrop-blur-md">
            {/* ---- MOD SEKMELERİ: Müşteri etiketi | Teknik Servis etiketi ---- */}
            <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1">
              <button
                type="button"
                onClick={() => setMod("musteri")}
                className={`min-h-11 rounded-lg px-2 py-1.5 text-[11px] font-bold sm:min-h-0 ${mod === "musteri" ? "bg-teal-600 text-white" : "text-amber-100/70 hover:bg-white/10"}`}
              >
                {t("et_modMusteri")}
              </button>
              <button
                type="button"
                onClick={() => setMod("servis")}
                className={`min-h-11 rounded-lg px-2 py-1.5 text-[11px] font-bold sm:min-h-0 ${mod === "servis" ? "bg-teal-600 text-white" : "text-amber-100/70 hover:bg-white/10"}`}
              >
                {t("et_modServis")}
              </button>
            </div>

            {mod === "servis" ? (
              <>
                {/* ---- Servis kayıt listesi (otomatik entegrasyon: aynı veri kaynağı) ---- */}
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-amber-100/60">{t("et_tsKayitlar")}</p>
                <div className="mb-1.5 flex gap-1.5">
                  <input
                    value={tsArama}
                    onChange={(e) => setTsArama(e.target.value)}
                    placeholder={t("ts_ara")}
                    className="w-full min-w-0 min-h-11 rounded-lg bg-white/10 px-2 py-1.5 text-sm text-slate-900 outline-none sm:min-h-0"
                  />
                  <button
                    type="button"
                    onClick={() => setTsSadeceBasilmayan((v) => !v)}
                    title={t("et_basilmadi")}
                    className={`shrink-0 rounded-lg px-2 text-[10px] font-bold ring-1 min-h-11 sm:min-h-0 ${tsSadeceBasilmayan ? "bg-amber-400/90 text-slate-900 ring-amber-300" : "bg-white/10 text-amber-100/70 ring-white/10 hover:bg-white/20"}`}
                  >
                    {t("et_basilmadi")}
                  </button>
                </div>
                <div className="scroll-thin mb-2 max-h-56 space-y-1 overflow-y-auto pr-0.5">
                  {tsYukleniyor ? (
                    <p className="px-1 py-2 text-[11px] text-amber-100/60">{t("ts_yukleniyor")}</p>
                  ) : tsFiltreli.length === 0 ? (
                    <p className="px-1 py-2 text-[11px] leading-snug text-amber-100/60">{t("et_tsBos")}</p>
                  ) : (
                    tsFiltreli.map((x) => {
                      const secili = x.id === tsSeciliId;
                      const basili = Boolean(basildi[x.id]);
                      return (
                        <button
                          key={x.id}
                          type="button"
                          onClick={() => setTsSeciliId(x.id)}
                          className={`block w-full rounded-xl border px-2.5 py-2 text-left ${secili ? "border-teal-500 bg-teal-600/15" : "border-white/10 bg-white/5 hover:bg-white/10"}`}
                        >
                          <span className="flex items-center gap-1.5">
                            <span className="min-w-0 flex-1 truncate text-xs font-bold text-amber-50">
                              {x.musteriAd} {x.musteriSoyad}
                            </span>
                            <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${basili ? "bg-white/10 text-amber-100/60" : "bg-amber-400/90 text-slate-900"}`}>
                              {basili ? `✓ ${t("et_basildi")}` : t("et_basilmadi")}
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-amber-100/70">
                            {[x.cihazMarka, x.cihazModel].filter(Boolean).join(" ") || "—"}
                            {x.seriNo ? ` · #${x.seriNo}` : ""}
                          </span>
                          <span className="mt-0.5 block text-[10px] text-amber-100/50">
                            {t(`ts_durum_${x.durum}`)} · {x.kabulTarihi}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* ---- Boyutlar: 100×150 dikey (varsayılan) + 60×40 ---- */}
                <p className="mb-1 mt-3 text-[11px] font-bold uppercase tracking-wider text-amber-100/60">{t("et_sablonlar")} · {t("et_boyut")} (mm)</p>
                <div className="mb-1.5 grid grid-cols-3 gap-1.5">
                  {([
                    { id: "kare", icon: "square", label: t("et_kare") },
                    { id: "dikey", icon: "portrait", label: t("et_dikey") },
                    { id: "yatay", icon: "landscape", label: t("et_yatay") },
                  ] as const).map((y) => (
                    <button
                      key={y.id}
                      type="button"
                      onClick={() => yonSec(y.id)}
                      title={y.label}
                      className={`flex min-w-0 flex-col items-center gap-1 overflow-hidden rounded-xl border px-1 py-2 text-[10px] font-semibold leading-tight ${yonAktif() === y.id ? "border-teal-600 bg-teal-600/10 text-teal-800" : "border-slate-300 bg-white/60 text-slate-600 hover:bg-white"}`}
                    >
                      <I name={y.icon} size={18} className="shrink-0" />
                      <span className="w-full truncate text-center">{y.label}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
                  {SABLONLAR_SERVIS.map((s, i) => (
                    <button
                      key={`${s.w}x${s.h}`}
                      type="button"
                      onClick={() => sablonSecServis(i)}
                      className={`rounded-xl border px-3 py-2 text-left ${tsSablon === i ? "border-teal-600 bg-teal-600/10" : "border-white/10 bg-white/5 hover:bg-white/10"}`}
                    >
                      <span className="block text-sm font-bold tabular-nums">{s.w}×{s.h}</span>
                      <span className="text-[11px] text-amber-100/60">{i === 0 ? `mm · ${t("et_dikey")}` : "mm"}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <input value={ozelW} onChange={(e) => setOzelW(e.target.value)} inputMode="decimal" className="w-full min-w-0 min-h-11 rounded-lg bg-white/10 px-2 py-1.5 text-sm outline-none sm:min-h-0" />
                  <span className="text-amber-100/60">×</span>
                  <input value={ozelH} onChange={(e) => setOzelH(e.target.value)} inputMode="decimal" className="w-full min-w-0 min-h-11 rounded-lg bg-white/10 px-2 py-1.5 text-sm outline-none sm:min-h-0" />
                  <button type="button" onClick={ozelUygula} className="shrink-0 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white min-h-11 sm:min-h-0">
                    {t("et_uygula")}
                  </button>
                </div>

                {/* ---- Alan görünürlüğü: gereksiz bilgiler etiketten gizlenebilir ---- */}
                <p className="mb-1 mt-3 text-[11px] font-bold uppercase tracking-wider text-amber-100/60">{t("et_alanlar")}</p>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 lg:grid-cols-1">
                  {([
                    ["renk", t("et_cihazRengi")],
                    ["seriNo", t("ts_seri")],
                    ["ariza", t("et_arizaKisa")],
                    ["islem", t("et_islemKisa")],
                    ["aksesuar", t("et_aksesuarKisa")],
                    ["ucret", t("ts_toplam")],
                    ["garanti", t("ts_garanti")],
                    ["qr", t("et_qr")],
                  ] as const).map(([k, ad]) => (
                    <label key={k} className="flex min-h-9 cursor-pointer items-center gap-2 px-1 text-[11px] text-amber-100/80">
                      <input
                        type="checkbox"
                        checked={tsGoster[k] !== false}
                        onChange={(e) => tsGosterDegis(k, e.target.checked)}
                        className="h-4 w-4 accent-teal-600"
                      />
                      <span className="truncate">{ad}</span>
                    </label>
                  ))}
                </div>

                {/* ---- İçerik düzenleme (tüm alanlar; önizlemede sabit zonlar da tıklayılabilir) ---- */}
                {tsAlan ? (
                  <>
                    <p className="mb-1 mt-3 text-[11px] font-bold uppercase tracking-wider text-amber-100/60">{t("et_icerik")}</p>
                    <div className="space-y-1.5">
                      {kutu("ts_dukkan", t("set_shop"), (
                        <input value={tsAlan.dukkan} onChange={(e) => tsAlanYaz("dukkan", e.target.value)} className={girisKls} />
                      ))}
                      {kutu("ts_altbaslik", t("et_servisEtiketiAlt"), (
                        <input value={tsAlan.altBaslik} onChange={(e) => tsAlanYaz("altBaslik", e.target.value)} className={girisKls} />
                      ))}
                      {kutu("ts_kayitNo", t("et_kayitNo"), (
                        <input value={tsAlan.kayitNo} onChange={(e) => tsAlanYaz("kayitNo", e.target.value)} className={`${girisKls} font-mono`} />
                      ))}
                      {kutu("ts_adSoyad", t("mus_name"), (
                        <input value={tsAlan.adSoyad} onChange={(e) => tsAlanYaz("adSoyad", e.target.value)} className={girisKls} />
                      ))}
                      {kutu("ts_telefon", t("mus_phone"), (
                        <input value={tsAlan.telefon} onChange={(e) => tsAlanYaz("telefon", e.target.value)} inputMode="tel" className={girisKls} />
                      ))}
                      {kutu("ts_cihaz", t("et_cihazKisa"), (
                        <input value={tsAlan.cihaz} onChange={(e) => tsAlanYaz("cihaz", e.target.value)} className={girisKls} />
                      ))}
                      {kutu("ts_renk", t("et_cihazRengi"), (
                        <input value={tsAlan.renk} onChange={(e) => tsAlanYaz("renk", e.target.value)} className={girisKls} />
                      ))}
                      {kutu("ts_seriNo", t("ts_seri"), (
                        <input value={tsAlan.seriNo} onChange={(e) => tsAlanYaz("seriNo", e.target.value)} className={`${girisKls} font-mono`} />
                      ))}
                      {kutu("ts_ariza", t("et_arizaKisa"), (
                        <textarea value={tsAlan.ariza} onChange={(e) => tsAlanYaz("ariza", e.target.value)} rows={2} className={`${girisKls} resize-none`} />
                      ))}
                      {kutu("ts_islem", t("et_islemKisa"), (
                        <textarea value={tsAlan.islem} onChange={(e) => tsAlanYaz("islem", e.target.value)} rows={2} className={`${girisKls} resize-none`} />
                      ))}
                      {kutu("ts_aksesuar", t("et_aksesuarKisa"), (
                        <input value={tsAlan.aksesuar} onChange={(e) => tsAlanYaz("aksesuar", e.target.value)} className={girisKls} />
                      ))}
                      {kutu("ts_kabul", t("ts_kabul"), (
                        <input type="date" value={tsAlan.kabulTarihi} onChange={(e) => tsAlanYaz("kabulTarihi", e.target.value)} className={girisKls} />
                      ))}
                      {kutu("ts_tahmini", t("et_tahminiTeslim"), (
                        <input type="date" value={tsAlan.tahminiTeslim} onChange={(e) => tsAlanYaz("tahminiTeslim", e.target.value)} className={girisKls} />
                      ))}
                      {kutu("ts_ucret", t("ts_toplam"), (
                        <input value={tsAlan.ucretSatiri} onChange={(e) => tsAlanYaz("ucretSatiri", e.target.value)} className={girisKls} />
                      ))}
                      {kutu("ts_durum", t("ts_durum"), (
                        <input value={tsAlan.durum} onChange={(e) => tsAlanYaz("durum", e.target.value)} className={girisKls} />
                      ))}
                      {kutu("ts_garanti", t("ts_garanti"), (
                        <input value={tsAlan.garanti} onChange={(e) => tsAlanYaz("garanti", e.target.value)} className={girisKls} />
                      ))}
                    </div>
                  </>
                ) : null}
              </>
            ) : (
              <>
                {/* ---- MÜŞTERİ MODU (mevcut akış — aynen korundu) ---- */}
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-amber-100/60">{t("et_sablonlar")} · {t("et_boyut")} (mm)</p>
                <div className="mb-1.5 grid grid-cols-3 gap-1.5">
                  {([
                    { id: "kare", icon: "square", label: t("et_kare") },
                    { id: "dikey", icon: "portrait", label: t("et_dikey") },
                    { id: "yatay", icon: "landscape", label: t("et_yatay") },
                  ] as const).map((y) => (
                    <button
                      key={y.id}
                      type="button"
                      onClick={() => yonSec(y.id)}
                      title={y.label}
                      className={`flex min-w-0 flex-col items-center gap-1 overflow-hidden rounded-xl border px-1 py-2 text-[10px] font-semibold leading-tight ${yonAktif() === y.id ? "border-teal-600 bg-teal-600/10 text-teal-800" : "border-slate-300 bg-white/60 text-slate-600 hover:bg-white"}`}
                    >
                      <I name={y.icon} size={18} className="shrink-0" />
                      <span className="w-full truncate text-center">{y.label}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
                  {SABLONLAR.map((s, i) => (
                    <button
                      key={`${s.w}x${s.h}`}
                      type="button"
                      onClick={() => sablonSec(i)}
                      className={`rounded-xl border px-3 py-2 text-left ${sablon === i ? "border-teal-600 bg-teal-600/10" : "border-white/10 bg-white/5 hover:bg-white/10"}`}
                    >
                      <span className="block text-sm font-bold tabular-nums">{s.w}×{s.h}</span>
                      <span className="text-[11px] text-amber-100/60">mm</span>
                    </button>
                  ))}
                </div>
                <p className="mb-1 mt-3 text-[11px] font-bold uppercase tracking-wider text-amber-100/60">{t("et_ozel")}</p>
                <div className="flex items-center gap-1.5">
                  <input value={ozelW} onChange={(e) => setOzelW(e.target.value)} inputMode="decimal" className="w-full min-w-0 min-h-11 rounded-lg bg-white/10 px-2 py-1.5 text-sm outline-none sm:min-h-0" />
                  <span className="text-amber-100/60">×</span>
                  <input value={ozelH} onChange={(e) => setOzelH(e.target.value)} inputMode="decimal" className="w-full min-w-0 min-h-11 rounded-lg bg-white/10 px-2 py-1.5 text-sm outline-none sm:min-h-0" />
                  <button type="button" onClick={ozelUygula} className="shrink-0 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white min-h-11 sm:min-h-0">
                    {t("et_uygula")}
                  </button>
                </div>
                {alan ? (
                  <>
                    <p className="mb-1 mt-3 text-[11px] font-bold uppercase tracking-wider text-amber-100/60">{t("et_icerik")}</p>
                    <p className="mb-2 text-[11px] leading-snug text-amber-100/50">{t("et_ipucu")}</p>
                    <div className="space-y-1.5">
                      {kutu("dukkan", t("set_shop"), (
                        <input value={alan.dukkan} onChange={(e) => alanYaz("dukkan", e.target.value)} ref={(el) => { alanRef.current["dukkan"] = el; }} className={girisKls} />
                      ))}
                      {kutu("slogan", t("et_slogan"), (
                        <input value={alan.dukkanAlt} onChange={(e) => alanYaz("dukkanAlt", e.target.value)} ref={(el) => { alanRef.current["slogan"] = el; }} className={girisKls} />
                      ))}
                      {kutu("adSoyad", t("mus_name"), (
                        <input value={alan.adSoyad} onChange={(e) => alanYaz("adSoyad", e.target.value)} ref={(el) => { alanRef.current["adSoyad"] = el; }} className={girisKls} />
                      ))}
                      {kutu("telefon", t("mus_phone"), (
                        <input value={alan.telefon} onChange={(e) => alanYaz("telefon", e.target.value)} inputMode="tel" ref={(el) => { alanRef.current["telefon"] = el; }} className={girisKls} />
                      ))}
                      {kutu("siparisNo", t("et_no"), (
                        <input value={alan.siparisNo} onChange={(e) => alanYaz("siparisNo", e.target.value)} ref={(el) => { alanRef.current["siparisNo"] = el; }} className={girisKls} />
                      ))}
                      {kutu("kod", t("et_kod"), (
                        <input value={alan.kod} onChange={(e) => alanYaz("kod", e.target.value)} ref={(el) => { alanRef.current["kod"] = el; }} className={girisKls} />
                      ))}
                      {kutu("sira", t("et_sira"), (
                        <input value={alan.sira} onChange={(e) => alanYaz("sira", e.target.value)} ref={(el) => { alanRef.current["sira"] = el; }} className={girisKls} />
                      ))}
                      {kutu("tarih", t("et_tarih"), (
                        <input value={alan.tarih} onChange={(e) => alanYaz("tarih", e.target.value)} ref={(el) => { alanRef.current["tarih"] = el; }} className={girisKls} />
                      ))}
                      {kutu("qr", t("et_qr"), (
                        <textarea
                          value={qrOzel}
                          onChange={(e) => setQrOzel(e.target.value)}
                          rows={2}
                          ref={(el) => { alanRef.current["qr"] = el; }}
                          className={`${girisKls} resize-none font-mono text-xs`}
                        />
                      ))}
                      {!qrOzel.trim() ? <p className="truncate px-2 font-mono text-[10px] text-amber-100/40">{qrEfektif().slice(0, 48)}…</p> : null}
                      <button
                        type="button"
                        onClick={baslikKaydet}
                        className="w-full rounded-lg bg-slate-200/20 px-3 py-2 text-xs font-bold text-amber-100 ring-1 ring-slate-300/40 hover:bg-slate-200/30"
                      >
                        💾 {t("cm_kaydet")} · {t("set_shop")}
                      </button>
                      {kayitBilgi ? <p className="px-2 text-[11px] text-emerald-300">{kayitBilgi}</p> : null}
                    </div>
                  </>
                ) : null}
              </>
            )}
          </aside>

          <main className="scroll-thin order-first min-w-0 overflow-auto rounded-2xl bg-[#e9e9ed] p-4 ring-1 ring-slate-300 lg:order-none">
            {mod === "servis" && !tsAlan ? (
              <div className="py-16 text-center">
                <I name="print" size={40} className="mx-auto mb-2 block opacity-50" />
                <p className="mx-auto max-w-xs text-sm leading-relaxed text-amber-100/70">{t("et_tsKayitSec")}</p>
              </div>
            ) : !onizleme ? (
              mod === "musteri" && !bilgi ? (
                <div className="py-16 text-center">
                  <I name="print" size={40} className="mx-auto mb-2 block opacity-50" />
                  <p className="text-sm text-amber-100/60">
                    <a href="/app/musteriler" className="text-sky-700 underline">‹ {t("mus_title")}</a>
                  </p>
                </div>
              ) : (
                <p className="py-16 text-center text-sm text-amber-100/60">…</p>
              )
            ) : (
              <div className="flex min-h-[320px] items-center justify-center overflow-auto">
                <div className="max-w-full">
                  <div
                    className="relative inline-block max-w-full origin-top-left rounded-lg bg-transparent p-3 sm:origin-top-center"
                    style={{ transform: `scale(${yak / 100})` }}
                  >
                  <img src={onizleme} alt={t("et_studio")} className="h-auto max-w-full rounded shadow-2xl ring-2 ring-slate-800/60" style={{ maxHeight: "62dvh" }} />
                  {(mod === "servis" ? zonlarServis(t) : zonlar(t)).map((z) => {
                    if (duzenId === z.id) {
                      const genis = z.w < 35;
                      if (z.id === "qr") {
                        return (
                          <span
                            key={z.id}
                            className="absolute z-10 rounded border border-slate-300 bg-black/95 p-1"
                            style={{ left: `${z.l}%`, top: `${z.t}%`, width: `${Math.max(z.w, 42)}%`, minHeight: `${z.h}%` }}
                          >
                            <textarea
                              autoFocus
                              value={qrOzel}
                              onChange={(e) => duzenYaz(z.id, e.target.value)}
                              onFocus={(e) => e.target.select()}
                              onBlur={() => setDuzenId(null)}
                              onKeyDown={(e) => { if (e.key === "Escape") (e.target as HTMLTextAreaElement).blur(); }}
                              rows={3}
                              placeholder={t("et_qrPh")}
                              aria-label={z.baslik}
                              className="w-full resize-none rounded bg-slate-900 px-1 py-1 font-mono text-[11px] text-white outline-none"
                            />
                            {!qrOzel.trim() ? <span className="block truncate font-mono text-[9px] text-slate-300">{qrEfektif().slice(0, 40)}…</span> : null}
                          </span>
                        );
                      }
                      return (
                        <input
                          key={z.id}
                          autoFocus
                          value={duzenDeger(z.id)}
                          onChange={(e) => duzenYaz(z.id, e.target.value)}
                          onFocus={(e) => e.target.select()}
                          onBlur={() => setDuzenId(null)}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") (e.target as HTMLInputElement).blur(); }}
                          aria-label={z.baslik}
                          placeholder={z.baslik}
                          className={`absolute z-10 rounded border border-slate-300 bg-black/95 px-1 py-1 text-white outline-none ${genis ? "text-[11px]" : "text-sm font-bold"}`}
                          style={{ left: `${z.l}%`, top: `${z.t}%`, width: `${z.w}%`, minHeight: `${z.h}%` }}
                        />
                      );
                    }
                    return (
                      <button
                        key={z.id}
                        type="button"
                        title={`${z.baslik} — ${t("et_duzenleIpucu")}`}
                        aria-label={z.baslik}
                        onClick={() => odakla(z.id)}
                        className="absolute rounded border border-transparent hover:border-white/60 hover:bg-white/10 focus-visible:border-slate-300"
                        style={{ left: `${z.l}%`, top: `${z.t}%`, width: `${z.w}%`, height: `${z.h}%` }}
                      />
                    );
                  })}
                  </div>
                  <div className="mt-2 flex items-center justify-center gap-1 text-xs text-slate-600">
                    <button type="button" onClick={() => setYak((v) => Math.max(50, v - 10))} className="grid h-11 w-11 place-items-center rounded-lg bg-white ring-1 ring-slate-900/10 hover:bg-slate-50 sm:h-9 sm:w-9">
                      <I name="zoomOut" size={13} />
                    </button>
                    <span className="min-w-11 text-center tabular-nums">%{yak}</span>
                    <button type="button" onClick={() => setYak((v) => Math.min(200, v + 10))} className="grid h-11 w-11 place-items-center rounded-lg bg-white ring-1 ring-slate-900/10 hover:bg-slate-50 sm:h-9 sm:w-9">
                      <I name="zoomIn" size={13} />
                    </button>
                  </div>
                </div>
              </div>
            )}
            {mod === "servis" && tsAlan ? (
              <>
                <p className="mt-2 text-center text-xs text-amber-100/60">
                  {tsAlan.adSoyad} · {tsAlan.cihaz || "—"} · {t("ts_kabul")}: {tsAlan.kabulTarihi}
                  {tsAlan.tahminiTeslim ? ` → ${t("et_tahminiTeslim")} ${tsAlan.tahminiTeslim}` : ""} · {tsBoyut.w}×{tsBoyut.h}mm
                </p>
                <p className="mt-1 text-center text-[11px] text-amber-100/40">
                  {t("et_gercekOlcu")}: {tsBoyut.w}×{tsBoyut.h} mm — {t("et_gercekOlcuNot")}
                </p>
              </>
            ) : null}
            {mod === "musteri" && bilgi ? (
              <p className="mt-2 text-center text-xs text-amber-100/60">
                {maskAd(bilgi.musteri.ad)} {maskSoyadKisa(bilgi.musteri.soyad)} · {bilgi.ziyaret.hizmet} · {formatDate(bilgi.ziyaret.tarih, intl)} · {boyut.w}×{boyut.h}mm
              </p>
            ) : null}
            <p className="mx-auto mt-1 max-w-md text-center text-[11px] leading-snug text-amber-100/40">{t("et_kahveNot")}</p>
          </main>

          <aside className="rounded-2xl bg-black/25 p-3 backdrop-blur-md">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-amber-100/60">⚙ {t("et_yazdirma")}</p>
            <div className={`mb-2 rounded-xl px-3 py-2 text-xs font-semibold ${port ? "bg-emerald-500/15 text-emerald-800" : "bg-rose-500/15 text-rose-700"}`}>
              {port ? durum || t("bt_connected") : t("et_bagliDegil")}
            </div>
            {!seriVar ? <p className="mb-2 text-xs leading-relaxed text-amber-100/60">{t("bt_noserial")}</p> : null}
            {durum && port ? <p className="mb-2 text-xs text-emerald-700">{durum}</p> : null}
            {durum && !port ? <p className="mb-2 text-xs text-amber-300">{durum}</p> : null}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="text-amber-100/60">
                {t("bt_baud")}
                <select value={baud} onChange={(e) => setBaud(e.target.value)} className="mt-1 w-full rounded-lg bg-white/10 px-2 py-2 text-slate-900 outline-none [&>option]:text-slate-900">
                  <option value="115200">115200 (USB)</option>
                  <option value="9600">9600 (Bluetooth)</option>
                </select>
              </label>
              <label className="text-amber-100/60">
                {t("et_kopya")}
                <input value={kopya} onChange={(e) => setKopya(e.target.value)} inputMode="numeric" className="mt-1 w-full rounded-lg bg-white/10 px-2 py-2 text-slate-900 outline-none" />
              </label>
              <label className="text-amber-100/60">
                {t("et_yogunluk")}
                <select value={yogunluk} onChange={(e) => setYogunluk(e.target.value)} className="mt-1 w-full rounded-lg bg-white/10 px-2 py-2 text-slate-900 outline-none [&>option]:text-slate-900">
                  <option value="1">{t("et_hafif")}</option>
                  <option value="2">{t("et_normal")}</option>
                  <option value="3">{t("et_koyu")}</option>
                </select>
              </label>
              <label className="text-amber-100/60">
                GAP (mm)
                <input value={bosluk} onChange={(e) => setBosluk(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded-lg bg-white/10 px-2 py-2 text-slate-900 outline-none" />
              </label>
            </div>
            <button type="button" disabled={mesgul} onClick={() => void simdiYazdir()} className="mt-3 w-full rounded-xl bg-teal-950 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
              🖨 {t("et_simdi")}
            </button>
            {seriVar && !port ? (
              <button type="button" onClick={() => void baglan()} className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white">
                <I name="usb" size={14} /> {t("et_baglan")}
              </button>
            ) : null}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" onClick={pngIndir} className="rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/20">
                ↓ {t("et_png")}
              </button>
              <button type="button" onClick={pdfIndir} className="rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/20">
                ↓ {t("et_pdf")}
              </button>
            </div>
            <div className="mt-3 rounded-xl bg-sky-500/10 p-3 ring-1 ring-sky-400/40">
              <button type="button" onClick={() => setAcikUyum((v) => !v)} className="mb-1 flex w-full items-center gap-1 text-xs font-bold text-sky-800">
                <span>🖨️ {t("et_yaziciUyumu")}</span>
                <I name="chevD" size={13} className={`ml-auto transition-transform ${acikUyum ? "rotate-180" : ""}`} />
              </button>
              {acikUyum ? (
                <p className="text-[11px] leading-snug text-amber-100/80">
                  {t("et_yaziciUyumA")} <span className="font-bold text-slate-900">Phomemo D520-BT Bluetooth+USB</span>{" "}
                  {t("et_yaziciUyumB")} <span className="font-bold text-slate-900">40×60</span> {t("et_yaziciUyumC")}
                </p>
              ) : null}
            </div>
            <div className="mt-3 rounded-xl bg-slate-500/10 p-3 ring-1 ring-slate-400/30">
              <button type="button" onClick={() => setAcikKilavuz((v) => !v)} className="mb-1 flex w-full items-center gap-1 text-xs font-bold text-amber-200">
                <span>📖 {t("et_kilavuzBaslik")}</span>
                <I name="chevD" size={13} className={`ml-auto transition-transform ${acikKilavuz ? "rotate-180" : ""}`} />
              </button>
              {acikKilavuz ? (
                <>
                  <p className="mb-1 text-[11px] font-semibold leading-snug text-amber-100">{t("et_kilavuzUyari")}</p>
                  <p className="mb-1 text-[11px] text-amber-100/70">{t("et_kilavuzModeller")}</p>
                  <p className="text-[11px] leading-snug text-amber-100/60">{t("et_kilavuzAdim")}</p>
                </>
              ) : null}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}