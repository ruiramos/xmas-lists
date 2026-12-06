import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Overview } from "@/components/Overview";
import { loadFamily } from "@/lib/data";
import { requireFamily } from "@/lib/session";

export const metadata: Metadata = { title: "Resumo 📋" };

export default async function OverviewPage() {
  const family = await requireFamily();
  // The whole point is who's giving what, so kids get sent back to the lists.
  if (family.kidView) redirect("/");
  const { kids, items } = await loadFamily(family.sheetId);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <Link href="/" className="text-sm font-semibold text-snow/70 hover:text-snow">
        ← Todos os pequenos
      </Link>
      <section className="mt-4 mb-8 text-center">
        <h1 className="font-display text-5xl font-bold text-gold-2 drop-shadow-[0_3px_0_rgba(0,0,0,0.45)] sm:text-7xl">
          Ponto da situação
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-lg text-snow/85">
          Todas as prendas de todos os pequenos, e quem trata de quê. 📋
        </p>
      </section>
      <Overview kids={kids} items={items} />
    </main>
  );
}
