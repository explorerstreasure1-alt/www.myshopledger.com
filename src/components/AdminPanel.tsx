"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Search, Unlock, KeyRound, LogOut, RefreshCw, ShieldAlert, Copy, Check } from "lucide-react";

type AdminUser = {
  id: string;
  ad: string;
  soyad: string;
  telefon: string;
  email: string;
  emailVerified: boolean;
  role: string;
  plan: string;
  /** İşletme faaliyet alanı (null = henüz seçmedi). */
  sector: string | null;
  status: string;
  lockedUntil: Date | null;
  failedLoginAttempts: number;
  lastLoginAt: Date | null;
  createdAt: Date;
  hasRecoveryPin: boolean;
  activeSessions: number;
};

const SEKTOR_ETIKET: Record<string, string> = {
  terzi: "Terzi",
  kuru_temizleme: "Kuru temizleme",
  teknik_servis: "Teknik servis",
  ayakkabi: "Ayakkabı tamiri",
};

type SessionRow = {
  id: string;
  createdAt: string | Date;
  expiresAt: string | Date;
  userAgent: string;
  ipAddress: string;
};

type AuditRow = {
  id: string;
  action: string;
  details: string;
  ipAddress: string;
  createdAt: string | Date;
};

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function isLocked(u: AdminUser): boolean {
  return Boolean(u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now());
}

