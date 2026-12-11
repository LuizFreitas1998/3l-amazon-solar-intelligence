"use server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { criarSessao, encerrarSessao, auditar } from "@/lib/session";

// Limite simples contra tentativa de senha por força bruta (por e-mail, em memória do processo).
const TENTATIVAS_MAX = 5;
const JANELA_MS = 15 * 60 * 1000;
const falhas = new Map<string, { n: number; desde: number }>();

export async function entrar(_: unknown, fd: FormData): Promise<{ erro?: string; email?: string }> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const senha = String(fd.get("senha") ?? "");
  if (!email || !senha) return { erro: "Informe e-mail e senha.", email };
  const f = falhas.get(email);
  if (f && Date.now() - f.desde > JANELA_MS) falhas.delete(email);
  if ((falhas.get(email)?.n ?? 0) >= TENTATIVAS_MAX)
    return { erro: "Muitas tentativas sem sucesso. Aguarde 15 minutos ou peça ao administrador para redefinir a senha.", email };
  const [u] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.email, email));
  if (!u || !u.ativo || !(await bcrypt.compare(senha, u.senhaHash))) {
    const atual = falhas.get(email) ?? { n: 0, desde: Date.now() };
    falhas.set(email, { n: atual.n + 1, desde: atual.desde });
    await auditar(u?.id ?? null, "login_falhou", "usuario", u?.id ?? null, { email });
    return { erro: "E-mail ou senha inválidos.", email };
  }
  falhas.delete(email);
  await criarSessao({ uid: u.id, nome: u.nome, perfil: u.perfil });
  await auditar(u.id, "login", "usuario", u.id);
  redirect("/");
}

export async function sair() {
  await encerrarSessao();
  redirect("/login");
}
