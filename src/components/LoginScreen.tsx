import { LoginForm } from "@/components/LoginForm";

export function LoginScreen({ bad }: { bad?: boolean }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center">
        <div className="mb-2 text-7xl">🎅</div>
        <h1 className="font-display text-5xl font-bold text-gold-2 drop-shadow-[0_3px_0_rgba(0,0,0,0.4)] sm:text-6xl">
          Listas de Natal
        </h1>
        <p className="mt-3 text-snow/80">
          Psst! Estas são as cartas dos miúdos ao Pai Natal. Daqui para a frente, só duendes.
        </p>
      </div>
      <div className="gift-card ribbon p-6 pt-10">
        <div className="relative z-[1]">
          <LoginForm initialError={bad ? "Esse link mágico não funcionou. Experimenta escrever a palavra secreta." : undefined} />
        </div>
      </div>
    </main>
  );
}
