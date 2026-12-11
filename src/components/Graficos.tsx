"use client";
import { Bar, BarChart, CartesianGrid, Legend, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import { MESES } from "@/lib/engine/ongrid";
import { moeda, num } from "@/lib/format";

const VERDE = "#2f7d5b";
const LARANJA = "#E0662B";
const eixo = { fontSize: 11, fill: "var(--muted)" };

export function GraficoConsumoGeracao({ consumo, geracao }: { consumo: number[]; geracao: number[] }) {
  const dados = MESES.map((m, i) => ({ mes: m, Consumo: Math.round(consumo[i] ?? 0), Geração: Math.round(geracao[i] ?? 0) }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={dados} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="mes" tick={eixo} axisLine={false} tickLine={false} />
        <YAxis tick={eixo} axisLine={false} tickLine={false} width={48} />
        <Tooltip formatter={(v) => `${num(Number(v), 0)} kWh`} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12 }} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="Consumo" fill={VERDE} radius={[4, 4, 0, 0]} />
        <Bar dataKey="Geração" fill={LARANJA} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function GraficoFluxo({ linhas, capex }: { linhas: { ano: number; fluxo: number; acumulado: number }[]; capex: number }) {
  const dados = [{ ano: 0, fluxo: -capex, acumulado: -capex }, ...linhas].map((l) => ({ ano: l.ano, "Fluxo anual": Math.round(l.fluxo), "Acumulado": Math.round(l.acumulado) }));
  return (
    <ResponsiveContainer width="100%" height={280}>
      <ComposedChart data={dados} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="ano" tick={eixo} axisLine={false} tickLine={false} />
        <YAxis tick={eixo} axisLine={false} tickLine={false} width={70} tickFormatter={(v) => `${Math.round(v / 1000)} mil`} />
        <Tooltip formatter={(v) => moeda(Number(v))} labelFormatter={(l) => `Ano ${l}`} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12 }} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine y={0} stroke="var(--muted)" />
        <Bar dataKey="Fluxo anual" fill={VERDE} radius={[3, 3, 0, 0]} />
        <Line dataKey="Acumulado" stroke={LARANJA} strokeWidth={2.5} dot={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function GraficoBarrasSimples({ dados, formato = "moeda" }: { dados: { nome: string; valor: number }[]; formato?: "moeda" | "num" }) {
  // Contagens: marcas inteiras explícitas (0, 1, 2…) para não repetir rótulos arredondados.
  const maxInt = Math.max(1, Math.ceil(Math.max(0, ...dados.map((d) => d.valor))));
  const passo = Math.max(1, Math.ceil(maxInt / 5));
  const marcasInt = formato === "num" ? Array.from({ length: Math.ceil(maxInt / passo) + 1 }, (_, i) => i * passo) : undefined;
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={dados} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" horizontal={false} />
        <XAxis type="number" allowDecimals={formato === "moeda"} ticks={marcasInt} domain={marcasInt ? [0, marcasInt[marcasInt.length - 1]] : undefined} tick={eixo} axisLine={false} tickLine={false} tickFormatter={(v) => (formato === "moeda" ? `${Math.round(v / 1000)} mil` : num(v, 0))} />
        <YAxis type="category" dataKey="nome" tick={eixo} axisLine={false} tickLine={false} width={130} />
        <Tooltip formatter={(v) => (formato === "moeda" ? moeda(Number(v)) : num(Number(v), 1))} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12 }} />
        <Bar dataKey="valor" fill={LARANJA} radius={[0, 4, 4, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
