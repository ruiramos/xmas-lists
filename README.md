# 🎄 Christmas Wishlists

The kids' wishlists for the family. Anyone with the family passphrase can see every list and
claim a present by putting their name on it. Data lives in Google Sheets; each family gets its own spreadsheet.

## How it works

- **`FAMILIES` env var** maps passphrases to spreadsheets: `"jingle bells=<sheet id or url>; snowman=<...>"`.
  The spreadsheet's title is shown as the family name.
- Enter the passphrase on `/`, or share a magic link: `/join/jingle-bells`.
- **Kid passphrases** give a spoiler-free view for the kids themselves. Prefix an entry with `kids:`:
  `"jingle bells=<id>; kids:estrelinha=<id>"`. Kids type `estrelinha` (no prefix) or use `/join/estrelinha`
  and see the same lists, but with no hint of what's been claimed or by whom: no offer buttons, no progress bars,
  one list per kid sorted by priority. Claims are removed on the server, so they're not in the page source either.
  A sheet can have any number of grown-up and kid passphrases. Removing a sheet's last kid passphrase signs out
  its kid sessions (and the same for grown-ups).
- **As minhas prendas** (`/minhas-prendas`, linked in the header) is a shopping list for whoever's browsing: the
  presents claimed under the name remembered in their browser, grouped by kid with a euro total, plus the shared
  presents they chip in to. Grown-ups only.
- **Resumo** (`/resumo`, linked in the header) is the overview: every kid's presents in one table with price, status
  (free, claimed by whom, or shared with who's chipping in) and when it last changed. Filter by free or claimed.
  It remembers your last visit in the browser and marks anything claimed, given back or chipped in since then as
  "novo". Grown-ups only.
- Open pages refresh themselves when the tab comes back into view and every 45s, so claims made by others show up.
- Each family spreadsheet has three tabs (headers are case-insensitive):

| Tab      | Columns                                                       | Notes                                                                                   |
| -------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `Kids`   | `slug, name, emoji, age, intro`                               | `slug` is optional (derived from name).                                                 |
| `Items`  | `id, kid, title, link, price, image, notes, priority, shared`         | `id` is filled in automatically. `kid` = kid's name or slug. `priority` = 1–3 or ⭐⭐⭐. A bare number `price` shows as euros. `shared` = x for presents anyone can chip in to (no "offer" button; people say they're contributing instead). |
| `Claims` | `claim_id, item_id, name, action, at`                         | Append-only log written by the app. `action` is `claim`, `unclaim`, `contribute` or `uncontribute`. Don't edit unless you need to fix something. |

Claims are an append-only log, so two people claiming at the same moment are settled fairly: the first row wins
and the other person is told who beat them to it.

On `shared` presents, `contribute` rows add `name` to the list of people chipping in and `uncontribute` rows take
it off again (names match ignoring case and spaces, and the first spelling is kept). Anyone can join, so there's
no race to settle. Only names are recorded, never amounts. Contributions on a present that isn't `shared` are ignored.

## Setup

1. Create a Google Cloud service account, enable the **Google Sheets API**, and download a JSON key.
2. `cp .env.example .env.local` and fill it in (`GOOGLE_SERVICE_ACCOUNT_KEY`, `FAMILIES`, `SESSION_SECRET`).
3. Create a spreadsheet per family and **share it with the service account email as Editor**.
4. `pnpm sheets:init <spreadsheet url> [--sample]` creates the tabs (and some example rows), or adds headers to empty ones.
5. `pnpm dev`

No credentials yet? `DEMO_MODE=1 pnpm dev` runs on fake in-memory data. Passphrase: `jingle bells`
(kid view: `rena`).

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

### Cartoon pictures for presents without one

```
pnpm sheets:enrich --generate            # also draw pictures for presents still without an image
pnpm sheets:enrich --generate --dry-run  # show what it would draw (asks the LLM, draws nothing)
pnpm sheets:enrich --redraw              # redraw every generated picture (e.g. after changing the prompt)
```

Presents left without an image (no link, or the shop blocked us) get a cartoon drawn by
[fal.ai](https://fal.ai) (Recraft V3, about $0.04 each), stored in Vercel Blob and written into the `image` cell.
The site marks them "✨ illustration". Needs `FAL_KEY` and `BLOB_READ_WRITE_TOKEN` in `.env.local`.

- Generated pictures live under `gifts/generated/`, so the script treats them as placeholders: if a real
  product image turns up later (a link was added), it replaces the cartoon.
- Before drawing, a small LLM (GPT-4o mini through fal, same `FAL_KEY`, a fraction of a cent per run) reads the
  title and notes and describes the object in English, so Portuguese titles come out right. When there's nothing
  to draw (a donation, money, an experience) it puts `-` in the image cell instead.
- Renaming a present gets it redrawn on the next `--generate` run.
- Put `-` in the image cell to keep the plain 🎁.

### Automatically, every 5 minutes

A Kubernetes CronJob (`k8s/cron.yaml`) calls `/api/enrich` every 5 minutes. It looks only at presents whose
image cell is empty: it gives new rows their ids, tries the link for a real image and price, and draws a
cartoon for anything still without a picture, at most 10 per run. A run with nothing new just reads the sheets.
Replacing a drawn picture with a real one (after adding a link later) is still a job for `pnpm sheets:enrich`.

The route needs `FAL_KEY`, `BLOB_READ_WRITE_TOKEN` and `CRON_SECRET` (any random string) in the Vercel project
settings, and the same `CRON_SECRET` in the cluster's `xmas-lists-cron` secret (see the top of `k8s/cron.yaml`).
Requests without it get a 401.

## Deploying (Vercel)

Import the repo, set the same env vars in the project settings, deploy. Changing `FAMILIES` needs a redeploy.
The site sends `noindex` everywhere and `robots.txt` disallows all crawlers.
