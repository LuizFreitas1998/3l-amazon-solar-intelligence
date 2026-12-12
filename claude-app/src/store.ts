/**
 * Armazenamento da versão Claude: documentos no banco do próprio artefato (capability `db`).
 * Sem banco (página aberta fora do Claude ou sem login), funciona só em memória e avisa.
 */
import { useSyncExternalStore } from "react";
import type { EstadoProposta } from "@/lib/proposta";
import type { ParametrosCustos, CustosKit } from "@/lib/engine/bom";
import type { Percentual } from "@/lib/engine/pricing";
import type { RegraComissao } from "@/lib/engine/commissions";
import type { PremissasFinanceiras } from "@/lib/domain";

export interface Cliente {
  id: string;
  nome: string;
  tipoPessoa: "PF" | "PJ";
  documento?: string;
  telefone?: string;
  email?: string;
  cidade?: string;
  uf?: string;
  segmento?: string;
  observacoes?: string;
  ficticio?: boolean;
  criadoEm: string;
}

export type TipoEquip = "modulo" | "inversor" | "inversor_offgrid" | "bateria";
export interface Equipamento {
  id: string;
  tipo: TipoEquip;
  fabricante: string;
  modelo: string;
  potenciaWp?: number;
  areaM2?: number;
  potenciaKw?: number;
  capacidadeKwh?: number;
  tensaoV?: number;
  custo: number;
  garantiaAnos?: number;
  fornecedor?: string;
  ficticio?: boolean;
  /** Criado a partir do catálogo de referência (sem marca/preço de origem). */
  refId?: string;
  criadoEm: string;
}

export interface ResumoProposta {
  kwp: number;
  geracaoAnual: number;
  preco: number | null;
  payback: number | null;
  tir: number | null;
  economiaAno1: number | null;
  margemLiquida: number | null;
  pendencias: number;
}

export interface Proposta {
  id: string;
  codigo: string;
  clienteId: string;
  titulo: string;
  estado: EstadoProposta;
  resumo: ResumoProposta;
  statusComercial: string;
  condicoes: string;
  validadeDias: number;
  observacoes: string;
  ficticio?: boolean;
  /** Município do projeto (define a irradiação automática). */
  local?: { ibge: number; nome: string; uf: string };
  /** E-mail de quem criou a proposta (login da plataforma). */
  criadoPor?: string;
  /** E-mail do vendedor responsável (o administrador pode trocar). */
  responsavel?: string;
  criadoEm: string;
  atualizadoEm: string;
  versao: number;
}

export interface ConfigCustos {
  valores: ParametrosCustos;
  /** Valores padrão do modelo por kit para novas propostas. */
  kit?: CustosKit;
  origem: "usuario" | "demonstracao";
  atualizadoEm?: string;
}
export interface ConfigComercial {
  percentuais: Percentual[];
  parcelaServicos: number;
  margemDesejada: number;
  margemMinima: number;
  contingencia: number;
  regrasComissao: RegraComissao[];
}
export interface ConfigEmpresa {
  nome: string;
  cnpj: string;
  telefone: string;
  email: string;
  cidade: string;
}

/** Rotina diária de atualização dos catálogos de fornecedores. */
export interface ConfigRotinaCatalogo {
  ativa: boolean;
  horario: string; // "07:00", hora local de quem usa
  fornecedores: string[];
  atualizadoEm?: string;
}

export interface Estado {
  status: "carregando" | "ok" | "lento" | "local" | "erro";
  clientes: Record<string, Cliente>;
  equipamentos: Record<string, Equipamento>;
  propostas: Record<string, Proposta>;
  custos?: ConfigCustos;
  comercial?: ConfigComercial;
  premissas?: PremissasFinanceiras;
  empresa?: ConfigEmpresa;
  rotinaCatalogo?: ConfigRotinaCatalogo;
  podeEscrever: boolean;
  verCustos: boolean;
  /** Papel do usuário que entrou com login e senha (limita o que o Claude já permite). */
  papel?: PapelApp;
  /** Restrições do usuário que entrou (telas, propostas, preço, PDF, exclusão). */
  perm: Permissoes;
  aviso?: string;
}

export type PapelApp = "admin" | "comercial" | "consulta";

/** Telas que o administrador libera ou bloqueia por usuário (o Painel é sempre visível). */
export type Tela = "propostas" | "clientes" | "equipamentos" | "catalogo" | "comissoes" | "configuracoes";
export const TELAS: [Tela, string][] = [
  ["propostas", "Propostas"],
  ["clientes", "Clientes"],
  ["equipamentos", "Equipamentos"],
  ["catalogo", "Catálogo e orçamento"],
  ["comissoes", "Comissões"],
  ["configuracoes", "Configurações"],
];

