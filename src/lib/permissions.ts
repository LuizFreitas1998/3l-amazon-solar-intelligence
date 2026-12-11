export type Perfil =
  | "administrador"
  | "diretoria"
  | "engenharia"
  | "comercial"
  | "compras"
  | "financeiro"
  | "execucao"
  | "assistencia"
  | "cliente";

export const PERFIS: Record<Perfil, string> = {
  administrador: "Administrador",
  diretoria: "Diretoria",
  engenharia: "Engenharia",
  comercial: "Comercial",
  compras: "Compras",
  financeiro: "Financeiro",
  execucao: "Execução",
  assistencia: "Assistência técnica",
  cliente: "Cliente",
};

export type Modulo =
  | "dashboard"
  | "clientes"
  | "contas"
  | "propostas"
  | "dimensionamento"
  | "equipamentos"
  | "custos"
  | "comissoes"
  | "comissoes_todas"
  | "configuracoes"
  | "aprovacao_tecnica"
  | "aprovacao_margem";

const internos: Perfil[] = ["administrador", "diretoria", "engenharia", "comercial", "compras", "financeiro", "execucao", "assistencia"];

const MATRIZ: Record<Modulo, Perfil[]> = {
  dashboard: internos,
  clientes: ["administrador", "diretoria", "engenharia", "comercial", "financeiro", "assistencia"],
  contas: ["administrador", "diretoria", "engenharia", "comercial"],
  propostas: ["administrador", "diretoria", "engenharia", "comercial", "financeiro"],
  dimensionamento: ["administrador", "diretoria", "engenharia", "comercial"],
  equipamentos: ["administrador", "diretoria", "engenharia", "compras"],
  /** Acesso a custos internos, margens, lucro e comissões de terceiros (restrição por campo). */
  custos: ["administrador", "diretoria", "financeiro", "compras"],
  comissoes: ["administrador", "diretoria", "financeiro", "comercial"],
  comissoes_todas: ["administrador", "diretoria", "financeiro"],
  configuracoes: ["administrador"],
  aprovacao_tecnica: ["administrador", "engenharia"],
  aprovacao_margem: ["administrador", "diretoria"],
};

export function pode(perfil: string | undefined, modulo: Modulo): boolean {
  if (!perfil) return false;
  return MATRIZ[modulo].includes(perfil as Perfil);
}

export const MATRIZ_PERMISSOES = MATRIZ;
