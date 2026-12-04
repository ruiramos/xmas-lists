"use client";

import { useActionState } from "react";
import { login } from "@/app/actions";

export function LoginForm({ initialError }: { initialError?: string }) {
  const [state, action, pending] = useActionState(login, null);
  const error = state && !state.ok ? state.error : initialError;

  return (
    <form action={action} className="flex flex-col gap-3">
      <label htmlFor="passphrase" className="font-display text-2xl font-bold text-pine">
        Qual é a palavra secreta?
      </label>
      <input
        id="passphrase"
        name="passphrase"
        type="password"
        autoComplete="current-password"
        autoFocus
        required
        placeholder="🤫 sussurra-a aos duendes"
        className="rounded-xl border-2 border-pine/30 bg-white px-4 py-3 text-lg text-ink outline-none focus:border-pine"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-holly px-4 py-3 text-lg font-extrabold text-white shadow-[0_5px_0_#7d0a1d] transition hover:bg-holly-2 active:translate-y-1 active:shadow-[0_1px_0_#7d0a1d] disabled:opacity-60"
      >
        {pending ? "A confirmar com o Pai Natal… 🦌" : "Abrir as listas 🎄"}
      </button>
      {error && <p className="text-center font-bold text-holly">{error}</p>}
    </form>
  );
}
