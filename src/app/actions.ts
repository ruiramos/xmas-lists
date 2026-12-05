"use server";

import { randomUUID } from "node:crypto";
import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { appendClaim, familyTag, loadFamilyFresh } from "@/lib/data";
import { endSession, requireFamily, startSession } from "@/lib/session";
import { findFamilyByPassphrase } from "@/lib/tenants";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

export async function login(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const passphrase = String(formData.get("passphrase") ?? "");
  const family = await findFamilyByPassphrase(passphrase);
  if (!family) {
    // A tiny pause makes guessing passphrases slightly less fun.
    await new Promise((r) => setTimeout(r, 600));
    return { ok: false, error: "Hmm, os duendes não conhecem essa. Tenta outra vez?" };
  }
  await startSession(family);
  redirect("/");
}

export async function logout() {
  await endSession();
  redirect("/");
}

// Kid view is look-but-don't-touch: reserving would also reveal what's already reserved.
const KID_VIEW_ERROR = "Psst! Isto é trabalho para os duendes crescidos 🤫";

const claimSchema = z.object({
  itemId: z.string().min(1).max(64),
  name: z.string().trim().min(1, "Diz-nos quem és!").max(40, "Esse nome é um bocadinho comprido"),
});

export async function claimItem(input: { itemId: string; name: string }): Promise<ActionResult> {
  const family = await requireFamily();
  if (family.kidView) return { ok: false, error: KID_VIEW_ERROR };
  const parsed = claimSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { itemId, name } = parsed.data;

  const before = await loadFamilyFresh(family.sheetId);
  const item = before.items.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: "Essa prenda desapareceu da lista 👻" };
  if (item.shared) return { ok: false, error: "Nesta todos podem contribuir, não é preciso reservar 💝" };
  if (item.claim) {
    revalidateTag(familyTag(family.sheetId), { expire: 0 });
    return { ok: false, error: `${item.claim.name} já vai oferecer esta!` };
  }

  const claimId = randomUUID();
  await appendClaim(family.sheetId, { claimId, itemId, name, action: "claim" });

  // Re-read to see whether someone else's claim landed in the log before ours.
  const after = await loadFamilyFresh(family.sheetId);
  revalidateTag(familyTag(family.sheetId), { expire: 0 });
  const winner = after.items.find((i) => i.id === itemId)?.claim;
  if (winner && winner.claimId !== claimId) {
    return { ok: false, error: `Quase! ${winner.name} chegou lá um instante antes de ti.` };
  }
  return { ok: true, message: `Ho ho ho! ${item.title} fica por tua conta, ${name} 🎁` };
}

const unclaimSchema = z.object({
  itemId: z.string().min(1).max(64),
  name: z.string().trim().max(40).optional(),
});

export async function unclaimItem(input: { itemId: string; name?: string }): Promise<ActionResult> {
  const family = await requireFamily();
  if (family.kidView) return { ok: false, error: KID_VIEW_ERROR };
  const parsed = unclaimSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Algo correu mal" };
  const { itemId, name } = parsed.data;

  const current = await loadFamilyFresh(family.sheetId);
  const item = current.items.find((i) => i.id === itemId);
  if (!item?.claim) {
    revalidateTag(familyTag(family.sheetId), { expire: 0 });
    return { ok: true };
  }
  await appendClaim(family.sheetId, {
    claimId: randomUUID(),
    itemId,
    name: name || "",
    action: "unclaim",
  });
  revalidateTag(familyTag(family.sheetId), { expire: 0 });
  return { ok: true, message: "De volta à lista ✨" };
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function contribute(input: { itemId: string; name: string }): Promise<ActionResult> {
  const family = await requireFamily();
  if (family.kidView) return { ok: false, error: KID_VIEW_ERROR };
  const parsed = claimSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { itemId, name } = parsed.data;

  const current = await loadFamilyFresh(family.sheetId);
  const item = current.items.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: "Essa prenda desapareceu da lista 👻" };
  if (!item.shared) return { ok: false, error: "Esta é para uma pessoa só oferecer, não dá para contribuir 🎅" };
  if (item.contributors.some((c) => sameName(c.name, name))) {
    revalidateTag(familyTag(family.sheetId), { expire: 0 });
    return { ok: true, message: `Já estavas na lista, ${name}! Os duendes não se esquecem 💝` };
  }

  await appendClaim(family.sheetId, { claimId: randomUUID(), itemId, name, action: "contribute" });
  revalidateTag(familyTag(family.sheetId), { expire: 0 });
  return { ok: true, message: `Boa, ${name}! Contamos contigo para ${item.title} 💝` };
}

export async function uncontribute(input: { itemId: string; name: string }): Promise<ActionResult> {
  const family = await requireFamily();
  if (family.kidView) return { ok: false, error: KID_VIEW_ERROR };
  const parsed = claimSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Algo correu mal" };
  const { itemId, name } = parsed.data;

  const current = await loadFamilyFresh(family.sheetId);
  const item = current.items.find((i) => i.id === itemId);
  if (!item?.shared || !item.contributors.some((c) => sameName(c.name, name))) {
    revalidateTag(familyTag(family.sheetId), { expire: 0 });
    return { ok: true };
  }
  await appendClaim(family.sheetId, { claimId: randomUUID(), itemId, name, action: "uncontribute" });
  revalidateTag(familyTag(family.sheetId), { expire: 0 });
  return { ok: true, message: "Sem stress, fica para a próxima ✨" };
}
