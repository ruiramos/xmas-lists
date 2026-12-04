/** Shared Google Sheets client and FAMILIES parsing for the CLI scripts (reads .env.local). */
import { sheets as sheetsApi } from "@googleapis/sheets";
import { JWT } from "google-auth-library";

export function sheetsClient() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.trim();
  if (!raw) {
    console.error("GOOGLE_SERVICE_ACCOUNT_KEY is not set (put it in .env.local)");
    process.exit(1);
  }
  const credentials = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
  const auth = new JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return { api: sheetsApi({ version: "v4", auth }), serviceAccountEmail: credentials.client_email as string };
}

export function extractSheetId(value: string) {
  return value.match(/\/d\/([a-zA-Z0-9-_]+)/)?.[1] ?? value.trim();
}

/** Spreadsheet ids from FAMILIES="pass=<id or url>; other=<id or url>". */
export function familySheetIds(): string[] {
  const ids = (process.env.FAMILIES ?? "")
    .split(/[;\n]/)
    .filter((e) => e.includes("="))
    .map((e) => extractSheetId(e.slice(e.indexOf("=") + 1)))
    .filter(Boolean);
  return [...new Set(ids)];
}

export function columnLetter(col: number) {
  let s = "";
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  }
  return s;
}
