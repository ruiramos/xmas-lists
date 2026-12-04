/**
 * Fills in a family sheet's missing images and prices: real product images from the presents'
 * links first, then (optionally) cartoons drawn by fal.ai for whatever still has no picture.
 *
 * Shared by `pnpm sheets:enrich` (scripts/enrich.mts) and the cron route (app/api/enrich),
 * so it only uses relative imports with explicit extensions and nothing Next-specific.
 *
 * Generated pictures live in Vercel Blob under gifts/generated/, which is how they're told
 * apart from real ones: a real product image found later replaces them, and they're redrawn
 * when the present's title changes. Before drawing, a small LLM reads the (Portuguese) title
 * and notes and describes the object in English; if there's nothing to draw (a donation,
 * money...) it writes "-" in the image cell. Put "-" there yourself to keep the plain 🎁.
 */
import type { sheets_v4 } from "@googleapis/sheets";
import { describe, generatedPathname, illustrate, imagePrompt, isGeneratedImage, removeGenerated } from "./illustrate.ts";
import { scrape } from "./scrape.ts";

const ITEMS_TAB = "Items";
const OPT_OUT = /^(-|none|no)$/i;

export type EnrichOptions = {
  /** Show what would change, write nothing. Still asks the LLM, but draws nothing. */
  dryRun?: boolean;
  /** Also overwrite images/prices that are already filled in. */
  force?: boolean;
  /** Draw cartoons for presents still without a picture. */
  generate?: boolean;
  /** Redraw every picture drawn before (implies generate). */
  redraw?: boolean;
  /**
   * Only look at presents whose image cell is empty: don't re-visit shop pages for presents
   * that already have a drawn picture or just lack a price. For the cron, which runs every
   * few minutes and shouldn't keep hitting the same shops.
   */
  onlyNew?: boolean;
  /** Most pictures to draw in this call. Shared across sheets, so it's decremented in place. */
  drawBudget?: { remaining: number };
  log?: (line: string) => void;
};

export type EnrichResult = { cellsWritten: number; drawn: number };

export function columnLetter(col: number) {
  let s = "";
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  }
  return s;
}

/** fal errors keep the useful part (e.g. "Exhausted balance") in the response body. */
function falError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  const detail = (err as { body?: { detail?: unknown } })?.body?.detail;
  if (!detail) return message;
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  return `${message}: ${text.slice(0, 200)}`;
}

export async function enrichSheet(
  api: sheets_v4.Sheets,
  spreadsheetId: string,
  opts: EnrichOptions = {},
): Promise<EnrichResult> {
  const { dryRun = false, force = false, redraw = false, onlyNew = false, log = console.log } = opts;
  const generate = redraw || !!opts.generate;
  const result: EnrichResult = { cellsWritten: 0, drawn: 0 };

  const meta = await api.spreadsheets.get({ spreadsheetId, fields: "properties.title" });
  log(`\n📄 ${meta.data.properties?.title}`);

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
  if (imageCol === -1) log("  (no image column, only prices will be filled)");

  const cell = (row: string[], col: number) => (col === -1 ? "" : (row[col] ?? "").trim());
  const items = rows.map((row, i) => ({
    rowNumber: i + 2,
    id: cell(row, idCol),
    title: cell(row, titleCol),
    notes: cell(row, notesCol),
    link: cell(row, linkCol),
    image: cell(row, imageCol),
    price: cell(row, priceCol),
  }));
  type Item = (typeof items)[number];

  const updates: { range: string; values: string[][] }[] = [];
  const setImage = (item: Item, value: string) => {
    updates.push({ range: `'${ITEMS_TAB}'!${columnLetter(imageCol)}${item.rowNumber}`, values: [[value]] });
    item.image = value;
  };
  // Generated pictures that got replaced; deleted from Blob once the sheet is written.
  const replaced: string[] = [];

  // A generated picture counts as empty, so a real product image replaces it.
  const wantsImage = (it: Item) =>
    imageCol !== -1 && !OPT_OUT.test(it.image) && (onlyNew ? !it.image : force || !it.image || isGeneratedImage(it.image));
  const wantsPrice = (it: Item) => priceCol !== -1 && (force || !it.price);

  // 1. Real product images and prices from the shop pages.
  const toScrape = items
    .filter((it) => /^https?:\/\//i.test(it.link))
    .filter((it) => (onlyNew ? !it.image : wantsImage(it) || wantsPrice(it)));

  // A few at a time, to be polite to the shops.
  for (let i = 0; i < toScrape.length; i += 3) {
    await Promise.all(
      toScrape.slice(i, i + 3).map(async (item) => {
        const label = (item.title || item.link).slice(0, 50);
        const found = await scrape(item.link);
        if ("error" in found) return log(`  ✘ ${label}: ${found.error}`);

        const changes: string[] = [];
        if (found.image && wantsImage(item)) {
          if (isGeneratedImage(item.image)) replaced.push(item.image);
          setImage(item, found.image);
          changes.push("image");
        }
        if (found.price && wantsPrice(item)) {
          updates.push({ range: `'${ITEMS_TAB}'!${columnLetter(priceCol)}${item.rowNumber}`, values: [[found.price]] });
          item.price = found.price;
          changes.push(`price ${found.price}`);
        }
        log(changes.length ? `  ✓ ${label}: ${changes.join(", ")}` : `  – ${label}: nothing found on the page`);
      }),
    );
  }

  // 2. Cartoons for whatever still has no picture, or whose title changed since it was drawn.
  if (generate && imageCol !== -1) {
    const toDraw = items.filter((it) => {
      if (!it.title || OPT_OUT.test(it.image)) return false;
      if (!it.image) return true;
      return isGeneratedImage(it.image) && (redraw || !it.image.includes(generatedPathname(it.id, it.title)));
    });
    const noId = toDraw.filter((it) => !it.id);
    if (noId.length) {
      log(`  ⚠ ${noId.length} present(s) have no id yet; open the site once so it assigns them, then re-run`);
    }

    let ready = toDraw.filter((it) => it.id);
    const budget = opts.drawBudget;
    if (budget && ready.length > budget.remaining) {
      log(`  ⏸ ${ready.length - budget.remaining} present(s) left for the next run (drawing limit reached)`);
      ready = ready.slice(0, Math.max(0, budget.remaining));
    }
    if (budget) budget.remaining -= ready.length;

    for (let i = 0; i < ready.length; i += 3) {
      await Promise.all(
        ready.slice(i, i + 3).map(async (item) => {
          const label = item.title.slice(0, 50);
          try {
            const subject = await describe(item.title, item.notes);
            if (!subject) {
              if (isGeneratedImage(item.image)) replaced.push(item.image);
              setImage(item, "-");
              return log(`  🎁 ${label}: nothing to draw, keeping the gift box`);
            }
            if (dryRun) return log(`  🎨 ${label}: would draw ${subject}`);
            const url = await illustrate(item.id, item.title, imagePrompt(subject));
            if (isGeneratedImage(item.image)) replaced.push(item.image);
            setImage(item, url);
            result.drawn++;
            log(`  🎨 ${label}: drew ${subject}`);
          } catch (err) {
            log(`  ✘ ${label}: couldn't draw it (${falError(err)})`);
          }
        }),
      );
    }
  }

  if (updates.length === 0) {
    log("  nothing to do ✨");
    return result;
  }
  if (dryRun) {
    log(`  (dry run: ${updates.length} cell(s) not written)`);
    return result;
  }
  await api.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: "RAW", data: updates },
  });
  result.cellsWritten = updates.length;
  log(`  wrote ${updates.length} cell(s)`);
  await removeGenerated(replaced);
  return result;
}
