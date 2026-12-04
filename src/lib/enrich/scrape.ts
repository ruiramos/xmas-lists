/**
 * Reads a product page's image and price from its metadata: schema.org Product data
 * (JSON-LD), Open Graph tags and friends. Shared by `pnpm sheets:enrich` and the cron route,
 * so no Next-only imports here.
 */

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export type Found = { image?: string; price?: string };

// ---------- HTML parsing ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#x27": "'", "#x2F": "/" };
const decode = (s: string) => s.replace(/&(#?\w+);/g, (m, e) => ENTITIES[e] ?? m);

/** All <meta> tags as { property|name|itemprop -> content }. First occurrence wins. */
function metaTags(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = new Map<string, string>();
    for (const [, k, , v1, v2] of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
      attrs.set(k.toLowerCase(), decode(v1 ?? v2 ?? ""));
    }
    const key = (attrs.get("property") ?? attrs.get("name") ?? attrs.get("itemprop"))?.toLowerCase();
    const content = attrs.get("content");
    if (key && content && !out.has(key)) out.set(key, content.trim());
  }
  return out;
}

/** Every schema.org Product found in JSON-LD blocks (including inside @graph and arrays). */
function jsonLdProducts(html: string): Record<string, unknown>[] {
  const products: Record<string, unknown>[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const obj = node as Record<string, unknown>;
    const type = obj["@type"];
    const types = Array.isArray(type) ? type : [type];
    if (types.some((t) => typeof t === "string" && /^(product|productgroup|book|individualproduct)$/i.test(t))) {
      products.push(obj);
    }
    // Products are often nested (in @graph, mainEntity, itemListElement...), so look everywhere.
    for (const value of Object.values(obj)) if (value && typeof value === "object") visit(value);
  };
  for (const [, body] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(body.trim()));
    } catch {
      // Malformed JSON-LD is common; ignore that block.
    }
  }
  return products;
}

function firstImage(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return firstImage(value[0]);
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    return firstImage(o.url ?? o.contentUrl);
  }
}

/** Case-insensitive property lookup, since real-world JSON-LD is sloppy (lowprice vs lowPrice). */
function prop(o: Record<string, unknown>, ...names: string[]): unknown {
  const wanted = names.map((n) => n.toLowerCase());
  for (const [k, v] of Object.entries(o)) if (wanted.includes(k.toLowerCase()) && v != null) return v;
}

/** Turns 12.5, "12.50", "12,50", or shop-specific objects like {sales:{value:12.5}} into a number. */
function toAmount(raw: unknown, depth = 0): { amount: number; currency?: string } | undefined {
  if (typeof raw === "number") return raw > 0 ? { amount: raw } : undefined;
  if (typeof raw === "string") {
    const n = Number.parseFloat(raw.replace(/[^\d.,]/g, "").replace(/,(\d{1,2})$/, ".$1").replace(/,/g, ""));
    return Number.isFinite(n) && n > 0 ? { amount: n } : undefined;
  }
  if (raw && typeof raw === "object" && depth < 3) {
    const o = raw as Record<string, unknown>;
    const inner = toAmount(prop(o, "value", "amount", "price", "sales", "decimalPrice"), depth + 1);
    if (inner) return { ...inner, currency: inner.currency ?? (prop(o, "currency", "priceCurrency") as string) };
  }
}

function offerPrice(offers: unknown): { amount: number; currency?: string } | undefined {
  const list = Array.isArray(offers) ? offers : offers ? [offers] : [];
  for (const o of list as Record<string, unknown>[]) {
    if (!o || typeof o !== "object") continue;
    const spec = prop(o, "priceSpecification") as Record<string, unknown> | undefined;
    const found =
      toAmount(prop(o, "price")) ?? toAmount(prop(o, "lowPrice")) ?? (spec ? toAmount(prop(spec, "price")) : undefined);
    if (found) {
      const currency = (prop(o, "priceCurrency") ?? (spec && prop(spec, "priceCurrency")) ?? found.currency) as
        | string
        | undefined;
      return { amount: found.amount, currency: currency || undefined };
    }
  }
}

function formatPrice(amount: number, currency?: string) {
  if (currency && /^[A-Z]{3}$/.test(currency)) {
    try {
      return new Intl.NumberFormat("pt-PT", { style: "currency", currency }).format(amount);
    } catch {}
  }
  return new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 2 }).format(amount);
}

function extract(html: string, pageUrl: string): Found {
  const meta = metaTags(html);
  const products = jsonLdProducts(html);
  // Prefer a product that actually has an image/offer; pages often include other product stubs.
  const product = products.find((p) => p.image && p.offers) ?? products.find((p) => p.image) ?? products[0];

  const imageCandidates = [
    firstImage(product?.image),
    meta.get("og:image:secure_url"),
    meta.get("og:image"),
    meta.get("twitter:image"),
    meta.get("twitter:image:src"),
    meta.get("image"),
    html.match(/<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)/i)?.[1],
  ];
  let image: string | undefined;
  for (const c of imageCandidates) {
    if (!c) continue;
    try {
      image = new URL(decode(c), pageUrl).toString();
      if (image.startsWith("http")) break;
    } catch {}
  }

  let price: string | undefined;
  const fromLd = products.map((p) => offerPrice(prop(p, "offers"))).find(Boolean);
  if (fromLd) {
    price = formatPrice(fromLd.amount, fromLd.currency);
  } else {
    const amount = Number.parseFloat(
      (meta.get("product:price:amount") ?? meta.get("og:price:amount") ?? meta.get("price") ?? "").replace(",", "."),
    );
    if (Number.isFinite(amount) && amount > 0) {
      price = formatPrice(amount, meta.get("product:price:currency") ?? meta.get("og:price:currency") ?? meta.get("pricecurrency"));
    }
  }
  return { image, price };
}

export async function scrape(url: string): Promise<Found | { error: string }> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return { error: `HTTP ${res.status}${res.status === 403 || res.status === 429 ? " (the shop blocks bots)" : ""}` };
    return extract(await res.text(), res.url || url);
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}
