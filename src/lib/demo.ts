import "server-only";
import { HEADERS, TABS } from "./schema";

/**
 * DEMO_MODE=1 swaps Google Sheets for an in-memory store so the app runs with no
 * credentials. Passphrase: "jingle bells" (kid view: "rena"). Data resets when the server restarts.
 */
export const isDemo = () => process.env.DEMO_MODE === "1";

export const demoTitles: Record<string, string> = { "demo-family": "The Ramos Elves" };

const g = globalThis as unknown as { __xmasDemo?: Record<string, Record<string, string[][]>> };

export function demoStore() {
  g.__xmasDemo ??= {
    "demo-family": {
      [TABS.kids]: [
        [...HEADERS[TABS.kids]],
        ["", "Maria", "🦄", "7", "I have been VERY good this year (mostly)"],
        ["", "Tomás", "🦖", "4", "Dinosaurs please. Big ones. ROAR."],
        ["", "Baby Leo", "🧸", "1", "Goo goo (translation: anything I can chew)"],
      ],
      [TABS.items]: [
        [...HEADERS[TABS.items]],
        ["a1", "maria", "Unicorn art kit", "https://example.com", "£20", "", "The one with the glitter pens, not the crayons", "⭐⭐⭐"],
        ["a2", "maria", "Roller skates (size 13)", "", "£35", "", "Pink or purple", "2"],
        ["a3", "maria", "A book about space", "", "£10", "", "", "1"],
        ["a4", "maria", "Friendship bracelet maker", "https://example.com", "£15", "", "", ""],
        ["a5", "maria", "Savings for a new bike", "", "", "", "Any amount helps!", "", "x"],
        ["b1", "Tomás", "Giant T-Rex that roars", "https://example.com", "£25", "", "Has to actually roar", "3"],
        ["b2", "tomas", "Dinosaur pyjamas (age 4-5)", "", "£12", "", "Glow in the dark ones!", ""],
        ["b3", "tomas", "Balance bike", "", "£60", "", "Green if possible", "2"],
        ["c1", "baby leo", "Stacking cups", "", "£8", "", "", ""],
      ],
      [TABS.claims]: [
        [...HEADERS[TABS.claims]],
        ["x1", "a3", "Granny Rosa", "claim", "2026-11-28T10:00:00Z"],
        ["x2", "b2", "Uncle Zé", "claim", "2026-11-29T18:30:00Z"],
      ],
    },
  };
  return g.__xmasDemo;
}
