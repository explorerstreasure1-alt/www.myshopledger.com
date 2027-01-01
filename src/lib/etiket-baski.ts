"use client";

import QRCode from "qrcode";

/** Phomemo D520 (203 DPI) — labelife'taki değerlerin aynısı. */
export const ETIKET_DPI = 203;
export const ETIKET_GENIS_MM = 60;
export const ETIKET_YUKSEK_MM = 40;
export const ETIKET_BOSLUK_MM = 3;
export const ETIKET_HIZ = 4;
export const ETIKET_YOGUNLUK = 8;

export type SeriPort = {
  open(opts: Record<string, unknown>): Promise<void>;
  close(): Promise<void>;
  getInfo(): Promise<{ usbVendorId?: number; usbProductId?: number }>;
  readonly writable: {
    getWriter(): { write(d: Uint8Array): Promise<void>; releaseLock(): void };
  } | null;
};

type SeriApi = {
  requestPort(opts: Record<string, unknown>): Promise<SeriPort>;
  getPorts(): Promise<SeriPort[]>;
};

function seriApi(): SeriApi | null {
  if (typeof navigator === "undefined") return null;
  const s = (navigator as unknown as { serial?: SeriApi }).serial;
  return s ?? null;
}

/** Bu tarayıcı yazıcıya direkt bağlanabilir mi? (PC/Android Chrome-Edge; iPhone'da yok) */
export function seriDestekliMi(): boolean {
  return seriApi() !== null;
}

export async function kayitliPortlar(): Promise<SeriPort[]> {
  const api = seriApi();
  if (!api) return [];
  try {
    return await api.getPorts();
  } catch {
    return [];
  }
}

export async function portIste(): Promise<SeriPort | null> {
  const api = seriApi();
  if (!api) return null;
  try {
    return await api.requestPort({ filters: [] });
  } catch {
    return null;
  }
}

export async function portAc(port: SeriPort, baud: number): Promise<boolean> {
  try {
    await port.open({ baudRate: baud, dataBits: 8, stopBits: 1, parity: "none", flowControl: "none" });
    return true;
  } catch {
    return false;
  }
}

export async function portKapat(port: SeriPort): Promise<void> {
  try {
    await port.close();
  } catch {
    /* yoksay */
  }
}

export async function portBilgi(port: SeriPort): Promise<{ usb: boolean }> {
  try {
    const b = await port.getInfo();
    return { usb: b.usbVendorId !== undefined };
  } catch {
    return { usb: false };
  }
}

/** TSPL baytlarını yazıcıya parça parça gönder (Bluetooth'ta tıkanmasın). */
export async function tsplGonder(port: SeriPort, veri: Uint8Array): Promise<boolean> {
  try {
    const yazici = port.writable?.getWriter();
    if (!yazici) return false;
    try {
      const PARCA = 4096;
      for (let i = 0; i < veri.length; i += PARCA) {
        await yazici.write(veri.slice(i, i + PARCA));
        await new Promise((r) => setTimeout(r, 30));
      }
      return true;
    } finally {
      yazici.releaseLock();
    }
  } catch {
    return false;
  }
}

export type EtiketAlan = {
  adSoyad: string;
  telefon: string;
  siparisNo: string;
  kod: string;
  sira: string;
  tarih: string;
  durum: string;
  durumRenk: string;
  dukkan: string;
  dukkanAlt: string;
  /** QR içeriği (boşsa "-" yazılır; stüdyo otomatik kurar). */
  qrIcerik?: string;
};

