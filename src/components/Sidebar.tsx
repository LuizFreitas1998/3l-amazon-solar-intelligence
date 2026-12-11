"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  LayoutDashboard, Users, Handshake, FileText, Calculator, Sun, BatteryCharging, Combine, ShieldOff, Battery,
  Package, Truck, Layers, BadgeDollarSign, Percent, TrendingUp, FileSignature, KanbanSquare, Activity, BarChart3,
  Settings, Menu, X, type LucideIcon,
} from "lucide-react";
import { LogoMarca } from "./Logo";

type Item = { href: string; nome: string; icone: LucideIcon; fase?: number; modulo?: string };

const GRUPOS: { titulo: string; itens: Item[] }[] = [
  { titulo: "Visão geral", itens: [{ href: "/", nome: "Dashboard executivo", icone: LayoutDashboard, modulo: "dashboard" }] },
  {
    titulo: "Comercial",
    itens: [
      { href: "/clientes", nome: "Clientes", icone: Users, modulo: "clientes" },
      { href: "#crm", nome: "CRM comercial", icone: Handshake, fase: 3 },
      { href: "/contas", nome: "Contas de energia", icone: FileText, modulo: "contas" },
      { href: "/propostas", nome: "Propostas comerciais", icone: FileSignature, modulo: "propostas" },
    ],
  },
  {
    titulo: "Engenharia",
    itens: [
      { href: "/propostas/nova?tipo=on_grid", nome: "Dimensionamento FV", icone: Calculator, modulo: "dimensionamento" },
      { href: "/propostas/nova?tipo=on_grid&s=1", nome: "Simulador On Grid", icone: Sun, modulo: "dimensionamento" },
      { href: "/propostas/nova?tipo=off_grid", nome: "Simulador Off Grid", icone: BatteryCharging, modulo: "dimensionamento" },
      { href: "#hibrido", nome: "Simulador híbrido", icone: Combine, fase: 2 },
      { href: "#zerogrid", nome: "Simulador Zero Grid", icone: ShieldOff, fase: 2 },
      { href: "#bess", nome: "Armazenamento BESS", icone: Battery, fase: 2 },
      { href: "/equipamentos", nome: "Banco de equipamentos", icone: Package, modulo: "equipamentos" },
      { href: "#fornecedores", nome: "Fornecedores", icone: Truck, fase: 3 },
    ],
  },
  {
    titulo: "Financeiro",
    itens: [
      { href: "/propostas?aba=custos", nome: "Composição de custos", icone: Layers, modulo: "custos" },
      { href: "/propostas?aba=precificacao", nome: "Precificação", icone: BadgeDollarSign, modulo: "custos" },
      { href: "/comissoes", nome: "Comissões comerciais", icone: Percent, modulo: "comissoes" },
      { href: "/propostas?aba=viabilidade", nome: "Viabilidade financeira", icone: TrendingUp, modulo: "propostas" },
    ],
  },
  {
    titulo: "Operação",
    itens: [
      { href: "#projetos", nome: "Gestão de projetos", icone: KanbanSquare, fase: 3 },
      { href: "#monitoramento", nome: "Monitoramento de usinas", icone: Activity, fase: 4 },
      { href: "#relatorios", nome: "Relatórios gerenciais", icone: BarChart3, fase: 3 },
      { href: "/configuracoes", nome: "Configurações", icone: Settings, modulo: "configuracoes" },
    ],
  },
];

export function Sidebar({ permitidos }: { permitidos: string[] }) {
  const path = usePathname();
  const [aberto, setAberto] = useState(false);
  const ativo = (href: string) => {
    const base = href.split("?")[0];
    return base === "/" ? path === "/" : path.startsWith(base);
  };
  const conteudo = (
    <nav className="flex h-full flex-col gap-4 overflow-y-auto px-3 py-4">
      <Link href="/" className="flex items-center gap-3 px-2 pb-2">
        <LogoMarca className="h-10 w-9 shrink-0" />
        <div className="leading-tight">
          <div className="text-sm font-bold text-white">3L Amazon</div>
          <div className="text-[11px] font-medium tracking-wide text-laranja-400">SOLAR INTELLIGENCE</div>
        </div>
      </Link>
      {GRUPOS.map((g) => (
        <div key={g.titulo}>
          <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-widest text-white/40">{g.titulo}</div>
          <ul className="space-y-0.5">
            {g.itens
              .filter((it) => it.fase || !it.modulo || permitidos.includes(it.modulo))
              .map((it) => {
                const Icone = it.icone;
                if (it.fase)
                  return (
                    <li key={it.nome}>
                      <span className="flex cursor-not-allowed items-center gap-3 rounded-lg px-2 py-1.5 text-sm text-white/35" title={`Previsto para a Fase ${it.fase}`}>
                        <Icone className="h-4 w-4" />
                        <span className="flex-1">{it.nome}</span>
                        <span className="rounded bg-white/10 px-1.5 text-[10px]">Fase {it.fase}</span>
                      </span>
                    </li>
                  );
                return (
                  <li key={it.nome}>
                    <Link
                      href={it.href}
                      onClick={() => setAberto(false)}
                      className={`flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm transition ${
                        ativo(it.href) && !it.href.includes("?") ? "bg-laranja-500 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icone className="h-4 w-4" />
                      {it.nome}
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
  return (
    <>
      <button className="btn-secundario fixed left-3 top-3 z-40 !px-2.5 lg:hidden" onClick={() => setAberto(true)} aria-label="Abrir menu">
        <Menu className="h-4 w-4" />
      </button>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 bg-marca-800 lg:block">{conteudo}</aside>
      {aberto && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setAberto(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-marca-800">
            <button className="absolute right-2 top-3 p-2 text-white" onClick={() => setAberto(false)} aria-label="Fechar menu">
              <X className="h-5 w-5" />
            </button>
            {conteudo}
          </aside>
        </div>
      )}
    </>
  );
}
