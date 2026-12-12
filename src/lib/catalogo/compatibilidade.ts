/**
 * Verificação de compatibilidade entre itens do orçamento e sugestão de combinações.
 * Quando falta dado técnico, o resultado é "insuficiente" (nunca presume valor de catálogo).
 */
import type { ItemCatalogo, LinhaOrcamento } from "./tipos";
import { precoLinha } from "./orcamento";

export type Nivel = "ok" | "aviso" | "erro" | "insuficiente";
export interface Verificacao {
  nivel: Nivel;
  tema: string;
  texto: string;
}

export interface CondicoesProjeto {
  /** Temperatura ambiente mínima histórica do local (°C). */
  tMinC: number;
  /** Temperatura máxima de célula (°C). */
  tCelulaMaxC: number;
  /** Faixa aceitável da razão CC/CA. */
  razaoMin: number;
  razaoMax: number;
}
export const CONDICOES_PADRAO: CondicoesProjeto = { tMinC: 10, tCelulaMaxC: 70, razaoMin: 0.8, razaoMax: 1.35 };

/** Coeficientes típicos usados só quando o fabricante não informa, sempre sinalizados. */
const COEF_VOC_TIPICO = -0.28; // %/°C (silício cristalino)
const COEF_VMP_TIPICO = -0.36;

const ehInversorRede = (i: ItemCatalogo) => i.categoria === "inversor_ongrid" || i.categoria === "inversor_hibrido";
const ehInversor = (i: ItemCatalogo) => /inversor/.test(i.categoria) || i.categoria === "microinversor";
const normCon = (s?: string) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export interface Arranjo {
  modulosPorString: number;
  strings: number;
  minSerie: number;
  maxSerie: number;
  maxStringsPorMppt: number;
}

/** Limites de série/paralelo de um módulo num inversor. */
export function limitesString(mod: ItemCatalogo, inv: ItemCatalogo, cond: CondicoesProjeto = CONDICOES_PADRAO) {
  const m = mod.esp;
  const i = inv.esp;
  const faltam: string[] = [];
  if (!m.vocV) faltam.push("Voc do módulo");
  if (!m.vmpV) faltam.push("Vmp do módulo");
  if (!m.iscA) faltam.push("Isc do módulo");
  if (!i.tensaoMaxCcV) faltam.push("tensão CC máxima do inversor");
  if (!i.mpptMinV) faltam.push("faixa MPPT do inversor");
  if (!i.correnteMaxMpptA) faltam.push("corrente máxima por MPPT");
  if (faltam.length) return { faltam };
  const estimado = m.coefVocPctC === undefined;
  const cVoc = (m.coefVocPctC ?? COEF_VOC_TIPICO) / 100;
  const vocFrio = m.vocV! * (1 + cVoc * (cond.tMinC - 25));
  const vmpQuente = m.vmpV! * (1 + (COEF_VMP_TIPICO / 100) * (cond.tCelulaMaxC - 25));
  const maxSerie = Math.floor(i.tensaoMaxCcV! / vocFrio);
  const minSerie = Math.ceil(i.mpptMinV! / vmpQuente);
  const maxStringsPorMppt = Math.floor(i.correnteMaxMpptA! / m.iscA!);
  return { faltam, maxSerie, minSerie, maxStringsPorMppt, vocFrio, estimado, nMppt: i.nMppt ?? 1 };
}

/** Procura uma divisão de N módulos em strings iguais dentro dos limites. */
export function arranjar(n: number, lim: { minSerie: number; maxSerie: number; maxStringsPorMppt: number; nMppt: number }): Arranjo | null {
  for (let s = Math.min(lim.maxSerie, n); s >= lim.minSerie; s--) {
    if (n % s) continue;
    const strings = n / s;
    if (strings <= lim.maxStringsPorMppt * lim.nMppt) return { modulosPorString: s, strings, minSerie: lim.minSerie, maxSerie: lim.maxSerie, maxStringsPorMppt: lim.maxStringsPorMppt };
  }
  return null;
}

