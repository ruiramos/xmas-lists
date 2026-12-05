"use client";

import { useRef, useState, useTransition } from "react";
import { claimItem, contribute, unclaimItem, uncontribute } from "@/app/actions";
import type { Item } from "@/lib/data";
import { burstFrom } from "./burst";
import { toast } from "./Toaster";
import { useGifterName } from "./useGifterName";

const PRIORITY_LABEL = ["", "Era giro", "Quer muito", "SONHA COM ISTO"];

/** "Avó Rosa", "Avó Rosa e Tio Zé", "A, B e C", "A, B e mais 2". */
function joinNames(names: string[]) {
  if (names.length <= 3) {
    return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
  }
  return `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}`;
}

export function ItemCard({
  item,
  kidName,
  kidView = false,
}: {
  item: Item;
  kidName: string;
  /** Kids just browse: no offer button, no claim footer (claims are already stripped server-side). */
  kidView?: boolean;
}) {
  const [gifter, setGifter] = useGifterName();
  const [mode, setMode] = useState<"idle" | "naming">("idle");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const cardRef = useRef<HTMLDivElement>(null);

  const claimed = item.claim;
  const isMine = !!claimed && !!gifter && claimed.name.toLowerCase() === gifter.toLowerCase();
  const contributorNames = item.contributors.map((c) => c.name);
  const isContributing =
    !!gifter.trim() && contributorNames.some((n) => n.toLowerCase() === gifter.trim().toLowerCase());

  function startClaim() {
    setError(null);
    setDraft(gifter);
    setMode("naming");
  }

  function submitClaim(e: React.FormEvent) {
    e.preventDefault();
    const name = draft.trim();
    if (!name) {
      setError(item.shared ? "Quem é que contribui?" : "Quem é que oferece?");
      return;
    }
    startTransition(async () => {
      const res = await (item.shared ? contribute : claimItem)({ itemId: item.id, name });
      if (res.ok) {
        setGifter(name);
        setMode("idle");
        burstFrom(cardRef.current);
        if (res.message) toast(res.message);
      } else {
        setError(res.error);
      }
    });
  }

  function release() {
    const msg = isMine
      ? `Devolver "${item.title}" à lista de ${kidName}?`
      : `${claimed?.name} disse que ia oferecer isto. Devolver à lista mesmo assim?`;
    if (!window.confirm(msg)) return;
    startTransition(async () => {
      const res = await unclaimItem({ itemId: item.id, name: gifter || undefined });
      if (res.ok) {
        if (res.message) toast(res.message);
      } else toast(res.error, "error");
    });
  }

  function stopContributing() {
    startTransition(async () => {
      const res = await uncontribute({ itemId: item.id, name: gifter });
      if (res.ok) {
        if (res.message) toast(res.message);
      } else toast(res.error, "error");
    });
  }

  return (
    <div
      ref={cardRef}
      className={`gift-card ribbon flex flex-col overflow-hidden ${claimed ? "claimed" : ""}`}
    >

      <div className="gift-body relative z-[1] flex flex-1 flex-col">
        <div className="relative mx-3 mt-6 flex aspect-[16/9] sm:aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-white shadow-inner">
          {item.image ? (
            // Images come from anywhere on the web, so skip next/image's domain allowlist.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.image} alt="" className="h-full w-full object-contain p-2" loading="lazy" />
          ) : (
            <span className="text-7xl" aria-hidden>
              🎁
            </span>
          )}
          {item.image.includes("/gifts/generated/") && (
            <span
              className="absolute bottom-2 right-2 rounded-full bg-ink/60 px-2 py-0.5 text-[11px] font-bold text-white"
              title="An illustration, not a photo of the actual product"
            >
              ✨ illustration
            </span>
          )}
          {item.priority > 0 && (
            <span className="absolute left-2 top-2 rounded-full bg-gold px-2.5 py-1 text-xs font-extrabold text-ink shadow">
              {"⭐".repeat(item.priority)} {PRIORITY_LABEL[item.priority]}
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-col gap-2 p-4 pt-3">
          <h3 className="font-display text-2xl font-bold leading-tight text-pine">{item.title}</h3>
          {item.notes && <p className="text-sm text-ink/80">{item.notes}</p>}
          <div className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-sm">
            {item.price && (
              <span className="rounded-full bg-pine/10 px-2.5 py-0.5 font-bold text-pine">{item.price}</span>
            )}
            {item.link && (
              <a
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-holly underline decoration-2 underline-offset-2 hover:text-holly-2"
              >
                Onde encontrar ↗
              </a>
            )}
          </div>
        </div>
      </div>

      {!kidView && (
      <div className="relative z-[1] border-t-2 border-dashed border-ink/15 bg-white/60 p-4">
        {item.shared && isContributing ? (
          // Same size as the offer button, including its 5px "3D" edge, so footers line up across the grid.
          <div
            className="flex w-full items-center justify-between gap-2 rounded-xl bg-pine/10 px-4 py-3 text-lg font-extrabold text-pine shadow-[0_5px_0_rgb(0_0_0/0.08)]"
            title={`Vão contribuir: ${joinNames(contributorNames)}`}
          >
            <span className="truncate">💝 Estás a contribuir!</span>
            <button
              type="button"
              onClick={stopContributing}
              disabled={pending}
              className="shrink-0 text-xs font-semibold text-ink/60 underline underline-offset-2 hover:text-holly disabled:opacity-50"
            >
              {pending ? "…" : "Afinal não"}
            </button>
          </div>
        ) : item.shared && mode !== "naming" ? (
          // Two small lines in the offer button's height (py-1.5 + 16px + 24px = py-3 + 28px), so footers line up.
          <button
            type="button"
            onClick={startClaim}
            title={contributorNames.length ? `Vão contribuir: ${joinNames(contributorNames)}` : undefined}
            className="flex w-full flex-col items-center rounded-xl bg-pine px-4 py-1.5 text-white shadow-[0_5px_0_#08301e] transition active:translate-y-1 active:shadow-[0_1px_0_#08301e] hover:bg-pine-2"
          >
            <span className="w-full truncate text-xs leading-4 font-bold text-white/85">
              {contributorNames.length
                ? `💝 ${joinNames(contributorNames)} ${contributorNames.length === 1 ? "vai" : "vão"} contribuir`
                : "💝 Sê o primeiro a contribuir!"}
            </span>
            <span className="text-base leading-6 font-extrabold">
              {contributorNames.length ? "Eu também contribuo!" : "Eu contribuo!"}
            </span>
          </button>
        ) : claimed ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="stamp">{isMine ? "🎅 És tu que ofereces!" : `🎅 Oferta de ${claimed.name}`}</span>
            <button
              type="button"
              onClick={release}
              disabled={pending}
              className="text-xs font-semibold text-ink/60 underline underline-offset-2 hover:text-holly disabled:opacity-50"
            >
              {pending ? "…" : isMine ? "Mudei de ideias" : "Libertar"}
            </button>
          </div>
        ) : mode === "naming" ? (
          <form onSubmit={submitClaim} className="flex flex-col gap-2">
            <label className="text-sm font-bold text-pine" htmlFor={`name-${item.id}`}>
              {item.shared ? "Quem é que contribui?" : "Quem é que oferece?"}
            </label>
            <div className="flex gap-2">
              <input
                id={`name-${item.id}`}
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="ex.: Avó Rosa"
                maxLength={40}
                className="min-w-0 flex-1 rounded-xl border-2 border-pine/30 bg-white px-3 py-2 text-ink outline-none focus:border-pine"
              />
              <button
                type="submit"
                disabled={pending}
                className="rounded-xl bg-holly px-4 py-2 font-extrabold text-white shadow-md transition hover:bg-holly-2 disabled:opacity-60"
              >
                {pending ? "🦌💨" : item.shared ? "Contribuir!" : "Reservar!"}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMode("idle")}
              className="self-start text-xs font-semibold text-ink/60 underline underline-offset-2"
            >
              Deixa estar
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={startClaim}
            className="w-full rounded-xl bg-holly px-4 py-3 text-lg font-extrabold text-white shadow-[0_5px_0_#7d0a1d] transition active:translate-y-1 active:shadow-[0_1px_0_#7d0a1d] hover:bg-holly-2"
          >
            🎅 Eu ofereço esta!
          </button>
        )}
        {error && <p className="mt-2 text-sm font-bold text-holly">{error}</p>}
      </div>
      )}
    </div>
  );
}
