import { CAMPOS_CUSTOS_KIT, CAMPOS_CUSTOS_INSTALACAO, valorAplicado, type CustosKit, type ParametrosCustos, type BaseValor } from "@/lib/engine/bom";
import { N, moeda } from "./ui";

/** Campos editáveis do modelo por kit: valor + forma (total do projeto ou por kWp). */
export function CamposKit({ kit, onChange, kwp, disabled }: { kit: CustosKit; onChange: (k: CustosKit) => void; kwp?: number; disabled?: boolean }) {
  return (
    <div className="kit">
      {CAMPOS_CUSTOS_KIT.map((c) => {
        const v = kit[c.chave];
        return (
          <div className="kit-linha" key={c.chave}>
            <div className="kit-rot">
              <b>{c.rotulo}</b>
              <small>{c.dica}</small>
            </div>
            <N valor={v.valor} min={0} disabled={disabled} unidade={v.base === "kwp" ? "R$/kWp" : "R$"} onChange={(x) => onChange({ ...kit, [c.chave]: { ...v, valor: x } })} />
            <select aria-label={`Forma de ${c.rotulo}`} value={v.base} disabled={disabled} onChange={(ev) => onChange({ ...kit, [c.chave]: { ...v, base: ev.target.value as BaseValor } })}>
              <option value="total">Valor total</option>
              <option value="kwp">Por kWp</option>
            </select>
            {kwp != null && <span className="kit-tot">{moeda(valorAplicado(v, kwp))}</span>}
          </div>
        );
      })}
    </div>
  );
}

/** Percentuais indiretos que continuam valendo (frete, seguro, garantia, administrativo). */
export function CamposIndiretos({ p, onChange, disabled }: { p: ParametrosCustos; onChange: (p: ParametrosCustos) => void; disabled?: boolean }) {
  return (
    <div className="g3">
      {CAMPOS_CUSTOS_INSTALACAO.filter((k) => k.grupo === "Indiretos").map((k) => (
        <N key={k.chave} rotulo={k.rotulo} unidade="%" escala={100} min={0} max={100} valor={p[k.chave]} disabled={disabled} onChange={(v) => onChange({ ...p, [k.chave]: v })} />
      ))}
    </div>
  );
}
