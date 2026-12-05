import Link from "next/link";
import { logout } from "@/app/actions";
import type { Family } from "@/lib/tenants";
import { Countdown } from "./Countdown";

export function FamilyHeader({ family }: { family: Family }) {
  return (
    <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pt-2">
      <Link href="/" className="font-display text-2xl font-bold text-gold-2 hover:text-gold">
        🎄 {family.name}
      </Link>
      <div className="flex items-center gap-4 text-sm text-snow/85">
        {family.kidView && (
          <span className="text-xs text-snow/60" title="Vista dos miúdos: sem spoilers">
            🧝 modo miúdos
          </span>
        )}
        <Countdown />
        <form action={logout}>
          <button className="rounded-full border border-snow/25 px-3 py-1 text-xs text-snow/70 hover:border-snow/60 hover:text-snow">
            Sair
          </button>
        </form>
      </div>
    </header>
  );
}
