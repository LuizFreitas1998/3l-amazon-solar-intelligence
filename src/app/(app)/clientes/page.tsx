import Link from "next/link";
import { desc, ilike, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { Cabecalho, Selo, SeloFicticio, Vazio } from "@/components/ui";
import { SEGMENTO_NOME } from "@/lib/domain";
import { Plus } from "lucide-react";

export default async function Clientes({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await exigirSessao("clientes");
  const { q } = await searchParams;
  const lista = await db
    .select()
    .from(schema.clientes)
    .where(q ? or(ilike(schema.clientes.nome, `%${q}%`), ilike(schema.clientes.documento, `%${q}%`), ilike(schema.clientes.cidade, `%${q}%`)) : undefined)
    .orderBy(desc(schema.clientes.criadoEm));
  return (
    <>
      <Cabecalho
        titulo="Clientes"
        subtitulo="Pessoas físicas e jurídicas, com múltiplas unidades consumidoras."
        acoes={<Link href="/clientes/novo" className="btn-primario"><Plus className="h-4 w-4" />Novo cliente</Link>}
      />
      <form className="mb-4"><input name="q" defaultValue={q} placeholder="Buscar por nome, CPF/CNPJ ou cidade" className="input max-w-md" /></form>
      {lista.length === 0 ? (
        <Vazio>Nenhum cliente encontrado.</Vazio>
      ) : (
        <div className="card overflow-x-auto !p-0">
          <table className="tabela">
            <thead><tr><th>Nome</th><th>CPF/CNPJ</th><th>Cidade</th><th>Segmento</th><th>Status</th></tr></thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id} className="hover:bg-surface-2">
                  <td><Link href={`/clientes/${c.id}`} className="font-medium hover:text-laranja-500">{c.nome}</Link> {c.ficticio && <SeloFicticio />}</td>
                  <td className="tabular-nums">{c.documento ?? "—"}</td>
                  <td>{c.cidade ? `${c.cidade}/${c.uf ?? ""}` : "—"}</td>
                  <td>{SEGMENTO_NOME[c.segmento] ?? c.segmento}</td>
                  <td><Selo>{c.statusComercial}</Selo></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
