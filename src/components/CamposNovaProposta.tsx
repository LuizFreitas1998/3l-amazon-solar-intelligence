"use client";
import { useState } from "react";

type Conta = { id: number; clienteId: number; referencia: string | null; cliente: string };

/** Cliente, tipo e conta: a lista de contas mostra só as do cliente escolhido e some no Off Grid. */
export function CamposNovaProposta({ clientes, contas, inicial }: { clientes: { id: number; nome: string }[]; contas: Conta[]; inicial: { cliente?: string; conta?: string; tipo?: string } }) {
  const contaIni = contas.find((c) => String(c.id) === inicial.conta);
  const [cliente, setCliente] = useState(inicial.cliente ?? (contaIni ? String(contaIni.clienteId) : ""));
  const [tipo, setTipo] = useState(inicial.tipo === "off_grid" ? "off_grid" : "on_grid");
  const [conta, setConta] = useState(contaIni && (!inicial.cliente || String(contaIni.clienteId) === inicial.cliente) ? String(contaIni.id) : "");
  const doCliente = contas.filter((c) => String(c.clienteId) === cliente);
  return (
    <>
      <label className="block"><span className="rotulo">Cliente *</span>
        <select name="clienteId" required value={cliente} onChange={(e) => { setCliente(e.target.value); setConta(""); }} className="input">
          <option value="" disabled>Selecione</option>
          {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select></label>
      <label className="block"><span className="rotulo">Tipo de sistema *</span>
        <select name="tipo" value={tipo} onChange={(e) => { setTipo(e.target.value); if (e.target.value === "off_grid") setConta(""); }} className="input">
          <option value="on_grid">On Grid (conectado à rede)</option>
          <option value="off_grid">Off Grid (isolado, com baterias)</option>
        </select></label>
      {tipo === "on_grid" && (
        <label className="block md:col-span-2"><span className="rotulo">Conta de energia validada</span>
          <select name="contaId" value={conta} onChange={(e) => setConta(e.target.value)} className="input" disabled={!cliente}>
            <option value="">{!cliente ? "Escolha o cliente primeiro" : doCliente.length ? "Sem conta (digitar consumo manualmente)" : "Cliente sem conta validada: digitar consumo manualmente"}</option>
            {doCliente.map((c) => <option key={c.id} value={c.id}>{c.referencia ?? `Conta #${c.id}`}</option>)}
          </select></label>
      )}
    </>
  );
}
