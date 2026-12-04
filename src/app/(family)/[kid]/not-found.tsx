import Link from "next/link";

export default function KidNotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-20 text-center">
      <p className="text-7xl">🦌❓</p>
      <h1 className="mt-4 font-display text-4xl font-bold text-gold-2">O Rudolfo não encontra essa lista</h1>
      <Link href="/" className="mt-6 inline-block font-bold text-snow underline">
        Voltar a todas as listas
      </Link>
    </main>
  );
}
