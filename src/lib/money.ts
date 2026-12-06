// Client-safe money helpers (data.ts is server-only).

/**
 * Prices reach us already formatted by data.ts: bare numbers become pt-PT euros ("20 €",
 * "12,50 €", "1234 €"). Returns cents, or null for anything else ("£15", "20-30", "").
 */
export function euroCents(price: string): number | null {
  const compact = price.replace(/\s/g, ""); // includes the (narrow) no-break spaces Intl uses
  const m = /^€?(\d+)(?:[,.](\d{1,2}))?€?$/.exec(compact);
  if (!m || !compact.includes("€")) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
}

export const formatEuros = (cents: number) =>
  new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
