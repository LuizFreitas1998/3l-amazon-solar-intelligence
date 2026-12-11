"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao, auditar } from "@/lib/session";
import { guardarArquivo, lerArquivo } from "@/lib/storage";
import { CAMPOS_CONTA, type DadosConta } from "@/lib/domain";
import { parseNum } from "@/lib/format";
import { extrairContaComIA, iaDisponivel } from "@/lib/ai/conta";

function lerDados(fd: FormData): DadosConta {
  const d: DadosConta = { historico: [] };
  for (const c of CAMPOS_CONTA) {
    const raw = fd.get(c.chave);
    if (raw == null || String(raw).trim() === "") continue;
    if (c.tipo === "texto") (d as unknown as Record<string, unknown>)[c.chave] = String(raw).trim();
    else {
      let v = parseNum(raw);
      if (c.tipo === "percentual") v = v / 100;
      if (Number.isFinite(v)) (d as unknown as Record<string, unknown>)[c.chave] = v;
    }
  }
  d.historico = Array.from({ length: 12 }, (_, i) => parseNum(fd.get(`hist_${i}`)));
  d.historico = d.historico.map((v) => (Number.isFinite(v) ? v : 0));
  d.historicoMeses = Array.from({ length: 12 }, (_, i) => String(fd.get(`histMes_${i}`) ?? ""));
  return d;
}

export async function criarConta(fd: FormData) {
  const s = await exigirSessao("contas");
  const clienteId = Number(fd.get("clienteId"));
  if (!clienteId) throw new Error("Selecione o cliente.");
  const arquivo = fd.get("arquivo");
  let caminho: string | null = null;
  let nome: string | null = null;
  let mime: string | null = null;
  if (arquivo instanceof File && arquivo.size > 0) {
    caminho = await guardarArquivo("contas", arquivo);
    nome = arquivo.name;
    mime = arquivo.type;
  }
  const dados = lerDados(fd);
  const [c] = await db
    .insert(schema.contasEnergia)
    .values({
      clienteId,
      ucId: Number(fd.get("ucId")) || null,
      referencia: dados.referencia ?? null,
      arquivoNome: nome,
      arquivoCaminho: caminho,
      arquivoMime: mime,
      dados: dados as never,
      origem: "manual",
    })
    .returning({ id: schema.contasEnergia.id });
  await auditar(s.uid, "criar", "conta_energia", c.id);
  redirect(`/contas/${c.id}`);
}

export async function salvarConta(fd: FormData) {
  const s = await exigirSessao("contas");
  const id = Number(fd.get("id"));
  const dados = lerDados(fd);
  const validar = fd.get("acao") === "validar";
  await db
    .update(schema.contasEnergia)
    .set({
      dados: dados as never,
      referencia: dados.referencia ?? null,
      ...(validar ? { status: "validada", validadoPorId: s.uid, validadoEm: new Date() } : { status: "pendente_validacao" }),
    })
    .where(eq(schema.contasEnergia.id, id));
  await auditar(s.uid, validar ? "validar" : "corrigir", "conta_energia", id, dados);
  revalidatePath(`/contas/${id}`);
}

export async function lerComIA(fd: FormData) {
  const s = await exigirSessao("contas");
  const id = Number(fd.get("id"));
  if (!iaDisponivel()) throw new Error("Leitura por IA indisponível: configure ANTHROPIC_API_KEY.");
  const [c] = await db.select().from(schema.contasEnergia).where(eq(schema.contasEnergia.id, id));
  if (!c?.arquivoCaminho || !c.arquivoMime) throw new Error("A conta não tem documento anexado.");
  const buf = await lerArquivo(c.arquivoCaminho);
  const { dados, confianca } = await extrairContaComIA(buf, c.arquivoMime);
  await db
    .update(schema.contasEnergia)
    .set({ dados: dados as never, confianca: confianca as never, origem: "ia", status: "pendente_validacao", referencia: dados.referencia ?? c.referencia })
    .where(eq(schema.contasEnergia.id, id));
  await auditar(s.uid, "extrair_ia", "conta_energia", id);
  revalidatePath(`/contas/${id}`);
}
