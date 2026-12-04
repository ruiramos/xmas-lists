import { revalidateTag } from "next/cache";
import { familyTag, loadFamilyFresh } from "@/lib/data";
import { isDemo } from "@/lib/demo";
import { enrichSheet } from "@/lib/enrich/enrich";
import { sheets } from "@/lib/sheets";
import { allSheetIds } from "@/lib/tenants";

/**
 * Called every 5 minutes by a Kubernetes CronJob (k8s/cron.yaml): gives new presents a picture,
 * from their link if possible, otherwise drawn by fal.ai. Only presents with an empty image
 * cell are looked at, so a run with nothing new just reads the sheets.
 */

// Drawing takes ~10-20s a picture, three at a time.
export const maxDuration = 300;

// At most this many pictures per run (about $0.04 each); the rest wait for the next run.
const MAX_DRAWINGS_PER_RUN = 10;

export async function GET(request: Request) {
  // The CronJob sends "Authorization: Bearer $CRON_SECRET".
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (isDemo()) return Response.json({ skipped: "demo mode" });

  const lines: string[] = [];
  const log = (line: string) => {
    lines.push(line);
    console.log(line);
  };
  const drawBudget = { remaining: MAX_DRAWINGS_PER_RUN };
  const results: Record<string, unknown> = {};

  for (const sheetId of allSheetIds()) {
    try {
      // Gives new rows their ids first; drawing needs them.
      await loadFamilyFresh(sheetId);
      const result = await enrichSheet(sheets(), sheetId, { generate: true, onlyNew: true, drawBudget, log });
      if (result.cellsWritten > 0) revalidateTag(familyTag(sheetId), { expire: 0 });
      results[sheetId] = result;
    } catch (err) {
      log(`✘ ${sheetId}: ${err instanceof Error ? err.message : String(err)}`);
      results[sheetId] = { error: true };
    }
  }

  return Response.json({ results, log: lines });
}
