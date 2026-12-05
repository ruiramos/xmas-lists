import "server-only";
import { unstable_cache } from "next/cache";
import { isDemo } from "./demo";
import { getSpreadsheetTitle } from "./sheets";

/** kidView: signed in with a kid passphrase, so nothing may reveal who is giving what. */
export type Family = { name: string; sheetId: string; kidView: boolean };

type Entry = { sheetId: string; kidView: boolean };

const KIDS_PREFIX = "kids:";

export function normalisePassphrase(p: string) {
  return p.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Accepts a bare spreadsheet id or a full Google Sheets URL. */
function extractSheetId(value: string) {
  return value.match(/\/d\/([a-zA-Z0-9-_]+)/)?.[1] ?? value.trim();
}

/**
 * FAMILIES="jingle bells=<sheet id or url>; snowman=<sheet id or url>"
 * Entries are separated by ";" or newlines; the passphrase is everything before the first "=".
 * A passphrase starting with "kids:" (e.g. "kids:estrelinha=<id>") opens that spreadsheet in
 * kid view, with no sign of who is giving what. It's typed without the prefix ("estrelinha").
 */
function families(): Map<string, Entry> {
  const raw = process.env.FAMILIES ?? (isDemo() ? "jingle bells=demo-family; kids:rena=demo-family" : "");
  const map = new Map<string, Entry>();
  for (const entry of raw.split(/[;\n]/)) {
    const eq = entry.indexOf("=");
    if (eq === -1) continue;
    let passphrase = normalisePassphrase(entry.slice(0, eq));
    const kidView = passphrase.startsWith(KIDS_PREFIX);
    if (kidView) passphrase = normalisePassphrase(passphrase.slice(KIDS_PREFIX.length));
    const sheetId = extractSheetId(entry.slice(eq + 1));
    if (passphrase && sheetId) map.set(passphrase, { sheetId, kidView });
  }
  return map;
}

/** Every family's spreadsheet id, once each. */
export function allSheetIds(): string[] {
  return [...new Set([...families().values()].map((e) => e.sheetId))];
}

/** The family's display name is the spreadsheet's own title. */
const familyName = (sheetId: string) =>
  unstable_cache(
    async () => (await getSpreadsheetTitle(sheetId)) || "Our family",
    ["family-name", sheetId],
    { revalidate: 3600 },
  )();

export async function findFamilyByPassphrase(passphrase: string): Promise<Family | null> {
  const entry = families().get(normalisePassphrase(passphrase));
  return entry ? { ...entry, name: await familyName(entry.sheetId) } : null;
}

/** Only while the sheet is still listed with a passphrase of the same kind (grown-up or kid). */
export async function findFamilyBySheetId(sheetId: string, kidView: boolean): Promise<Family | null> {
  const known = [...families().values()].some((e) => e.sheetId === sheetId && e.kidView === kidView);
  return known ? { sheetId, kidView, name: await familyName(sheetId) } : null;
}
