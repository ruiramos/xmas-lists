import Link from "next/link";
import { notFound } from "next/navigation";
import { ItemCard } from "@/components/ItemCard";
import { forViewer, loadFamily } from "@/lib/data";
import { requireFamily } from "@/lib/session";

export default async function KidPage({ params }: PageProps<"/[kid]">) {
  const { kid: slug } = await params;
  const family = await requireFamily();
  const { kids, items } = forViewer(await loadFamily(family.sheetId), family);
  const kid = kids.find((k) => k.slug === slug);
  if (!kid) notFound();

  // In kid view there are no claims, so everything lands in one list sorted by priority.
  const theirs = items.filter((i) => i.kid === kid.slug);
  const open = theirs.filter((i) => !i.claim).sort((a, b) => b.priority - a.priority);
  const taken = theirs.filter((i) => i.claim);
  const others = kids.filter((k) => k.slug !== kid.slug);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <Link href="/" className="text-sm font-semibold text-snow/70 hover:text-snow">
        ← Todos os pequenos
      </Link>

      <section className="mt-4 mb-10 flex flex-col items-center text-center">
        <span className="text-8xl drop-shadow-[0_6px_10px_rgba(0,0,0,0.5)]">{kid.emoji}</span>
        <h1 className="mt-2 font-display text-5xl font-bold text-gold-2 drop-shadow-[0_3px_0_rgba(0,0,0,0.45)] sm:text-7xl">
          A lista de {kid.name}
        </h1>
        {kid.intro && <p className="mt-3 max-w-xl text-lg italic text-snow/85">“{kid.intro}”</p>}
      </section>

      {theirs.length === 0 && (
        <p className="text-center text-lg text-snow/80">
          {kid.name} ainda está a roer o lápis e a pensar muito bem. Volta daqui a uns dias! ✏️
        </p>
      )}

      {open.length > 0 && (
        <section>
          <SectionTitle>{family.kidView ? "🎁 Os desejos" : "🎁 Ainda na lista"}</SectionTitle>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {open.map((item) => (
              <ItemCard key={item.id} item={item} kidName={kid.name} kidView={family.kidView} />
            ))}
          </div>
        </section>
      )}

      {theirs.length > 0 && open.length === 0 && (
        <p className="mb-8 text-center font-display text-3xl font-bold text-gold-2">
          Todos os desejos estão tratados. Vocês são os maiores. 🎉
        </p>
      )}

      {taken.length > 0 && (
        <section className="mt-14">
          <SectionTitle>✅ Já no saco do Pai Natal</SectionTitle>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {taken.map((item) => (
              <ItemCard key={item.id} item={item} kidName={kid.name} />
            ))}
          </div>
        </section>
      )}

      {others.length > 0 && (
        <nav className="mt-16 flex flex-wrap items-center justify-center gap-3">
          <span className="text-snow/70">Também escreveram ao Pai Natal:</span>
          {others.map((k) => (
            <Link
              key={k.slug}
              href={`/${k.slug}`}
              className="rounded-full bg-paper px-4 py-2 font-bold text-pine shadow transition hover:bg-white"
            >
              {k.emoji} {k.name}
            </Link>
          ))}
        </nav>
      )}
    </main>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-5 flex items-center gap-3 font-display text-3xl font-bold text-snow">
      {children}
      <span className="candy-cane h-1.5 flex-1 rounded-full opacity-70" />
    </h2>
  );
}
