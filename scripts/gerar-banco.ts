/**
 * Gera a base de dados da plataforma hospedada (PostgreSQL) a partir da exportação da versão Claude.
 *
 * Uso: npx tsx scripts/gerar-banco.ts <dados-claude.json> <pasta-de-saida>
 *
 * Saída:
 *  - estrutura.sql      tabelas, índices e o registro das migrações (para um banco VAZIO, fora do Render)
 *  - dados-iniciais.sql clientes, equipamentos, propostas (recalculadas pelo motor), configurações e catálogo
 *  - banco-completo.sql os dois juntos
 *
 * Usuários e senhas NÃO são exportados: a senha da versão Claude usa outro formato (PBKDF2) e não serve no
 * servidor. O primeiro acesso ao site cria o administrador; ele cadastra os demais.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { calcularProposta, type EstadoProposta } from "../src/lib/proposta";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Exportacao {
  clientes: Record<string, Doc>;
  equipamentos: Record<string, Doc>;
  propostas: Record<string, Doc>;
  config: Record<string, Doc>;
  catalogo: Record<string, Doc>;
}

const [entrada, saida] = process.argv.slice(2);
if (!entrada || !saida) {
  console.error("Uso: npx tsx scripts/gerar-banco.ts <dados-claude.json> <pasta-de-saida>");
  process.exit(1);
}
const dados = JSON.parse(readFileSync(entrada, "utf8")) as Exportacao;

/* ---------- SQL seguro: só literais escapados, sem interpolar texto cru ---------- */
const txt = (v: unknown) => (v === undefined || v === null || v === "" ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? String(v) : "NULL");
const bool = (v: unknown) => (v ? "true" : "false");
const json = (v: unknown) => (v === undefined || v === null ? "NULL" : `${txt(JSON.stringify(v))}::jsonb`);
const ts = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? `${txt(v)}::timestamptz` : "now()");
const ins = (tabela: string, linha: Record<string, string>) => `INSERT INTO "${tabela}" (${Object.keys(linha).map((k) => `"${k}"`).join(", ")}) VALUES (${Object.values(linha).join(", ")});`;

/* ---------- estrutura: as migrações do projeto + registro para o drizzle não repeti-las ---------- */
const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as { entries: { tag: string; when: number }[] };
const estrutura: string[] = ["-- Estrutura da plataforma 3L Amazon Solar Intelligence (gerada de drizzle/*.sql)", "-- Use só num banco VAZIO. No Render não é preciso: o site cria as tabelas sozinho ao iniciar.", "BEGIN;"];
for (const e of journal.entries) {
  const sql = readFileSync(join("drizzle", `${e.tag}.sql`), "utf8");
  estrutura.push(`-- ${e.tag}`, ...sql.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean).map((s) => (s.endsWith(";") ? s : `${s};`)));
}
estrutura.push(
  'CREATE SCHEMA IF NOT EXISTS "drizzle";',
  'CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint);',
  ...journal.entries.map((e) => {
    const hash = createHash("sha256").update(readFileSync(join("drizzle", `${e.tag}.sql`), "utf8")).digest("hex");
    return `INSERT INTO "drizzle"."__drizzle_migrations" (hash, created_at) VALUES ('${hash}', ${e.when});`;
  }),
  "COMMIT;",
);

/* ---------- dados ---------- */
const out: string[] = [
  "-- Dados iniciais da plataforma 3L Amazon Solar Intelligence, exportados da versão Claude em " + new Date().toISOString().slice(0, 10),
  "-- Rode DEPOIS que o site já iniciou uma vez (as tabelas existem). Não apaga nada: aborta se já houver clientes ou propostas.",
  "-- Registros de exemplo continuam marcados como fictícios (ficticio = true).",
  "BEGIN;",
  "DO $$ BEGIN IF EXISTS (SELECT 1 FROM clientes) OR EXISTS (SELECT 1 FROM propostas) THEN RAISE EXCEPTION 'O banco já tem clientes ou propostas: carga inicial cancelada para não duplicar.'; END IF; END $$;",
];

