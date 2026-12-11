import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { lerSessao } from "@/lib/session";
import { pode } from "@/lib/permissions";
import { lerArquivo } from "@/lib/storage";

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await lerSessao();
  if (!s || !pode(s.perfil, "contas")) return new Response("Não autorizado", { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return new Response("Não encontrado", { status: 404 });
  const [c] = await db.select().from(schema.contasEnergia).where(eq(schema.contasEnergia.id, id));
  if (!c?.arquivoCaminho) return new Response("Não encontrado", { status: 404 });
  const buf = await lerArquivo(c.arquivoCaminho);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": c.arquivoMime ?? "application/octet-stream",
      "Content-Disposition": `inline; filename="${encodeURIComponent(c.arquivoNome ?? "conta")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
