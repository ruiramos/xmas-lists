# 🎄 Christmas Wishlists

The kids' wishlists for the family. Anyone with the family passphrase can see every list and
claim a present by putting their name on it. Data lives in Google Sheets; each family gets its own spreadsheet.

## How it works

- **`FAMILIES` env var** maps passphrases to spreadsheets: `"jingle bells=<sheet id or url>; snowman=<...>"`.
  The spreadsheet's title is shown as the family name.
- Enter the passphrase on `/`, or share a magic link: `/join/jingle-bells`.
- Each family spreadsheet has three tabs (headers are case-insensitive):

| Tab      | Columns                                                       | Notes                                                                                   |
| -------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `Kids`   | `slug, name, emoji, age, intro`                               | `slug` is optional (derived from name).                                                 |
| `Items`  | `id, kid, title, link, price, image, notes, priority`         | `id` is filled in automatically. `kid` = kid's name or slug. `priority` = 1–3 or ⭐⭐⭐. |
| `Claims` | `claim_id, item_id, name, action, at`                         | Append-only log written by the app. Don't edit unless you need to fix something.        |

Claims are an append-only log, so two people claiming at the same moment are settled fairly: the first row wins
and the other person is told who beat them to it.

## Setup

1. Create a Google Cloud service account, enable the **Google Sheets API**, and download a JSON key.
2. `cp .env.example .env.local` and fill it in (`GOOGLE_SERVICE_ACCOUNT_KEY`, `FAMILIES`, `SESSION_SECRET`).
3. Create a spreadsheet per family and **share it with the service account email as Editor**.
4. `pnpm sheets:init <spreadsheet url> [--sample]` creates the tabs (and some example rows), or adds headers to empty ones.
5. `pnpm dev`

No credentials yet? `DEMO_MODE=1 pnpm dev` runs on fake in-memory data. Passphrase: `jingle bells`.

## Filling in images and prices from links

```
pnpm sheets:enrich             # fill empty image/price cells for every family in FAMILIES
pnpm sheets:enrich --dry-run   # show what it would do, write nothing
pnpm sheets:enrich --force     # also overwrite images/prices already filled in
```

For every item with a `link`, it fetches the page and reads the product image and price from the
page's metadata (schema.org Product data, Open Graph tags). By default only empty cells are filled,
so anything typed by hand is kept. Prices come in the shop's currency for that link (an en-GB link gives £).
Some shops block automated requests (they show up as `HTTP 403/429`); paste the image URL by hand for those.

## Deploying (Vercel)

Import the repo, set the same env vars in the project settings, deploy. Changing `FAMILIES` needs a redeploy.
The site sends `noindex` everywhere and `robots.txt` disallows all crawlers.