/** 60×40mm etiketi 203 DPI siyah-beyaz canvas'a çizer (480×320). */
export async function etiketCanvasCiz(a: EtiketAlan): Promise<HTMLCanvasElement> {
  const W = Math.round((ETIKET_GENIS_MM * ETIKET_DPI) / 25.4);
  const H = Math.round((ETIKET_YUKSEK_MM * ETIKET_DPI) / 25.4);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d");
  if (!x) return c;
  const mm = W / ETIKET_GENIS_MM;
  const X = (v: number) => v * mm;
  const Y = (v: number) => v * (H / ETIKET_YUKSEK_MM);

  x.fillStyle = "#000";
  x.fillRect(0, 0, W, H);
  x.fillStyle = "#fff";
  x.strokeStyle = "rgba(255,255,255,0.7)";
  x.lineWidth = 1;

  // Köşe işaretleri
  const k = 2.5 * mm;
  const k0 = 1.2 * mm;
  x.beginPath();
  x.moveTo(k0, k0 + k); x.lineTo(k0, k0); x.lineTo(k0 + k, k0);
  x.moveTo(W - k0 - k, k0); x.lineTo(W - k0, k0); x.lineTo(W - k0, k0 + k);
  x.moveTo(k0, H - k0 - k); x.lineTo(k0, H - k0); x.lineTo(k0 + k, H - k0);
  x.moveTo(W - k0 - k, H - k0); x.lineTo(W - k0, H - k0); x.lineTo(W - k0, H - k0 - k);
  x.stroke();

  x.textBaseline = "top";
  const serif = 'Georgia, "Times New Roman", serif';
  const mono = 'ui-monospace, Menlo, Consolas, monospace';

  x.font = `700 ${X(3.4)}px ${serif}`;
  try { (x as unknown as { letterSpacing: string }).letterSpacing = `${X(0.7)}px`; } catch { /* yoksay */ }
  x.fillText(a.dukkan.toUpperCase().slice(0, 22) || "SHOP", X(3.5), Y(3));
  try { (x as unknown as { letterSpacing: string }).letterSpacing = "0px"; } catch { /* yoksay */ }

  x.font = `700 ${X(1.8)}px system-ui, sans-serif`;
  x.globalAlpha = 0.7;
  x.fillText(a.dukkanAlt.toUpperCase().slice(0, 34), X(3.5), Y(6.6));
  x.globalAlpha = 1;

  // QR (beyaz üstüne siyah zeminde)
  const qrBoy = X(15);
  const qrC = document.createElement("canvas");
  await QRCode.toCanvas(qrC, a.qrIcerik || "-", { width: Math.round(qrBoy), margin: 0, color: { dark: "#ffffff", light: "#000000" } });
  x.drawImage(qrC, X(2), Y(12), qrBoy, qrBoy);

  x.font = `700 ${X(4.6)}px ${serif}`;
  x.fillText(a.adSoyad.toUpperCase().slice(0, 20) || "-", X(19.5), Y(10), X(38));

  x.font = `700 ${X(3.8)}px ${mono}`;
  x.fillText(a.telefon.toUpperCase().slice(0, 18) || "---", X(19.5), Y(17.5), X(38));

  x.font = `700 ${X(3)}px ${mono}`;
  x.fillText(a.siparisNo.toUpperCase().slice(0, 10), X(19.5), Y(24), X(19));
  x.fillText(a.kod.toUpperCase().slice(0, 12), X(39), Y(24), X(19));

  x.font = `700 ${X(4)}px ${mono}`;
  x.fillText(a.sira.toUpperCase().slice(0, 8), X(19.5), Y(29.5), X(38));

  x.font = `700 ${X(2.2)}px ${mono}`;
  x.textAlign = "right";
  x.fillText(a.tarih.slice(0, 16), X(56), Y(33), X(32));
  x.textAlign = "left";

  return c;
}

/* ============================================================
   TEKNİK SERVİS ETİKETİ — 100×150 mm DİKEY (telefon/tablet/elektronik)
   ============================================================
   Tasarım dili 60×40 müşteri etiketiyle AYNI: koyu zemin + açık metin
   (termal yazıcı zemini boyar, metin zeminin doğal renginde kalır —
   kahverengi rulo için bkz. et_kahveNot). Alan gizlenebilir
   (goster haritası); kayıt numarası + QR belirgin gösterilir. */

export const TS_ETIKET_GENIS_MM = 100;
export const TS_ETIKET_YUKSEK_MM = 150;

export type TeknikServisEtiketAlan = {
  /** İşletme adı (üst başlık). */
  dukkan: string;
  /** Alt başlık (ör. "TEKNİK SERVİS"). */
  altBaslik: string;
  /** Servis kayıt numarası (ör. #A1B2C3D4) — etikette BÜYÜK gösterilir. */
  kayitNo: string;
  adSoyad: string;
  telefon: string;
  /** Marka + model (birlikte). */
  cihaz: string;
  renk: string;
  seriNo: string;
  /** Müşterinin bildirdiği arıza. */
  ariza: string;
  /** Yapılacak işlem. */
  islem: string;
  aksesuar: string;
  kabulTarihi: string;
  /** Tahmini teslim tarihi. */
  tahminiTeslim: string;
  /** Para satırı (çağıran taraf formatlar: "Toplam: X · Kalan: Y"). */
  ucretSatiri: string;
  durum: string;
  /** Garanti satırı (boşsa gizlenir). */
  garanti: string;
  /** QR içeriği (boşsa "-" yazılır). */
  qrIcerik?: string;
  /**
   * Alan görünürlüğü — "gerekli bilgilerin etiketten gizlenebilmesi" için.
   * Anahtarlar: renk, seriNo, ariza, islem, aksesuar, ucret, garanti, qr.
   * Eksik anahtar = görünür (varsayılan).
   */
  goster?: Record<string, boolean>;
  /** Bölüm başlıkları (çağıran taraf useT() ile çözer — kütüphane dilden bağımsız). */
  etiketler: {
    musteri: string;
    cihaz: string;
    ariza: string;
    islem: string;
    aksesuar: string;
    /** "Kabul:" ön eki. */
    kabul: string;
    /** "Tahmini teslim:" ön eki. */
    tahminiTeslim: string;
    /** "IMEI/SN:" ön eki. */
    imei: string;
  };
};

