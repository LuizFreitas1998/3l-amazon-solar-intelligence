"use server";
import bcrypt from "bcryptjs";
import { falharUsuario } from "@/lib/erros";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao, auditar } from "@/lib/session";
import { salvarConfig, lerConfigComercial, lerPremissas } from "@/lib/config";
import { gravarChaveAnthropic, removerChaveAnthropic } from "@/lib/ai/chave";
import { testarChave } from "@/lib/ai/conta";
import { CAMPOS_CUSTOS_INSTALACAO, type ParametrosCustos } from "@/lib/engine/bom";
import { PERFIS } from "@/lib/permissions";
import { parseNum } from "@/lib/format";
import type { BaseComissao } from "@/lib/engine/commissions";

export async function criarUsuario(fd: FormData) {
  const s = await exigirSessao("configuracoes");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const nome = String(fd.get("nome") ?? "").trim();
  const perfil = String(fd.get("perfil"));
  const senha = String(fd.get("senha") ?? "");
  if (!email || !nome || !(perfil in PERFIS)) return falharUsuario("Dados inválidos.");
  if (senha.length < 10) return falharUsuario("A senha deve ter ao menos 10 caracteres.");
  const [u] = await db.insert(schema.usuarios).values({ email, nome, perfil, senhaHash: await bcrypt.hash(senha, 12) }).returning({ id: schema.usuarios.id });
  await auditar(s.uid, "criar", "usuario", u.id, { email, perfil });
  revalidatePath("/configuracoes");
}

export async function alternarUsuario(fd: FormData) {
  const s = await exigirSessao("configuracoes");
  const id = Number(fd.get("id"));
  if (id === s.uid) return falharUsuario("Você não pode desativar o próprio usuário.");
  const [u] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.id, id));
  await db.update(schema.usuarios).set({ ativo: !u.ativo }).where(eq(schema.usuarios.id, id));
  await auditar(s.uid, u.ativo ? "desativar" : "ativar", "usuario", id);
  revalidatePath("/configuracoes");
}

const fr = (fd: FormData, k: string) => parseNum(fd.get(k)) / 100;

export async function salvarComercial(fd: FormData) {
  const s = await exigirSessao("configuracoes");
  const atual = await lerConfigComercial();
  const novo = {
    ...atual,
    margemDesejada: fr(fd, "margemDesejada"),
    margemMinima: fr(fd, "margemMinima"),
    parcelaServicos: fr(fd, "parcelaServicos"),
    contingencia: fr(fd, "contingencia"),
    percentuais: atual.percentuais.map((p, i) => ({ ...p, aliquota: fr(fd, `pct_${i}`) })),
    regrasComissao: [
      {
        nome: String(fd.get("regraNome") || "Padrão vendedor"),
        tipo: "percentual" as const,
        base: String(fd.get("regraBase")) as BaseComissao,
        percentual: fr(fd, "regraPct"),
        valorFixo: 0,
      },
    ],
  };
  const fr01 = [novo.margemDesejada, novo.margemMinima, novo.parcelaServicos, novo.contingencia, novo.regrasComissao[0].percentual, ...novo.percentuais.map((p) => p.aliquota)];
  if (fr01.some((v) => !Number.isFinite(v) || v < 0 || v >= 1 + 1e-9)) return falharUsuario("Percentuais devem ser números entre 0 e 100 %.");
  if (novo.margemMinima > novo.margemDesejada) return falharUsuario("A margem mínima não pode ser maior que a margem desejada.");
  const somaReceita = novo.percentuais.filter((p) => p.base === "receita").reduce((a, p) => a + p.aliquota, 0);
  if (somaReceita + novo.margemDesejada >= 0.95) return falharUsuario("Tributos sobre a receita somados à margem desejada estão altos demais para formar preço.");
  await salvarConfig("comercial", novo);
  await auditar(s.uid, "config_comercial", "configuracao", null, novo);
  revalidatePath("/configuracoes");
}