export function verificarCompatibilidade(linhas: LinhaOrcamento[], cond: CondicoesProjeto = CONDICOES_PADRAO): Verificacao[] {
  const r: Verificacao[] = [];
  const de = (f: (i: ItemCatalogo) => boolean) => linhas.filter((l) => f(l.item));
  const kits = de((i) => i.categoria === "kit");
  const mods = de((i) => i.categoria === "modulo");
  const invs = de(ehInversor);
  const bats = de((i) => i.categoria === "bateria");
  const cons = de((i) => i.categoria === "conector");
  const cabosCc = de((i) => i.categoria === "cabo_cc");
  const ests = de((i) => i.categoria === "estrutura");
  const prots = de((i) => i.categoria === "protecao");
  const fixs = de((i) => i.categoria === "fixacao");

  for (const l of linhas) {
    if (precoLinha(l) === null) r.push({ nivel: "insuficiente", tema: "Preço", texto: `${l.item.descricao}: preço não informado.` });
    else if (l.item.precoStatus !== "confirmado" && l.precoManual === undefined) r.push({ nivel: "aviso", tema: "Preço", texto: `${l.item.descricao}: preço não confirmado na fonte.` });
  }

  if (kits.length && !mods.length && !invs.length) {
    r.push({ nivel: "aviso", tema: "Kit", texto: "Kit completo: a compatibilidade interna é responsabilidade do fornecedor. Confira a ficha do kit." });
    return r;
  }
  if (!mods.length) r.push({ nivel: "erro", tema: "Módulos", texto: "Nenhum módulo fotovoltaico selecionado." });
  if (!invs.length) r.push({ nivel: "erro", tema: "Inversor", texto: "Nenhum inversor selecionado." });
  if (mods.length > 1) r.push({ nivel: "aviso", tema: "Módulos", texto: "Mais de um modelo de módulo: confira a separação por MPPT." });

  const nMod = mods.reduce((s, l) => s + l.quantidade, 0);
  const wp = mods.reduce((s, l) => s + (l.item.esp.potenciaWp ?? 0) * l.quantidade, 0);
  const kwCa = invs.reduce((s, l) => s + (l.item.esp.potenciaKw ?? 0) * l.quantidade, 0);
  if (mods.some((l) => !l.item.esp.potenciaWp)) r.push({ nivel: "insuficiente", tema: "Módulos", texto: "Potência de módulo não informada." });
  if (invs.some((l) => !l.item.esp.potenciaKw)) r.push({ nivel: "insuficiente", tema: "Inversor", texto: "Potência nominal do inversor não informada." });
  if (wp > 0 && kwCa > 0) {
    const razao = wp / 1000 / kwCa;
    const txt = `Razão CC/CA ${razao.toFixed(2).replace(".", ",")} (${(wp / 1000).toFixed(2).replace(".", ",")} kWp / ${kwCa.toFixed(2).replace(".", ",")} kW).`;
    if (razao < cond.razaoMin) r.push({ nivel: "aviso", tema: "Dimensionamento", texto: `${txt} Inversor superdimensionado.` });
    else if (razao > cond.razaoMax) r.push({ nivel: "erro", tema: "Dimensionamento", texto: `${txt} Acima de ${cond.razaoMax.toFixed(2).replace(".", ",")}: risco de perda por limitação e de violar a garantia.` });
    else r.push({ nivel: "ok", tema: "Dimensionamento", texto: txt });
  }

  // Arranjo elétrico (um modelo de módulo e inversores de string iguais).
  const invRede = invs.filter((l) => ehInversorRede(l.item) || l.item.categoria === "inversor_offgrid");
  if (mods.length === 1 && invRede.length === 1 && nMod > 0) {
    const nInv = invRede[0].quantidade;
    const lim = limitesString(mods[0].item, invRede[0].item, cond);
    if (lim.faltam.length) r.push({ nivel: "insuficiente", tema: "Strings", texto: `Não dá para verificar as strings: falta ${lim.faltam.join(", ")}.` });
    else if (lim.maxSerie! < lim.minSerie!) r.push({ nivel: "erro", tema: "Strings", texto: `Módulo incompatível com a faixa de tensão do inversor (mínimo ${lim.minSerie} e máximo ${lim.maxSerie} em série).` });
    else if (lim.maxStringsPorMppt! < 1) r.push({ nivel: "erro", tema: "Strings", texto: "Isc do módulo acima da corrente máxima por MPPT do inversor." });
    else if (nMod % nInv) r.push({ nivel: "aviso", tema: "Strings", texto: `${nMod} módulos não se dividem igualmente entre ${nInv} inversores.` });
    else {
      const a = arranjar(nMod / nInv, { minSerie: lim.minSerie!, maxSerie: lim.maxSerie!, maxStringsPorMppt: lim.maxStringsPorMppt!, nMppt: lim.nMppt! });
      const obs = lim.estimado ? " (coeficiente de temperatura não informado: usado valor típico −0,28 %/°C)" : "";
      if (a) r.push({ nivel: lim.estimado ? "aviso" : "ok", tema: "Strings", texto: `${a.strings} string(s) de ${a.modulosPorString} módulos por inversor; série permitida ${a.minSerie} a ${a.maxSerie}${obs}.` });
      else r.push({ nivel: "erro", tema: "Strings", texto: `Não há divisão de ${nMod / nInv} módulos em strings iguais entre ${lim.minSerie} e ${lim.maxSerie} em série com até ${lim.maxStringsPorMppt! * lim.nMppt!} strings.` });
    }
  }

  // Conectores.
  const conMod = normCon(mods[0]?.item.esp.conector);
  if (mods.length && !cons.length) r.push({ nivel: "aviso", tema: "Conectores", texto: "Nenhum conector ou adaptador no orçamento." });
  else if (conMod && cons.length) {
    const dif = cons.filter((l) => l.item.esp.conector && normCon(l.item.esp.conector) !== conMod);
    if (dif.length) r.push({ nivel: "erro", tema: "Conectores", texto: `Conector do módulo (${mods[0].item.esp.conector}) diferente de: ${dif.map((l) => l.item.descricao).join(", ")}.` });
    else if (cons.some((l) => !l.item.esp.conector)) r.push({ nivel: "insuficiente", tema: "Conectores", texto: "Tipo de conector não informado em algum item." });
    else r.push({ nivel: "ok", tema: "Conectores", texto: `Conectores compatíveis (${mods[0].item.esp.conector}).` });
  } else if (mods.length && cons.length) r.push({ nivel: "insuficiente", tema: "Conectores", texto: "Tipo de conector do módulo não informado." });

  // Cabos CC.
  if (mods.length && !cabosCc.length) r.push({ nivel: "aviso", tema: "Cabos", texto: "Nenhum cabo solar CC no orçamento." });
  for (const l of cabosCc) {
    if (!l.item.esp.secaoMm2) r.push({ nivel: "insuficiente", tema: "Cabos", texto: `${l.item.descricao}: seção não informada.` });
    else if (l.item.esp.secaoMm2 < 4) r.push({ nivel: "aviso", tema: "Cabos", texto: `${l.item.descricao}: seção ${l.item.esp.secaoMm2} mm², abaixo do usual (4 mm²) para strings.` });
    else r.push({ nivel: "ok", tema: "Cabos", texto: `${l.item.descricao}: ${l.item.esp.secaoMm2} mm². Confira a queda de tensão pelo comprimento real.` });
  }

  // Estrutura.
  if (mods.length && !ests.length) r.push({ nivel: "aviso", tema: "Estrutura", texto: "Nenhuma estrutura de fixação no orçamento." });
  else if (ests.length && nMod) {
    const cap = ests.reduce((s, l) => s + (l.item.esp.modulosPorConjunto ?? 0) * l.quantidade, 0);
    if (ests.some((l) => !l.item.esp.modulosPorConjunto)) r.push({ nivel: "insuficiente", tema: "Estrutura", texto: "Quantidade de módulos por conjunto não informada: confira a quantidade de estrutura." });
    else if (cap < nMod) r.push({ nivel: "erro", tema: "Estrutura", texto: `Estrutura para ${cap} módulos, mas há ${nMod} módulos.` });
    else r.push({ nivel: "ok", tema: "Estrutura", texto: `Estrutura atende ${cap} módulos.` });
  }

  // Fixadores (grampos, parafusos, ganchos) da estrutura.
  if (ests.length && !fixs.length) r.push({ nivel: "aviso", tema: "Fixadores", texto: "Nenhum fixador (grampos, parafusos, emendas) no orçamento: confira se a estrutura já os inclui." });
  if (ests.length && fixs.length) {
    const fe = new Set(ests.map((l) => l.item.fornecedor));
    const outros = fixs.filter((l) => !fe.has(l.item.fornecedor));
    if (outros.length) r.push({ nivel: "aviso", tema: "Fixadores", texto: `Fixadores de fornecedor diferente da estrutura (${outros.map((l) => l.item.fornecedor).join(", ")}): confirme o perfil e a medida.` });
    else r.push({ nivel: "ok", tema: "Fixadores", texto: "Fixadores do mesmo fornecedor da estrutura." });
  }

  // Baterias.
  const invBat = invs.find((l) => l.item.categoria === "inversor_offgrid" || l.item.categoria === "inversor_hibrido");
  if (invBat && !bats.length) r.push({ nivel: "aviso", tema: "Baterias", texto: "Inversor off grid/híbrido sem bateria no orçamento." });
  if (invBat && bats.length) {
    const vInv = invBat.item.esp.tensaoBateriaV;
    for (const b of bats) {
      const vb = b.item.esp.tensaoV;
      if (!vInv || !vb) r.push({ nivel: "insuficiente", tema: "Baterias", texto: `Tensão de bateria não informada (${!vInv ? "inversor" : b.item.descricao}).` });
      else if (Math.abs(vb - vInv) / vInv > 0.15 && Math.abs((vb * b.quantidade) - vInv) / vInv > 0.15)
        r.push({ nivel: "erro", tema: "Baterias", texto: `${b.item.descricao} (${vb} V) não corresponde à tensão de bateria do inversor (${vInv} V).` });
      else r.push({ nivel: "ok", tema: "Baterias", texto: `${b.item.descricao}: tensão compatível.` });
    }
  }
  if (mods.length && !prots.length) r.push({ nivel: "aviso", tema: "Proteções", texto: "Nenhuma proteção (string box, DPS, disjuntor) no orçamento." });
  return r;
}

