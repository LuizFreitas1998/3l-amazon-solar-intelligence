"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao, auditar } from "@/lib/session";
import { salvarConfig, lerConfigComercial, lerPremissas } from "@/lib/config";
import { PERFIS } from "@/lib/permissions";
import { parseNum } from "@/lib/format";
import type { BaseComissao } from "@/lib/engine/commissions";

export async function criarUsuario(fd: FormData) {
  const s = await exigirSessao("configuracoes");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const nome = String(fd.get("nome") ?? "").trim();
  const perfil = String(fd.get("perfil"));
  const senha = String(fd.get("senha") ?? "");
  if (!email || !nome || !(perfil in PERFIS)) throw new Error("Dados inválidos.");
  if (senha.length < 10) throw new Error("A senha deve ter ao menos 10 caracteres.");
  const [u] = await db.insert(schema.usuarios).values({ email, nome, perfil, senhaHash: await bcrypt.hash(senha, 12) }).returning({ id: schema.usuarios.id });
  await auditar(s.uid, "criar", "usuario", u.id, { email, perfil });
  revalidatePath("/configuracoes");
}

export async function alternarUsuario(fd: FormData) {
  const s = await exigirSessao("configuracoes");
  const id = Number(fd.get("id"));
  if (id === s.uid) throw new Error("Você não pode desativar o próprio usuário.");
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
  if ([novo.margemDesejada, novo.margemMinima, novo.parcelaServicos, novo.contingencia].some((v) => !Number.isFinite(v))) throw new Error("Valores inválidos.");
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
    horizonteAnos: Math.min(30, Math.max(1, Math.round(parseNum(fd.get("horizonteAnos"))))),
  };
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
