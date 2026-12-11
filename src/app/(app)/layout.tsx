import { exigirSessao } from "@/lib/session";
import { pode, PERFIS, MATRIZ_PERMISSOES, type Modulo, type Perfil } from "@/lib/permissions";
import { Sidebar } from "@/components/Sidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { sair } from "../login/actions";
import { LogOut } from "lucide-react";
import { Suspense } from "react";
import { AvisoErroUrl } from "@/components/AvisoErroUrl";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await exigirSessao();
  const permitidos = (Object.keys(MATRIZ_PERMISSOES) as Modulo[]).filter((m) => pode(s.perfil, m));
  return (
    <div className="min-h-screen">
      <Sidebar permitidos={permitidos} />
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center justify-end gap-3 border-b border-borda bg-bg/80 px-4 py-3 backdrop-blur lg:px-8">
          <div className="text-right leading-tight">
            <div className="text-sm font-semibold">{s.nome}</div>
            <div className="text-xs text-suave">{PERFIS[s.perfil as Perfil] ?? s.perfil}</div>
          </div>
          <ThemeToggle />
          <form action={sair}>
            <button className="btn-secundario !px-2.5" title="Sair" aria-label="Sair">
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 lg:px-8">
          <Suspense fallback={null}><AvisoErroUrl /></Suspense>
          {children}
        </main>
      </div>
    </div>
  );
}
