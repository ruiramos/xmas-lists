/**
 * Prepares Google Sheets for the app.
 *
 *   pnpm sheets:init <spreadsheet-id-or-url> [--sample]

 * Adds the Kids / Items / Claims tabs (and some example rows with --sample).
 *
 * Reads GOOGLE_SERVICE_ACCOUNT_KEY from .env.local. Existing tabs are left untouched.
 */
import { extractSheetId, sheetsClient } from "./google.mts";
import { HEADERS, TABS } from "../src/lib/schema.ts";

const [target, ...flags] = process.argv.slice(2);
if (!target) {
  console.error("Usage: pnpm sheets:init <spreadsheet-id-or-url> [--sample]");
  process.exit(1);
}
const spreadsheetId = extractSheetId(target);
const { api, serviceAccountEmail } = sheetsClient();

const sample: Record<string, string[][]> = {
  [TABS.kids]: [
    ["maria", "Maria", "🦄", "7", "I have been VERY good this year (mostly)"],
    ["tomas", "Tomás", "🦖", "4", "Dinosaurs please. Big ones."],
  ],
  [TABS.items]: [
    ["", "maria", "Unicorn art kit", "https://example.com/unicorn-kit", "£20", "", "The one with glitter pens", "⭐⭐⭐"],
    ["", "maria", "Roller skates (size 13)", "", "£35", "", "Pink or purple", "2"],
    ["", "maria", "A book about space", "", "£10", "", "", "1"],
    ["", "tomas", "Giant T-Rex that roars", "https://example.com/trex", "£25", "", "", "3"],
    ["", "tomas", "Dinosaur pyjamas (age 4-5)", "", "£12", "", "Glow in the dark ones!", ""],
  ],
};

async function main() {
  let meta;
  try {
    meta = await api.spreadsheets.get({ spreadsheetId });
  } catch (err) {
    console.error(
      `\nCouldn't open the spreadsheet. Share it with ${serviceAccountEmail} as an Editor and try again.\n`,
    );
    throw err;
  }
  console.log(`📄 ${meta.data.properties?.title}`);
  const existing = new Set(meta.data.sheets?.map((s) => s.properties?.title));

  const wanted: Record<string, readonly string[]> = HEADERS;

  for (const [tab, headers] of Object.entries(wanted)) {
    if (existing.has(tab)) {
      const first = await api.spreadsheets.values.get({ spreadsheetId, range: `'${tab}'!1:1` });
      if (first.data.values?.[0]?.some((v) => String(v).trim())) {
        console.log(`  ✓ "${tab}" already exists, leaving it alone`);
      } else {
        await api.spreadsheets.values.update({
          spreadsheetId,
          range: `'${tab}'!A1`,
          valueInputOption: "RAW",
          requestBody: { values: [headers as string[]] },
        });
        console.log(`  + "${tab}" was empty, added headers`);
      }
      continue;
    }
    const added = await api.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{ addSheet: { properties: { title: tab, gridProperties: { frozenRowCount: 1 } } } }],
      },
    });
    const sheetId = added.data.replies?.[0]?.addSheet?.properties?.sheetId;
    const rows = [headers as string[], ...(flags.includes("--sample") ? (sample[tab] ?? []) : [])];
    await api.spreadsheets.values.update({
      spreadsheetId,
      range: `'${tab}'!A1`,
      valueInputOption: "RAW",
      requestBody: { values: rows },
    });
    await api.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            repeatCell: {
              range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
              cell: {
                userEnteredFormat: {
                  textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
                  backgroundColor: { red: 0.78, green: 0.06, blue: 0.18 },
                },
              },
              fields: "userEnteredFormat(textFormat,backgroundColor)",
            },
          },
        ],
      },
    });
    console.log(`  + created "${tab}"`);
  }

  // Drop the default empty "Sheet1" if it's still lying around and untouched.
  const sheet1 = meta.data.sheets?.find((s) => s.properties?.title === "Sheet1");
  if (sheet1 && (meta.data.sheets?.length ?? 0) === 1) {
    const vals = await api.spreadsheets.values.get({ spreadsheetId, range: "'Sheet1'" });
    if (!vals.data.values?.length) {
      await api.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: [{ deleteSheet: { sheetId: sheet1.properties?.sheetId } }] },
      });
      console.log('  - removed empty "Sheet1"');
    }
  }
  console.log("🎄 Done!");
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
