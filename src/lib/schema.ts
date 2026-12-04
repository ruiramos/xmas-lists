/**
 * Tab names and headers for a family's spreadsheet. Headers are matched case-insensitively,
 * and a few aliases are accepted (kid_slug for kid, image_url for image).
 */
export const TABS = {
  kids: "Kids",
  items: "Items",
  claims: "Claims",
} as const;

export const HEADERS = {
  [TABS.kids]: ["slug", "name", "emoji", "age", "intro", "order"],
  [TABS.items]: ["id", "kid", "title", "link", "price", "image", "notes", "priority", "shared", "hidden"],
  [TABS.claims]: ["claim_id", "item_id", "name", "action", "at"],
} as const;
