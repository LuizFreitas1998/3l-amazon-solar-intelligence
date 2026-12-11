"use client";
import { useActionState } from "react";
import { entrar, criarPrimeiroAdmin } from "./actions";
import { LogoMarca } from "@/components/Logo";

export function FormLogin({ primeiroAcesso }: { primeiroAcesso: boolean }) {
  const [estado, acao, pendente] = useActionState(primeiroAcesso ? criarPrimeiroAdmin : entrar, {});
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-marca-800 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3">
          <LogoMarca className="h-12 w-11" />
          <div>
            <div className="text-lg font-bold">3L Amazon</div>
            <div className="text-xs font-medium tracking-widest text-laranja-400">SOLAR INTELLIGENCE</div>
          </div>
        </div>
        <div>
          <h1 className="max-w-md text-4xl font-bold leading-tight">
            Engenharia, orçamento e viabilidade fotovoltaica <span className="text-laranja-400">em um só lugar.</span>
          </h1>
          <p className="mt-4 max-w-md text-white/70">
            Dimensionamento auditável, precificação por base de incidência, comissões e propostas com a identidade da 3L Amazon.
          </p>
        </div>
        <div className="text-xs text-white/40">© {new Date().getFullYear()} 3L Amazon</div>
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-laranja-500/20 blur-3xl" />
      </div>
      <div className="flex items-center justify-center p-6">
        <form action={acao} className="w-full max-w-sm space-y-4">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <LogoMarca className="h-10 w-9" />
            <div className="font-bold">3L Amazon Solar Intelligence</div>
          </div>
          <h2 className="text-2xl font-bold">{primeiroAcesso ? "Primeiro acesso" : "Entrar"}</h2>
          {primeiroAcesso && <p className="text-sm text-suave">A plataforma ainda não tem usuários. Crie o administrador principal: ele cadastra os demais usuários em Configurações.</p>}
          {primeiroAcesso && (
            <div>
              <label className="rotulo" htmlFor="nome">Seu nome</label>
              <input id="nome" name="nome" required className="input" autoComplete="name" />
            </div>
          )}
          <div>
            <label className="rotulo" htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" autoComplete="username" required className="input" defaultValue={estado.email ?? ""} key={estado.email ?? ""} />
          </div>
          <div>
            <label className="rotulo" htmlFor="senha">{primeiroAcesso ? "Senha (mínimo 10 caracteres)" : "Senha"}</label>
            <input id="senha" name="senha" type="password" autoComplete={primeiroAcesso ? "new-password" : "current-password"} required minLength={primeiroAcesso ? 10 : undefined} className="input" />
          </div>
          {estado?.erro && <p className="text-sm text-red-600">{estado.erro}</p>}
          <button className="btn-primario w-full" disabled={pendente}>{pendente ? "Aguarde…" : primeiroAcesso ? "Criar administrador e entrar" : "Entrar"}</button>
        </form>
      </div>
    </div>
  );
}
