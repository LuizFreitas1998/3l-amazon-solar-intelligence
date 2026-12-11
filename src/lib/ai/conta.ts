import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { obterChaveAnthropic } from "./chave";
import type { DadosConta } from "@/lib/domain";

/**
 * Leitura de contas de energia com Claude (integração que depende de credencial).
 * A IA apenas transcreve campos do documento; todos os cálculos continuam no motor determinístico,
 * e o resultado sempre passa por validação humana antes do dimensionamento.
 */
export const iaDisponivel = async () => Boolean(await obterChaveAnthropic());

/** Confere se a chave é aceita pela API (consulta o modelo; não consome tokens). */
export async function testarChave(apiKey: string): Promise<string | null> {
  try {
    await new Anthropic({ apiKey }).models.retrieve(MODELO);
    return null;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return "A Anthropic recusou a chave: confira se foi copiada inteira e se está ativa.";
    if (e instanceof Anthropic.PermissionDeniedError) return "A chave não tem permissão para usar o modelo. Verifique a conta na Anthropic.";
    if (e instanceof Anthropic.APIConnectionError) return "O servidor não conseguiu acessar api.anthropic.com. Libere a saída de rede do servidor e tente de novo.";
    if (e instanceof Anthropic.APIError) return `A Anthropic respondeu com erro ${e.status}. Tente de novo em instantes.`;
    return "Não foi possível testar a chave.";
  }
}

const MODELO = "claude-opus-5-5";

const n = z.number().nullable();
const s = z.string().nullable();

const Esquema = z.object({
  titular: s,
  numeroUc: s,
  concessionaria: s,
  endereco: s,
  referencia: s.describe("Mês/ano de referência da fatura, ex.: 10/2026"),
  grupo: z.enum(["A", "B"]).nullable(),
  subgrupo: s,
  modalidade: s,
  tipoLigacao: z.enum(["monofasico", "bifasico", "trifasico"]).nullable(),
  tensao: s,
  consumoMes: n.describe("kWh faturados no mês de referência"),
  historico: z
    .array(z.object({ mes: z.string(), kwh: z.number() }))
    .describe("Histórico de consumo como impresso na fatura, do mais antigo ao mais recente, até 12 meses"),
  consumoPonta: n,
  consumoForaPonta: n,
  demandaContratada: n,
  demandaMedida: n,
  demandaFaturada: n,
  reativoExcedente: n,
  te: n.describe("Tarifa TE em R$/kWh sem tributos"),
  tusd: n.describe("Tarifa TUSD em R$/kWh sem tributos"),
  fioB: n.describe("TUSD Fio B em R$/kWh, somente se impressa"),
  bandeira: s,
  icms: n.describe("Alíquota de ICMS em fração, ex.: 0.2 para 20 %"),
  pis: n.describe("Alíquota de PIS em fração"),
  cofins: n.describe("Alíquota de COFINS em fração"),
  cip: n.describe("Contribuição de iluminação pública em R$"),
  valorTotal: n,
  creditos: n.describe("Saldo de créditos de energia em kWh"),
  outrosEncargos: n,
  confianca: z
    .array(z.object({ campo: z.string(), confianca: z.number().describe("0 a 1") }))
    .describe("Confiança da leitura para cada campo preenchido"),
});

const INSTRUCOES = `Você transcreve contas de energia elétrica brasileiras para dados estruturados.
Regras:
- Copie apenas o que está impresso no documento. Nunca estime, calcule ou invente valores.
- Campo ausente ou ilegível: null. Não preencha com valores típicos.
- Números em formato decimal com ponto (1.234,56 na fatura vira 1234.56).
- Alíquotas como fração (20 % vira 0.2).
- Informe em "confianca" um valor de 0 a 1 para cada campo preenchido; use valores baixos para leituras duvidosas.`;

export async function extrairContaComIA(arquivo: Buffer, mime: string) {
  const apiKey = await obterChaveAnthropic();
  if (!apiKey) throw new Error("Leitura por IA indisponível: cadastre a chave da Anthropic em Configurações → Integrações.");
  const client = new Anthropic({ apiKey });
  const data = arquivo.toString("base64");
  const bloco: Anthropic.ContentBlockParam =
    mime === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : mime === "image/jpeg" || mime === "image/png" || mime === "image/webp"
        ? { type: "image", source: { type: "base64", media_type: mime, data } }
        : (() => {
            throw new Error("Formato não suportado pela leitura por IA (use PDF, JPG, PNG ou WEBP).");
          })();

  let resposta;
  try {
    resposta = await client.beta.messages.parse({
      model: MODELO,
      max_tokens: 16000,
      system: INSTRUCOES,
      output_config: { effort: "medium", format: betaZodOutputFormat(Esquema) },
      // Se o modelo recusar por política, a própria API tenta o modelo substituto padrão.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [{ role: "user", content: [bloco, { type: "text", text: "Transcreva os campos desta conta de energia." }] }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("Chave da Anthropic inválida: atualize em Configurações → Integrações.");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("O servidor não conseguiu acessar a API da Anthropic. Verifique a saída de rede.");
    if (e instanceof Anthropic.RateLimitError) throw new Error("Limite de uso da IA atingido. Tente novamente em instantes.");
    if (e instanceof Anthropic.APIError) throw new Error(`Falha na leitura por IA (${e.status}).`);
    throw e;
  }
  if (resposta.stop_reason === "refusal") throw new Error("A IA recusou a leitura deste documento. Preencha manualmente.");
  const r = resposta.parsed_output;
  if (!r) throw new Error("A IA não retornou dados legíveis. Preencha manualmente.");

  const hist = r.historico.slice(-12);
  const dados: DadosConta = {
    historico: [...Array(12 - hist.length).fill(0), ...hist.map((h) => h.kwh)],
    historicoMeses: [...Array(12 - hist.length).fill(""), ...hist.map((h) => h.mes)],
  };
  for (const [k, v] of Object.entries(r)) {
    if (k === "historico" || k === "confianca" || v == null) continue;
    (dados as unknown as Record<string, unknown>)[k] = v;
  }
  const confianca = Object.fromEntries(r.confianca.map((c) => [c.campo, Math.max(0, Math.min(1, c.confianca))]));
  return { dados, confianca };
}