// Clientes: ids da versão Claude viram números sequenciais (fixos, para as propostas apontarem certo).
const idCliente = new Map<string, number>();
Object.entries(dados.clientes)
  .sort(([, a], [, b]) => String(a.criadoEm).localeCompare(String(b.criadoEm)))
  .forEach(([id, c], i) => {
    idCliente.set(id, i + 1);
    out.push(
      ins("clientes", {
        id: String(i + 1),
        tipo_pessoa: txt(c.tipoPessoa === "PJ" ? "PJ" : "PF"),
        nome: txt(c.nome),
        documento: txt(c.documento),
        email: txt(c.email),
        telefone: txt(c.telefone),
        whatsapp: txt(c.whatsapp),
        endereco: txt(c.endereco),
        cidade: txt(c.cidade),
        uf: txt(c.uf),
        segmento: txt(c.segmento || "residencial"),
        observacoes: txt(c.observacoes),
        ficticio: bool(c.ficticio),
        criado_em: ts(c.criadoEm),
      }),
    );
  });

const ESPEC = ["potenciaWp", "areaM2", "potenciaKw", "capacidadeKwh", "tensaoV", "voc", "isc", "mppts", "vmaxDc", "imaxMppt", "ciclos"];
Object.entries(dados.equipamentos)
  .sort(([a], [b]) => a.localeCompare(b))
  .forEach(([id, q], i) => {
    const esp = Object.fromEntries(ESPEC.filter((k) => typeof q[k] === "number").map((k) => [k, q[k]]));
    out.push(
      ins("equipamentos", {
        id: String(i + 1),
        tipo: txt(q.tipo),
        fabricante: txt(q.fabricante),
        modelo: txt(q.modelo),
        sku: txt(q.sku ?? id.toUpperCase()),
        especificacoes: json(esp),
        fornecedor: txt(q.fornecedor),
        preco_custo: num(q.custo ?? 0),
        garantia_anos: num(q.garantiaAnos),
        ficticio: bool(q.ficticio),
        atualizado_em: ts(q.criadoEm),
      }),
    );
    if (typeof q.custo === "number") out.push(`INSERT INTO "historico_precos" ("equipamento_id", "preco") VALUES (${i + 1}, ${num(q.custo)});`);
  });

// Propostas: o estado é o mesmo do motor do servidor; resultado recalculado aqui (fonte única de cálculo).
const resumoProp: string[] = [];
Object.entries(dados.propostas)
  .sort(([, a], [, b]) => String(a.codigo).localeCompare(String(b.codigo)))
  .forEach(([, p], i) => {
    const cli = idCliente.get(p.clienteId);
    if (!cli) {
      resumoProp.push(`${p.codigo}: IGNORADA (cliente ${p.clienteId} não existe)`);
      return;
    }
    const estado = p.estado as EstadoProposta;
    const r = calcularProposta(estado);
    const id = i + 1;
    const dimensionamento = { estado, resultado: { onGrid: r.onGrid, offGrid: r.offGrid, kwp: r.kwp, geracaoMensal: r.geracaoMensal, geracaoAnual: r.geracaoAnual, erros: r.erros }, ...(p.local ? { local: p.local } : {}) };
    out.push(
      ins("propostas", {
        id: String(id),
        codigo: txt(p.codigo),
        versao: num(p.versao ?? 1),
        cliente_id: String(cli),
        tipo_sistema: txt(estado.tipo),
        titulo: txt(p.titulo),
        status_comercial: txt(p.statusComercial || "rascunho"),
        dimensionamento: json(dimensionamento),
        custos: json({ itens: r.itens }),
        precificacao: json(r.precificacao ?? null),
        viabilidade: json(r.viabilidade ?? null),
        condicoes_pagamento: txt(p.condicoes),
        validade_dias: num(p.validadeDias ?? 15),
        ficticio: bool(p.ficticio),
        criado_em: ts(p.criadoEm),
        atualizado_em: ts(p.atualizadoEm),
      }),
    );
    out.push(`INSERT INTO "versoes_proposta" ("proposta_id", "versao", "snapshot") VALUES (${id}, ${num(p.versao ?? 1)}, ${json({ estado, resultado: { kwp: r.kwp, geracaoAnual: r.geracaoAnual, erros: r.erros }, origem: "versão Claude" })});`);
    const preco = r.precificacao?.precoFinal;
    resumoProp.push(`${p.codigo}: ${r.kwp?.toFixed?.(2) ?? "—"} kWp, preço ${preco ? preco.toFixed(2) : "—"}${r.erros.length ? `, ${r.erros.length} pendência(s)` : ""}`);
  });

