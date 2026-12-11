import type { ReactNode } from "react";

export function Cabecalho({ titulo, subtitulo, acoes }: { titulo: string; subtitulo?: ReactNode; acoes?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{titulo}</h1>
        {subtitulo && <p className="mt-1 text-sm text-suave">{subtitulo}</p>}
      </div>
      {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
    </div>
  );
}

export function Kpi({ rotulo, valor, detalhe, destaque }: { rotulo: string; valor: ReactNode; detalhe?: ReactNode; destaque?: boolean }) {
  return (
    <div className={`card ${destaque ? "!border-laranja-500/40 !bg-laranja-500/5" : ""}`}>
      <div className="text-xs font-medium text-suave">{rotulo}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums tracking-tight">{valor}</div>
      {detalhe && <div className="mt-1 text-xs text-suave">{detalhe}</div>}
    </div>
  );
}

const CORES: Record<string, string> = {
  verde: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  laranja: "bg-laranja-500/15 text-laranja-600 dark:text-laranja-400",
  cinza: "bg-surface-2 text-suave",
  vermelho: "bg-red-500/15 text-red-700 dark:text-red-300",
  azul: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  amarelo: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
};

export function Selo({ cor = "cinza", children }: { cor?: keyof typeof CORES | string; children: ReactNode }) {
  return <span className={`selo ${CORES[cor] ?? CORES.cinza}`}>{children}</span>;
}

export function SeloFicticio() {
  return <Selo cor="amarelo">Dado fictício</Selo>;
}

export function Aviso({ tipo = "info", children }: { tipo?: "info" | "alerta" | "erro" | "ok"; children: ReactNode }) {
  const c = {
    info: "border-sky-500/30 bg-sky-500/10 text-sky-900 dark:text-sky-200",
    alerta: "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200",
    erro: "border-red-500/40 bg-red-500/10 text-red-900 dark:text-red-200",
    ok: "border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200",
  }[tipo];
  return <div className={`rounded-xl border px-4 py-3 text-sm ${c}`}>{children}</div>;
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-borda p-10 text-center text-sm text-suave">{children}</div>;
}
