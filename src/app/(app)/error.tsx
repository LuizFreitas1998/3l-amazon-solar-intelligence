"use client";
import Link from "next/link";
import { Aviso } from "@/components/ui";

export default function Erro({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl space-y-4 py-10">
      <h1 className="text-xl font-bold">Não foi possível concluir esta operação</h1>
      <Aviso tipo="erro">
        Ocorreu um erro inesperado. Tente novamente; se persistir, informe ao administrador
        {error.digest ? <> o código <code className="font-mono">{error.digest}</code></> : null}.
      </Aviso>
      <div className="flex gap-2">
        <button type="button" onClick={reset} className="btn-primario">Tentar novamente</button>
        <Link href="/" className="btn-secundario">Ir para o painel</Link>
      </div>
    </div>
  );
}
