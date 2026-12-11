import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

const RAIZ = path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR ?? "./storage");
export const TIPOS_PERMITIDOS = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];
export const TAMANHO_MAX = 15 * 1024 * 1024;

/**
 * Guarda o documento original no banco (tabela `arquivos`) e devolve a referência "db:<id>".
 * O nome original fica só na conta. Referências antigas (caminho em disco) continuam legíveis.
 */
export async function guardarArquivo(pasta: string, f: File) {
  if (!TIPOS_PERMITIDOS.includes(f.type)) throw new Error("Formato não suportado. Envie PDF, JPG, PNG ou WEBP.");
  if (f.size > TAMANHO_MAX) throw new Error("Arquivo acima de 15 MB.");
  const id = crypto.randomUUID();
  await db.insert(schema.arquivos).values({ id, pasta, mime: f.type, tamanho: f.size, dados: Buffer.from(await f.arrayBuffer()) });
  return `db:${id}`;
}

export async function lerArquivo(ref: string): Promise<Buffer> {
  if (ref.startsWith("db:")) {
    const [a] = await db.select().from(schema.arquivos).where(eq(schema.arquivos.id, ref.slice(3)));
    if (!a) throw new Error("Arquivo não encontrado.");
    return a.dados;
  }
  const abs = path.resolve(/*turbopackIgnore: true*/ RAIZ, ref);
  if (!abs.startsWith(RAIZ + path.sep)) throw new Error("Caminho inválido.");
  return readFile(abs);
}
