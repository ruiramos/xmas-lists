import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "./env";
import { findFamilyBySheetId, type Family } from "./tenants";

const COOKIE = "xmas_session";
const MAX_AGE = 60 * 60 * 24 * 120; // ~4 months, comfortably past Christmas

/** Cookies from before kid view have no kidView; those are grown-ups. */
type Payload = { sheetId: string; kidView?: boolean };

function sign(data: string) {
  return createHmac("sha256", env.sessionSecret).update(data).digest("base64url");
}

function encode(payload: Payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${data}.${sign(data)}`;
}

function decode(value: string | undefined): Payload | null {
  if (!value) return null;
  const [data, sig] = value.split(".");
  if (!data || !sig) return null;
  const expected = Buffer.from(sign(data));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    return JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as Payload;
  } catch {
    return null;
  }
}

export async function startSession(family: Family) {
  (await cookies()).set(COOKIE, encode({ sheetId: family.sheetId, kidView: family.kidView }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

/** The signed-in family, or null. Also checks the family is still listed in FAMILIES. */
export async function getFamily(): Promise<Family | null> {
  const payload = decode((await cookies()).get(COOKIE)?.value);
  if (!payload) return null;
  return findFamilyBySheetId(payload.sheetId, payload.kidView === true);
}

export async function requireFamily(): Promise<Family> {
  const family = await getFamily();
  if (!family) redirect("/");
  return family;
}
