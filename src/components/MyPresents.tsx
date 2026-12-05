"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, useTransition } from "react";
import { unclaimItem, uncontribute } from "@/app/actions";
import type { Item, Kid } from "@/lib/data";
import { toast } from "./Toaster";
import { useGifterName } from "./useGifterName";

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Prices reach us already formatted by data.ts: bare numbers become pt-PT euros ("20 €",
 * "12,50 €", "1234 €"). Returns cents, or null for anything else ("£15", "20-30", "").
 */
function euroCents(price: string): number | null {
  const compact = price.replace(/\s/g, ""); // includes the (narrow) no-break spaces Intl uses
  const m = /^€?(\d+)(?:[,.](\d{1,2}))?€?$/.exec(compact);
  if (!m || !compact.includes("€")) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
}

const formatEuros = (cents: number) =>
  new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);

// The name lives in localStorage, so wait for hydration instead of flashing the name form.
const useHydrated = () =>
  useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

export function MyPresents({ kids, items }: { kids: Kid[]; items: Item[] }) {
  const hydrated = useHydrated();
  const [gifter, setGifter] = useGifterName();

  if (!hydrated) return <p className="text-center text-snow/70">A consultar os duendes… 🧝</p>;
  if (!gifter) return <NameForm onSave={setGifter} />;

  const mine = items.filter((i) => i.claim && sameName(i.claim.name, gifter));
  const chippingIn = items.filter((i) => i.contributors.some((c) => sameName(c.name, gifter)));
  const kidName = (slug: string) => kids.find((k) => k.slug === slug)?.name ?? slug;
  const groups = kids
    .map((kid) => ({ kid, items: mine.filter((i) => i.kid === kid.slug) }))
    .filter((g) => g.items.length > 0);

  let cents = 0;
  let unpriced = 0;
  for (const item of mine) {
    const c = euroCents(item.price);
    if (c === null) unpriced++;
    else cents += c;
  }

  return (
    <div>
      <p className="mb-6 text-center text-snow/85">
        Olá, <b className="text-gold-2">{gifter}</b>!{" "}
        <button
          type="button"
          onClick={() => setGifter("")}
          className="text-sm font-semibold text-snow/60 underline underline-offset-2 hover:text-snow"
        >
          Não sou eu
        </button>
      </p>

      {mine.length === 0 && chippingIn.length === 0 ? (
        <div className="gift-card ribbon mx-auto max-w-lg p-8 text-center">
          <p className="relative z-[1] text-5xl">🛷</p>
          <p className="relative z-[1] mt-3 font-display text-3xl font-bold text-pine">O teu saco está vazio!</p>
          <p className="relative z-[1] mt-2 text-ink/70">
            Ainda não reservaste nenhuma prenda. Os pequenos estão à espera…
          </p>
          <Link
            href="/"
            className="relative z-[1] mt-5 inline-block rounded-xl bg-holly px-5 py-3 font-extrabold text-white shadow-[0_5px_0_#7d0a1d] transition hover:bg-holly-2"
          >
            Ver as listas 🎄
          </Link>
        </div>
      ) : (
        <>
          {groups.map(({ kid, items }) => (
            <section key={kid.slug} className="mb-8">
              <h2 className="mb-3 flex items-center gap-3 font-display text-3xl font-bold text-snow">
                <Link href={`/${kid.slug}`} className="hover:text-gold-2">
                  {kid.emoji} {kid.name}
                </Link>
                <span className="candy-cane h-1.5 flex-1 rounded-full opacity-70" />
              </h2>
              <ul className="flex flex-col gap-3">
                {items.map((item) => (
                  <PresentRow key={item.id} item={item} kidName={kid.name} gifter={gifter} />
                ))}
              </ul>
            </section>
          ))}

          {mine.length > 0 && (
            <div className="gift-card flex flex-wrap items-baseline justify-between gap-2 p-5">
              <span className="font-display text-2xl font-bold text-pine">
                Total ({mine.length} {mine.length === 1 ? "prenda" : "prendas"})
              </span>
              <span className="text-right text-2xl font-extrabold text-holly">
                {unpriced < mine.length && formatEuros(cents)}
                {unpriced > 0 && (
                  <span className="ml-2 text-sm font-bold text-ink/60">
                    {unpriced < mine.length && "+ "}
                    {unpriced} sem preço
                  </span>
                )}
              </span>
            </div>
          )}

          {chippingIn.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-3 flex items-center gap-3 font-display text-3xl font-bold text-snow">
                💝 Também contribuis para
                <span className="candy-cane h-1.5 flex-1 rounded-full opacity-70" />
              </h2>
              <ul className="flex flex-col gap-3">
                {chippingIn.map((item) => (
                  <PresentRow
                    key={item.id}
                    item={item}
                    kidName={kidName(item.kid)}
                    gifter={gifter}
                    contribution
                  />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function NameForm({ onSave }: { onSave: (name: string) => void }) {
  const [draft, setDraft] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.trim()) onSave(draft);
      }}
      className="gift-card mx-auto flex max-w-md flex-col gap-3 p-6"
    >
      <label htmlFor="gifter-name" className="font-display text-3xl font-bold text-pine">
        Como te chamas?
      </label>
      <p className="text-sm text-ink/70">Usa o mesmo nome com que reservaste as prendas.</p>
      <div className="flex gap-2">
        <input
          id="gifter-name"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="ex.: Avó Rosa"
          maxLength={40}
          className="min-w-0 flex-1 rounded-xl border-2 border-pine/30 bg-white px-3 py-2 text-ink outline-none focus:border-pine"
        />
        <button
          type="submit"
          className="rounded-xl bg-holly px-4 py-2 font-extrabold text-white shadow-md transition hover:bg-holly-2"
        >
          Sou eu!
        </button>
      </div>
    </form>
  );
}

function PresentRow({
  item,
  kidName,
  gifter,
  contribution = false,
}: {
  item: Item;
  kidName: string;
  gifter: string;
  /** A shared present the gifter chips in to, rather than one they claimed. */
  contribution?: boolean;
}) {
  const [pending, startTransition] = useTransition();

  function release() {
    const msg = contribution
      ? `Deixar de contribuir para "${item.title}" (${kidName})?`
      : `Devolver "${item.title}" à lista de ${kidName}?`;
    if (!window.confirm(msg)) return;
    startTransition(async () => {
      const res = contribution
        ? await uncontribute({ itemId: item.id, name: gifter })
        : await unclaimItem({ itemId: item.id, name: gifter });
      if (res.ok) {
        if (res.message) toast(res.message);
      } else toast(res.error, "error");
    });
  }

  return (
    <li className={`gift-card flex items-center gap-3 p-3 ${pending ? "opacity-60" : ""}`}>
      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white shadow-inner">
        {item.image ? (
          // Images come from anywhere on the web, so skip next/image's domain allowlist.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.image} alt="" className="h-full w-full object-contain p-1" loading="lazy" />
        ) : (
          <span className="text-3xl" aria-hidden>
            🎁
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="font-display text-xl font-bold leading-tight break-words text-pine">{item.title}</h3>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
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
          <button
            type="button"
            onClick={release}
            disabled={pending}
            className="text-xs font-semibold text-ink/60 underline underline-offset-2 hover:text-holly disabled:opacity-50"
          >
            {pending ? "…" : contribution ? "Afinal não" : "Mudei de ideias"}
          </button>
        </div>
      </div>
    </li>
  );
}
