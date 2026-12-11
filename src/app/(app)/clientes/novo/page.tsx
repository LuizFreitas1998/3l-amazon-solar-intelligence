import { db, schema } from "@/db";
import { exigirSessao } from "@/lib/session";
import { Cabecalho } from "@/components/ui";
import { FormCliente } from "@/components/FormCliente";

export default async function NovoCliente() {
  await exigirSessao("clientes");
  const usuarios = await db.select({ id: schema.usuarios.id, nome: schema.usuarios.nome, perfil: schema.usuarios.perfil }).from(schema.usuarios);
  return (
    <>
      <Cabecalho titulo="Novo cliente" />
      <FormCliente usuarios={usuarios} />
    </>
  );
}