export interface Sugestao {
  modulo: ItemCatalogo;
  nModulos: number;
  inversor: ItemCatalogo;
  nInversores: number;
  kwp: number;
  razao: number;
  /** null quando algum preço não está informado. */
  custo: number | null;
  stringsVerificadas: boolean;
}

/** Combinações módulo + inversor para uma potência alvo, ordenadas por custo (sem preço por último). */
export function sugerir(catalogo: ItemCatalogo[], kwpAlvo: number, tipo: "ongrid" | "offgrid" | "hibrido", cond: CondicoesProjeto = CONDICOES_PADRAO, limite = 8): Sugestao[] {
  if (!(kwpAlvo > 0)) return [];
  const mods = catalogo.filter((i) => i.categoria === "modulo" && (i.esp.potenciaWp ?? 0) > 0);
  const catInv = tipo === "ongrid" ? ["inversor_ongrid", "microinversor"] : tipo === "offgrid" ? ["inversor_offgrid"] : ["inversor_hibrido"];
  const invs = catalogo.filter((i) => catInv.includes(i.categoria) && (i.esp.potenciaKw ?? 0) > 0);
  const out: Sugestao[] = [];
  for (const m of mods) {
    const n = Math.ceil((kwpAlvo * 1000) / m.esp.potenciaWp!);
    const kwp = (n * m.esp.potenciaWp!) / 1000;
    for (const v of invs) {
      const nInv = Math.max(1, Math.ceil(kwp / cond.razaoMax / v.esp.potenciaKw!));
      if (nInv > 20) continue;
      const razao = kwp / (nInv * v.esp.potenciaKw!);
      if (razao < cond.razaoMin || razao > cond.razaoMax) continue;
      let verif = false;
      if (v.categoria !== "microinversor") {
        const lim = limitesString(m, v, cond);
        if (!lim.faltam.length) {
          if (n % nInv || !arranjar(n / nInv, { minSerie: lim.minSerie!, maxSerie: lim.maxSerie!, maxStringsPorMppt: lim.maxStringsPorMppt!, nMppt: lim.nMppt! })) continue;
          verif = true;
        }
      }
      const custo = m.preco !== null && v.preco !== null ? m.preco * n + v.preco * nInv : null;
      out.push({ modulo: m, nModulos: n, inversor: v, nInversores: nInv, kwp, razao, custo, stringsVerificadas: verif });
    }
  }
  out.sort((a, b) => (a.custo === null ? 1 : 0) - (b.custo === null ? 1 : 0) || (a.custo ?? 0) - (b.custo ?? 0) || Math.abs(a.razao - 1.15) - Math.abs(b.razao - 1.15));
  return out.slice(0, limite);
}
