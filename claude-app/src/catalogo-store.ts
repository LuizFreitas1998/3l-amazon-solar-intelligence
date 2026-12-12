/**
 * Dados do catálogo de fornecedor, das opções de equipamentos e da auditoria.
 * Coleções restritas a dono/editores (regra do banco: leitura e escrita "admin").
 */
import { useSyncExternalStore } from "react";
import type { ItemCatalogo, OpcaoEquipamentos } from "@/lib/catalogo";
import { bancoClaude, meuId, novoId } from "./store";

export interface LoteCatalogo {
  id: string;
  fornecedor: string;
  origem: string;
  /** Data/hora da consulta à fonte (ISO). */
  consultadoEm: string;
  importadoEm: string;
  usuario: string;
  parte: number;
  partes: number;
  grupo: string; // agrupa partes de uma mesma importação
  itens: ItemCatalogo[];
}
export interface EventoAuditoria {
  id: string;
  em: string;
  usuario: string;
  acao: string;
  detalhe?: string;
}
interface EstadoCatalogo {
  status: "parado" | "carregando" | "ok" | "erro" | "local";
  erro?: string;
  lotes: Record<string, LoteCatalogo>;
  opcoes: Record<string, OpcaoEquipamentos>;
  auditoria: EventoAuditoria[];
}

let est: EstadoCatalogo = { status: "parado", lotes: {}, opcoes: {}, auditoria: [] };
const ouv = new Set<() => void>();
const mudar = (p: Partial<EstadoCatalogo>) => {
  est = { ...est, ...p };
  ouv.forEach((f) => f());
};
export const useCatalogo = () =>
  useSyncExternalStore(
    (f) => {
      ouv.add(f);
      return () => ouv.delete(f);
    },
    () => est,
  );

/* eslint-disable @typescript-eslint/no-explicit-any */
export function iniciarCatalogo() {
  if (est.status !== "parado") return;
  const db = bancoClaude();
  if (!db) return mudar({ status: "local" });
  mudar({ status: "carregando" });
  const erro = (e: any) =>
    mudar({ status: "erro", erro: e?.code === "permission_denied" || e?.code === "invalid_argument" ? "Somente o responsável e os editores podem consultar o catálogo e os preços." : `Não foi possível ler o catálogo (${e?.code ?? "erro"}).` });
  const ler = (col: string, f: (m: Record<string, any>) => void) =>
    db.collection(col).onSnapshot((snap: any) => {
      const m: Record<string, any> = {};
      for (const d of snap.docs) m[d.id] = { ...structuredClone(d.data()), id: d.id };
      f(m);
      if (!snap.metadata?.fromCache) mudar({ status: "ok" });
    }, erro);
  ler("catalogo", (m) => mudar({ lotes: m }));
  ler("opcoes", (m) => mudar({ opcoes: m }));
  ler("auditoria", (m) => mudar({ auditoria: (Object.values(m) as EventoAuditoria[]).sort((a, b) => b.em.localeCompare(a.em)).slice(0, 150) }));
}

async function gravar(caminho: string, dados: object) {
  const db = bancoClaude();
  const limpo = JSON.parse(JSON.stringify(dados));
  if (!db) return;
  try {
    await db.doc(caminho).set(limpo);
  } catch (e: any) {
    if (e?.code === "invalid_argument" || e?.code === "permission_denied") throw new Error("Sem permissão: só o responsável e os editores alteram o catálogo e os orçamentos.");
    if (e?.code === "quota_exceeded") throw new Error("Limite de armazenamento atingido: exclua importações antigas do catálogo.");
    throw new Error(`Não foi possível salvar (${e?.code ?? "erro"}).`);
  }
}
async function apagar(caminho: string) {
  const db = bancoClaude();
  if (!db) return;
  try {
    await db.doc(caminho).delete();
  } catch (e: any) {
    throw new Error(`Não foi possível excluir (${e?.code ?? "erro"}).`);
  }
}

