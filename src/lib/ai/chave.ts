import "server-only";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Chave da API da Anthropic usada na leitura de contas.
 * Ordem: variável de ambiente ANTHROPIC_API_KEY (servidor) → chave cadastrada em Configurações,
 * guardada cifrada (AES-256-GCM) com uma chave derivada de SESSION_SECRET. A chave nunca volta para o navegador.
 */
const CHAVE_CFG = "integracao_anthropic";

function cifra() {
  const segredo = process.env.SESSION_SECRET;
  if (!segredo || segredo.length < 16) throw new Error("SESSION_SECRET ausente: não é possível guardar a chave com segurança.");
  return crypto.createHash("sha256").update(`${segredo}:anthropic-api-key`).digest();
}

function cifrar(texto: string) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", cifra(), iv);
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return { iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), dados: dados.toString("base64") };
}

function decifrar(v: { iv: string; tag: string; dados: string }) {
  const d = crypto.createDecipheriv("aes-256-gcm", cifra(), Buffer.from(v.iv, "base64"));
  d.setAuthTag(Buffer.from(v.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(v.dados, "base64")), d.final()]).toString("utf8");
}

type Gravado = { cifrada: { iv: string; tag: string; dados: string }; final: string };

async function lerGravado(): Promise<Gravado | null> {
  const [r] = await db.select().from(schema.configuracoes).where(eq(schema.configuracoes.chave, CHAVE_CFG));
  return (r?.valor as Gravado | undefined) ?? null;
}

export async function obterChaveAnthropic(): Promise<string | null> {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  const g = await lerGravado();
  if (!g) return null;
  try {
    return decifrar(g.cifrada);
  } catch {
    return null; // SESSION_SECRET mudou: a chave precisa ser cadastrada de novo
  }
}

export async function statusChaveAnthropic(): Promise<{ fonte: "ambiente" | "configuracoes" | null; final: string | null; ilegivel?: boolean }> {
  if (process.env.ANTHROPIC_API_KEY) return { fonte: "ambiente", final: process.env.ANTHROPIC_API_KEY.slice(-4) };
  const g = await lerGravado();
  if (!g) return { fonte: null, final: null };
  const legivel = (await obterChaveAnthropic()) != null;
  return { fonte: legivel ? "configuracoes" : null, final: g.final, ilegivel: !legivel };
}

export async function gravarChaveAnthropic(chave: string) {
  const valor: Gravado = { cifrada: cifrar(chave), final: chave.slice(-4) };
  await db
    .insert(schema.configuracoes)
    .values({ chave: CHAVE_CFG, valor: valor as never })
    .onConflictDoUpdate({ target: schema.configuracoes.chave, set: { valor: valor as never, atualizadoEm: new Date() } });
}

export async function removerChaveAnthropic() {
  await db.delete(schema.configuracoes).where(eq(schema.configuracoes.chave, CHAVE_CFG));
}
