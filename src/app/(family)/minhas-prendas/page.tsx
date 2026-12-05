import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MyPresents } from "@/components/MyPresents";
import { loadFamily } from "@/lib/data";
import { requireFamily } from "@/lib/session";

export const metadata: Metadata = { title: "As minhas prendas 🎁" };

export default async function MyPresentsPage() {
  const family = await requireFamily();
  // Kids would see who's giving what here, so the page is grown-ups only.
  if (family.kidView) redirect("/");
  const { kids, items } = await loadFamily(family.sheetId);
  // The gifter's name only lives in their browser, so send every claimed present and every
  // shared one with contributors (both already visible on the kids' pages) and filter on the client.
  const claimed = items.filter((i) => i.claim || i.contributors.length > 0);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <Link href="/" className="text-sm font-semibold text-snow/70 hover:text-snow">
        ← Todos os pequenos
      </Link>
      <section className="mt-4 mb-8 text-center">
        <h1 className="font-display text-5xl font-bold text-gold-2 drop-shadow-[0_3px_0_rgba(0,0,0,0.45)] sm:text-7xl">
          As minhas prendas
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-lg text-snow/85">
          A tua lista de compras para o Pai Natal. 🛷
        </p>
      </section>
      <MyPresents kids={kids} items={claimed} />
    </main>
  );
}
