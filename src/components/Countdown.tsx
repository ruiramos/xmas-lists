"use client";

import { useSyncExternalStore } from "react";

function sleepsUntilChristmas(now: Date) {
  const year = now.getMonth() === 11 && now.getDate() > 25 ? now.getFullYear() + 1 : now.getFullYear();
  const xmas = new Date(year, 11, 25);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((xmas.getTime() - today.getTime()) / 86_400_000);
}

export function Countdown() {
  // Computed on the client only, so the visitor's own timezone decides what "today" is.
  const sleeps = useSyncExternalStore(
    () => () => {},
    () => sleepsUntilChristmas(new Date()),
    () => null,
  );

  if (sleeps === null) return <span className="opacity-0">…</span>;
  if (sleeps === 0) return <span>🎄 É dia de Natal! 🎄</span>;
  return (
    <span>
      <span className="font-display text-gold-2 text-2xl font-bold tabular-nums">{sleeps}</span>{" "}
      {sleeps === 1 ? "noite" : "noites"} até ao Natal 🎅
    </span>
  );
}
