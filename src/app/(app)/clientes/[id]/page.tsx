import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { Cabecalho, Selo, SeloFicticio, Vazio } from "@/components/ui";
import { FormCliente } from "@/components/FormCliente";
import { adicionarUC } from "../actions";
import { STATUS_COMERCIAL } from "@/lib/domain";
import { moeda, num, data } from "@/lib/format";

export default async function Cliente({ params }: { params: Promise<{ id: string }> }) {
  await exigirSessao("clientes");
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const [c] = await db.select().from(schema.clientes).where(eq(schema.clientes.id, id));
  if (!c) notFound();
  const [ucs, contas, props, usuarios] = await Promise.all([
    db.select().from(schema.unidadesConsumidoras).where(eq(schema.unidadesConsumidoras.clienteId, id)),
    db.select().from(schema.contasEnergia).where(eq(schema.contasEnergia.clienteId, id)).orderBy(desc(schema.contasEnergia.criadoEm)),
    db.select().from(schema.propostas).where(eq(schema.propostas.clienteId, id)).orderBy(desc(schema.propostas.criadoEm)),
    db.select({ id: schema.usuarios.id, nome: schema.usuarios.nome, perfil: schema.usuarios.perfil }).from(schema.usuarios),
  ]);
  return (
    <>
      <Cabecalho
        titulo={c.nome}
        subtitulo={<>{c.tipoPessoa === "PJ" ? "Pessoa jurídica" : "Pessoa física"} {c.ficticio && <SeloFicticio />}</>}
        acoes={
          <>
            <Link href={`/contas/nova?cliente=${id}`} className="btn-secundario">Nova conta de energia</Link>
            <Link href={`/propostas/nova?cliente=${id}`} className="btn-primario">Nova proposta</Link>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <FormCliente c={c} usuarios={usuarios} />
        </div>
        <div className="space-y-6">
          <div className="card">
            <h2 className="mb-3 font-semibold">Unidades consumidoras</h2>
            {ucs.length === 0 && <p className="mb-3 text-sm text-suave">Nenhuma UC cadastrada.</p>}
            <ul className="mb-4 space-y-2 text-sm">
              {ucs.map((u) => (
                <li key={u.id} className="rounded-xl bg-surface-2 px-3 py-2">
                  <div className="font-medium">UC {u.numero}</div>
                  <div className="text-xs text-suave">{[u.concessionaria, u.grupo && `Grupo ${u.grupo}`, u.subgrupo, u.tipoLigacao].filter(Boolean).join(" · ")}</div>
                </li>
              ))}
            </ul>
            <form action={adicionarUC} className="grid grid-cols-2 gap-2">
              <input type="hidden" name="clienteId" value={id} />
              <input name="numero" placeholder="Número da UC" className="input col-span-2" required />
              <input name="concessionaria" placeholder="Concessionária" className="input col-span-2" />
              <select name="grupo" className="input"><option value="B">Grupo B</option><option value="A">Grupo A</option></select>
              <select name="tipoLigacao" className="input"><option value="monofasico">Monofásico</option><option value="bifasico">Bifásico</option><option value="trifasico">Trifásico</option></select>
              <button className="btn-secundario col-span-2">Adicionar UC</button>
            </form>
          </div>
          <div className="card">
            <h2 className="mb-3 font-semibold">Contas de energia</h2>
            {contas.length === 0 ? <p className="text-sm text-suave">Nenhuma conta.</p> : (
              <ul className="space-y-1 text-sm">
                {contas.map((ct) => (
                  <li key={ct.id} className="flex justify-between">
                    <Link className="hover:text-laranja-500" href={`/contas/${ct.id}`}>Conta {ct.referencia ?? `#${ct.id}`}</Link>
                    <Selo cor={ct.status === "validada" ? "verde" : "laranja"}>{ct.status === "validada" ? "Validada" : "Pendente"}</Selo>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="card">
            <h2 className="mb-3 font-semibold">Histórico de propostas</h2>
            {props.length === 0 ? <Vazio>Sem propostas.</Vazio> : (
              <ul className="space-y-2 text-sm">
                {props.map((p) => {
                  const pr = p.precificacao as { precoFinal?: number } | null;
                  const dm = p.dimensionamento as { resultado?: { kwpInstalado?: number } } | null;
                  return (
                    <li key={p.id} className="flex items-center justify-between gap-2">
                      <Link className="hover:text-laranja-500" href={`/propostas/${p.id}`}>{p.codigo} v{p.versao}</Link>
                      <span className="text-xs text-suave">{num(dm?.resultado?.kwpInstalado)} kWp · {moeda(pr?.precoFinal)}</span>
                      <Selo cor={STATUS_COMERCIAL[p.statusComercial]?.cor}>{STATUS_COMERCIAL[p.statusComercial]?.nome}</Selo>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-3 text-xs text-suave">Cliente desde {data(c.criadoEm)}</p>
          </div>
        </div>
      </div>
    </>
  );
}
