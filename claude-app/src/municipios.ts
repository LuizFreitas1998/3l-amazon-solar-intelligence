/** Irradiação por município (Atlas Brasileiro de Energia Solar 2017, INPE/LABREN), arquivo hsp-municipios.json. */
import { useSyncExternalStore } from "react";

export interface Municipio {
  ibge: number;
  nome: string;
  uf: string;
  lat: number;
  lon: number;
  /** Irradiação global horizontal média diária por mês, kWh/m²·dia (= HSP). */
  hsp: number[];
}

type EstadoMun = { status: "carregando" | "ok" | "erro"; lista: Municipio[]; fonte: string };
let estado: EstadoMun = { status: "carregando", lista: [], fonte: "" };
const ouvintes = new Set<() => void>();
let iniciado = false;

export function carregarMunicipios() {
  if (iniciado) return;
  iniciado = true;
  fetch("hsp-municipios.json")
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    })
    .then((d: { fonte: string; municipios: [number, string, string, number, number, number[]][] }) => {
      estado = {
        status: "ok",
        fonte: d.fonte,
        lista: d.municipios.map(([ibge, nome, uf, lat, lon, v]) => ({ ibge, nome, uf, lat, lon, hsp: v.map((x) => Math.round(x / 10) / 100) })),
      };
      ouvintes.forEach((f) => f());
    })
    .catch(() => {
      estado = { ...estado, status: "erro" };
      ouvintes.forEach((f) => f());
    });
}

export function useMunicipios(): EstadoMun {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => estado,
  );
}

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function buscarMunicipio(nome: string | undefined, uf: string | undefined): Municipio | undefined {
  if (!nome || !uf || estado.status !== "ok") return undefined;
  const n = normal(nome);
  return estado.lista.find((m) => m.uf === uf && normal(m.nome) === n);
}

export const porIbge = (ibge: number) => estado.lista.find((m) => m.ibge === ibge);

export function irradiacaoDe(m: Municipio) {
  return {
    hsp: [...m.hsp],
    fonte: "Atlas Brasileiro de Energia Solar 2017 (INPE/LABREN): irradiação global horizontal",
    referencia: `${m.nome}/${m.uf} (sede: ${m.lat.toFixed(2)}, ${m.lon.toFixed(2)})`,
    atualizadoEm: new Date().toISOString().slice(0, 10),
    ficticio: false,
  };
}