/** Restrições gravadas no cadastro de cada usuário. O administrador tem tudo liberado. */
export interface Restricoes {
  telas: Tela[];
  /** Vê e edita só as propostas que ele mesmo criou (ou de que é responsável). */
  soProprias: boolean;
  /** Vê custos, margens, comissões e a aba Custos e preço. */
  verCustos: boolean;
  /** Pode informar o preço negociado (desconto sobre o recomendado). */
  editarPreco: boolean;
  /** Pode marcar a venda como Aprovada. */
  aprovarVenda: boolean;
  /** Pode gerar o relatório gerencial em PDF (exige ver custos). */
  pdfGerencial: boolean;
  /** Pode excluir propostas, clientes e equipamentos. */
  excluir: boolean;
}
export const RESTRICOES_ROTULOS: [Exclude<keyof Restricoes, "telas">, string, string][] = [
  ["soProprias", "Ver só as próprias propostas", "Lista, Painel e editor mostram só as propostas criadas por ele ou em que é o responsável."],
  ["verCustos", "Ver custos e margens", "Aba Custos e preço, custo do kit, margem e comissões. Só vale para quem é Editor do artefato no Claude."],
  ["editarPreco", "Negociar preço (desconto)", "Pode informar o preço negociado da proposta."],
  ["aprovarVenda", "Aprovar venda", "Pode mudar o status da proposta para Aprovada."],
  ["pdfGerencial", "Gerar relatório gerencial", "PDF interno com custos e margens (exige ver custos)."],
  ["excluir", "Excluir registros", "Pode excluir propostas, clientes e equipamentos."],
];
const TODAS_TELAS = TELAS.map((t) => t[0]);
export function restricoesPadrao(papel: PapelApp): Restricoes {
  if (papel === "admin") return { telas: TODAS_TELAS, soProprias: false, verCustos: true, editarPreco: true, aprovarVenda: true, pdfGerencial: true, excluir: true };
  if (papel === "comercial")
    return { telas: ["propostas", "clientes", "equipamentos", "catalogo", "configuracoes"], soProprias: false, verCustos: false, editarPreco: true, aprovarVenda: false, pdfGerencial: false, excluir: false };
  return { telas: ["propostas", "clientes", "equipamentos", "configuracoes"], soProprias: false, verCustos: false, editarPreco: false, aprovarVenda: false, pdfGerencial: false, excluir: false };
}
/** Junta o padrão do papel com o que o administrador marcou; administrador sempre tem tudo. */
export function restricoesEfetivas(papel: PapelApp, r?: Partial<Restricoes>): Restricoes {
  const base = restricoesPadrao(papel);
  if (papel === "admin" || !r) return base;
  return {
    telas: Array.isArray(r.telas) ? r.telas.filter((t) => TODAS_TELAS.includes(t)) : base.telas,
    soProprias: r.soProprias ?? base.soProprias,
    verCustos: r.verCustos ?? base.verCustos,
    editarPreco: r.editarPreco ?? base.editarPreco,
    aprovarVenda: r.aprovarVenda ?? base.aprovarVenda,
    pdfGerencial: r.pdfGerencial ?? base.pdfGerencial,
    excluir: r.excluir ?? base.excluir,
  };
}

/** O que a interface libera para quem entrou (restrições do cadastro ∩ compartilhamento do Claude). */
export interface Permissoes {
  login?: string;
  telas: Tela[];
  soProprias: boolean;
  editarPreco: boolean;
  aprovarVenda: boolean;
  pdfGerencial: boolean;
  excluir: boolean;
}
const PERM_LIVRE: Permissoes = { telas: TODAS_TELAS, soProprias: false, editarPreco: true, aprovarVenda: true, pdfGerencial: true, excluir: true };

/** Permissões dadas pelo compartilhamento do Claude, antes do papel do login. */
const claudePerm = { verCustos: true, podeEscrever: true, admin: false };
export const ehAdminClaude = () => claudePerm.admin;
let sessao: { papel?: PapelApp; restricoes?: Partial<Restricoes>; login?: string } = {};
function aplicarPermissoes() {
  const { papel, login } = sessao;
  const r = papel ? restricoesEfetivas(papel, sessao.restricoes) : null;
  const verCustos = claudePerm.verCustos && !!r?.verCustos;
  const podeEscrever = claudePerm.podeEscrever && (papel === "admin" || papel === "comercial");
  mudar({
    papel,
    verCustos,
    podeEscrever,
    perm: r
      ? {
          login,
          telas: r.telas,
          soProprias: r.soProprias,
          editarPreco: podeEscrever && r.editarPreco,
          aprovarVenda: podeEscrever && r.aprovarVenda,
          pdfGerencial: verCustos && r.pdfGerencial,
          excluir: podeEscrever && r.excluir,
        }
      : { ...PERM_LIVRE, login },
  });
}
/** Chamado pelo login: aplica papel e restrições por cima das permissões do Claude. */
export function definirPapel(papel: PapelApp | undefined, restricoes?: Partial<Restricoes>, login?: string) {
  sessao = { papel, restricoes, login };
  aplicarPermissoes();
}

