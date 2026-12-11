import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { PERFIS, MATRIZ_PERMISSOES, type Modulo, type Perfil } from "@/lib/permissions";
import { lerConfigComercial, lerPremissas } from "@/lib/config";
import { lerTextos } from "@/lib/textos";
import { Cabecalho, Selo, Aviso } from "@/components/ui";
import { BASES_COMISSAO } from "@/lib/engine/commissions";
import { dataHora } from "@/lib/format";
import { criarUsuario, alternarUsuario, salvarComercial, salvarPremissas, salvarTextos } from "./actions";

const p100 = (v: number) => String(Math.round(v * 10000) / 100).replace(".", ",");

const INTEGRACOES: [string, string][] = [
  ["Leitura de contas por IA (Claude)", "ANTHROPIC_API_KEY"],
  ["NASA POWER (irradiação)", "API pública; requer saída de rede do servidor"],
  ["CRESESB SunData", "Sem API pública: consulta manual"],
  ["PVGIS", "Fase 2"],
  ["WhatsApp Business API", "Depende de conta Meta e credenciais (Fase 4)"],
  ["Assinatura eletrônica", "Depende de contrato com provedor (Fase 4)"],
  ["APIs de fabricantes de inversores / monitoramento", "Depende de autorização de cada fabricante (Fase 4)"],
  ["ERP / CRM / plataforma financeira 3L", "Depende de credenciais e especificação (Fase 4)"],
  ["Importação de catálogos por API de fornecedores", "Depende de credenciais (Fase 3); CSV disponível"],
];