export async function salvarPremissas(fd: FormData) {
  const s = await exigirSessao("configuracoes");
  const atual = await lerPremissas();
  const novo = {
    ...atual,
    reajusteTarifario: fr(fd, "reajusteTarifario"),
    inflacao: fr(fd, "inflacao"),
    tma: fr(fd, "tma"),
    degradacaoAnual: fr(fd, "degradacaoAnual"),
    degradacaoAno1: fr(fd, "degradacaoAno1"),
    opexAnualPct: fr(fd, "opexAnualPct"),
    fioBPos2028: fr(fd, "fioBPos2028"),
    fatorEmissaoTco2Mwh: parseNum(fd.get("fatorEmissaoTco2Mwh")),
    fonteFatorEmissao: String(fd.get("fonteFatorEmissao") ?? atual.fonteFatorEmissao),
    horizonteAnos: Math.round(parseNum(fd.get("horizonteAnos"))),
  };
  const faixas: [string, number, number, number][] = [
    ["Reajuste tarifário", novo.reajusteTarifario, -0.5, 1],
    ["Inflação", novo.inflacao, -0.5, 1],
    ["TMA", novo.tma, 0, 1],
    ["Degradação anual", novo.degradacaoAnual, 0, 0.1],
    ["Degradação do 1º ano", novo.degradacaoAno1, 0, 0.1],
    ["O&M anual", novo.opexAnualPct, 0, 0.2],
    ["Fio B após 2028", novo.fioBPos2028, 0, 1],
    ["Fator de emissão", novo.fatorEmissaoTco2Mwh, 0, 2],
    ["Horizonte (anos)", novo.horizonteAnos, 1, 50],
  ];
  for (const [nome, v, min, max] of faixas)
    if (!Number.isFinite(v) || v < min || v > max) return falharUsuario(`${nome}: valor fora da faixa permitida.`);
  await salvarConfig("premissas", novo);
  await auditar(s.uid, "config_premissas", "configuracao", null, novo);
  revalidatePath("/configuracoes");
}

export async function salvarTextos(fd: FormData) {
  const s = await exigirSessao("configuracoes");
  const novo = { institucional: String(fd.get("institucional") ?? ""), garantiaInstalacaoAnos: parseNum(fd.get("garantiaInstalacaoAnos")) || 1 };
  await salvarConfig("textos", novo);
  await auditar(s.uid, "config_textos", "configuracao", null);
  revalidatePath("/configuracoes");
}

export async function salvarCustosInstalacao(fd: FormData) {
  const s = await exigirSessao("configuracoes");
  const valores = {} as ParametrosCustos;
  for (const c of CAMPOS_CUSTOS_INSTALACAO) {
    const bruto = parseNum(fd.get(c.chave));
    const v = c.percentual ? bruto / 100 : bruto;
    if (!Number.isFinite(v) || v < 0) return falharUsuario(`${c.rotulo}: informe um valor zero ou positivo.`);
    if (c.percentual && v >= 1) return falharUsuario(`${c.rotulo}: o percentual deve ser menor que 100 %.`);
    valores[c.chave] = v;
  }
  if (!Object.values(valores).some((v) => v > 0)) return falharUsuario("Informe ao menos um custo de instalação.");
  const novo = { valores, origem: "usuario" as const };
  await salvarConfig("custos_instalacao", novo);
  await auditar(s.uid, "config_custos_instalacao", "configuracao", null, novo);
  revalidatePath("/configuracoes");
}

export async function salvarChaveIA(fd: FormData) {
  const s = await exigirSessao("configuracoes");
  const chave = String(fd.get("chave") ?? "").trim();
  if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(chave)) return falharUsuario("Cole a chave completa da Anthropic (começa com sk-ant-).");
  const problema = await testarChave(chave);
  if (problema) return falharUsuario(problema);
  await gravarChaveAnthropic(chave);
  await auditar(s.uid, "config_chave_ia", "configuracao", null, { final: chave.slice(-4) });
  revalidatePath("/configuracoes");
}

export async function removerChaveIA() {
  const s = await exigirSessao("configuracoes");
  await removerChaveAnthropic();
  await auditar(s.uid, "remover_chave_ia", "configuracao", null);
  revalidatePath("/configuracoes");
}
