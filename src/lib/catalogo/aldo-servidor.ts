import "server-only";
/**
 * Conector da Aldo Solar (lado servidor).
 *
 * SITUAÇÃO: a Aldo Solar não publica API para integradores. Este conector só fica "pronto" quando houver
 * um endpoint oficial (ALDO_API_URL) fornecido pela Aldo, além das credenciais. Sem isso ele responde
 * "depende de API oficial" e nada é simulado. Não há raspagem de páginas nem tentativa de contornar
 * login, CAPTCHA ou autenticação multifator.
 *
 * Segredos: ALDO_USERNAME e ALDO_PASSWORD vêm só do ambiente do servidor. O token da sessão fica em memória
 * do processo, nunca em banco, log, resposta ou tela.
 */
import { converterLinhas, type ItemCatalogo } from "./index";

export type EstadoAldo =
  | { estado: "nao_configurado"; mensagem: string }
  | { estado: "depende_de_api"; mensagem: string }
  | { estado: "pronto"; mensagem: string };

export type CodigoErroAldo = "credencial_invalida" | "acao_humana" | "indisponivel" | "limite" | "formato_alterado";
export class ErroAldo extends Error {
  constructor(
    public codigo: CodigoErroAldo,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

const env = () => ({
  url: process.env.ALDO_API_URL?.replace(/\/+$/, ""),
  usuario: process.env.ALDO_USERNAME,
  senha: process.env.ALDO_PASSWORD,
  // Caminhos ajustáveis quando a Aldo enviar a documentação da API.
  auth: process.env.ALDO_AUTH_PATH ?? "/auth/login",
  catalogo: process.env.ALDO_CATALOGO_PATH ?? "/produtos",
});

export function estadoAldo(): EstadoAldo {
  const e = env();
  if (!e.usuario || !e.senha) return { estado: "nao_configurado", mensagem: "Depende de credencial: defina ALDO_USERNAME e ALDO_PASSWORD no servidor." };
  if (!e.url || !/^https:\/\//.test(e.url)) return { estado: "depende_de_api", mensagem: "Depende de API oficial da Aldo Solar: defina ALDO_API_URL quando a Aldo fornecer o acesso." };
  return { estado: "pronto", mensagem: "Credenciais e endpoint configurados." };
}

let token: { valor: string; expira: number } | null = null;
let ultimaConsulta = 0;
const INTERVALO_MIN_MS = 60_000;

async function chamar(url: string, init: RequestInit): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  } catch {
    throw new ErroAldo("indisponivel", "A Aldo Solar não respondeu. Tente novamente em alguns minutos.");
  }
  if (r.status === 401 || r.status === 403) throw new ErroAldo("credencial_invalida", "A Aldo Solar recusou as credenciais. Confira usuário e senha no servidor.");
  if (r.status === 428 || r.headers.get("www-authenticate")?.match(/mfa|otp|captcha/i)) throw new ErroAldo("acao_humana", "A Aldo Solar pediu verificação humana (código ou CAPTCHA). Conclua no portal e tente de novo.");
  if (r.status === 429) throw new ErroAldo("limite", "Limite de consultas da Aldo Solar atingido. Aguarde antes de consultar de novo.");
  if (r.status >= 500) throw new ErroAldo("indisponivel", `A Aldo Solar está indisponível (HTTP ${r.status}).`);
  return r;
}

async function autenticar(forcar = false): Promise<string> {
  if (!forcar && token && token.expira > Date.now() + 30_000) return token.valor;
  const e = env();
  const r = await chamar(`${e.url}${e.auth}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: e.usuario, password: e.senha }) });
  const j = (await r.json().catch(() => null)) as { access_token?: string; token?: string; expires_in?: number } | null;
  const valor = j?.access_token ?? j?.token;
  if (!r.ok || !valor) throw new ErroAldo("formato_alterado", "Resposta de autenticação da Aldo Solar em formato inesperado.");
  token = { valor, expira: Date.now() + (j?.expires_in ?? 1800) * 1000 };
  return valor;
}

/** Consulta o catálogo com preços. Revalida a sessão uma vez se o token expirar. */
export async function consultarAldo(novoId: () => string): Promise<{ itens: ItemCatalogo[]; consultadoEm: string; ignoradas: number }> {
  const est = estadoAldo();
  if (est.estado !== "pronto") throw new ErroAldo("credencial_invalida", est.mensagem);
  if (Date.now() - ultimaConsulta < INTERVALO_MIN_MS) throw new ErroAldo("limite", "Aguarde 1 minuto entre consultas à Aldo Solar.");
  ultimaConsulta = Date.now();
  const e = env();
  const buscar = async (t: string) => chamar(`${e.url}${e.catalogo}`, { headers: { Authorization: `Bearer ${t}`, Accept: "application/json" } });
  let r: Response;
  try {
    r = await buscar(await autenticar());
  } catch (err) {
    if (err instanceof ErroAldo && err.codigo === "credencial_invalida" && token) {
      token = null;
      r = await buscar(await autenticar(true));
    } else throw err;
  }
  const j = (await r.json().catch(() => null)) as unknown;
  const lista = Array.isArray(j) ? j : ((j as Record<string, unknown>)?.itens ?? (j as Record<string, unknown>)?.produtos ?? (j as Record<string, unknown>)?.data);
  if (!Array.isArray(lista)) throw new ErroAldo("formato_alterado", "O catálogo da Aldo Solar mudou de formato. Ajuste o mapeamento antes de consultar de novo.");
  const consultadoEm = new Date().toISOString();
  const { itens, ignoradas } = converterLinhas(lista as Record<string, unknown>[], { fornecedor: "Aldo Solar", origem: "API Aldo Solar", consultadoEm, confirmado: true, novoId });
  return { itens, consultadoEm, ignoradas: ignoradas.length };
}
