import { NextResponse, type NextRequest } from "next/server";
import { startSession } from "@/lib/session";
import { findFamilyByPassphrase } from "@/lib/tenants";

/** Shareable magic link: /join/<passphrase> signs you in and drops you on the lists. */
export async function GET(request: NextRequest, ctx: RouteContext<"/join/[passphrase]">) {
  const { passphrase } = await ctx.params;
  const raw = decodeURIComponent(passphrase);
  // Allow "jingle-bells" or "jingle+bells" in links for a passphrase of "jingle bells".
  const family =
    (await findFamilyByPassphrase(raw)) ??
    (await findFamilyByPassphrase(raw.replace(/[-+_]/g, " ")));
  if (!family) return NextResponse.redirect(new URL("/?bad=1", request.url));
  await startSession(family);
  return NextResponse.redirect(new URL("/", request.url));
}
