"use server";
import { revalidatePath } from "next/cache";
import { falharUsuario } from "@/lib/erros";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao, auditar } from "@/lib/session";
import { parseNum } from "@/lib/format";

const CAMPOS_ESPEC = ["potenciaWp", "areaM2", "voc", "isc", "vmp", "imp", "coefVoc", "eficiencia", "potenciaKw", "mppts", "vmaxDc", "mpptMin", "mpptMax", "imaxMppt", "capacidadeKwh", "tensaoV", "ciclos"];

export async function salvarEquipamento(fd: FormData) {
  const s = await exigirSessao("equipamentos");
  const id = Number(fd.get("id")) || null;
  const esp: Record<string, number> = {};
  for (const k of CAMPOS_ESPEC) {
    const v = parseNum(fd.get(k));
    if (Number.isFinite(v)) esp[k] = v;
  }
  const preco = parseNum(fd.get("precoCusto"));
  const valores = {
    tipo: String(fd.get("tipo")),
    fabricante: String(fd.get("fabricante") ?? "").trim(),
    modelo: String(fd.get("modelo") ?? "").trim(),
    sku: String(fd.get("sku") ?? "").trim() || null,
    fornecedor: String(fd.get("fornecedor") ?? "").trim() || null,
    certificacoes: String(fd.get("certificacoes") ?? "").trim() || null,
    especificacoes: esp,
    precoCusto: Number.isFinite(preco) ? preco : 0,
    impostosPct: (parseNum(fd.get("impostosPct")) || 0) / 100,
    fretePct: (parseNum(fd.get("fretePct")) || 0) / 100,
    prazoEntregaDias: Math.round(parseNum(fd.get("prazoEntregaDias"))) || null,
    garantiaAnos: parseNum(fd.get("garantiaAnos")) || null,
    disponivel: fd.get("disponivel") === "on",
    atualizadoEm: new Date(),
  };
  if (Object.values(esp).some((v) => v < 0) || valores.precoCusto < 0 || valores.impostosPct < 0 || valores.fretePct < 0)
    return falharUsuario("Especificações, preço e percentuais não podem ser negativos.");
  if (!valores.fabricante || !valores.modelo) return falharUsuario("Fabricante e modelo são obrigatórios.");
  if (id) {
    const [ant] = await db.select().from(schema.equipamentos).where(eq(schema.equipamentos.id, id));
    await db.update(schema.equipamentos).set(valores).where(eq(schema.equipamentos.id, id));
    if (ant && ant.precoCusto !== valores.precoCusto) await db.insert(schema.historicoPrecos).values({ equipamentoId: id, preco: valores.precoCusto });
    await auditar(s.uid, "atualizar", "equipamento", id, valores);
  } else {
    const [n] = await db.insert(schema.equipamentos).values(valores).returning({ id: schema.equipamentos.id });
    await db.insert(schema.historicoPrecos).values({ equipamentoId: n.id, preco: valores.precoCusto });
    await auditar(s.uid, "criar", "equipamento", n.id);
  }
  revalidatePath("/equipamentos");
}

/** Importa catálogo em CSV (separador ;). Colunas: tipo;fabricante;modelo;sku;fornecedor;preco;garantia_anos;potencia_wp;area_m2;potencia_kw;capacidade_kwh;tensao_v */
export async function importarCsv(fd: FormData) {
  const s = await exigirSessao("equipamentos");
  const f = fd.get("arquivo");
  if (!(f instanceof File) || f.size === 0) return falharUsuario("Selecione um arquivo CSV.");
  const linhas = (await f.text()).split(/\r?\n/).filter((l) => l.trim());
  const cab = linhas.shift()!.split(";").map((c) => c.trim().toLowerCase());
  let n = 0;
  for (const l of linhas) {
    const c = Object.fromEntries(l.split(";").map((v, i) => [cab[i], v.trim()]));
    if (!c.tipo || !c.fabricante || !c.modelo) continue;
    const num = (k: string) => { const v = parseNum(c[k]); return Number.isFinite(v) ? v : undefined; };
    const esp = Object.fromEntries(Object.entries({ potenciaWp: num("potencia_wp"), areaM2: num("area_m2"), potenciaKw: num("potencia_kw"), capacidadeKwh: num("capacidade_kwh"), tensaoV: num("tensao_v") }).filter(([, v]) => v != null));
    const [e] = await db.insert(schema.equipamentos).values({ tipo: c.tipo, fabricante: c.fabricante, modelo: c.modelo, sku: c.sku || null, fornecedor: c.fornecedor || null, precoCusto: num("preco") ?? 0, garantiaAnos: num("garantia_anos") ?? null, especificacoes: esp }).returning({ id: schema.equipamentos.id });
    await db.insert(schema.historicoPrecos).values({ equipamentoId: e.id, preco: num("preco") ?? 0 });
    n++;
  }
  await auditar(s.uid, "importar_csv", "equipamento", null, { linhas: n });
  revalidatePath("/equipamentos");
}
