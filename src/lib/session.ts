import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pode, type Modulo } from "./permissions";

const COOKIE = "solar_sessao";
const DURACAO_S = 60 * 60 * 12;

function chave() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET ausente ou curto demais.");
  return new TextEncoder().encode(s);
}

export interface Sessao {
  uid: number;
  nome: string;
  perfil: string;
}

export async function criarSessao(s: Sessao) {
  const token = await new SignJWT({ ...s })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${DURACAO_S}s`)
    .sign(chave());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && process.env.SOLAR_OFFLINE !== "1",
    sameSite: "lax",
    path: "/",
    maxAge: DURACAO_S,
  });
}

export async function encerrarSessao() {
  (await cookies()).delete(COOKIE);
}

export async function lerSessao(): Promise<Sessao | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, chave(), { algorithms: ["HS256"] });
    return { uid: Number(payload.uid), nome: String(payload.nome), perfil: String(payload.perfil) };
  } catch {
    return null;
  }
}

/** Exige sessão válida e usuário ativo; opcionalmente exige permissão de módulo. */
export async function exigirSessao(modulo?: Modulo): Promise<Sessao> {
  const s = await lerSessao();
  if (!s) redirect("/login");
  const [u] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.id, s.uid));
  if (!u || !u.ativo) redirect("/login");
  const sessao = { uid: u.id, nome: u.nome, perfil: u.perfil };
  if (modulo && !pode(sessao.perfil, modulo)) redirect("/?negado=" + modulo);
  return sessao;
}

export async function auditar(usuarioId: number | null, acao: string, entidade: string, entidadeId: number | null, detalhes?: unknown) {
  await db.insert(schema.auditoria).values({ usuarioId, acao, entidade, entidadeId, detalhes: (detalhes ?? null) as never });
}
