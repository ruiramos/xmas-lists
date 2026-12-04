/**
 * Fills in missing images (and prices) for presents that have a link, by reading the
 * product page's metadata: schema.org Product data, Open Graph tags, etc.
 *
 *   pnpm sheets:enrich             fill empty image/price cells in every family sheet
 *   pnpm sheets:enrich --dry-run   show what would change, write nothing
 *   pnpm sheets:enrich --force     also overwrite images/prices that are already filled in
 *   pnpm sheets:enrich --generate  also draw a cartoon (fal.ai) for presents still without a picture
 *                                  (with --dry-run it still asks the LLM, to show what it would draw)
 *   pnpm sheets:enrich --redraw    like --generate, but also redraw every picture it drew before
 *
 * Only touches the image and price columns. Some shops block automated requests; those
 * are reported and skipped, so paste the image URL by hand for them (or use --generate).
 *
 * Generated pictures live in Vercel Blob under gifts/generated/, which is how they're told
 * apart from real ones: a real product image found later replaces them, and they're redrawn
 * when the present's title changes. Before drawing, a small LLM reads the (Portuguese) title and
 * notes and describes the object in English; if there's nothing to draw (a donation, money...)
 * it writes "-" in the image cell. Put "-" there yourself to keep the plain 🎁.
 */
import { columnLetter, familySheetIds, sheetsClient } from "./google.mts";
import { describe, generatedPathname, illustrate, imagePrompt, isGeneratedImage, removeGenerated } from "./illustrate.mts";

const DRY_RUN = process.argv.includes("--dry-run");
const FORCE = process.argv.includes("--force");
const REDRAW = process.argv.includes("--redraw");
const GENERATE = REDRAW || process.argv.includes("--generate");
const ITEMS_TAB = "Items";
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

type Found = { image?: string; price?: string };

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

async function scrape(url: string): Promise<Found | { error: string }> {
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

// ---------- Sheet handling ----------

/** fal errors keep the useful part (e.g. "Exhausted balance") in the response body. */
function falError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  const body = (err as { body?: { detail?: unknown } })?.body;
  const detail = body?.detail;
  if (!detail) return message;
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  return `${message}: ${text.slice(0, 200)}`;
}

const OPT_OUT = /^(-|none|no)$/i;

