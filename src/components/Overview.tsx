"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Item, Kid } from "@/lib/data";
import { euroCents, formatEuros } from "@/lib/money";

type Filter = "all" | "free" | "taken";
type Status = "free" | "claimed" | "shared";

const SEEN_KEY = "xmas-overview-seen";
const FILTER_KEY = "xmas-overview-filter";

const statusOf = (item: Item): Status => (item.shared ? "shared" : item.claim ? "claimed" : "free");

// Fixed time zone so the server render and the browser agree.
const when = new Intl.DateTimeFormat("pt-PT", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Lisbon",
});
const formatWhen = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : when.format(d);
};

function readStorage(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

/**
 * Remembers when this browser last opened the overview. Returns the visit *before* this
 * one, so everything that changed since then can be marked "novo" for the whole visit.
 */
function usePreviousVisit() {
  const [previous, setPrevious] = useState<string | null>(null);
  useEffect(() => {
    // Reading the previous visit and stamping this one has to happen once, after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPrevious(readStorage(SEEN_KEY) ?? "");
    writeStorage(SEEN_KEY, new Date().toISOString());
  }, []);
  return previous; // null until mounted, "" on a first visit
}

export function Overview({ kids, items }: { kids: Kid[]; items: Item[] }) {
  const previousVisit = usePreviousVisit();
  const [filter, setFilterState] = useState<Filter>("all");

  useEffect(() => {
    const saved = readStorage(FILTER_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved === "free" || saved === "taken") setFilterState(saved);
  }, []);
  const setFilter = (f: Filter) => {
    setFilterState(f);
    writeStorage(FILTER_KEY, f);
  };

  const isNew = (item: Item) => !!previousVisit && !!item.changedAt && item.changedAt > previousVisit;
  const newCount = items.filter(isNew).length;

  const free = items.filter((i) => statusOf(i) === "free");
  const freeCents = free.reduce((sum, i) => sum + (euroCents(i.price) ?? 0), 0);

  const shown = (item: Item) =>
    filter === "all" || (filter === "free" ? statusOf(item) === "free" : statusOf(item) === "claimed");

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-full bg-ink/30 p-1 text-sm font-bold">
          {(
            [
              ["all", `Todas (${items.length})`],
              ["free", `Livres (${free.length})`],
              ["taken", `Reservadas (${items.filter((i) => statusOf(i) === "claimed").length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={`rounded-full px-3 py-1.5 transition ${
                filter === key ? "bg-paper text-pine shadow" : "text-snow/80 hover:text-snow"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {previousVisit !== null && (
          <p className="text-sm text-snow/80">
            {previousVisit === ""
              ? "Primeira visita: da próxima vez marcamos o que mudou. ✨"
              : newCount > 0
                ? `✨ ${newCount} ${newCount === 1 ? "mudança" : "mudanças"} desde ${formatWhen(previousVisit)}`
                : `Nada de novo desde ${formatWhen(previousVisit)}`}
          </p>
        )}
      </div>

      {kids.map((kid) => {
        const theirs = items
          .filter((i) => i.kid === kid.slug)
          .sort((a, b) => b.priority - a.priority || a.title.localeCompare(b.title, "pt"));
        const visible = theirs.filter(shown);
        const claimable = theirs.filter((i) => !i.shared);
        const sorted = claimable.filter((i) => i.claim).length;
        const stillFree = theirs.filter((i) => statusOf(i) === "free");
        const stillFreeCents = stillFree.reduce((sum, i) => sum + (euroCents(i.price) ?? 0), 0);

        return (
          <section key={kid.slug} className="mb-8">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="font-display text-3xl font-bold text-snow">
                <Link href={`/${kid.slug}`} className="hover:text-gold-2">
                  {kid.emoji} {kid.name}
                </Link>
              </h2>
              <p className="text-sm font-bold text-snow/80">
                {theirs.length === 0
                  ? "Ainda sem carta"
                  : `${sorted} de ${claimable.length} tratadas` +
                    (stillFree.length > 0 && stillFreeCents > 0
                      ? ` · ~${formatEuros(stillFreeCents)} ainda livre`
                      : "")}
              </p>
            </div>

            {visible.length === 0 ? (
              <p className="rounded-xl bg-ink/20 px-4 py-3 text-sm text-snow/70">
                {theirs.length === 0 ? "Nada na lista por agora." : "Nada aqui com este filtro."}
              </p>
            ) : (
              <div className="overflow-hidden rounded-2xl bg-paper shadow-lg">
                <table className="w-full table-fixed text-left text-sm text-ink">
                  {/* Fixed widths so the columns line up from one kid's table to the next. */}
                  <colgroup>
                    <col />
                    <col className="hidden sm:table-column sm:w-24" />
                    <col className="hidden sm:table-column sm:w-[34%]" />
                    <col className="hidden sm:table-column sm:w-32" />
                  </colgroup>
                  <thead className="hidden bg-pine/10 text-xs uppercase tracking-wide text-pine sm:table-header-group">
                    <tr>
                      <th className="px-4 py-2">Prenda</th>
                      <th className="px-4 py-2">Preço</th>
                      <th className="px-4 py-2">Estado</th>
                      <th className="px-4 py-2">Quando</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((item) => (
                      <Row key={item.id} item={item} isNew={isNew(item)} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}

      {free.length > 0 && freeCents > 0 && (
        <p className="mt-4 text-center text-sm text-snow/70">
          Ainda livres no total: {free.length} {free.length === 1 ? "prenda" : "prendas"}, ~
          {formatEuros(freeCents)} (só conta preços em euros).
        </p>
      )}
    </div>
  );
}

function Row({ item, isNew }: { item: Item; isNew: boolean }) {
  const status = statusOf(item);
  const names = item.contributors.map((c) => c.name);
  const lastAt = item.claim?.at || item.changedAt;

  const badge =
    status === "free" ? (
      <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold whitespace-nowrap text-emerald-800">
        🟢 Livre
      </span>
    ) : status === "claimed" ? (
      <span className="font-bold text-holly">🎅 {item.claim?.name}</span>
    ) : (
      <span className="font-bold text-pine" title={names.join(", ")}>
        💝 {names.length === 0 ? "Partilhada, ninguém ainda" : `${names.length}: ${names.join(", ")}`}
      </span>
    );

  return (
    <tr className={`border-t border-ink/10 align-top ${isNew ? "bg-gold/25" : ""}`}>
      <td className="px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-bold text-pine">{item.title}</span>
          {item.priority > 0 && <span className="text-xs">{"⭐".repeat(item.priority)}</span>}
          {isNew && (
            <span className="rounded-full bg-holly px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
              novo
            </span>
          )}
        </div>
        {/* On phones the other columns collapse into this line. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:hidden">
          {badge}
          {item.price && <span className="text-ink/70">{item.price}</span>}
          {lastAt && status !== "free" && <span className="text-ink/50">{formatWhen(lastAt)}</span>}
        </div>
      </td>
      <td className="hidden px-4 py-2.5 whitespace-nowrap text-ink/80 sm:table-cell">{item.price}</td>
      <td className="hidden px-4 py-2.5 sm:table-cell">{badge}</td>
      <td className="hidden px-4 py-2.5 whitespace-nowrap text-ink/60 sm:table-cell">
        {lastAt ? formatWhen(lastAt) : ""}
      </td>
    </tr>
  );
}
