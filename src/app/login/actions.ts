"use server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { criarSessao, encerrarSessao, auditar } from "@/lib/session";

export async function entrar(_: unknown, fd: FormData): Promise<{ erro?: string }> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const senha = String(fd.get("senha") ?? "");
  if (!email || !senha) return { erro: "Informe e-mail e senha." };
  const [u] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.email, email));
  if (!u || !u.ativo || !(await bcrypt.compare(senha, u.senhaHash))) {
    await auditar(u?.id ?? null, "login_falhou", "usuario", u?.id ?? null, { email });
    return { erro: "E-mail ou senha inválidos." };
  }
  await criarSessao({ uid: u.id, nome: u.nome, perfil: u.perfil });
  await auditar(u.id, "login", "usuario", u.id);
  redirect("/");
}

export async function sair() {
  await encerrarSessao();
  redirect("/login");
}
