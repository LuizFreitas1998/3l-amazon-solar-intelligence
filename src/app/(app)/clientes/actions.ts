"use server";
import { redirect } from "next/navigation";
import { falharUsuario } from "@/lib/erros";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { exigirSessao, auditar } from "@/lib/session";
import { parseNum } from "@/lib/format";

const txt = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  return v || null;
};

export async function salvarCliente(fd: FormData) {
  const s = await exigirSessao("clientes");
  const id = Number(fd.get("id")) || null;
  const nome = txt(fd, "nome");
  if (!nome) return falharUsuario("Nome é obrigatório.");
  const lat = parseNum(fd.get("latitude"));
  const lng = parseNum(fd.get("longitude"));
  const valores = {
    tipoPessoa: txt(fd, "tipoPessoa") ?? "PF",
    nome,
    documento: txt(fd, "documento"),
    email: txt(fd, "email"),
    telefone: txt(fd, "telefone"),
    whatsapp: txt(fd, "whatsapp"),
    endereco: txt(fd, "endereco"),
    cidade: txt(fd, "cidade"),
    uf: txt(fd, "uf"),
    latitude: Number.isFinite(lat) ? lat : null,
    longitude: Number.isFinite(lng) ? lng : null,
    segmento: txt(fd, "segmento") ?? "residencial",
    statusComercial: txt(fd, "statusComercial") ?? "prospeccao",
    responsavelComercialId: Number(fd.get("responsavelComercialId")) || null,
    responsavelTecnicoId: Number(fd.get("responsavelTecnicoId")) || null,
    observacoes: txt(fd, "observacoes"),
  };
  let cid = id;
  if (id) {
    await db.update(schema.clientes).set(valores).where(eq(schema.clientes.id, id));
    await auditar(s.uid, "atualizar", "cliente", id, valores);
  } else {
    const [c] = await db.insert(schema.clientes).values(valores).returning({ id: schema.clientes.id });
    cid = c.id;
    await auditar(s.uid, "criar", "cliente", c.id);
  }
  revalidatePath("/clientes");
  redirect(`/clientes/${cid}`);
}

export async function adicionarUC(fd: FormData) {
  const s = await exigirSessao("clientes");
  const clienteId = Number(fd.get("clienteId"));
  const numero = String(fd.get("numero") ?? "").trim();
  if (!clienteId || !numero) return falharUsuario("Número da UC é obrigatório.");
  const [uc] = await db
    .insert(schema.unidadesConsumidoras)
    .values({
      clienteId,
      numero,
      concessionaria: String(fd.get("concessionaria") ?? "") || null,
      grupo: String(fd.get("grupo") ?? "") || null,
      subgrupo: String(fd.get("subgrupo") ?? "") || null,
      tipoLigacao: String(fd.get("tipoLigacao") ?? "") || null,
      endereco: String(fd.get("endereco") ?? "") || null,
    })
    .returning();
  await auditar(s.uid, "criar", "unidade_consumidora", uc.id);
  revalidatePath(`/clientes/${clienteId}`);
}