async function enrichSheet(api: ReturnType<typeof sheetsClient>["api"], spreadsheetId: string) {
  const meta = await api.spreadsheets.get({ spreadsheetId, fields: "properties.title" });
  console.log(`\n📄 ${meta.data.properties?.title}`);

  const res = await api.spreadsheets.values.get({ spreadsheetId, range: `'${ITEMS_TAB}'` });
  const [header = [], ...rows] = (res.data.values as string[][] | undefined) ?? [];
  const cols = header.map((h) => String(h).trim().toLowerCase());
  const idx = (...names: string[]) => names.map((n) => cols.indexOf(n)).find((i) => i !== -1) ?? -1;
  const idCol = idx("id");
  const linkCol = idx("link", "url");
  const imageCol = idx("image", "image_url");
  const priceCol = idx("price");
  const titleCol = idx("title");
  const notesCol = idx("notes");
  if (imageCol === -1) console.log("  (no image column, only prices will be filled)");

  const items = rows.map((row, i) => ({
    rowNumber: i + 2,
    id: idCol === -1 ? "" : (row[idCol] ?? "").trim(),
    title: (row[titleCol] ?? "").trim(),
    notes: notesCol === -1 ? "" : (row[notesCol] ?? "").trim(),
    link: linkCol === -1 ? "" : (row[linkCol] ?? "").trim(),
    image: imageCol === -1 ? "" : (row[imageCol] ?? "").trim(),
    price: priceCol === -1 ? "" : (row[priceCol] ?? "").trim(),
  }));

  const updates: { range: string; values: string[][] }[] = [];
  const setImage = (item: (typeof items)[number], value: string) => {
    updates.push({ range: `'${ITEMS_TAB}'!${columnLetter(imageCol)}${item.rowNumber}`, values: [[value]] });
    item.image = value;
  };
  // Generated pictures that got replaced; deleted from Blob once the sheet is written.
  const replaced: string[] = [];

  // 1. Real product images and prices from the shop pages. A generated picture counts as empty.
  const toScrape = items
    .filter((it) => /^https?:\/\//i.test(it.link))
    .filter((it) => {
      const needsImage = imageCol !== -1 && !OPT_OUT.test(it.image) && (FORCE || !it.image || isGeneratedImage(it.image));
      const needsPrice = priceCol !== -1 && (FORCE || !it.price);
      return needsImage || needsPrice;
    });

  // A few at a time, to be polite to the shops.
  for (let i = 0; i < toScrape.length; i += 3) {
    await Promise.all(
      toScrape.slice(i, i + 3).map(async (item) => {
        const label = (item.title || item.link).slice(0, 50);
        const found = await scrape(item.link);
        if ("error" in found) return console.log(`  ✘ ${label}: ${found.error}`);

        const changes: string[] = [];
        if (
          imageCol !== -1 &&
          found.image &&
          !OPT_OUT.test(item.image) &&
          (FORCE || !item.image || isGeneratedImage(item.image))
        ) {
          if (isGeneratedImage(item.image)) replaced.push(item.image);
          setImage(item, found.image);
          changes.push("image");
        }
        if (priceCol !== -1 && found.price && (FORCE || !item.price)) {
          updates.push({ range: `'${ITEMS_TAB}'!${columnLetter(priceCol)}${item.rowNumber}`, values: [[found.price]] });
          changes.push(`price ${found.price}`);
        }
        console.log(changes.length ? `  ✓ ${label}: ${changes.join(", ")}` : `  – ${label}: nothing found on the page`);
      }),
    );
  }

  // 2. Cartoons for whatever still has no picture, or whose title changed since it was drawn.
  if (GENERATE && imageCol !== -1) {
    const toDraw = items.filter((it) => {
      if (!it.title || OPT_OUT.test(it.image)) return false;
      if (!it.image) return true;
      return isGeneratedImage(it.image) && (REDRAW || !it.image.includes(generatedPathname(it.id, it.title)));
    });
    const noId = toDraw.filter((it) => !it.id);
    if (noId.length) {
      console.log(`  ⚠ ${noId.length} present(s) have no id yet; open the site once so it assigns them, then re-run`);
    }

    const ready = toDraw.filter((it) => it.id);
    for (let i = 0; i < ready.length; i += 3) {
      await Promise.all(
        ready.slice(i, i + 3).map(async (item) => {
          const label = item.title.slice(0, 50);
          try {
            const subject = await describe(item.title, item.notes);
            if (!subject) {
              if (isGeneratedImage(item.image)) replaced.push(item.image);
              setImage(item, "-");
              return console.log(`  🎁 ${label}: nothing to draw, keeping the gift box`);
            }
            if (DRY_RUN) return console.log(`  🎨 ${label}: would draw ${subject}`);
            const url = await illustrate(item.id, item.title, imagePrompt(subject));
            if (isGeneratedImage(item.image)) replaced.push(item.image);
            setImage(item, url);
            console.log(`  🎨 ${label}: drew ${subject}`);
          } catch (err) {
            console.log(`  ✘ ${label}: couldn't draw it (${falError(err)})`);
          }
        }),
      );
    }
  }

  if (updates.length === 0) return console.log("  nothing to do ✨");
  if (DRY_RUN) return console.log(`  (dry run: ${updates.length} cell(s) not written)`);
  await api.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: "RAW", data: updates },
  });
  console.log(`  wrote ${updates.length} cell(s)`);
  await removeGenerated(replaced);
}

async function main() {
  const { api } = sheetsClient();
  const ids = familySheetIds();
  if (ids.length === 0) {
    console.error("FAMILIES is empty, nothing to enrich");
    process.exit(1);
  }
  for (const id of ids) await enrichSheet(api, id);
  console.log("\n🎄 Done! The site picks up changes within ~30 seconds.");
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
