"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-20 text-center">
      <p className="text-7xl">⛄️💥</p>
      <h1 className="mt-4 font-display text-4xl font-bold text-gold-2">Os duendes tropeçaram em alguma coisa</h1>
      <p className="mt-3 text-snow/80">
        Provavelmente um soluço ao falar com a folha de cálculo. Tenta outra vez daqui a pouco.
      </p>
      {process.env.NODE_ENV !== "production" && (
        <pre className="mt-4 whitespace-pre-wrap rounded-lg bg-black/40 p-3 text-left text-xs text-snow/70">
          {error.message}
        </pre>
      )}
      <button
        onClick={reset}
        className="mt-6 rounded-xl bg-holly px-5 py-3 font-extrabold text-white hover:bg-holly-2"
      >
        Tentar outra vez
      </button>
    </main>
  );
}