/** A proposta é visível para quem entrou? (restrição "ver só as próprias") */
export function propostaVisivel(p: Proposta, perm: Permissoes = estado.perm) {
  if (!perm.soProprias) return true;
  const eu = perm.login?.toLowerCase();
  return !!eu && (p.criadoPor?.toLowerCase() === eu || p.responsavel?.toLowerCase() === eu);
}
export const propostasVisiveis = (st: Estado = estado) => Object.values(st.propostas).filter((p) => propostaVisivel(p, st.perm));
export const podeVerTela = (t: Tela, st: Estado = estado) => st.perm.telas.includes(t);

type Colecao = "clientes" | "equipamentos" | "propostas";

let estado: Estado = { status: "carregando", clientes: {}, equipamentos: {}, propostas: {}, podeEscrever: true, verCustos: true, perm: PERM_LIVRE };
const ouvintes = new Set<() => void>();
function mudar(p: Partial<Estado>) {
  estado = { ...estado, ...p };
  ouvintes.forEach((f) => f());
}
export function useEstado(): Estado {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => estado,
  );
}
export const lerEstado = () => estado;

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: any = null;
let resolverDb: (d: any) => void = () => {};
/** Resolve com o banco do Claude, ou null fora do Claude. */
export const dbPronto: Promise<any> = new Promise((r) => (resolverDb = r));
let sample: any = null;
let downloads: any = null;

let usuario: any = null;
let meuIdCache = "";
export const temIA = () => !!sample;
/** Acesso ao banco para módulos de dados próprios (catálogo). */
export const bancoClaude = () => db;
/** Id opaco de quem está usando (para auditoria); "local" fora do Claude. */
export async function meuId(): Promise<string> {
  if (meuIdCache) return meuIdCache;
  try {
    meuIdCache = usuario ? String(await usuario.id()) : "local";
  } catch {
    meuIdCache = "desconhecido";
  }
  return meuIdCache;
}
/** Nomes dos usuários pelos ids (resolvidos na hora, nunca gravados). */
export async function nomesUsuarios(ids: string[]): Promise<Record<string, string>> {
  if (!usuario?.profiles || !ids.length) return {};
  try {
    const ps = await usuario.profiles(ids);
    return Object.fromEntries(ids.map((i) => [i, ps?.[i]?.name || ""]));
  } catch {
    return {};
  }
}
export const temDownloads = () => !!downloads;

export function novoId() {
  const a = new Uint8Array(10);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
}

export async function iniciar() {
  const claude = (window as any).claude;
  if (!claude?.use) {
    mudar({ status: "local", aviso: "Página aberta fora do Claude: os dados ficam só nesta aba e se perdem ao fechar." });
    resolverDb(null);
    return;
  }
  claude
    .use("sample")
    .then((s: any) => {
      sample = s;
      mudar({});
    })
    .catch(() => {});
  claude
    .use("downloads")
    .then((d: any) => {
      downloads = d;
      mudar({});
    })
    .catch(() => {});
  claude
    .use("user")
    .then(async (u: any) => {
      if (!u) return;
      usuario = u;
      const [dono, editor, escrever] = await Promise.all([u.isOwner(), u.canEdit(), u.can("data.write")]);
      claudePerm.verCustos = !!(dono || editor);
      claudePerm.admin = !!(dono || editor);
      claudePerm.podeEscrever = escrever !== false;
      aplicarPermissoes();
    })
    .catch(() => {});

  const timer = setTimeout(() => {
    if (estado.status === "carregando") mudar({ status: "lento", aviso: "O armazenamento do Claude ainda não respondeu. Os dados podem estar desatualizados." });
  }, 10000);
  db = await claude.use("db");
  resolverDb(db);
  if (!db) {
    clearTimeout(timer);
    mudar({ status: "local", aviso: "Armazenamento do Claude indisponível nesta visualização (entre na sua conta). As alterações não serão salvas." });
    return;
  }
  const prontos = new Set<string>();
  const marcar = (k: string, fromCache: boolean) => {
    if (!fromCache) prontos.add(k);
    if (prontos.size === 4) {
      clearTimeout(timer);
      if (estado.status !== "ok") mudar({ status: "ok", aviso: undefined });
    }
  };
  const erro = (e: any) => {
    clearTimeout(timer);
    mudar({ status: "erro", aviso: `Não foi possível ler os dados salvos (${e?.code ?? "erro"}).` });
  };
  for (const col of ["clientes", "equipamentos", "propostas"] as Colecao[]) {
    db.collection(col).onSnapshot((snap: any) => {
      const m: Record<string, any> = {};
      for (const d of snap.docs) m[d.id] = { ...structuredClone(d.data()), id: d.id };
      mudar({ [col]: m } as Partial<Estado>);
      marcar(col, snap.metadata.fromCache);
    }, erro);
  }
  db.collection("config").onSnapshot((snap: any) => {
    const p: Partial<Estado> = { custos: undefined, comercial: undefined, premissas: undefined, empresa: undefined, rotinaCatalogo: undefined };
    for (const d of snap.docs) {
      const v = structuredClone(d.data());
      if (d.id === "custos") p.custos = v;
      if (d.id === "comercial") p.comercial = v;
      if (d.id === "premissas") p.premissas = v;
      if (d.id === "empresa") p.empresa = v;
      if (d.id === "rotinaCatalogo") p.rotinaCatalogo = v;
    }
    mudar(p);
    marcar("config", snap.metadata.fromCache);
  }, erro);
}

