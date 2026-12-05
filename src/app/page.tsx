import Link from "next/link";
import { forViewer, loadFamily } from "@/lib/data";
import { FamilyHeader } from "@/components/FamilyHeader";
import { LoginScreen } from "@/components/LoginScreen";
import { getFamily } from "@/lib/session";

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const family = await getFamily();
  if (!family) {
    const { bad } = await searchParams;
    return <LoginScreen bad={!!bad} />;
  }
  const { kids, items } = forViewer(await loadFamily(family.sheetId), family);

  return (
    <>
      <FamilyHeader family={family} />
      <main className="mx-auto w-full max-w-6xl px-4 py-8">
        <section className="mb-10 text-center">
          <h1 className="font-display text-5xl font-bold text-gold-2 drop-shadow-[0_3px_0_rgba(0,0,0,0.45)] sm:text-7xl">
            Querido Pai Natal…
          </h1>
          {family.kidView ? (
            <p className="mx-auto mt-4 max-w-xl text-lg text-snow/85">
              Aqui estão as cartas de toda a gente para o Pai Natal. Espreita as listas dos manos e
              dos primos. Os duendes já estão a tomar notas! 🧝
            </p>
          ) : (
            <p className="mx-auto mt-4 max-w-xl text-lg text-snow/85">
              Escolhe um dos pequenos, encontra algo com que andem a sonhar e põe lá o teu nome para
              ninguém comprar o mesmo. 🤫 Os pais prometem não espreitar. Muito.
            </p>
          )}
        </section>

        {kids.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {kids.map((kid) => {
              const theirs = items.filter((it) => it.kid === kid.slug);
              const taken = theirs.filter((it) => it.claim).length;
              const left = theirs.length - taken;
              const pct = theirs.length ? Math.round((taken / theirs.length) * 100) : 0;
              return (
                <Link
                  key={kid.slug}
                  href={`/${kid.slug}`}
                  className="gift-card ribbon group block p-6 pt-8"
                >
                  <div className="relative z-[1] flex items-center gap-4">
                    <span className="text-7xl">
                      {kid.emoji}
                    </span>
                    <div>
                      <h2 className="font-display text-4xl font-bold text-pine">{kid.name}</h2>
                      {kid.age && <p className="text-sm font-semibold text-ink/60">{kid.age} anos</p>}
                    </div>
                  </div>
                  {kid.intro && <p className="relative z-[1] mt-4 italic text-ink/75">“{kid.intro}”</p>}
                  {family.kidView ? (
                    // No progress bar for kids: it would give away how much is already bought.
                    <p className="relative z-[1] mt-5 text-sm font-bold text-ink/70">
                      {theirs.length === 0
                        ? "Ainda a escrever a carta ✏️"
                        : theirs.length === 1
                          ? "1 desejo na carta 🌟"
                          : `${theirs.length} desejos na carta 🌟`}
                    </p>
                  ) : (
                  <div className="relative z-[1] mt-5">
                    <div className="h-4 overflow-hidden rounded-full bg-ink/10">
                      <div className="candy-cane h-full rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-2 text-sm font-bold text-ink/70">
                      {theirs.length === 0
                        ? "Ainda a escrever a carta ✏️"
                        : left === 0
                          ? `Todos os ${theirs.length} desejos tratados! 🎉`
                          : `${left} de ${theirs.length} desejos ainda por oferecer`}
                    </p>
                  </div>
                  )}
                  <p className="relative z-[1] mt-4 font-extrabold text-holly group-hover:underline">
                    Abrir a lista de {kid.name} →
                  </p>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}

function EmptyState() {
  return (
    <div className="gift-card ribbon mx-auto max-w-lg p-8 text-center">
      <p className="relative z-[1] text-5xl">📭</p>
      <p className="relative z-[1] mt-3 font-display text-3xl font-bold text-pine">Ainda não há cartas!</p>
      <p className="relative z-[1] mt-2 text-ink/70">
        Adiciona os miúdos ao separador <b>Kids</b> da folha de cálculo e eles aparecem aqui.
      </p>
    </div>
  );
}
