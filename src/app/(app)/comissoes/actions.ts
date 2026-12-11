"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao, auditar } from "@/lib/session";
import { comissaoLiberada, estorno } from "@/lib/engine/commissions";
import { parseNum } from "@/lib/format";

export async function atualizarComissao(fd: FormData) {
  const s = await exigirSessao("comissoes_todas");
  const id = Number(fd.get("id"));
  const acao = String(fd.get("acao"));
  const [c] = await db.select({ c: schema.comissoes, preco: schema.propostas.precificacao }).from(schema.comissoes).innerJoin(schema.propostas, eq(schema.propostas.id, schema.comissoes.propostaId)).where(eq(schema.comissoes.id, id));
  if (!c) throw new Error("Comissão não encontrada.");
  const preco = (c.preco as { precoFinal: number } | null)?.precoFinal ?? 0;
  let upd: Partial<typeof schema.comissoes.$inferInsert> = {};
  if (acao === "contrato") upd = { status: "contrato_assinado" };
  if (acao === "provisionar") upd = { status: "provisionada" };
  if (acao === "recebimento") {
    const recebido = parseNum(fd.get("recebido"));
    if (!Number.isFinite(recebido)) throw new Error("Informe o valor recebido do cliente.");
    const lib = comissaoLiberada({ comissao: c.c.valor, preco, recebido, pago: c.c.valorPago });
    upd = { valorRecebidoCliente: recebido, status: lib.aPagar > 0 ? "liberada" : c.c.status };
  }
  if (acao === "pagar") {
    const lib = comissaoLiberada({ comissao: c.c.valor, preco, recebido: c.c.valorRecebidoCliente, pago: c.c.valorPago });
    const pago = c.c.valorPago + lib.aPagar;
    upd = { valorPago: pago, status: pago >= c.c.valor - 0.005 ? "paga" : "parcialmente_paga" };
  }
  if (acao === "cancelar") {
    const retido = parseNum(fd.get("retido")) / 100;
    const devolver = estorno({ pago: c.c.valorPago, percentualRetido: Number.isFinite(retido) ? retido : 0 });
    upd = { status: "cancelada", valorPago: c.c.valorPago - devolver };
  }
  await db.update(schema.comissoes).set({ ...upd, atualizadoEm: new Date() }).where(eq(schema.comissoes.id, id));
  await auditar(s.uid, `comissao_${acao}`, "comissao", id, upd);
  revalidatePath("/comissoes");
}
