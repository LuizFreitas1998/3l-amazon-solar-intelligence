import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

/**
 * Interrompe uma Server Action com uma mensagem para o usuário.
 * Em produção o Next.js oculta o texto de exceções; por isso a mensagem volta
 * para a página de origem em `?erro=` e é exibida pelo aviso do layout.
 */
export async function falharUsuario(msg: string, destino?: string): Promise<never> {
  let alvo = destino ?? "/";
  if (!destino) {
    const ref = (await headers()).get("referer");
    if (ref) {
      try {
        const u = new URL(ref);
        alvo = u.pathname + u.search;
      } catch {}
    }
  }
  const u = new URL(alvo, "http://x");
  u.searchParams.set("erro", msg);
  redirect(u.pathname + u.search);
}

export const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : String(e));