export default function AdminPanel({ users: initialUsers, currentUserId }: { users: AdminUser[]; currentUserId: string }) {
  const [users, setUsers] = useState<AdminUser[]>(initialUsers);
  const [arama, setArama] = useState("");
  const [filtre, setFiltre] = useState<"hepsi" | "aktif" | "kilitli" | "dogrulanmamis">("hepsi");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [recoveryPin, setRecoveryPin] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [kopyalandi, setKopyalandi] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);

  const user = users.find((u) => u.id === selectedUserId) ?? null;

  const yenile = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/users", { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.users) {
        setUsers(json.users.map((u: Record<string, unknown>) => ({
          ...u,
          lockedUntil: u.lockedUntil ? new Date(u.lockedUntil as string) : null,
          lastLoginAt: u.lastLoginAt ? new Date(u.lastLoginAt as string) : null,
          createdAt: new Date(u.createdAt as string),
        })));
      }
    } catch {
      /* sessizce geç */
    }
  }, []);

  // Seçili kullanıcının oturum + denetim kayıtlarını yükle
  // (selectedUserId ilk null değerinden asla null'a dönmediği için
  //  effect içinde senkron setState gerekmez — initial state zaten null)
  useEffect(() => {
    if (!selectedUserId) return;
    let iptal = false;
    (async () => {
      try {
        const [sRes, aRes] = await Promise.all([
          fetch(`/api/admin/sessions?userId=${selectedUserId}`, { cache: "no-store" }),
          fetch(`/api/admin/audit?userId=${selectedUserId}`, { cache: "no-store" }),
        ]);
        const sJson = await sRes.json();
        const aJson = await aRes.json();
        if (!iptal) {
          setSessions(sRes.ok && sJson.sessions ? sJson.sessions : []);
          setAuditLogs(aRes.ok && aJson.logs ? aJson.logs : []);
        }
      } catch {
        if (!iptal) { setSessions([]); setAuditLogs([]); }
      }
    })();
    return () => { iptal = true; };
  }, [selectedUserId]);

  function kopyala(metin: string, etiket: string) {
    navigator.clipboard.writeText(metin);
    setKopyalandi(etiket);
    setTimeout(() => setKopyalandi(null), 2000);
  }

  /** HESAP KİLİDİNİ AÇ — kilit açık olsa bile her zaman kullanılabilir (PIN kaybı vb. durumlar). */
  async function unlockAccount(userId: string) {
    setBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/admin/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setHata(json.error === "forbidden" ? "Bu işlem için yetkiniz yok." : "Kurtarma kodu oluşturulamadı.");
        return;
      }
      setRecoveryCode(json.recoveryCode ? { code: json.recoveryCode, expiresAt: json.expiresAt } : null);
      setBilgi("Hesap kilidi kaldırıldı, eski oturumlar sonlandırıldı. Tek kullanımlık kurtarma kodunu kopyalayıp kullanıcıya iletin.");
      await yenile();
    } catch {
      setHata("Sunucu hatası.");
    } finally {
      setBusy(false);
    }
  }

  async function createRecoveryPin(userId: string) {
    setBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/admin/recovery-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setHata(json.error === "forbidden" ? "Bu işlem için yetkiniz yok." : "PIN oluşturulamadı.");
        return;
      }
      setRecoveryPin(json.recoveryPin || null);
      setBilgi("Yeni kurtarma PIN'i oluşturuldu; eski PIN geçersiz kılındı. Yeni PIN yalnızca bu ekranda görünür — kullanıcıya güvenli iletin.");
      await yenile();
    } catch {
      setHata("Sunucu hatası.");
    } finally {
      setBusy(false);
    }
  }

  async function endSessions(userId: string) {
    setBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/admin/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setHata(json.error === "forbidden" ? "Bu işlem için yetkiniz yok." : "Oturumlar sonlandırılamadı.");
        return;
      }
      setBilgi("Kullanıcının tüm oturumları sonlandırıldı.");
      setSessions([]);
      await yenile();
    } catch {
      setHata("Sunucu hatası.");
    } finally {
      setBusy(false);
    }
  }

  const filtreli = users.filter((u) => {
    const q = arama.trim().toLowerCase();
    const eslesme = !q ||
      u.ad.toLowerCase().includes(q) ||
      u.soyad.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.telefon.toLowerCase().includes(q);
    const durum =
      filtre === "hepsi" ? true :
      filtre === "kilitli" ? isLocked(u) :
      filtre === "dogrulanmamis" ? !u.emailVerified :
      !isLocked(u) && u.emailVerified;
    return eslesme && durum;
  });

  return (
    <div className="min-h-dvh bg-gradient-to-b from-slate-50 to-slate-100 pb-16">
      <div className="max-w-6xl mx-auto p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-extrabold flex items-center gap-2">
              <ShieldAlert size={22} className="text-teal-700" /> Yönetici Paneli
            </h1>
            <p className="text-slate-600 text-sm">Kullanıcı yönetimi, oturum yönetimi, hesap kilidi açma ve kurtarma işlemleri.</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={async () => { await yenile(); setBilgi("Liste güncellendi."); }}
              className="min-h-10 inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw size={14} /> Yenile
            </button>
            <Link href="/app" className="min-h-10 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
              ← Uygulamaya dön
            </Link>
          </div>
        </div>

        {hata ? <div className="mb-4 p-3 rounded-xl bg-rose-50 text-rose-700 text-sm ring-1 ring-rose-200">{hata}</div> : null}
        {bilgi ? <div className="mb-4 p-3 rounded-xl bg-teal-50 text-teal-900 text-sm ring-1 ring-teal-200">{bilgi}</div> : null}

        {/* Arama + filtre (talimat §8.A) */}
        <div className="mb-4 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={arama}
              onChange={(e) => setArama(e.target.value)}
              placeholder="İsim, e-posta veya telefon ile ara…"
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </div>
          <div className="flex gap-1 rounded-xl bg-white p-1 ring-1 ring-slate-200">
            {([["hepsi", "Hepsi"], ["aktif", "Aktif"], ["kilitli", "Kilitli"], ["dogrulanmamis", "Doğrulanmamış"]] as const).map(([k, etiket]) => (
              <button
                key={k}
                onClick={() => setFiltre(k)}
                className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  filtre === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {etiket}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[900px]">
              <thead className="bg-slate-50">
                <tr className="text-left text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3">İsim</th>
                  <th className="px-4 py-3">Soyisim</th>
                  <th className="px-4 py-3">E-posta</th>
                  <th className="px-4 py-3">Telefon</th>
                  <th className="px-4 py-3">Sektör</th>
                  <th className="px-4 py-3">Kayıt</th>
                  <th className="px-4 py-3">Doğrulandı</th>
                  <th className="px-4 py-3">Durum</th>
                  <th className="px-4 py-3">Deneme</th>
                  <th className="px-4 py-3">Son Giriş</th>
                  <th className="px-4 py-3">Oturum</th>
                  <th className="px-4 py-3">PIN</th>
                  <th className="px-4 py-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtreli.length === 0 ? (
                  <tr><td colSpan={13} className="px-4 py-8 text-center text-slate-400">Kullanıcı bulunamadı.</td></tr>
                ) : filtreli.map((u) => {
                  const kilitli = isLocked(u);
                  return (
                    <tr key={u.id} className={selectedUserId === u.id ? "bg-teal-50/50" : undefined}>
                      <td className="px-4 py-3 font-medium">{u.ad}{u.id === currentUserId ? <span className="ml-1 text-[10px] text-teal-700">(siz)</span> : null}</td>
                      <td className="px-4 py-3">{u.soyad}</td>
                      <td className="px-4 py-3 font-mono text-xs">{u.email}</td>
                      <td className="px-4 py-3 font-mono text-xs">{u.telefon || "—"}</td>
                      <td className="px-4 py-3">
                        {u.sector ? (
                          <span className="inline-flex rounded-full bg-teal-100 px-2 py-1 text-[11px] font-semibold text-teal-800">
                            {SEKTOR_ETIKET[u.sector] ?? u.sector}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">Seçilmedi</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">{fmtDate(u.createdAt)}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex px-2 py-1 rounded-full text-[11px] font-semibold ${u.emailVerified ? "bg-teal-100 text-teal-800" : "bg-amber-100 text-amber-800"}`}>
                          {u.emailVerified ? "Evet" : "Hayır"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex px-2 py-1 rounded-full text-[11px] font-semibold ${kilitli ? "bg-rose-100 text-rose-800" : u.status === "active" ? "bg-teal-100 text-teal-800" : "bg-slate-100 text-slate-700"}`}>
                          {kilitli ? "KİLİTLİ" : u.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs">{u.failedLoginAttempts > 0 ? <span className="text-rose-600 font-semibold">{u.failedLoginAttempts}</span> : "0"}</td>
                      <td className="px-4 py-3 text-xs">{fmtDate(u.lastLoginAt)}</td>
                      <td className="px-4 py-3 text-xs">{u.activeSessions}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex px-2 py-1 rounded-full text-[11px] font-semibold ${u.hasRecoveryPin ? "bg-teal-100 text-teal-800" : "bg-slate-100 text-slate-500"}`}>
                          {u.hasRecoveryPin ? "Var" : "Yok"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => {
                            setSelectedUserId(u.id);
                            setRecoveryCode(null);
                            setRecoveryPin(null);
                            setSessions(null);
                            setAuditLogs(null);
                          }}
                          className="min-h-9 rounded-xl border border-slate-300 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                        >
                          İşlemler
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {user && (
          <div className="mt-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
            <h2 className="text-lg font-bold mb-1">{user.ad} {user.soyad}</h2>
            <p className="text-sm text-slate-600 mb-4">
              {user.email} · {user.telefon || "telefon yok"} · Kayıt: {fmtDate(user.createdAt)}
              {isLocked(user) && user.lockedUntil ? <span className="ml-2 text-rose-600 font-semibold">Kilit bitiş: {fmtDate(user.lockedUntil)}</span> : null}
            </p>

            <div className="grid gap-2 sm:grid-cols-3">
              <button
                onClick={() => unlockAccount(user.id)}
                disabled={busy}
                className="min-h-12 rounded-xl bg-teal-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 flex items-center justify-center gap-2"
                title="Kilidi kaldırır, oturumları sonlandırır ve tek kullanımlık kurtarma kodu üretir"
              >
                <Unlock size={15} /> {busy ? "İşleniyor…" : "HESAP KİLİDİNİ AÇ"}
              </button>
              <button
                onClick={() => createRecoveryPin(user.id)}
                disabled={busy}
                className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <KeyRound size={15} /> {busy ? "İşleniyor…" : "Yeni Kurtarma PIN'i"}
              </button>
              <button
                onClick={() => endSessions(user.id)}
                disabled={busy}
                className="min-h-12 rounded-xl border border-rose-300 bg-white px-4 py-2.5 text-sm font-semibold text-rose-700 disabled:opacity-50 flex items-center justify-center gap-2 hover:bg-rose-50"
              >
                <LogOut size={15} /> Oturumları Sonlandır
              </button>
            </div>

            {recoveryCode && (
              <div className="mt-4 p-4 rounded-xl bg-amber-50 border border-amber-200">
                <p className="text-sm font-semibold text-amber-800 mb-2">Tek kullanımlık kurtarma kodu (süre: {fmtDate(recoveryCode.expiresAt)}):</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-amber-900 text-lg tracking-wider">{recoveryCode.code}</span>
                  <button
                    onClick={() => kopyala(recoveryCode.code, "kod")}
                    className="min-h-9 rounded-xl border border-amber-300 px-3 py-1.5 text-xs text-amber-700 hover:bg-amber-100 inline-flex items-center gap-1"
                  >
                    {kopyalandi === "kod" ? <><Check size={12} /> Kopyalandı</> : <><Copy size={12} /> Kopyala</>}
                  </button>
                </div>
                <p className="text-xs text-amber-700 mt-2 leading-relaxed">
                  Bu kod yalnızca şu an görünür. Kullanıcıya iletin: <b>/kurtarma</b> sayfasında e-posta + kod ile girip yeni şifresini belirleyebilir.
                  Yeni şifre kaydedildiğinde kod otomatik geçersiz olur.
                </p>
              </div>
            )}

            {recoveryPin && (
              <div className="mt-4 p-4 rounded-xl bg-teal-50 border border-teal-200">
                <p className="text-sm font-semibold text-teal-800 mb-2">Yeni kurtarma PIN&apos;i (eski PIN geçersiz kılındı):</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-teal-900 text-2xl tracking-widest">{recoveryPin}</span>
                  <button
                    onClick={() => kopyala(recoveryPin!, "pin")}
                    className="min-h-9 rounded-xl border border-teal-300 px-3 py-1.5 text-xs text-teal-700 hover:bg-teal-100 inline-flex items-center gap-1"
                  >
                    {kopyalandi === "pin" ? <><Check size={12} /> Kopyalandı</> : <><Copy size={12} /> Kopyala</>}
                  </button>
                </div>
                <p className="text-xs text-teal-700 mt-2">PIN yalnızca bu ekranda görünür; veritabanında yalnızca hash&apos;i saklanır. Kullanıcıya güvenli iletin.</p>
              </div>
            )}

            {/* Oturum yönetimi (talimat §8.B) */}
            <div className="mt-6">
              <h3 className="text-sm font-bold text-slate-700 mb-2">Aktif Oturumlar ({sessions?.length ?? "…"})</h3>
              {sessions === null ? (
                <p className="text-xs text-slate-400">Yükleniyor…</p>
              ) : sessions.length === 0 ? (
                <p className="text-xs text-slate-400">Aktif oturum yok.</p>
              ) : (
                <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
                  <table className="w-full text-xs min-w-[560px]">
                    <thead className="bg-slate-50 text-left text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Oluşturma</th>
                        <th className="px-3 py-2">Bitiş</th>
                        <th className="px-3 py-2">IP</th>
                        <th className="px-3 py-2">Cihaz</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sessions.map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2">{fmtDate(s.createdAt)}</td>
                          <td className="px-3 py-2">{fmtDate(s.expiresAt)}</td>
                          <td className="px-3 py-2 font-mono">{s.ipAddress || "—"}</td>
                          <td className="px-3 py-2 max-w-[220px] truncate" title={s.userAgent}>{s.userAgent || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Son güvenlik işlemleri (talimat §8.B) */}
            <div className="mt-6">
              <h3 className="text-sm font-bold text-slate-700 mb-2">Son Güvenlik İşlemleri</h3>
              {auditLogs === null ? (
                <p className="text-xs text-slate-400">Yükleniyor…</p>
              ) : auditLogs.length === 0 ? (
                <p className="text-xs text-slate-400">Kayıt yok.</p>
              ) : (
                <ul className="max-h-64 overflow-y-auto scroll-thin divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
                  {auditLogs.map((l) => (
                    <li key={l.id} className="px-3 py-2 text-xs flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-700">{l.action}</span>
                      <span className="text-slate-500">{l.details}</span>
                      <span className="ml-auto text-slate-400">{fmtDate(l.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <p className="mt-6 text-center text-[11px] text-slate-400">
          Yönetici işlemleri güvenlik günlüğüne kaydedilir. Şifre, PIN ve token&apos;lar hiçbir logda düz metin tutulmaz.
        </p>
      </div>
    </div>
  );
}