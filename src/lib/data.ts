import "server-only";
import { unstable_cache } from "next/cache";
import { appendRow, col, readTabs, rowsToObjects, updateCells } from "./sheets";
import { HEADERS, TABS } from "./schema";

export type Kid = {
  slug: string;
  name: string;
  emoji: string;
  age: string;
  intro: string;
};

export type Claim = { claimId: string; name: string; at: string };

export type Contributor = { name: string; at: string };

export type Item = {
  id: string;
  kid: string; // kid slug
  title: string;
  link: string;
  price: string;
  image: string;
  notes: string;
  priority: number; // 0-3
  /** Anyone can chip in (e.g. a donation), so nobody claims it. */
  shared: boolean;
  claim: Claim | null;
  /** Who said they're chipping in on a shared present, in the order they joined. */
  contributors: Contributor[];
  /** When anyone last claimed, unclaimed or chipped in on it (ISO time), or "" if never. */
  changedAt: string;
};

export type FamilyData = { kids: Kid[]; items: Item[] };

export const familyTag = (sheetId: string) => `family:${sheetId}`;

export function slugify(s: string | undefined) {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function parsePriority(raw: string): number {
  if (!raw) return 0;
  const stars = [...raw].filter((c) => c === "⭐" || c === "*").length;
  const n = stars || Number.parseInt(raw, 10) || 0;
  return Math.max(0, Math.min(3, n));
}

// Prices typed as a bare number ("20", "12,5") are shown in this currency, formatted the
// way sheets:enrich writes them. Anything else ("£15", "~30€", "20-30") is shown as typed.
const DEFAULT_CURRENCY = "EUR";
const LOCALE = "pt-PT";

function formatPrice(raw: string): string {
  const value = raw.trim();
  if (!/^\d+([.,]\d{1,2})?$/.test(value)) return value;
  const amount = Number.parseFloat(value.replace(",", "."));
  return new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency: DEFAULT_CURRENCY,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}

const isTruthy = (v: string) => /^(true|yes|y|sim|s|1|x|✓|✔)$/i.test(v.trim());

function newId() {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Items need stable ids (people sort and move rows around in the sheet by hand),
 * so any row without one gets an id written back.
 */
async function backfillItemIds(sheetId: string, values: string[][]): Promise<string[][]> {
  if (values.length < 2) return values;
  const header = values[0].map((h) => String(h).trim().toLowerCase());
  const idCol = header.indexOf("id");
  const titleCol = header.indexOf("title");
  if (idCol === -1 || titleCol === -1) return values;

  const updates: Parameters<typeof updateCells>[1] = [];
  const patched = values.map((row, i) => {
    if (i === 0 || row[idCol] || !row[titleCol]) return row;
    const copy = [...row];
    while (copy.length <= idCol) copy.push("");
    copy[idCol] = newId();
    updates.push({ tab: TABS.items, row: i + 1, col: idCol, value: copy[idCol] });
    return copy;
  });

  await updateCells(sheetId, updates);
  return patched;
}

/**
 * The Claims tab is an append-only log. Replaying it in order gives the current
 * claim per item; a "claim" on an already-claimed item loses, which is how we
 * settle two people clicking at the same moment.
 */
function resolveClaims(rows: Record<string, string>[]) {
  const current = new Map<string, Claim | null>();
  for (const r of rows) {
    const itemId = r.item_id;
    if (!itemId) continue;
    const action = (r.action || "claim").toLowerCase();
    if (action === "claim") {
      if (!current.get(itemId)) {
        current.set(itemId, { claimId: r.claim_id, name: r.name || "Someone", at: r.at });
      }
    } else if (action === "unclaim") {
      current.set(itemId, null);
    }
  }
  return current;
}

/**
 * Replays "contribute"/"uncontribute" rows from the same Claims log into the list of
 * contributors per item. Names are matched trimmed and case-insensitively; the first
 * spelling is kept. Claim/unclaim rows are ignored here.
 */
function resolveContributors(rows: Record<string, string>[]) {
  const current = new Map<string, Contributor[]>();
  for (const r of rows) {
    const itemId = r.item_id;
    const name = (r.name ?? "").trim();
    if (!itemId || !name) continue;
    const action = (r.action || "").toLowerCase();
    if (action !== "contribute" && action !== "uncontribute") continue;
    const key = name.toLowerCase();
    const list = current.get(itemId) ?? [];
    const listed = list.some((c) => c.name.toLowerCase() === key);
    if (action === "contribute" && !listed) {
      current.set(itemId, [...list, { name, at: r.at }]);
    } else if (action === "uncontribute" && listed) {
      current.set(itemId, list.filter((c) => c.name.toLowerCase() !== key));
    }
  }
  return current;
}

/** Uncached read of a family's spreadsheet. Use for mutations. */
export async function loadFamilyFresh(sheetId: string): Promise<FamilyData> {
  const tabs = await readTabs(sheetId, [TABS.kids, TABS.items, TABS.claims]);

  const kids: Kid[] = rowsToObjects(tabs[TABS.kids])
    .filter((r) => r.name && !isTruthy(col(r, "hidden")))
    .map((r, i) => ({
      order: Number.parseFloat(col(r, "order")) || 1000 + i,
      kid: {
        slug: slugify(col(r, "slug") || r.name),
        name: r.name,
        emoji: col(r, "emoji") || "🧒",
        age: col(r, "age"),
        intro: col(r, "intro"),
      },
    }))
    .sort((a, b) => a.order - b.order)
    .map((k) => k.kid);

  const kidSlugByAnyName = new Map<string, string>();
  for (const k of kids) {
    kidSlugByAnyName.set(k.slug, k.slug);
    kidSlugByAnyName.set(slugify(k.name), k.slug);
  }

  const itemValues = await backfillItemIds(sheetId, tabs[TABS.items]);
  const claimRows = rowsToObjects(tabs[TABS.claims]);
  const claims = resolveClaims(claimRows);
  const contributors = resolveContributors(claimRows);
  const changedAt = new Map<string, string>();
  for (const r of claimRows) if (r.item_id && r.at) changedAt.set(r.item_id, r.at);

  const items: Item[] = rowsToObjects(itemValues)
    .filter((r) => r.title && r.id && !isTruthy(col(r, "hidden")))
    .map((r) => {
      const kid = slugify(col(r, "kid", "kid_slug"));
      const link = col(r, "link", "url");
      const image = col(r, "image", "image_url");
      const shared = isTruthy(col(r, "shared"));
      return {
        id: r.id,
        kid: kidSlugByAnyName.get(kid) ?? kid,
        title: r.title,
        link: /^https?:\/\//i.test(link) ? link : "",
        price: formatPrice(col(r, "price")),
        image: /^https?:\/\//i.test(image) ? image : "",
        notes: col(r, "notes"),
        priority: parsePriority(col(r, "priority")),
        shared,
        // Claims made before the present was marked shared no longer count.
        claim: shared ? null : (claims.get(r.id) ?? null),
        contributors: shared ? (contributors.get(r.id) ?? []) : [],
        changedAt: changedAt.get(r.id) ?? "",
      };
    });

  return { kids, items };
}

/**
 * What this viewer may see. In kid view claims are dropped here, on the server, so they never
 * reach a client component or the RSC payload. Run page data through this before rendering.
 */
export function forViewer(data: FamilyData, viewer: { kidView: boolean }): FamilyData {
  if (!viewer.kidView) return data;
  return { ...data, items: data.items.map((item) => ({ ...item, claim: null, contributors: [], changedAt: "" })) };
}

/** Cached read for rendering pages. Busted on every claim/unclaim. */
export function loadFamily(sheetId: string): Promise<FamilyData> {
  return unstable_cache(() => loadFamilyFresh(sheetId), ["family", sheetId], {
    revalidate: 30,
    tags: [familyTag(sheetId)],
  })();
}

export async function appendClaim(
  sheetId: string,
  claim: { claimId: string; itemId: string; name: string; action: "claim" | "unclaim" | "contribute" | "uncontribute" },
) {
  await appendRow(
    sheetId,
    TABS.claims,
    [claim.claimId, claim.itemId, claim.name, claim.action, new Date().toISOString()],
    HEADERS[TABS.claims],
  );
}
