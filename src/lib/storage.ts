import "server-only";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const RAIZ = path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR ?? "./storage");
export const TIPOS_PERMITIDOS = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];
export const TAMANHO_MAX = 15 * 1024 * 1024;

/** Guarda o documento original com nome aleatório (o nome original fica só no banco). */
export async function guardarArquivo(pasta: string, f: File) {
  if (!TIPOS_PERMITIDOS.includes(f.type)) throw new Error("Formato não suportado. Envie PDF, JPG, PNG ou WEBP.");
  if (f.size > TAMANHO_MAX) throw new Error("Arquivo acima de 15 MB.");
  const dir = path.join(/*turbopackIgnore: true*/ RAIZ, pasta);
  await mkdir(dir, { recursive: true });
  const ext = { "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/heic": ".heic" }[f.type] ?? "";
  const nome = crypto.randomUUID() + ext;
  await writeFile(path.join(dir, nome), Buffer.from(await f.arrayBuffer()));
  return path.join(pasta, nome);
}

export async function lerArquivo(relativo: string) {
  const abs = path.resolve(/*turbopackIgnore: true*/ RAIZ, relativo);
  if (!abs.startsWith(RAIZ + path.sep)) throw new Error("Caminho inválido.");
  return readFile(abs);
}
