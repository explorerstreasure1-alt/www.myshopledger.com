import nodemailer from "nodemailer";

let transporter: nodemailer.Transporter | null = null;

/** SMTP yapılandırılmış mı? (EMAIL_SERVER_HOST tanımlı ve boş değil) */
export function emailConfigured(): boolean {
  return Boolean(process.env.EMAIL_SERVER_HOST && process.env.EMAIL_SERVER_HOST.trim());
}

function getTransporter(): nodemailer.Transporter | null {
  if (!emailConfigured()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.EMAIL_SERVER_HOST,
      port: Number(process.env.EMAIL_SERVER_PORT) || 587,
      secure: process.env.EMAIL_SERVER_SECURE === "true",
      auth: {
        user: process.env.EMAIL_SERVER_USER,
        pass: process.env.EMAIL_SERVER_PASSWORD,
      },
    });
  }
  return transporter;
}

export type EmailResult =
  | { sent: true }
  | { sent: false; reason: "not_configured" | "send_failed" };

/**
 * E-posta gönderir.
 * - SMTP yapılandırılmamışsa gönderilmişi DÖNMEZ (sent:false, reason:not_configured).
 *   Geliştirici modda çağıran rota, bağlantıyı arayüzde "test amaçlı" olarak gösterebilir;
 *   production'da açıkça hata dönmelidir — sahte başarı YOK.
 */
export async function sendEmail(to: string, subject: string, html: string): Promise<EmailResult> {
  const tr = getTransporter();
  if (!tr) {
    console.log("[EMAIL] SMTP yapılandırılmamış (EMAIL_SERVER_HOST yok). E-posta GÖNDERİLMEDİ:", to, "|", subject);
    return { sent: false, reason: "not_configured" };
  }
  try {
    await tr.sendMail({
      from: process.env.EMAIL_FROM || "noreply@tailor-ledger.local",
      to,
      subject,
      html,
    });
    return { sent: true };
  } catch (err) {
    console.error("[EMAIL] Gönderim başarısız:", err);
    return { sent: false, reason: "send_failed" };
  }
}

/** E-posta HTML'ine gömülecek kullanıcı supplied metinleri için kaçış. */
export function escapeHtml(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function emailHtml(body: string): string {
  return `
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Shop Ledger</title>
  </head>
  <body style="font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; color: #1f2937; padding: 24px; background: #f3f4f6;">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e5e7eb;">
      <tr>
        <td align="center" style="padding: 32px 24px; background: #0f766e;">
          <h1 style="margin: 0; font-size: 20px; color: #ffffff; font-weight: 700; letter-spacing: 0.5px;">Shop Ledger</h1>
        </td>
      </tr>
      <tr>
        <td style="padding: 32px 24px;">
          ${body}
        </td>
      </tr>
      <tr>
        <td align="center" style="padding: 24px; color: #6b7280; font-size: 12px; border-top: 1px solid #e5e7eb;">
          Shop Ledger — Global Tailor Accounting SaaS
        </td>
      </tr>
    </table>
  </body>
</html>
`;
}