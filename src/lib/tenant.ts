import { fileDb, type TenantDb } from "./data-tenant";

export type Business = {
  id: string;
  owner_id: string;
  name: string;
  locale: string;
  currency: string;
  plan: "free" | "pro";
  status: string;
  trial_ends_at: string;
  lemon_customer_id: string | null;
  lemon_subscription_id: string | null;
};

export type AuthContext =
  | { mode: "local" }
  | { mode: "saas"; user: { id: string; email: string } | null; business: Business | null; canUse: boolean; trialLeft: number };

export function saasConfigured(): boolean {
  return false;
}

/** Supabase yok — her zaman dosya tabanlı lokal mod. */
export async function getAuthContext(): Promise<AuthContext> {
  return { mode: "local" };
}

/** Dosya modunda tek varsayılan işletme (billing route'ları için). */
const LOCAL_BUSINESS: Business = {
  id: "local",
  owner_id: "local",
  name: "My Tailor Shop",
  locale: "tr",
  currency: "USD",
  plan: "free",
  status: "active",
  trial_ends_at: "",
  lemon_customer_id: null,
  lemon_subscription_id: null,
};

/** API route helper: dosya DB'sini ve tek işletmeyi verir, her zaman erişime izin ver. */
export async function resolveDb(): Promise<{ db: TenantDb; business: Business | null; gate?: Response }> {
  return { db: await fileDb(), business: LOCAL_BUSINESS };
}
