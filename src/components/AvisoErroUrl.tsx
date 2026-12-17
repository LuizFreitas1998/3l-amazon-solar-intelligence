"use client";
import { useEffect, useState } from "react";
import { useSearchParams, usePathname, useRouter } from "next/navigation";
import { X } from "lucide-react";

/** Mostra a mensagem de erro devolvida por uma ação em `?erro=`. */
export function AvisoErroUrl() {
  const sp = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const erro = sp.get("erro");
  const marca = erro ? `${sp.get("en") ?? ""}|${erro}` : null;
  // O aviso vale para a ação que falhou: some quando a pessoa envia o próximo formulário.
  const [oculto, setOculto] = useState<string | null>(null);
  useEffect(() => {
    if (!marca) return;
    const aoEnviar = () => setOculto(marca);
    document.addEventListener("submit", aoEnviar, true);
    return () => document.removeEventListener("submit", aoEnviar, true);
  }, [marca]);
  // Depois do envio, tira o erro do endereço (sem recarregar) para ele não voltar ao atualizar a página.
  useEffect(() => {
    if (!marca || oculto !== marca) return;
    const t = setTimeout(() => {
      const q = new URLSearchParams(window.location.search);
      if (`${q.get("en") ?? ""}|${q.get("erro")}` !== marca) return;
      q.delete("erro");
      q.delete("en");
      router.replace(pathname + (q.size ? `?${q}` : ""), { scroll: false });
    }, 1500);
    return () => clearTimeout(t);
  }, [marca, oculto, pathname, router]);
  if (!erro || oculto === marca) return null;
  const fechar = () => {
    const q = new URLSearchParams(sp.toString());
    q.delete("erro");
    q.delete("en");
    router.replace(pathname + (q.size ? `?${q}` : ""), { scroll: false });
  };
  return (
    <div role="alert" className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-900 dark:text-red-200">
      <span>{erro}</span>
      <button type="button" onClick={fechar} aria-label="Fechar aviso" className="shrink-0 opacity-70 hover:opacity-100"><X className="h-4 w-4" /></button>
    </div>
  );
}
