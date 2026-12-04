import "server-only";
import { sheets as sheetsApi, type sheets_v4 } from "@googleapis/sheets";
import { JWT } from "google-auth-library";
import { demoStore, demoTitles, isDemo } from "./demo";
import { env } from "./env";

let client: sheets_v4.Sheets | undefined;

/** Accepts the service account JSON either raw or base64-encoded. */
function parseServiceAccountKey(raw: string) {
  const trimmed = raw.trim();
  const json = trimmed.startsWith("{")
    ? trimmed
    : Buffer.from(trimmed, "base64").toString("utf8");
  return JSON.parse(json) as { client_email: string; private_key: string };
}

export function sheets(): sheets_v4.Sheets {
  if (!client) {
    const credentials = parseServiceAccountKey(env.serviceAccountKey);
    const auth = new JWT({
      email: credentials.client_email,
      key: credentials.private_key,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    client = sheetsApi({ version: "v4", auth });
  }
  return client;
}

export type Row = Record<string, string>;

/** First non-empty value among several possible column names (e.g. "kid" or "kid_slug"). */
export function col(row: Row, ...names: string[]): string {
  for (const n of names) if (row[n]) return row[n];
  return "";
}

/** Turns a 2D values array (first row = headers) into objects keyed by lowercased header. */
export function rowsToObjects(values: string[][] | null | undefined): Row[] {
  if (!values || values.length === 0) return [];
  const [header, ...rows] = values;
  const keys = header.map((h) => String(h ?? "").trim().toLowerCase());
  return rows
    .map((row) => {
      const obj: Row = {};
      keys.forEach((key, i) => {
        if (key) obj[key] = String(row[i] ?? "").trim();
      });
      return obj;
    })
    .filter((obj) => Object.values(obj).some((v) => v !== ""));
}

export async function getSpreadsheetTitle(spreadsheetId: string): Promise<string> {
  if (isDemo()) return demoTitles[spreadsheetId] ?? "";
  const res = await sheets().spreadsheets.get({ spreadsheetId, fields: "properties.title" });
  return res.data.properties?.title ?? "";
}

/** Reads several whole tabs in a single API call. Missing tabs yield []. */
export async function readTabs(
  spreadsheetId: string,
  tabs: string[],
): Promise<Record<string, string[][]>> {
  if (isDemo()) {
    const book = demoStore()[spreadsheetId] ?? {};
    return Object.fromEntries(tabs.map((t) => [t, structuredClone(book[t] ?? [])]));
  }
  const res = await sheets().spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: tabs.map((t) => `'${t}'`),
    valueRenderOption: "FORMATTED_VALUE",
  });
  const out: Record<string, string[][]> = {};
  tabs.forEach((tab, i) => {
    out[tab] = (res.data.valueRanges?.[i]?.values as string[][]) ?? [];
  });
  return out;
}

/** Appends a row, writing the header row first if the tab is completely empty. */
export async function appendRow(
  spreadsheetId: string,
  tab: string,
  row: (string | number)[],
  headers?: readonly string[],
) {
  if (headers && !isDemo()) {
    const first = await sheets().spreadsheets.values.get({ spreadsheetId, range: `'${tab}'!1:1` });
    if (!first.data.values?.[0]?.some((v) => String(v).trim())) {
      await sheets().spreadsheets.values.update({
        spreadsheetId,
        range: `'${tab}'!A1`,
        valueInputOption: "RAW",
        requestBody: { values: [[...headers]] },
      });
    }
  }
  if (isDemo()) {
    const book = (demoStore()[spreadsheetId] ??= {});
    (book[tab] ??= []).push(row.map(String));
    return;
  }
  await sheets().spreadsheets.values.append({
    spreadsheetId,
    range: `'${tab}'!A1`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [row] },
  });
}

/** Writes single cells, addressed as {tab, row (1-based), col (0-based)}. */
export async function updateCells(
  spreadsheetId: string,
  cells: { tab: string; row: number; col: number; value: string }[],
) {
  if (cells.length === 0) return;
  if (isDemo()) {
    const book = (demoStore()[spreadsheetId] ??= {});
    for (const c of cells) {
      const rows = (book[c.tab] ??= []);
      while (rows.length < c.row) rows.push([]);
      rows[c.row - 1][c.col] = c.value;
    }
    return;
  }
  await sheets().spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: "RAW",
      data: cells.map((c) => ({
        range: `'${c.tab}'!${columnLetter(c.col)}${c.row}`,
        values: [[c.value]],
      })),
    },
  });
}

function columnLetter(col: number) {
  let s = "";
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  }
  return s;
}