/** Kelimeleri verilen genişliğe sar (canvas fillText sarmaz; satır satır çizeriz). */
function sarSatirlari(x: CanvasRenderingContext2D, metin: string, px: number): string[] {
  const kelimeler = String(metin || "").split(/\s+/).filter(Boolean);
  const satirlar: string[] = [];
  let satir = "";
  for (const k of kelimeler) {
    const deneme = satir ? `${satir} ${k}` : k;
    if (x.measureText(deneme).width > px && satir) {
      satirlar.push(satir);
      satir = k;
    } else {
      satir = deneme;
    }
  }
  if (satir) satirlar.push(satir);
  return satirlar;
}

/** 100×150mm teknik servis etiketini 203 DPI siyah-beyaz canvas'a çizer (800×1200). */
export async function teknikServisEtiketCanvasCiz(a: TeknikServisEtiketAlan): Promise<HTMLCanvasElement> {
  const W = Math.round((TS_ETIKET_GENIS_MM * ETIKET_DPI) / 25.4);
  const H = Math.round((TS_ETIKET_YUKSEK_MM * ETIKET_DPI) / 25.4);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d");
  if (!x) return c;
  const mm = W / TS_ETIKET_GENIS_MM;
  const X = (v: number) => v * mm;
  const Y = (v: number) => v * (H / TS_ETIKET_YUKSEK_MM);
  const goster = (k: string) => a.goster?.[k] !== false;

  x.fillStyle = "#000";
  x.fillRect(0, 0, W, H);
  x.fillStyle = "#fff";
  x.strokeStyle = "rgba(255,255,255,0.7)";
  x.lineWidth = 1;

  // Köşe işaretleri (60×40 etiketiyle aynı dil)
  const k = 2.5 * mm;
  const k0 = 1.2 * mm;
  x.beginPath();
  x.moveTo(k0, k0 + k); x.lineTo(k0, k0); x.lineTo(k0 + k, k0);
  x.moveTo(W - k0 - k, k0); x.lineTo(W - k0, k0); x.lineTo(W - k0, k0 + k);
  x.moveTo(k0, H - k0 - k); x.lineTo(k0, H - k0); x.lineTo(k0 + k, H - k0);
  x.moveTo(W - k0 - k, H - k0); x.lineTo(W - k0, H - k0); x.lineTo(W - k0, H - k0 - k);
  x.stroke();

  x.textBaseline = "top";
  const serif = 'Georgia, "Times New Roman", serif';
  const mono = 'ui-monospace, Menlo, Consolas, monospace';
  const sol = 4; // mm kenar boşluğu
  const icerik = TS_ETIKET_GENIS_MM - sol * 2;

  // ---- Üst başlık: işletme adı + alt başlık ----
  x.font = `700 ${X(5.2)}px ${serif}`;
  try { (x as unknown as { letterSpacing: string }).letterSpacing = `${X(0.5)}px`; } catch { /* yoksay */ }
  x.fillText(a.dukkan.toUpperCase().slice(0, 24) || "SHOP", X(sol), Y(3), X(icerisLen(icerik, 12)));
  try { (x as unknown as { letterSpacing: string }).letterSpacing = "0px"; } catch { /* yoksay */ }

  x.font = `700 ${X(2.8)}px system-ui, sans-serif`;
  x.globalAlpha = 0.75;
  try { (x as unknown as { letterSpacing: string }).letterSpacing = `${X(0.8)}px`; } catch { /* yoksay */ }
  x.fillText(a.altBaslik.toUpperCase().slice(0, 30), X(sol), Y(9.6), X(icerisLen(icerik, 12)));
  try { (x as unknown as { letterSpacing: string }).letterSpacing = "0px"; } catch { /* yoksay */ }
  x.globalAlpha = 1;

  // ---- Ayraç ----
  const ayrac = (yy: number) => {
    x.save();
    x.strokeStyle = "rgba(255,255,255,0.45)";
    x.lineWidth = Math.max(1, X(0.35));
    x.beginPath();
    x.moveTo(X(sol), Y(yy));
    x.lineTo(X(TS_ETIKET_GENIS_MM - sol), Y(yy));
    x.stroke();
    x.restore();
  };
  ayrac(14);

  // ---- QR (sağ üst, belirgin) ----
  const qrVar = goster("qr");
  const qrBoy = 24;
  if (qrVar) {
    const qrC = document.createElement("canvas");
    await QRCode.toCanvas(qrC, a.qrIcerik || "-", { width: Math.round(X(qrBoy)), margin: 0, color: { dark: "#ffffff", light: "#000000" } });
    x.drawImage(qrC, X(TS_ETIKET_GENIS_MM - sol - qrBoy), Y(16), X(qrBoy), X(qrBoy));
  }

  // ---- Kayıt bandı: büyük kayıt no + tarihler ----
  const solDar = qrVar ? TS_ETIKET_GENIS_MM - sol - qrBoy - 4 : icerisLen(icerik, 0);
  x.font = `700 ${X(7)}px ${mono}`;
  x.fillText(a.kayitNo.toUpperCase().slice(0, 14), X(sol), Y(16), X(Math.max(20, solDar)));
  x.font = `600 ${X(2.9)}px system-ui, sans-serif`;
  x.globalAlpha = 0.85;
  x.fillText(`${a.etiketler.kabul} ${a.kabulTarihi.slice(0, 10)}`, X(sol), Y(26), X(Math.max(20, solDar)));
  if (a.tahminiTeslim) {
    x.fillText(`${a.etiketler.tahminiTeslim} ${a.tahminiTeslim.slice(0, 10)}`, X(sol), Y(30.8), X(Math.max(20, solDar)));
  }
  x.globalAlpha = 1;
  ayrac(37);

  // ---- Müşteri ----
  let y = 39;
  const bolumEtiket = (metin: string) => {
    x.font = `700 ${X(2.5)}px system-ui, sans-serif`;
    x.globalAlpha = 0.6;
    try { (x as unknown as { letterSpacing: string }).letterSpacing = `${X(0.6)}px`; } catch { /* yoksay */ }
    x.fillText(metin.toUpperCase(), X(sol), Y(y), X(icerisLen(icerik, 14)));
    try { (x as unknown as { letterSpacing: string }).letterSpacing = "0px"; } catch { /* yoksay */ }
    x.globalAlpha = 1;
    y += 3.4;
  };

  bolumEtiket(a.etiketler.musteri || "MÜŞTERİ");
  x.font = `700 ${X(4.8)}px ${serif}`;
  x.fillText(a.adSoyad.toUpperCase().slice(0, 26) || "—", X(sol), Y(y), X(icerisLen(icerik, 14)));
  y += 5.8;
  if (a.telefon) {
    x.font = `700 ${X(4)}px ${mono}`;
    x.fillText(a.telefon.toUpperCase().slice(0, 22), X(sol), Y(y), X(icerisLen(icerik, 14)));
    y += 5;
  }
  y += 0.6;
  ayrac(y);
  y += 2;

  // ---- Cihaz ----
  bolumEtiket(a.etiketler.cihaz || "CİHAZ");
  x.font = `700 ${X(4.2)}px ${serif}`;
  const cihazMetin = [a.cihaz, a.renk && goster("renk") ? `· ${a.renk}` : ""].filter(Boolean).join(" ").trim();
  x.fillText((cihazMetin || "—").toUpperCase().slice(0, 30), X(sol), Y(y), X(icerisLen(icerik, 14)));
  y += 5.2;
  if (a.seriNo && goster("seriNo")) {
    x.font = `600 ${X(3.4)}px ${mono}`;
    x.globalAlpha = 0.9;
    x.fillText(`${a.etiketler.imei} ${a.seriNo.toUpperCase().slice(0, 26)}`, X(sol), Y(y), X(icerisLen(icerik, 14)));
    x.globalAlpha = 1;
    y += 4.4;
  }
  y += 0.6;
  ayrac(y);
  y += 2;

  // ---- Arıza (çok satır, en fazla 3) ----
  if (a.ariza && goster("ariza")) {
    bolumEtiket(a.etiketler.ariza || "ARIZA");
    x.font = `500 ${X(3.1)}px system-ui, sans-serif`;
    const satirlar = sarSatirlari(x, a.ariza, X(icerisLen(icerik, 14))).slice(0, 3);
    for (const s of satirlar) {
      x.fillText(s, X(sol), Y(y), X(icerisLen(icerik, 14)));
      y += 4;
    }
    y += 0.6;
    ayrac(y);
    y += 2;
  }

  // ---- Yapılacak işlem (en fazla 2) ----
  if (a.islem && goster("islem")) {
    bolumEtiket(a.etiketler.islem || "YAPILACAK İŞLEM");
    x.font = `500 ${X(3.1)}px system-ui, sans-serif`;
    const satirlar = sarSatirlari(x, a.islem, X(icerisLen(icerik, 14))).slice(0, 2);
    for (const s of satirlar) {
      x.fillText(s, X(sol), Y(y), X(icerisLen(icerik, 14)));
      y += 4;
    }
    y += 0.6;
    ayrac(y);
    y += 2;
  }

  // ---- Aksesuar ----
  if (a.aksesuar && goster("aksesuar")) {
    bolumEtiket(a.etiketler.aksesuar || "AKSESUAR");
    x.font = `500 ${X(3)}px system-ui, sans-serif`;
    const satir = sarSatirlari(x, a.aksesuar, X(icerisLen(icerik, 14)))[0] ?? "";
    x.fillText(satir, X(sol), Y(y), X(icerisLen(icerik, 14)));
    y += 4.2;
    ayrac(y);
    y += 2;
  }

  // ---- Ücret ----
  if (a.ucretSatiri && goster("ucret")) {
    x.font = `700 ${X(3.8)}px ${mono}`;
    x.fillText(a.ucretSatiri.slice(0, 40), X(sol), Y(y), X(icerisLen(icerik, 14)));
    y += 5;
  }

  // ---- Garanti ----
  if (a.garanti && goster("garanti")) {
    x.font = `600 ${X(2.9)}px system-ui, sans-serif`;
    x.globalAlpha = 0.85;
    x.fillText(a.garanti.slice(0, 40), X(sol), Y(y), X(icerisLen(icerik, 14)));
    x.globalAlpha = 1;
    y += 4;
  }

  // ---- Durum bandı (en alta sabit, ters renk) ----
  if (a.durum) {
    const bY = TS_ETIKET_YUKSEK_MM - 3.5 - 8;
    const bH = 8;
    x.fillStyle = "#fff";
    x.fillRect(X(sol), Y(bY), X(icerisLen(icerik, 0)), Y(bH));
    x.fillStyle = "#000";
    x.font = `800 ${X(4)}px system-ui, sans-serif`;
    x.textAlign = "center";
    x.fillText(a.durum.toUpperCase().slice(0, 30), X(TS_ETIKET_GENIS_MM / 2), Y(bY + 2), X(icerisLen(icerik, 4)));
    x.textAlign = "left";
    x.fillStyle = "#fff";
  }

  return c;
}