/** Auditoria: quem, quando, o quê. Nunca grava senha, token ou cookie. */
export async function auditar(acao: string, detalhe?: string) {
  const ev: EventoAuditoria = { id: `${Date.now().toString(36)}-${novoId().slice(0, 6)}`, em: new Date().toISOString(), usuario: await meuId(), acao, detalhe: detalhe?.slice(0, 1500) };
  if (!bancoClaude()) return mudar({ auditoria: [ev, ...est.auditoria] });
  const { id, ...resto } = ev;
  await gravar(`auditoria/${id}`, resto).catch(() => {});
}

const POR_DOC = 100;
export async function salvarImportacao(itens: ItemCatalogo[], meta: { fornecedor: string; origem: string; consultadoEm: string }) {
  const usuario = await meuId();
  const grupo = novoId();
  const partes = Math.max(1, Math.ceil(itens.length / POR_DOC));
  const importadoEm = new Date().toISOString();
  for (let p = 0; p < partes; p++) {
    const lote: LoteCatalogo = { id: `${grupo}-${p + 1}`, ...meta, importadoEm, usuario, parte: p + 1, partes, grupo, itens: itens.slice(p * POR_DOC, (p + 1) * POR_DOC) };
    if (!bancoClaude()) mudar({ lotes: { ...est.lotes, [lote.id]: lote } });
    else {
      const { id, ...resto } = lote;
      await gravar(`catalogo/${id}`, resto);
    }
  }
  await auditar("Catálogo atualizado", `${itens.length} itens de ${meta.fornecedor} (${meta.origem}), consulta de ${meta.consultadoEm}`);
}

export async function excluirImportacao(grupo: string) {
  const ids = Object.values(est.lotes).filter((l) => l.grupo === grupo).map((l) => l.id);
  const desc = Object.values(est.lotes).find((l) => l.grupo === grupo);
  for (const id of ids) {
    if (!bancoClaude()) {
      const m = { ...est.lotes };
      delete m[id];
      mudar({ lotes: m });
    } else await apagar(`catalogo/${id}`);
  }
  await auditar("Importação excluída do catálogo", desc ? `${desc.origem} (${desc.consultadoEm})` : grupo);
}

export async function salvarOpcao(op: OpcaoEquipamentos) {
  if (!bancoClaude()) return mudar({ opcoes: { ...est.opcoes, [op.id]: op } });
  const { id, ...resto } = op;
  await gravar(`opcoes/${id}`, resto);
}
export async function excluirOpcao(id: string, nome: string) {
  if (!bancoClaude()) {
    const m = { ...est.opcoes };
    delete m[id];
    mudar({ opcoes: m });
  } else await apagar(`opcoes/${id}`);
  await auditar("Opção de equipamentos excluída", nome);
}

/** Catálogo vigente: para o mesmo fornecedor+SKU (ou descrição), vale a consulta mais recente. */
export function catalogoVigente(lotes: Record<string, LoteCatalogo>): ItemCatalogo[] {
  const m = new Map<string, ItemCatalogo>();
  for (const l of Object.values(lotes))
    for (const i of l.itens ?? []) {
      const k = `${i.fornecedor}|${i.sku || i.descricao.toLowerCase()}`;
      const a = m.get(k);
      if (!a || a.consultadoEm < i.consultadoEm) m.set(k, i);
    }
  return [...m.values()];
}

/** Situação da rotina diária por fornecedor: em dia se houve consulta depois do último horário programado. */
export function situacaoRotina(cfg: { ativa: boolean; horario: string; fornecedores: string[] } | undefined, lotes: Record<string, LoteCatalogo>, agoraMs: number) {
  if (!cfg?.ativa) return [];
  const [h, m] = (cfg.horario || "07:00").split(":").map(Number);
  const marco = new Date(agoraMs);
  marco.setHours(h || 0, m || 0, 0, 0);
  if (marco.getTime() > agoraMs) marco.setDate(marco.getDate() - 1);
  return cfg.fornecedores.map((f) => {
    const ultima = Object.values(lotes)
      .filter((l) => l.fornecedor === f)
      .reduce<string | undefined>((a, l) => (!a || l.consultadoEm > a ? l.consultadoEm : a), undefined);
    return { fornecedor: f, ultima, emDia: !!ultima && Date.parse(ultima) >= marco.getTime(), desde: marco.toISOString() };
  });
}
