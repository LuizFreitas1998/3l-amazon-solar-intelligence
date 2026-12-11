import { SEGMENTOS, SEGMENTO_NOME, UFS } from "@/lib/domain";
import { salvarCliente } from "@/app/(app)/clientes/actions";

type C = Partial<{
  id: number; tipoPessoa: string; nome: string; documento: string | null; email: string | null; telefone: string | null;
  whatsapp: string | null; endereco: string | null; cidade: string | null; uf: string | null; latitude: number | null;
  longitude: number | null; segmento: string; statusComercial: string; responsavelComercialId: number | null;
  responsavelTecnicoId: number | null; observacoes: string | null;
}>;

export function FormCliente({ c = {}, usuarios }: { c?: C; usuarios: { id: number; nome: string; perfil: string }[] }) {
  const campo = (name: keyof C, rotulo: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="rotulo" htmlFor={name}>{rotulo}</label>
      <input id={name} name={name} defaultValue={(c[name] as string | number | null | undefined) ?? ""} className="input" {...extra} />
    </div>
  );
  return (
    <form action={salvarCliente} className="card grid gap-4 md:grid-cols-3">
      {c.id && <input type="hidden" name="id" value={c.id} />}
      <div>
        <label className="rotulo">Tipo de pessoa</label>
        <select name="tipoPessoa" defaultValue={c.tipoPessoa ?? "PF"} className="input">
          <option value="PF">Pessoa física</option>
          <option value="PJ">Pessoa jurídica</option>
        </select>
      </div>
      <div className="md:col-span-2">{campo("nome", "Nome ou razão social", { required: true })}</div>
      {campo("documento", "CPF ou CNPJ")}
      {campo("email", "E-mail", { type: "email" })}
      {campo("telefone", "Telefone")}
      {campo("whatsapp", "WhatsApp")}
      <div className="md:col-span-2">{campo("endereco", "Endereço")}</div>
      {campo("cidade", "Cidade")}
      <div>
        <label className="rotulo">UF</label>
        <select name="uf" defaultValue={c.uf ?? "AM"} className="input">{UFS.map((u) => <option key={u}>{u}</option>)}</select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {campo("latitude", "Latitude", { inputMode: "decimal", placeholder: "-3,1190" })}
        {campo("longitude", "Longitude", { inputMode: "decimal", placeholder: "-60,0217" })}
      </div>
      <div>
        <label className="rotulo">Segmento</label>
        <select name="segmento" defaultValue={c.segmento ?? "residencial"} className="input">
          {SEGMENTOS.map((s) => <option key={s} value={s}>{SEGMENTO_NOME[s]}</option>)}
        </select>
      </div>
      <div>
        <label className="rotulo">Status comercial</label>
        <select name="statusComercial" defaultValue={c.statusComercial ?? "prospeccao"} className="input">
          {["prospeccao", "qualificado", "proposta", "negociacao", "cliente", "perdido"].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <div>
        <label className="rotulo">Responsável comercial</label>
        <select name="responsavelComercialId" defaultValue={c.responsavelComercialId ?? ""} className="input">
          <option value="">—</option>
          {usuarios.filter((u) => ["comercial", "diretoria", "administrador"].includes(u.perfil)).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </select>
      </div>
      <div>
        <label className="rotulo">Responsável técnico</label>
        <select name="responsavelTecnicoId" defaultValue={c.responsavelTecnicoId ?? ""} className="input">
          <option value="">—</option>
          {usuarios.filter((u) => ["engenharia", "administrador"].includes(u.perfil)).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </select>
      </div>
      <div className="md:col-span-3">
        <label className="rotulo">Observações</label>
        <textarea name="observacoes" defaultValue={c.observacoes ?? ""} className="input min-h-20" />
      </div>
      <div className="md:col-span-3 flex justify-end"><button className="btn-primario">Salvar cliente</button></div>
    </form>
  );
}
