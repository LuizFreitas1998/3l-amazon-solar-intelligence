"use server";
import { redirect } from "next/navigation";
import { falharUsuario, mensagemDe } from "@/lib/erros";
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

function problemaDados(d: DadosConta, validar: boolean): string | null {
  const nums = Object.entries(d).filter(([, v]) => typeof v === "number") as [string, number][];
  if (nums.some(([, v]) => v < 0) || d.historico.some((v) => v < 0)) return "Valores da conta não podem ser negativos.";
  if (validar && !(d.historico.some((v) => v > 0) || ((d as unknown as Record<string, number>).consumoMes ?? 0) > 0))
    return "Para validar, informe o consumo do mês ou o histórico de consumo.";
  return null;
}

export async function criarConta(fd: FormData) {
  const s = await exigirSessao("contas");
  const clienteId = Number(fd.get("clienteId"));
  if (!clienteId) return falharUsuario("Selecione o cliente.");
  const dados = lerDados(fd);
  const prob = problemaDados(dados, false);
  if (prob) return falharUsuario(prob);
  const arquivo = fd.get("arquivo");
  let caminho: string | null = null;
  let nome: string | null = null;
  let mime: string | null = null;
  if (arquivo instanceof File && arquivo.size > 0) {
    try {
      caminho = await guardarArquivo("contas", arquivo);
    } catch (e) {
      return falharUsuario(mensagemDe(e));
    }
    nome = arquivo.name;
    mime = arquivo.type;
  }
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
  if (fd.get("lerIA") === "on" && caminho && mime) {
    if (!(await iaDisponivel())) return falharUsuario("Conta salva, mas a leitura por IA está indisponível: cadastre a chave em Configurações → Integrações.", `/contas/${c.id}`);
    try {
      await aplicarLeituraIA(c.id, s.uid, caminho, mime, dados.referencia ?? null);
    } catch (e) {
      return falharUsuario(`Conta salva, mas a leitura por IA falhou: ${mensagemDe(e)} Preencha ou tente “Ler com IA” de novo.`, `/contas/${c.id}`);
    }
  }
  redirect(`/contas/${c.id}`);
}

export async function salvarConta(fd: FormData) {
  const s = await exigirSessao("contas");
  const id = Number(fd.get("id"));
  const dados = lerDados(fd);
  const validar = fd.get("acao") === "validar";
  if (!Number.isSafeInteger(id) || id <= 0) return falharUsuario("Conta inválida.");
  const prob = problemaDados(dados, validar);
  if (prob) return falharUsuario(prob);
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
  if (!(await iaDisponivel())) return falharUsuario("Leitura por IA indisponível: cadastre a chave da Anthropic em Configurações → Integrações.");
  const [c] = await db.select().from(schema.contasEnergia).where(eq(schema.contasEnergia.id, id));
  if (!c?.arquivoCaminho || !c.arquivoMime) return falharUsuario("A conta não tem documento anexado.");
  try {
    await aplicarLeituraIA(id, s.uid, c.arquivoCaminho, c.arquivoMime, c.referencia);
  } catch (e) {
    return falharUsuario(mensagemDe(e));
  }
  revalidatePath(`/contas/${id}`);
}

async function aplicarLeituraIA(id: number, uid: number, caminho: string, mime: string, referenciaAtual: string | null) {
  const buf = await lerArquivo(caminho);
  const { dados, confianca } = await extrairContaComIA(buf, mime);
  await db
    .update(schema.contasEnergia)
    .set({ dados: dados as never, confianca: confianca as never, origem: "ia", status: "pendente_validacao", referencia: dados.referencia ?? referenciaAtual })
    .where(eq(schema.contasEnergia.id, id));
  await auditar(uid, "extrair_ia", "conta_energia", id);
}
