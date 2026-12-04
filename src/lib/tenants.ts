import "server-only";
import { unstable_cache } from "next/cache";
import { isDemo } from "./demo";
import { getSpreadsheetTitle } from "./sheets";

export type Family = { name: string; sheetId: string };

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
 */
function families(): Map<string, string> {
  const raw = process.env.FAMILIES ?? (isDemo() ? "jingle bells=demo-family" : "");
  const map = new Map<string, string>();
  for (const entry of raw.split(/[;\n]/)) {
    const eq = entry.indexOf("=");
    if (eq === -1) continue;
    const passphrase = normalisePassphrase(entry.slice(0, eq));
    const sheetId = extractSheetId(entry.slice(eq + 1));
    if (passphrase && sheetId) map.set(passphrase, sheetId);
  }
  return map;
}

/** Every family's spreadsheet id, once each. */
export function allSheetIds(): string[] {
  return [...new Set(families().values())];
}

/** The family's display name is the spreadsheet's own title. */
const familyName = (sheetId: string) =>
  unstable_cache(
    async () => (await getSpreadsheetTitle(sheetId)) || "Our family",
    ["family-name", sheetId],
    { revalidate: 3600 },
  )();

export async function findFamilyByPassphrase(passphrase: string): Promise<Family | null> {
  const sheetId = families().get(normalisePassphrase(passphrase));
  return sheetId ? { sheetId, name: await familyName(sheetId) } : null;
}

export async function findFamilyBySheetId(sheetId: string): Promise<Family | null> {
  const known = [...families().values()].includes(sheetId);
  return known ? { sheetId, name: await familyName(sheetId) } : null;
}