export default async function Configuracoes() {
  await exigirSessao("configuracoes");
  const [usuarios, com, prem, textos, log] = await Promise.all([
    db.select().from(schema.usuarios),
    lerConfigComercial(),
    lerPremissas(),
    lerTextos(),
    db.select({ a: schema.auditoria, nome: schema.usuarios.nome }).from(schema.auditoria).leftJoin(schema.usuarios, eq(schema.usuarios.id, schema.auditoria.usuarioId)).orderBy(desc(schema.auditoria.criadoEm)).limit(30),
  ]);
  const modulos = Object.keys(MATRIZ_PERMISSOES) as Modulo[];
  return (
    <>
      <Cabecalho titulo="Configurações e administração" />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card space-y-4 overflow-x-auto">
          <h2 className="font-semibold">Usuários e perfis</h2>
          <table className="tabela">
            <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th /></tr></thead>
            <tbody>
              {usuarios.map((u) => (
                <tr key={u.id}><td>{u.nome}</td><td>{u.email}</td><td>{PERFIS[u.perfil as Perfil]}</td>
                  <td><form action={alternarUsuario}><input type="hidden" name="id" value={u.id} /><button className="text-xs underline">{u.ativo ? "Desativar" : "Ativar"}</button></form></td></tr>
              ))}
            </tbody>
          </table>
          <form action={criarUsuario} className="grid grid-cols-2 gap-2">
            <input name="nome" placeholder="Nome" className="input" required />
            <input name="email" type="email" placeholder="E-mail" className="input" required />
            <select name="perfil" className="input">{Object.entries(PERFIS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            <input name="senha" type="password" placeholder="Senha inicial (mín. 10)" className="input" required minLength={10} />
            <button className="btn-secundario col-span-2">Criar usuário</button>
          </form>
        </section>

        <section className="card overflow-x-auto">
          <h2 className="mb-3 font-semibold">Matriz de permissões</h2>
          <table className="tabela text-xs">
            <thead><tr><th>Módulo</th>{Object.keys(PERFIS).map((p) => <th key={p} className="!px-1 text-center">{PERFIS[p as Perfil].slice(0, 5)}</th>)}</tr></thead>
            <tbody>{modulos.map((m) => <tr key={m}><td>{m}</td>{Object.keys(PERFIS).map((p) => <td key={p} className="text-center">{MATRIZ_PERMISSOES[m].includes(p as Perfil) ? "●" : ""}</td>)}</tr>)}</tbody>
          </table>
          <p className="mt-2 text-xs text-suave">“custos” controla a visibilidade de custos internos, margens, lucro e comissões de terceiros em todas as telas e na proposta gerencial.</p>
        </section>

        <form action={salvarComercial} className="card grid grid-cols-2 gap-3">
          <h2 className="col-span-2 font-semibold">Política comercial padrão (novas propostas)</h2>
          {[["margemDesejada", "Margem líquida desejada (%)", com.margemDesejada], ["margemMinima", "Margem mínima da diretoria (%)", com.margemMinima], ["parcelaServicos", "Parcela de serviços no preço (%)", com.parcelaServicos], ["contingencia", "Contingência (% do direto)", com.contingencia]].map(([k, r, v]) => (
            <label key={k as string} className="block"><span className="rotulo">{r as string}</span><input name={k as string} defaultValue={p100(v as number)} className="input" /></label>
          ))}
          {com.percentuais.map((p, i) => (
            <label key={i} className="block"><span className="rotulo">{p.nome} · base {p.base} (%)</span><input name={`pct_${i}`} defaultValue={p100(p.aliquota)} className="input" /></label>
          ))}
          <div className="col-span-2 mt-2 text-sm font-semibold">Regra de comissão padrão</div>
          <input name="regraNome" defaultValue={com.regrasComissao[0]?.nome} className="input" />
          <select name="regraBase" defaultValue={com.regrasComissao[0]?.base} className="input">{Object.entries(BASES_COMISSAO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
          <label className="block"><span className="rotulo">Percentual (%)</span><input name="regraPct" defaultValue={p100(com.regrasComissao[0]?.percentual ?? 0)} className="input" /></label>
          <div className="col-span-2"><Aviso tipo="info">Os padrões de tributos são premissas editáveis: confirme com a contabilidade o regime tributário e a natureza de cada operação. Faixas, metas e comissão compartilhada já são suportadas pelo motor e ganham tela própria na Fase 3.</Aviso></div>
          <button className="btn-primario col-span-2">Salvar política comercial</button>
        </form>

        <form action={salvarPremissas} className="card grid grid-cols-2 gap-3">
          <h2 className="col-span-2 font-semibold">Premissas financeiras padrão</h2>
          {[["horizonteAnos", "Horizonte (anos)", String(prem.horizonteAnos)], ["reajusteTarifario", "Reajuste tarifário (% a.a.)", p100(prem.reajusteTarifario)], ["inflacao", "Inflação (% a.a.)", p100(prem.inflacao)], ["tma", "TMA (% a.a.)", p100(prem.tma)], ["degradacaoAno1", "Degradação ano 1 (%)", p100(prem.degradacaoAno1)], ["degradacaoAnual", "Degradação anual (%)", p100(prem.degradacaoAnual)], ["opexAnualPct", "OPEX (% CAPEX/ano)", p100(prem.opexAnualPct)], ["fioBPos2028", "Fio B a partir de 2029 (%)", p100(prem.fioBPos2028)], ["fatorEmissaoTco2Mwh", "Fator de emissão (tCO₂/MWh)", String(prem.fatorEmissaoTco2Mwh).replace(".", ",")]].map(([k, r, v]) => (
            <label key={k} className="block"><span className="rotulo">{r}</span><input name={k} defaultValue={v} className="input" /></label>
          ))}
          <label className="col-span-2 block"><span className="rotulo">Fonte, ano e metodologia do fator de emissão</span><textarea name="fonteFatorEmissao" defaultValue={prem.fonteFatorEmissao} className="input min-h-16" /></label>
          <button className="btn-primario col-span-2">Salvar premissas</button>
        </form>

        <form action={salvarTextos} className="card space-y-3">
          <h2 className="font-semibold">Personalização da proposta</h2>
          <label className="block"><span className="rotulo">Apresentação institucional</span><textarea name="institucional" defaultValue={textos.institucional} className="input min-h-28" /></label>
          <label className="block"><span className="rotulo">Garantia da instalação (anos)</span><input name="garantiaInstalacaoAnos" defaultValue={textos.garantiaInstalacaoAnos} className="input" /></label>
          <button className="btn-primario">Salvar textos</button>
        </form>

        <section className="card">
          <h2 className="mb-3 font-semibold">Integrações</h2>
          <table className="tabela text-sm"><tbody>
            {INTEGRACOES.map(([n, st]) => (
              <tr key={n}><td>{n}</td><td>{n.startsWith("Leitura") ? (process.env.ANTHROPIC_API_KEY ? <Selo cor="verde">Configurada</Selo> : <Selo cor="amarelo">Depende de credencial</Selo>) : <span className="text-xs text-suave">{st}</span>}</td></tr>
            ))}
          </tbody></table>
          <p className="mt-2 text-xs text-suave">Nenhuma integração externa é simulada: as que dependem de credenciais aparecem como pendentes.</p>
        </section>

        <section className="card xl:col-span-2 overflow-x-auto">
          <h2 className="mb-3 font-semibold">Registro de auditoria (últimos 30)</h2>
          <table className="tabela text-xs">
            <thead><tr><th>Quando</th><th>Usuário</th><th>Ação</th><th>Entidade</th></tr></thead>
            <tbody>{log.map(({ a, nome }) => <tr key={a.id}><td>{dataHora(a.criadoEm)}</td><td>{nome ?? "—"}</td><td>{a.acao}</td><td>{a.entidade} {a.entidadeId ?? ""}</td></tr>)}</tbody>
          </table>
        </section>
      </div>
    </>
  );
}
