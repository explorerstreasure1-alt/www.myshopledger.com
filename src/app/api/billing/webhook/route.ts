export const dynamic = "force-dynamic";

/**
 * Lemon Squeezy webhook: /api/billing/webhook
 * Supabase kaldırıldı — dosya modunda webhook plan güncellemesi atlanır.
 */

async function verifySignature(raw: string, sig: string | null): Promise<boolean> {
  const secret = (process.env.LEMONSQUEEZY_WEBHOOK_SECRET || "").trim();
  if (!secret) return false;
  if (!sig) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  let bytes: Uint8Array;
  try {
    const cift = sig.match(/.{2}/g);
    if (!cift) return false;
    bytes = Uint8Array.from(cift.map((b) => parseInt(b, 16)));
    if (bytes.some((n) => Number.isNaN(n))) return false;
  } catch {
    return false;
  }
  return crypto.subtle.verify("HMAC", key, bytes.buffer as ArrayBuffer, new TextEncoder().encode(raw));
}

type LemonEvent = {
  meta?: { event_name?: string; custom_data?: { user_id?: string } };
  data?: {
    id?: string;
    attributes?: { customer_id?: number | string; status?: string; user_email?: string; user_name?: string };
  };
};

export async function POST(req: Request) {
  const raw = await req.text().catch(() => "");
  const sig = req.headers.get("x-signature");
  if (!(await verifySignature(raw, sig))) {
    console.error("[billing webhook] bad signature or missing secret");
    return Response.json({ ok: false }, { status: 401 });
  }
  let ev: LemonEvent = {};
  try {
    ev = JSON.parse(raw || "{}") as LemonEvent;
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const name = ev?.meta?.event_name || "unknown";
  console.log("[billing webhook]", name);
  console.log("[billing webhook] Supabase kaldırıldı — plan güncelleme atlandı", { name });
  return Response.json({ ok: true, event: name });
}
