/**
 * Draws a cartoon of a present with fal.ai (Recraft V3) and keeps it in Vercel Blob,
 * since fal's own URLs aren't guaranteed to last. Needs FAL_KEY and BLOB_READ_WRITE_TOKEN.
 */
import { createHash } from "node:crypto";
import { fal } from "@fal-ai/client";
import { del, put } from "@vercel/blob";

const MODEL = "fal-ai/recraft/v3/text-to-image";
// Any Recraft V3 raster style works here. Avoid vector_illustration/*: it costs 2x and returns SVG.
const STYLE = "digital_illustration";
const GENERATED_DIR = "gifts/generated/";

/** True for pictures this script drew (as opposed to real product photos or ones pasted by hand). */
export const isGeneratedImage = (url: string) => url.includes(`/${GENERATED_DIR}`);

/**
 * Blob path (without extension) for a present's picture. The title's hash is part of it,
 * so a renamed present no longer matches and gets redrawn.
 */
export function generatedPathname(id: string, title: string) {
  const hash = createHash("sha1").update(title.trim().toLowerCase()).digest("hex").slice(0, 8);
  return `${GENERATED_DIR}${id.replace(/[^\w-]/g, "_")}-${hash}`;
}

// Small LLM (via fal's OpenRouter endpoint, billed to FAL_KEY) that turns a wishlist row into what to draw.
const LLM_ENDPOINT = "openrouter/router";
const LLM_MODEL = "openai/gpt-4o-mini";

const DESCRIBE_SYSTEM = `You help illustrate a family Christmas wishlist. The titles and notes are usually in Portuguese, written casually by parents.
Given one present, decide what single physical object an illustrator should draw, and describe it in English in at most 20 words:
what the object is, plus any colour, character, team or theme stated in the title or notes. Don't invent specific colours or details that aren't given.
Be specific about the kind of object so it can't be mistaken for something else ("trotinete" = a kids' kick scooter, not a motor scooter; a football kit = a football shirt and shorts).
Describe the object itself, not someone using it: avoid activity words like "running", "riding" or "playing", which make the illustrator draw a person ("a long-sleeved athletic top", not "a running shirt"; "athletic jogger trousers", not "running pants").
Use the notes only when they say what the thing looks like; ignore sizes, shops and prices.
Name brands, teams or characters when they are the point (e.g. "a Bluey picture book", "a Portugal national football team kit"), but never ask for logos or text.
Clothing, books, toys, games (board games, card games, puzzles, video games), sports gear and everyday objects are always drawable, even when plain or generic ("calças" = a pair of trousers; "jogo de ..." = that game in its box). "Equipamento <team or country>" means that team's football kit.
Use null only when there is no physical object at all: money, a donation, an outing or experience (e.g. a trip, a concert), a voucher, a subscription. When in doubt, describe an object.
Reply with JSON only, no code fences: {"subject": "<description>"} or {"subject": null}.`;

function requireFal() {
  fal.config({ credentials: requireEnv("FAL_KEY") });
}

/**
 * Asks a small LLM what to draw for a present. Returns an English description of the object,
 * or null when it isn't something you can draw (a donation, money, an experience...).
 */
export async function describe(title: string, notes = ""): Promise<string | null> {
  requireFal();
  const { data } = await fal.subscribe(LLM_ENDPOINT, {
    input: {
      model: LLM_MODEL,
      system_prompt: DESCRIBE_SYSTEM,
      prompt: JSON.stringify({ title, notes: notes || undefined }),
      temperature: 0,
      max_tokens: 200,
    },
  });
  if (data.error) throw new Error(data.error);
  const json = data.output.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  let parsed: { subject?: unknown };
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error(`unexpected LLM reply: ${data.output.slice(0, 120)}`);
  }
  return typeof parsed.subject === "string" && parsed.subject.trim() ? parsed.subject.trim() : null;
}

// Describe only the object: any mention of children, Christmas or presents makes Recraft draw
// a whole scene (kids, gift boxes, confetti, made-up lettering) around it.
export function imagePrompt(subject: string) {
  return (
    `Simple cartoon illustration of ${subject}. A single object, shown on its own like a product shot, centred and filling most of the frame, ` +
    `isolated on a plain white background with nothing else around it. Clothes are laid out flat, not worn. ` +
    `Clean outlines, soft flat colours. Blank surfaces with no writing.`
  );
}

function requireEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set (put it in .env.local)`);
  return value;
}

/**
 * Draws the present from the prompt, uploads it and returns its public URL. The Blob path
 * comes from the id and title, so the sheet can tell when the title has changed since.
 */
export async function illustrate(id: string, title: string, prompt: string): Promise<string> {
  requireFal();
  const token = requireEnv("BLOB_READ_WRITE_TOKEN");

  const { data } = await fal.subscribe(MODEL, {
    input: { prompt, style: STYLE, image_size: "square_hd" },
  });
  const image = data.images[0];
  if (!image?.url) throw new Error("fal returned no image");

  const res = await fetch(image.url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`downloading the picture failed: HTTP ${res.status}`);
  const contentType = image.content_type || res.headers.get("content-type") || "image/png";
  const ext = contentType.split("/")[1]?.split(/[;+]/)[0] || "png";

  const blob = await put(`${generatedPathname(id, title)}.${ext}`, Buffer.from(await res.arrayBuffer()), {
    access: "public",
    token,
    contentType,
    // A fresh URL for every drawing, so a redrawn picture never shows a stale cached copy.
    addRandomSuffix: true,
  });
  return blob.url;
}

/** Best-effort cleanup of pictures that were replaced in the sheet. */
export async function removeGenerated(urls: string[]) {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token || urls.length === 0) return;
  try {
    await del(urls, { token });
  } catch (err) {
    console.log(`  (couldn't delete ${urls.length} old picture(s): ${err instanceof Error ? err.message : String(err)})`);
  }
}
