"use server";
import { exigirSessao } from "@/lib/session";

const MESES_NASA = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/**
 * Integração NASA POWER (API pública, sem credencial): climatologia mensal de irradiação global horizontal
 * (ALLSKY_SFC_SW_DWN, kWh/m²/dia). Requer acesso de rede do servidor a power.larc.nasa.gov.
 */
export async function buscarIrradiacaoNasa(lat: number, lng: number) {
  await exigirSessao("dimensionamento");
  if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) return { erro: "Coordenadas inválidas." };
  const url = `https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=ALLSKY_SFC_SW_DWN&community=RE&longitude=${lng}&latitude=${lat}&format=JSON`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000), cache: "no-store" });
    if (!r.ok) return { erro: `NASA POWER respondeu ${r.status}.` };
    const j = await r.json();
    const serie = j?.properties?.parameter?.ALLSKY_SFC_SW_DWN;
    const hsp = MESES_NASA.map((m) => Number(serie?.[m]));
    if (hsp.some((h) => !(h > 0 && h < 12))) return { erro: "Resposta da NASA POWER sem dados válidos para o ponto." };
    const periodo = j?.header?.range ?? (j?.header?.start ? `${j.header.start}–${j.header.end}` : null);
    return {
      irradiacao: {
        hsp: hsp.map((h) => Math.round(h * 100) / 100),
        fonte: `NASA POWER, ALLSKY_SFC_SW_DWN (plano horizontal), lat ${lat}, lon ${lng}`,
        referencia: periodo ? `Climatologia ${periodo}` : "Climatologia NASA POWER",
        atualizadoEm: new Date().toISOString().slice(0, 10),
      },
    };
  } catch {
    return { erro: "Não foi possível consultar a NASA POWER a partir do servidor (rede indisponível ou bloqueada). Digite os valores manualmente." };
  }
}