function falha(e: any): never {
  if (e?.code === "invalid_argument") {
    claudePerm.podeEscrever = false;
    mudar({ podeEscrever: false, aviso: "Seu acesso a esta plataforma é somente leitura. Peça ao responsável para compartilhar como Colaborador ou Editor." });
    throw new Error("Sem permissão para salvar.");
  }
  if (e?.code === "quota_exceeded") throw new Error("O limite de armazenamento da plataforma foi atingido. Exclua registros antigos.");
  throw new Error(`Não foi possível salvar (${e?.code ?? e?.message ?? "erro"}). Tente de novo.`);
}

async function gravar(caminho: string, dados: Record<string, unknown>) {
  if (!db) return;
  try {
    await db.doc(caminho).set(JSON.parse(JSON.stringify(dados)));
  } catch (e) {
    if ((e as any)?.code === "unavailable") {
      await new Promise((r) => setTimeout(r, 400 + Math.random() * 600));
      try {
        await db.doc(caminho).set(JSON.parse(JSON.stringify(dados)));
        return;
      } catch (e2) {
        falha(e2);
      }
    }
    falha(e);
  }
}

export async function salvar<T extends { id: string }>(col: Colecao, item: T) {
  const { id, ...resto } = item;
  if (!db) {
    mudar({ [col]: { ...estado[col], [id]: item } } as Partial<Estado>);
    return;
  }
  await gravar(`${col}/${id}`, resto);
}

export async function excluir(col: Colecao, id: string) {
  if (!db) {
    const m = { ...estado[col] };
    delete m[id];
    mudar({ [col]: m } as Partial<Estado>);
    return;
  }
  try {
    await db.doc(`${col}/${id}`).delete();
  } catch (e) {
    falha(e);
  }
}

export async function salvarConfig(chave: "custos" | "comercial" | "premissas" | "empresa" | "rotinaCatalogo", valor: object) {
  if (!db) {
    mudar({ [chave]: valor } as Partial<Estado>);
    return;
  }
  await gravar(`config/${chave}`, valor as Record<string, unknown>);
}

export async function lerContaIA(imagens: Blob[], instrucoes: string): Promise<unknown> {
  if (!sample) throw new Error("Leitura por IA indisponível nesta visualização.");
  const lim = await sample.limits?.().catch(() => null);
  if (lim && !lim.images) throw new Error("Esta visualização não aceita imagens para a IA.");
  try {
    return await sample.json(instrucoes, { images: imagens, modelTier: "default" });
  } catch (e: any) {
    if (e?.code === "not_granted") throw new Error("A leitura por IA não foi autorizada nesta visualização.");
    if (e?.code === "rate_limited") throw new Error("Muitas leituras seguidas. Aguarde um minuto e tente de novo.");
    throw new Error(e?.message ?? "Falha na leitura por IA.");
  }
}

export async function baixar(nome: string, dados: Blob | string) {
  if (!downloads) throw new Error("Download indisponível nesta visualização.");
  try {
    await downloads.save({ filename: nome, data: dados });
  } catch (e: any) {
    if (e?.code === "declined") return;
    throw new Error(e?.code === "rate_limited" ? "Já há um download aguardando confirmação." : `Não foi possível baixar (${e?.code ?? "erro"}).`);
  }
}
