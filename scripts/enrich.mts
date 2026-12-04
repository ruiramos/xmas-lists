/**
 * Fills in missing images (and prices) for presents, from their links and (optionally) by
 * drawing cartoons with fal.ai. The logic lives in src/lib/enrich/, shared with the cron route.
 *
 *   pnpm sheets:enrich             fill empty image/price cells in every family sheet
 *   pnpm sheets:enrich --dry-run   show what would change, write nothing
 *   pnpm sheets:enrich --force     also overwrite images/prices that are already filled in
 *   pnpm sheets:enrich --generate  also draw a cartoon for presents still without a picture
 *                                  (with --dry-run it still asks the LLM, to show what it would draw)
 *   pnpm sheets:enrich --redraw    like --generate, but also redraw every picture it drew before
 *
 * Some shops block automated requests; those are reported and skipped, so paste the image URL
 * by hand for them (or use --generate).
 */
import { enrichSheet } from "../src/lib/enrich/enrich.ts";
import { familySheetIds, sheetsClient } from "./google.mts";

const flag = (name: string) => process.argv.includes(name);

async function main() {
  const { api } = sheetsClient();
  const ids = familySheetIds();
  if (ids.length === 0) {
    console.error("FAMILIES is empty, nothing to enrich");
    process.exit(1);
  }
  for (const id of ids) {
    await enrichSheet(api, id, {
      dryRun: flag("--dry-run"),
      force: flag("--force"),
      generate: flag("--generate"),
      redraw: flag("--redraw"),
    });
  }
  console.log("\n🎄 Done! The site picks up changes within ~30 seconds.");
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
