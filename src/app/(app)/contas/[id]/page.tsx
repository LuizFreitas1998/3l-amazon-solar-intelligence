import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { Cabecalho, Selo, Aviso } from "@/components/ui";
import { FormConta } from "@/components/FormConta";
import { salvarConta, lerComIA } from "../actions";
import { iaDisponivel } from "@/lib/ai/conta";
import type { DadosConta } from "@/lib/domain";
import { dataHora } from "@/lib/format";
import { Paperclip, Sparkles } from "lucide-react";

export default async function Conta({ params }: { params: Promise<{ id: string }> }) {
  await exigirSessao("contas");
  const ia = await iaDisponivel();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const [c] = await db
    .select({ c: schema.contasEnergia, cliente: schema.clientes, validador: schema.usuarios.nome })
    .from(schema.contasEnergia)
    .innerJoin(schema.clientes, eq(schema.clientes.id, schema.contasEnergia.clienteId))
    .leftJoin(schema.usuarios, eq(schema.usuarios.id, schema.contasEnergia.validadoPorId))
    .where(eq(schema.contasEnergia.id, id));
  if (!c) notFound();
  const conta = c.c;
  return (
    <>
      <Cabecalho
        titulo={`Conta de energia ${conta.referencia ?? `#${conta.id}`}`}
        subtitulo={<><Link href={`/clientes/${c.cliente.id}`} className="hover:text-laranja-500">{c.cliente.nome}</Link> · origem {conta.origem === "ia" ? "IA" : "manual"}</>}
        acoes={
          <>
            {conta.arquivoCaminho && (
              <a href={`/api/contas/${conta.id}/arquivo`} target="_blank" className="btn-secundario"><Paperclip className="h-4 w-4" />{conta.arquivoNome ?? "Documento original"}</a>
            )}
            {conta.status === "validada" && <Link href={`/propostas/nova?cliente=${c.cliente.id}&conta=${conta.id}`} className="btn-primario">Dimensionar</Link>}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {conta.status === "validada" ? (
          <Selo cor="verde">Validada por {c.validador} em {dataHora(conta.validadoEm)}</Selo>
        ) : (
          <Selo cor="laranja">Pendente de validação: revise os campos destacados antes de dimensionar</Selo>
        )}
        {conta.arquivoCaminho && ia && (
          <form action={lerComIA}>
            <input type="hidden" name="id" value={conta.id} />
            <button className="btn-secundario"><Sparkles className="h-4 w-4" />Ler com IA</button>
          </form>
        )}
      </div>
      {!ia && <div className="mb-4"><Aviso tipo="alerta">Leitura automática por IA: depende da chave da Anthropic (Configurações → Integrações). Preenchimento manual ativo.</Aviso></div>}
      <form action={salvarConta}>
        <input type="hidden" name="id" value={conta.id} />
        <FormConta dados={conta.dados as DadosConta} confianca={conta.confianca as Record<string, number> | null}>
          <div className="grid gap-2">
            <button name="acao" value="salvar" className="btn-secundario">Salvar correções</button>
            <button name="acao" value="validar" className="btn-primario">Confirmar e validar dados</button>
          </div>
        </FormConta>
      </form>
    </>
  );
}
