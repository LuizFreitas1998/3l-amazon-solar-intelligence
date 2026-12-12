import "server-only";
/**
 * Conectores de fornecedores (lado servidor): Aldo Solar, Belenus e Fotus.
 *
 * SITUAÇÃO: nenhum deles publica API para integradores. Cada conector só fica "pronto" quando houver
 * um endpoint oficial (<PREFIXO>_API_URL) fornecido pelo fornecedor, além das credenciais. Sem isso ele
 * responde "depende de API oficial" e nada é simulado. Não há raspagem de páginas nem tentativa de
 * contornar login, CAPTCHA ou autenticação multifator.
 *
 * Segredos: <PREFIXO>_USERNAME e <PREFIXO>_PASSWORD vêm só do ambiente do servidor. O token de cada sessão
 * fica em memória do processo, nunca em banco, log, resposta ou tela.
 */
import { converterLinhas, type ItemCatalogo } from "./index";

export const FORNECEDORES_SERVIDOR = {
  aldo: { nome: "Aldo Solar", prefixo: "ALDO" },
  belenus: { nome: "Belenus", prefixo: "BELENUS" },
  fotus: { nome: "Fotus", prefixo: "FOTUS" },
} as const;
export type IdFornecedor = keyof typeof FORNECEDORES_SERVIDOR;
export const ehFornecedor = (v: string): v is IdFornecedor => v in FORNECEDORES_SERVIDOR;

export type EstadoFornecedor =
  | { estado: "nao_configurado"; mensagem: string }
  | { estado: "depende_de_api"; mensagem: string }
  | { estado: "pronto"; mensagem: string };

export type CodigoErroFornecedor = "credencial_invalida" | "acao_humana" | "indisponivel" | "limite" | "formato_alterado";
export class ErroFornecedor extends Error {
  constructor(
    public fornecedor: string,
    public codigo: CodigoErroFornecedor,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

const env = (id: IdFornecedor) => {
  const p = FORNECEDORES_SERVIDOR[id].prefixo;
  return {
    nome: FORNECEDORES_SERVIDOR[id].nome,
    prefixo: p,
    url: process.env[`${p}_API_URL`]?.replace(/\/+$/, ""),
    usuario: process.env[`${p}_USERNAME`],
    senha: process.env[`${p}_PASSWORD`],
    // Caminhos ajustáveis quando o fornecedor enviar a documentação da API.
    auth: process.env[`${p}_AUTH_PATH`] ?? "/auth/login",
    catalogo: process.env[`${p}_CATALOGO_PATH`] ?? "/produtos",
  };
};

export function estadoFornecedor(id: IdFornecedor): EstadoFornecedor {
  const e = env(id);
  if (!e.usuario || !e.senha) return { estado: "nao_configurado", mensagem: `Depende de credencial: defina ${e.prefixo}_USERNAME e ${e.prefixo}_PASSWORD no servidor.` };
  if (!e.url || !/^https:\/\//.test(e.url)) return { estado: "depende_de_api", mensagem: `Depende de API oficial da ${e.nome}: defina ${e.prefixo}_API_URL quando o fornecedor liberar o acesso.` };
  return { estado: "pronto", mensagem: "Credenciais e endpoint configurados." };
}

const tokens = new Map<IdFornecedor, { valor: string; expira: number }>();
const ultimas = new Map<IdFornecedor, number>();
const INTERVALO_MIN_MS = 60_000;

async function chamar(nome: string, url: string, init: RequestInit): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  } catch {
    throw new ErroFornecedor(nome, "indisponivel", `${nome} não respondeu. Tente novamente em alguns minutos.`);
  }
  if (r.status === 401 || r.status === 403) throw new ErroFornecedor(nome, "credencial_invalida", `${nome} recusou as credenciais. Confira usuário e senha no servidor.`);
  if (r.status === 428 || r.headers.get("www-authenticate")?.match(/mfa|otp|captcha/i)) throw new ErroFornecedor(nome, "acao_humana", `${nome} pediu verificação humana (código ou CAPTCHA). Conclua no portal e tente de novo.`);
  if (r.status === 429) throw new ErroFornecedor(nome, "limite", `Limite de consultas da ${nome} atingido. Aguarde antes de consultar de novo.`);
  if (r.status >= 500) throw new ErroFornecedor(nome, "indisponivel", `${nome} está indisponível (HTTP ${r.status}).`);
  return r;
}

async function autenticar(id: IdFornecedor, forcar = false): Promise<string> {
  const t = tokens.get(id);
  if (!forcar && t && t.expira > Date.now() + 30_000) return t.valor;
  const e = env(id);
  const r = await chamar(e.nome, `${e.url}${e.auth}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: e.usuario, password: e.senha }) });
  const j = (await r.json().catch(() => null)) as { access_token?: string; token?: string; expires_in?: number } | null;
  const valor = j?.access_token ?? j?.token;
  if (!r.ok || !valor) throw new ErroFornecedor(e.nome, "formato_alterado", `Resposta de autenticação da ${e.nome} em formato inesperado.`);
  tokens.set(id, { valor, expira: Date.now() + (j?.expires_in ?? 1800) * 1000 });
  return valor;
}

/** Consulta catálogo e preços de um fornecedor. Revalida a sessão uma vez se o token expirar. */
export async function consultarFornecedor(id: IdFornecedor, novoId: () => string): Promise<{ fornecedor: string; itens: ItemCatalogo[]; consultadoEm: string; ignoradas: number }> {
  const e = env(id);
  const est = estadoFornecedor(id);
  if (est.estado !== "pronto") throw new ErroFornecedor(e.nome, "credencial_invalida", est.mensagem);
  if (Date.now() - (ultimas.get(id) ?? 0) < INTERVALO_MIN_MS) throw new ErroFornecedor(e.nome, "limite", `Aguarde 1 minuto entre consultas à ${e.nome}.`);
  ultimas.set(id, Date.now());
  const buscar = async (t: string) => chamar(e.nome, `${e.url}${e.catalogo}`, { headers: { Authorization: `Bearer ${t}`, Accept: "application/json" } });
  let r: Response;
  try {
    r = await buscar(await autenticar(id));
  } catch (err) {
    if (err instanceof ErroFornecedor && err.codigo === "credencial_invalida" && tokens.has(id)) {
      tokens.delete(id);
      r = await buscar(await autenticar(id, true));
    } else throw err;
  }
  const j = (await r.json().catch(() => null)) as unknown;
  const lista = Array.isArray(j) ? j : ((j as Record<string, unknown>)?.itens ?? (j as Record<string, unknown>)?.produtos ?? (j as Record<string, unknown>)?.data);
  if (!Array.isArray(lista)) throw new ErroFornecedor(e.nome, "formato_alterado", `O catálogo da ${e.nome} mudou de formato. Ajuste o mapeamento antes de consultar de novo.`);
  const consultadoEm = new Date().toISOString();
  const { itens, ignoradas } = converterLinhas(lista as Record<string, unknown>[], { fornecedor: e.nome, origem: `API ${e.nome}`, consultadoEm, confirmado: true, novoId });
  return { fornecedor: e.nome, itens, consultadoEm, ignoradas: ignoradas.length };
}
