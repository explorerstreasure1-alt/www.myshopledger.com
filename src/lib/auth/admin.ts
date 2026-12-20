/**
 * Yönetici yetkisi: yalnızca ADMIN_EMAIL env değişkenine bakmak YETERLİ DEĞİLDİR.
 * Sunucu tarafında çift kontrol uygulanır:
 *   1) users.role === 'admin' (kayıt sırasında ADMIN_EMAIL ile eşleşen hesaba verilir)
 *   2) Oturumdaki e-posta ADMIN_EMAIL ile birebir eşleşiyor
 * Her iki koşul da sağlanmadıkça /admin ve /api/admin/* erişimi kapalıdır.
 */
export function isAdmin(email: string | undefined | null): boolean {
  if (!email || !process.env.ADMIN_EMAIL) return false;
  return email.toLowerCase().trim() === process.env.ADMIN_EMAIL.toLowerCase().trim();
}

export function hasAdminRole(role: string | undefined | null): boolean {
  return role === "admin";
}