/** Güvenli genişlik: her zaman pozitif kalır. */
function icerisLen(toplam: number, ayir: number): number {
  return Math.max(4, toplam - ayir);
}

/** Siyah-beyaz canvas'tan D520 TSPL baskı baytı üretir. */
export function tsplKur(bw: HTMLCanvasElement, kopya = 1, yogunlukSeviye = 2, boslukMm = ETIKET_BOSLUK_MM, genisMm = ETIKET_GENIS_MM, yuksekMm = ETIKET_YUKSEK_MM): Uint8Array {
  const W = bw.width;
  const H = bw.height;
  const ctx = bw.getContext("2d");
  const px = ctx ? ctx.getImageData(0, 0, W, H).data : new Uint8ClampedArray(0);
  const bpr = Math.ceil(W / 8);
  const bmp = new Uint8Array(bpr * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (px[(y * W + x) * 4] < 128) bmp[y * bpr + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  const enc = new TextEncoder();
  const yogunluklar = [3, 8, 12, 15];
  const yogunluk = yogunluklar[Math.max(0, Math.min(3, yogunlukSeviye - 1))];
  const baslik = enc.encode(
    `SIZE ${genisMm} mm, ${yuksekMm} mm\r\n` +
      `GAP ${boslukMm.toFixed(2)} mm, 0 mm\r\n` +
      `SPEED ${ETIKET_HIZ}\r\n` +
      `DENSITY ${yogunluk}\r\n` +
      `DIRECTION 1,0\r\n` +
      `REFERENCE 0,0\r\n` +
      `SET TEAR ON\r\n` +
      `CLS\r\n` +
      `BITMAP 0,0,${bpr},${H},0,`,
  );
  const son = enc.encode(`\r\nPRINT ${kopya},1\r\n`);
  const out = new Uint8Array(baslik.length + bmp.length + son.length);
  out.set(baslik, 0);
  out.set(bmp, baslik.length);
  out.set(son, baslik.length + bmp.length);
  return out;
}
