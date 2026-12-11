"use client";
import { useSearchParams, usePathname, useRouter } from "next/navigation";
import { X } from "lucide-react";

/** Mostra a mensagem de erro devolvida por uma ação em `?erro=`. */
export function AvisoErroUrl() {
  const sp = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const erro = sp.get("erro");
  if (!erro) return null;
  const fechar = () => {
    const q = new URLSearchParams(sp.toString());
    q.delete("erro");
    router.replace(pathname + (q.size ? `?${q}` : ""), { scroll: false });
  };
  return (
    <div role="alert" className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-900 dark:text-red-200">
      <span>{erro}</span>
      <button type="button" onClick={fechar} aria-label="Fechar aviso" className="shrink-0 opacity-70 hover:opacity-100"><X className="h-4 w-4" /></button>
    </div>
  );
}