// Configurações (mesmas chaves do servidor; custos de instalação têm outro nome lá).
const cfg = dados.config;
const conf = (chave: string, valor: unknown) => valor && out.push(ins("configuracoes", { chave: txt(chave), valor: json(valor) }));
conf("comercial", cfg.comercial && (({ atualizadoEm, ...v }) => v)(cfg.comercial)); // eslint-disable-line @typescript-eslint/no-unused-vars
conf("premissas", cfg.premissas && (({ atualizadoEm, ...v }) => v)(cfg.premissas)); // eslint-disable-line @typescript-eslint/no-unused-vars
conf("custos_instalacao", cfg.custos?.valores && { valores: cfg.custos.valores, origem: cfg.custos.origem ?? "usuario" });
conf("custos_kit", cfg.custos?.kit);
conf("empresa", cfg.empresa);

// Catálogo vigente: uma consulta "importação" por fornecedor e os itens com a data da consulta.
let consulta = 0;
const porFornecedor = new Map<string, Doc[]>();
for (const parte of Object.values(dados.catalogo)) for (const it of parte.itens ?? []) (porFornecedor.get(it.fornecedor) ?? porFornecedor.set(it.fornecedor, []).get(it.fornecedor)!).push({ ...it, _origemParte: parte.origem });
const resumoCat: string[] = [];
for (const [forn, itens] of porFornecedor) {
  consulta++;
  const quando = itens.map((x) => x.consultadoEm).sort().at(-1);
  out.push(
    ins("catalogo_consultas", {
      id: String(consulta),
      fornecedor: txt(forn),
      origem: txt("manual"),
      status: txt("sucesso"),
      mensagem: txt("Importado da versão Claude (arquivo enviado pelo usuário)."),
      itens: String(itens.length),
      iniciado_em: ts(quando),
      concluido_em: ts(quando),
    }),
  );
  const vistos = new Set<string>();
  for (const { _origemParte, ...it } of itens) {
    const chave = String(it.sku || it.descricao).trim().toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push(ins("catalogo_itens", { fornecedor: txt(forn), chave: txt(chave), dados: json(it), preco: num(it.preco), consultado_em: ts(it.consultadoEm), consulta_id: String(consulta) }));
  }
  resumoCat.push(`${forn}: ${vistos.size} itens`);
}

// Sequências continuam depois dos ids gravados.
for (const t of ["clientes", "equipamentos", "propostas", "catalogo_consultas"]) out.push(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), GREATEST((SELECT COALESCE(MAX(id), 0) FROM "${t}"), 1), (SELECT COUNT(*) > 0 FROM "${t}"));`);
out.push("COMMIT;");

mkdirSync(saida, { recursive: true });
writeFileSync(join(saida, "estrutura.sql"), estrutura.join("\n") + "\n");
writeFileSync(join(saida, "dados-iniciais.sql"), out.join("\n") + "\n");
writeFileSync(join(saida, "banco-completo.sql"), estrutura.join("\n") + "\n\n" + out.join("\n") + "\n");
console.log(`Clientes: ${idCliente.size}`);
console.log(`Equipamentos: ${Object.keys(dados.equipamentos).length}`);
console.log(`Propostas:\n  ${resumoProp.join("\n  ")}`);
console.log(`Catálogo:\n  ${resumoCat.join("\n  ")}`);
console.log(`Configurações: ${["comercial", "premissas", "custos_instalacao", "custos_kit", "empresa"].filter((k) => out.some((l) => l.includes(`'${k}'`))).join(", ")}`);
