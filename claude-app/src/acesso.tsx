/**
 * Controle de acesso por usuário e senha da versão Claude.
 * Senhas nunca são gravadas: só um hash PBKDF2-SHA256 com sal próprio por usuário.
 * A sessão fica na aba (sessionStorage) e expira em 8 horas.
 * Este login fica por cima do compartilhamento do Claude: ele limita o que cada pessoa faz,
 * mas quem não recebeu o link do Claude nem chega a esta tela.
 */
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { dbPronto, definirPapel, ehAdminClaude, meuId, useEstado, restricoesEfetivas, TELAS, RESTRICOES_ROTULOS, type PapelApp, type Restricoes, type Tela } from "./store";
import { Aviso, useToast, Confirmar } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface UsuarioApp {
  login: string;
  nome: string;
  papel: PapelApp;
  ativo: boolean;
  sal: string;
  hash: string;
  iteracoes: number;
  /** Aumenta a cada senha definida pelo administrador: derruba sessões e senhas pessoais antigas. */
  versaoSenha: number;
  /** Senha gerada pelo administrador, que o usuário deve trocar no primeiro acesso. */
  temporaria?: boolean;
  /** Quando o usuário trocou a temporária (a temporária deixa de valer). */
  trocadaEm?: string;
  /** Restrições por usuário (telas, propostas, preço, PDF, exclusão). Sem isto vale o padrão do papel. */
  restricoes?: Restricoes;
  criadoEm: string;
  atualizadoEm: string;
}

export const PAPEIS: [PapelApp, string, string][] = [
  ["admin", "Administrador", "Tudo, inclusive custos, margens, comissões e cadastro de usuários."],
  ["comercial", "Comercial", "Cria e edita clientes e propostas; custos, desconto e aprovação conforme as restrições."],
  ["consulta", "Consulta", "Só consulta; telas e propostas conforme as restrições."],
];
export const nomePapel = (p?: PapelApp) => PAPEIS.find((x) => x[0] === p)?.[1] ?? "—";

const ITERACOES = 310_000;
const DURACAO_MS = 8 * 3600_000;
const CHAVE_SESSAO = "3l-solar-sessao";

const b64 = (a: Uint8Array) => btoa(String.fromCharCode(...a));
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derivar(senha: string, sal: Uint8Array, iteracoes: number): Promise<string> {
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sal as BufferSource, iterations: iteracoes }, chave, 256);
  return b64(new Uint8Array(bits));
}
async function novaSenhaHash(senha: string) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  return { sal: b64(sal), hash: await derivar(senha, sal, ITERACOES), iteracoes: ITERACOES };
}
/** Compara sem atalho, para não vazar por tempo quantos caracteres batem. */
function iguais(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function conferirSenha(u: UsuarioApp, senha: string) {
  return iguais(await derivar(senha, deB64(u.sal), u.iteracoes), u.hash);
}

export const normalizarLogin = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
/** O usuário é o e-mail (minúsculo); ele também é o id do documento em usuarios/. */
export function validarLogin(s: string): string | null {
  if (s.length > 120 || !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(s)) return "Informe um e-mail válido (ex.: nome@3lamazon.com.br).";
  return null;
}
export function validarSenha(s: string): string | null {
  if (s.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) return "Use letras e números na senha.";
  return null;
}

/** Senha que o próprio usuário escolheu (em senhas/<id da conta Claude>, que só ele e o administrador leem). */
export interface SenhaPessoal {
  sal: string;
  hash: string;
  iteracoes: number;
  /** versaoSenha do usuário quando a troca foi feita: se o administrador redefinir, ela deixa de valer. */
  versaoBase: number;
  atualizadoEm: string;
}
type Pessoais = Record<string, SenhaPessoal>; // por e-mail

/** Senha temporária: 10 caracteres sem ambíguos (0/O, 1/l/I), com letras e números. */
export function gerarSenhaTemporaria(): string {
  const L = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const D = "23456789";
  const todos = L + D;
  for (;;) {
    const a = crypto.getRandomValues(new Uint32Array(10));
    const t = Array.from(a, (n) => todos[n % todos.length]).join("");
    if (/[A-Za-z]/.test(t) && /\d/.test(t)) return t;
  }
}

/* ---------- estado: usuários (do banco) e sessão (da aba) ---------- */

interface Sessao {
  login: string;
  versaoSenha: number;
  expira: number;
  /** Entrou com a senha temporária: precisa trocar antes de usar. */
  trocar?: boolean;
}
interface EstadoAcesso {
  carregado: boolean;
  semBanco: boolean;
  erro?: string;
  usuarios: Record<string, UsuarioApp>;
  /** Senhas pessoais desta conta Claude (null enquanto carrega). */
  pessoais: Pessoais | null;
  sessao: Sessao | null;
}
let ea: EstadoAcesso = { carregado: false, semBanco: false, usuarios: {}, pessoais: null, sessao: lerSessao() };
const ouv = new Set<() => void>();
function mudarA(p: Partial<EstadoAcesso>) {
  ea = { ...ea, ...p };
  sincronizarPapel();
  ouv.forEach((f) => f());
}
export function useAcesso() {
  return useSyncExternalStore(
    (f) => {
      ouv.add(f);
      return () => ouv.delete(f);
    },
    () => ea,
  );
}

function lerSessao(): Sessao | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(CHAVE_SESSAO) || "null");
    if (s && typeof s.login === "string" && s.expira > Date.now()) return s;
  } catch {
    /* sessão ilegível: pede login de novo */
  }
  return null;
}
function gravarSessao(s: Sessao | null) {
  try {
    if (s) sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify(s));
    else sessionStorage.removeItem(CHAVE_SESSAO);
  } catch {
    /* sem sessionStorage: a sessão dura só enquanto a página estiver aberta */
  }
}

/** Usuário logado, se a sessão ainda vale (existe, ativo, mesma senha, no prazo). */
export function usuarioAtual(e: EstadoAcesso = ea): UsuarioApp | null {
  const s = e.sessao;
  if (!s || s.expira <= Date.now()) return null;
  const u = e.usuarios[s.login];
  if (!u || !u.ativo || u.versaoSenha !== s.versaoSenha) return null;
  return u;
}
let papelAplicado: string | null = null;
function sincronizarPapel() {
  const u = usuarioAtual();
  const chave = u ? JSON.stringify([u.login, u.papel, u.restricoes ?? null]) : "";
  if (chave !== papelAplicado) {
    papelAplicado = chave;
    definirPapel(u?.papel, u?.restricoes, u?.login);
  }
}

let db: any = null;
export async function iniciarAcesso() {
  db = await dbPronto;
  if (!db) {
    mudarA({ carregado: true, semBanco: true });
    return;
  }
  db.collection("usuarios").onSnapshot(
    (snap: any) => {
      const m: Record<string, UsuarioApp> = {};
      for (const d of snap.docs) m[d.id] = { ...structuredClone(d.data()), login: d.id };
      // Um retrato vindo só do cache não prova que não há usuários: espera o servidor.
      if (snap.metadata.fromCache && !snap.docs.length) return;
      mudarA({ usuarios: m, carregado: true, erro: undefined });
    },
    (e: any) => mudarA({ carregado: true, erro: `Não foi possível ler os usuários (${e?.code ?? "erro"}).` }),
  );
  const id = await meuId();
  db.doc(`senhas/${id}`).onSnapshot(
    (snap: any) => {
      if (snap.metadata?.fromCache && !snap.exists) return;
      mudarA({ pessoais: snap.exists ? (structuredClone(snap.data()?.porEmail ?? {}) as Pessoais) : {} });
    },
    () => mudarA({ pessoais: {} }),
  );
  // Fecha a sessão quando o prazo acaba, mesmo sem clicar em nada.
  setInterval(() => {
    if (ea.sessao && ea.sessao.expira <= Date.now()) sair();
  }, 30_000);
}

export function sair() {
  gravarSessao(null);
  // Quem entrar depois começa pelo Painel, não na página de quem saiu.
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  mudarA({ sessao: null });
}

/* Tentativas erradas: espera crescente nesta aba (proteção de interface, não substitui o compartilhamento do Claude). */
const falhas: Record<string, { n: number; ate: number }> = {};

export async function entrar(loginBruto: string, senha: string) {
  const login = normalizarLogin(loginBruto);
  const f = falhas[login];
  if (f && f.ate > Date.now()) throw new Error(`Muitas tentativas. Aguarde ${Math.ceil((f.ate - Date.now()) / 1000)} s.`);
  const u = ea.usuarios[login];
  const p = u ? pessoalValida(u) : null;
  // Senha pessoal (trocada pelo usuário) tem prioridade; senão, a definida pelo administrador.
  const ref = p ?? (u && u.hash ? u : null);
  // Calcula o hash mesmo quando o usuário não existe, para responder no mesmo tempo.
  const ok = ref ? iguais(await derivar(senha, deB64(ref.sal), ref.iteracoes), ref.hash) : (await derivar(senha, new Uint8Array(16), ITERACOES), false);
  if (!ok || !u?.ativo) {
    const n = (f?.n ?? 0) + 1;
    falhas[login] = { n, ate: n >= 5 ? Date.now() + Math.min(300, 15 * 2 ** (n - 5)) * 1000 : 0 };
    throw new Error(u && !u.ativo && ok ? "Este usuário está desativado. Fale com o administrador." : "E-mail ou senha incorretos.");
  }
  delete falhas[login];
  const s: Sessao = { login, versaoSenha: u.versaoSenha, expira: Date.now() + DURACAO_MS, trocar: !p && !!u.temporaria };
  gravarSessao(s);
  mudarA({ sessao: s });
}

function pessoalValida(u: UsuarioApp): SenhaPessoal | null {
  const p = ea.pessoais?.[u.login];
  return p && p.versaoBase === u.versaoSenha ? p : null;
}

/** O próprio usuário define a senha dele (grava em senhas/<sua conta Claude>). */
export async function trocarMinhaSenha(atual: string | null, nova: string) {
  const u = usuarioAtual();
  if (!u || !db) throw new Error("Entre de novo para trocar a senha.");
  const es = validarSenha(nova);
  if (es) throw new Error(es);
  if (atual != null) {
    const ref = pessoalValida(u) ?? u;
    if (!iguais(await derivar(atual, deB64(ref.sal), ref.iteracoes), ref.hash)) throw new Error("A senha atual não confere.");
  }
  const h = await novaSenhaHash(nova);
  if (u.hash && iguais(await derivar(nova, deB64(u.sal), u.iteracoes), u.hash)) throw new Error("Escolha uma senha diferente da temporária.");
  const id = await meuId();
  const reg: SenhaPessoal = { ...h, versaoBase: u.versaoSenha, atualizadoEm: new Date().toISOString() };
  const porEmail = { ...(ea.pessoais ?? {}), [u.login]: reg };
  try {
    await db.doc(`senhas/${id}`).set({ porEmail });
  } catch (e: any) {
    if (e?.code === "invalid_argument" || e?.code === "permission_denied")
      throw new Error("Sua conta no Claude tem acesso só de leitura a esta plataforma, então a senha não pode ser trocada aqui. Peça ao administrador para liberar acesso de Colaborador.");
    throw new Error(`Não foi possível salvar a senha (${e?.code ?? e?.message ?? "erro"}).`);
  }
  const s = { ...ea.sessao!, trocar: false };
  gravarSessao(s);
  mudarA({ pessoais: porEmail, sessao: s });
}

/** Deixa entrar com a temporária quando a conta Claude não pode gravar a senha nova. */
export function seguirSemTrocar() {
  if (!ea.sessao) return;
  const s = { ...ea.sessao, trocar: false };
  gravarSessao(s);
  mudarA({ sessao: s });
}

function falhaGravar(e: any): never {
  if (e?.code === "invalid_argument" || e?.code === "permission_denied")
    throw new Error("Só o dono ou um Editor do compartilhamento no Claude pode gravar usuários.");
  throw new Error(`Não foi possível salvar o usuário (${e?.code ?? e?.message ?? "erro"}).`);
}

export async function salvarUsuario(dados: { login: string; nome: string; papel: PapelApp; ativo: boolean; senha?: string; temporaria?: boolean; restricoes?: Restricoes }, novo: boolean) {
  if (!db) throw new Error("Abra a plataforma no Claude para cadastrar usuários.");
  const login = normalizarLogin(dados.login);
  const el = validarLogin(login);
  if (el) throw new Error(el);
  if (!dados.nome.trim()) throw new Error("Informe o nome.");
  const atual = ea.usuarios[login];
  if (novo && atual) throw new Error("Já existe um usuário com esse e-mail.");
  if (!novo && !atual) throw new Error("Usuário não encontrado.");
  if (novo || dados.senha) {
    const es = validarSenha(dados.senha ?? "");
    if (es) throw new Error(es);
  }
  // Nunca deixa a plataforma sem um administrador ativo.
  const admins = Object.values(ea.usuarios).filter((u) => u.papel === "admin" && u.ativo && u.login !== login);
  if (!admins.length && (dados.papel !== "admin" || !dados.ativo)) throw new Error("Mantenha pelo menos um administrador ativo.");
  const agora = new Date().toISOString();
  const senha = dados.senha ? await novaSenhaHash(dados.senha) : null;
  const doc: Omit<UsuarioApp, "login"> & { trocadaEm?: string } = {
    nome: dados.nome.trim(),
    papel: dados.papel,
    ativo: dados.ativo,
    sal: senha?.sal ?? atual!.sal,
    hash: senha?.hash ?? atual!.hash,
    iteracoes: senha?.iteracoes ?? atual!.iteracoes,
    versaoSenha: senha ? (atual?.versaoSenha ?? 0) + 1 : atual!.versaoSenha,
    temporaria: senha ? !!dados.temporaria : !!atual!.temporaria,
    ...(senha ? {} : atual!.trocadaEm ? { trocadaEm: atual!.trocadaEm } : {}),
    ...(dados.papel !== "admin" && (dados.restricoes ?? atual?.restricoes) ? { restricoes: structuredClone(dados.restricoes ?? atual!.restricoes!) } : {}),
    criadoEm: atual?.criadoEm ?? agora,
    atualizadoEm: agora,
  };
  try {
    await db.doc(`usuarios/${login}`).set(doc);
  } catch (e) {
    falhaGravar(e);
  }
  // Já reflete aqui o que foi gravado, sem esperar o retorno do banco.
  const usuarios = { ...ea.usuarios, [login]: { ...doc, login } };
  // Quem trocou a própria senha continua logado com a senha nova.
  if (senha && ea.sessao?.login === login) {
    const s = { ...ea.sessao, versaoSenha: doc.versaoSenha };
    gravarSessao(s);
    mudarA({ sessao: s, usuarios });
  } else mudarA({ usuarios });
}

export async function excluirUsuario(login: string) {
  const outros = Object.values(ea.usuarios).filter((u) => u.papel === "admin" && u.ativo && u.login !== login);
  if (!outros.length) throw new Error("Mantenha pelo menos um administrador ativo.");
  try {
    await db.doc(`usuarios/${login}`).delete();
  } catch (e) {
    falhaGravar(e);
  }
}

/** Depois que o usuário criou a senha dele, a temporária deixa de valer para qualquer conta. */
async function invalidarTemporaria(u: UsuarioApp, quando: string) {
  if (!db) return;
  const { login, ...resto } = u;
  void login;
  await db.doc(`usuarios/${u.login}`).set({ ...resto, sal: "", hash: "", temporaria: false, trocadaEm: quando });
}

/* ---------- telas ---------- */

function Marca() {
  return (
    <div className="login-marca">
      <svg viewBox="0 0 40 40" width="48" height="48" aria-hidden="true">
        <rect width="40" height="40" rx="9" fill="#E0662B" />
        <path d="M23 6 11 22h8l-3 12 13-17h-8z" fill="#fff" />
      </svg>
      <div>
        <b>3L Amazon</b>
        <span>Solar Intelligence</span>
      </div>
    </div>
  );
}

function Moldura({ titulo, sub, children }: { titulo: string; sub?: string; children: ReactNode }) {
  return (
    <div className="login">
      <div className="login-lado">
        <Marca />
        <p>Dimensionamento, precificação e propostas de sistemas fotovoltaicos.</p>
      </div>
      <div className="login-form">
        <div className="login-caixa">
          <h1>{titulo}</h1>
          {sub && <p className="sub">{sub}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}

function CampoSenha({ rotulo, valor, onChange, auto, id }: { rotulo: string; valor: string; onChange: (v: string) => void; auto: string; id: string }) {
  const [ver, setVer] = useState(false);
  return (
    <label className="campo" htmlFor={id}>
      <span>{rotulo}</span>
      <span className="senha">
        <input id={id} type={ver ? "text" : "password"} value={valor} onChange={(e) => onChange(e.target.value)} autoComplete={auto} required />
        <button type="button" className="link" onClick={() => setVer(!ver)} aria-pressed={ver}>
          {ver ? "Ocultar" : "Mostrar"}
        </button>
      </span>
    </label>
  );
}

function TelaEntrar() {
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    setErro("");
    setOcupado(true);
    try {
      await entrar(login, senha);
    } catch (e) {
      setErro((e as Error).message);
      setSenha("");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <Moldura titulo="Entrar" sub="Use o seu e-mail e a senha que o administrador cadastrou para você.">
      <form onSubmit={enviar} className="login-campos">
        <label className="campo" htmlFor="login-usuario">
          <span>E-mail</span>
          <input id="login-usuario" type="email" inputMode="email" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus />
        </label>
        <CampoSenha id="login-senha" rotulo="Senha" valor={senha} onChange={setSenha} auto="current-password" />
        {erro && (
          <p className="login-erro" role="alert">
            {erro}
          </p>
        )}
        <button type="submit" disabled={ocupado || !login || !senha}>
          {ocupado ? "Conferindo…" : "Entrar"}
        </button>
        <p className="sub">Esqueceu a senha? Peça ao administrador para definir uma nova.</p>
      </form>
    </Moldura>
  );
}

function TelaPrimeiroAdmin() {
  const [nome, setNome] = useState("");
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [senha2, setSenha2] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    setErro("");
    if (senha !== senha2) return setErro("As senhas não conferem.");
    setOcupado(true);
    try {
      await salvarUsuario({ login, nome, papel: "admin", ativo: true, senha }, true);
      await entrar(login, senha);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <Moldura titulo="Primeiro acesso" sub="Nenhum usuário cadastrado ainda. Crie o administrador da plataforma; depois ele cadastra os demais em Configurações.">
      <form onSubmit={enviar} className="login-campos">
        <label className="campo" htmlFor="pa-nome">
          <span>Nome</span>
          <input id="pa-nome" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" required autoFocus />
        </label>
        <label className="campo" htmlFor="pa-login">
          <span>E-mail</span>
          <input id="pa-login" type="email" inputMode="email" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required />
          <em>Será o seu usuário para entrar.</em>
        </label>
        <CampoSenha id="pa-senha" rotulo="Senha" valor={senha} onChange={setSenha} auto="new-password" />
        <CampoSenha id="pa-senha2" rotulo="Repita a senha" valor={senha2} onChange={setSenha2} auto="new-password" />
        <p className="sub">Pelo menos 8 caracteres, com letras e números.</p>
        {erro && (
          <p className="login-erro" role="alert">
            {erro}
          </p>
        )}
        <button type="submit" disabled={ocupado}>
          {ocupado ? "Criando…" : "Criar administrador e entrar"}
        </button>
      </form>
    </Moldura>
  );
}

/** Troca de senha: obrigatória depois da temporária, ou pelo link "Trocar senha". */
function FormTrocarSenha({ pedirAtual, aoConcluir, aoCancelar }: { pedirAtual: boolean; aoConcluir: () => void; aoCancelar?: () => void }) {
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [nova2, setNova2] = useState("");
  const [erro, setErro] = useState("");
  const [semPermissao, setSemPermissao] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    setErro("");
    if (nova !== nova2) return setErro("As senhas novas não conferem.");
    setOcupado(true);
    try {
      await trocarMinhaSenha(pedirAtual ? atual : null, nova);
      aoConcluir();
    } catch (e) {
      const m = (e as Error).message;
      setErro(m);
      setSemPermissao(m.includes("só de leitura"));
    } finally {
      setOcupado(false);
    }
  };
  return (
    <form onSubmit={enviar} className="login-campos">
      {pedirAtual && <CampoSenha id="ts-atual" rotulo="Senha atual" valor={atual} onChange={setAtual} auto="current-password" />}
      <CampoSenha id="ts-nova" rotulo="Nova senha" valor={nova} onChange={setNova} auto="new-password" />
      <CampoSenha id="ts-nova2" rotulo="Repita a nova senha" valor={nova2} onChange={setNova2} auto="new-password" />
      <p className="sub">Pelo menos 8 caracteres, com letras e números. Só você vai saber esta senha.</p>
      {erro && (
        <p className="login-erro" role="alert">
          {erro}
        </p>
      )}
      <button type="submit" disabled={ocupado || !nova || !nova2 || (pedirAtual && !atual)}>
        {ocupado ? "Salvando…" : "Salvar nova senha"}
      </button>
      {semPermissao && !pedirAtual && (
        <button type="button" className="sec" onClick={seguirSemTrocar}>
          Continuar com a senha temporária
        </button>
      )}
      {aoCancelar && (
        <button type="button" className="sec" onClick={aoCancelar}>
          Cancelar
        </button>
      )}
    </form>
  );
}

/** Mostra a tela de entrada até haver um usuário válido; depois, o app. */
export function PortaoAcesso({ children }: { children: ReactNode }) {
  const a = useAcesso();
  useEstado(); // redesenha quando as permissões do Claude chegam
  useEffect(() => {
    sincronizarPapel();
  }, [a]);
  if (a.semBanco)
    return (
      <Moldura titulo="Abra no Claude">
        <Aviso tipo="alerta">O login usa o armazenamento do Claude. Abra a plataforma pelo link do Claude, com sua conta conectada.</Aviso>
      </Moldura>
    );
  if (a.erro)
    return (
      <Moldura titulo="Não foi possível entrar">
        <Aviso tipo="erro">{a.erro}</Aviso>
      </Moldura>
    );
  if (!a.carregado || a.pessoais === null)
    return (
      <Moldura titulo="Carregando…">
        <p className="sub">Conectando ao armazenamento do Claude.</p>
      </Moldura>
    );
  if (!Object.keys(a.usuarios).length) {
    if (ehAdminClaude()) return <TelaPrimeiroAdmin />;
    return (
      <Moldura titulo="Acesso ainda não liberado">
        <p className="sub">O administrador ainda não cadastrou os usuários desta plataforma. Peça a ele o seu acesso.</p>
      </Moldura>
    );
  }
  const u = usuarioAtual(a);
  if (!u) return <TelaEntrar />;
  if (a.sessao?.trocar)
    return (
      <Moldura titulo="Crie a sua senha" sub={`Olá, ${u.nome}. Você entrou com uma senha temporária. Escolha agora a sua senha pessoal para continuar.`}>
        <FormTrocarSenha pedirAtual={false} aoConcluir={() => {}} />
        <p className="sub">
          <button type="button" className="link" onClick={sair}>
            Sair
          </button>
        </p>
      </Moldura>
    );
  return <>{children}</>;
}

/** Nome, papel, Trocar senha e Sair na barra lateral. */
export function CartaoUsuario() {
  const a = useAcesso();
  const toast = useToast();
  const [trocar, setTrocar] = useState(false);
  const u = usuarioAtual(a);
  if (!u) return null;
  return (
    <div className="usuario-lat">
      {toast.el}
      <div>
        <b>{u.nome}</b>
        <span>{nomePapel(u.papel)}</span>
        <button className="link mini" onClick={() => setTrocar(true)}>
          Trocar senha
        </button>
      </div>
      <button className="sec claro" onClick={sair}>
        Sair
      </button>
      {trocar && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Trocar senha">
          <div className="caixa">
            <h2>Trocar senha</h2>
            <FormTrocarSenha
              pedirAtual
              aoConcluir={() => {
                setTrocar(false);
                toast.ok("Senha alterada.");
              }}
              aoCancelar={() => setTrocar(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- cadastro de usuários (Configurações, só administrador) ---------- */

type Form = { login: string; nome: string; papel: PapelApp; ativo: boolean; novo: boolean; restricoes: Restricoes };

function mensagemAcesso(nome: string, email: string, senha: string) {
  const link = "https://claude.ai/artifact/Pg9e3YLhY8TSaShwSJ6JvQ";
  return {
    assunto: "Seu acesso à plataforma 3L Amazon Solar Intelligence",
    corpo: `Olá, ${nome}.\n\nSeu acesso à plataforma 3L Amazon Solar Intelligence foi criado.\n\nEndereço: ${link}\nUsuário: ${email}\nSenha temporária: ${senha}\n\nNo primeiro acesso a plataforma vai pedir que você crie a sua própria senha. Não compartilhe esta mensagem.`,
  };
}

function SenhaGerada({ nome, email, senha, onFechar }: { nome: string; email: string; senha: string; onFechar: () => void }) {
  const m = mensagemAcesso(nome, email, senha);
  const [copiado, setCopiado] = useState("");
  const copiar = async (t: string, o: string) => {
    try {
      await navigator.clipboard.writeText(t);
      setCopiado(o);
    } catch {
      setCopiado("erro");
    }
  };
  const mailto = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(m.assunto)}&body=${encodeURIComponent(m.corpo)}`;
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Senha temporária">
      <div className="caixa">
        <h2>Senha temporária de {nome}</h2>
        <p className="sub">Envie ao usuário. Ela aparece só agora; no primeiro acesso ele cria a própria senha e a temporária deixa de valer.</p>
        <p className="senha-temp">
          <code>{senha}</code>
        </p>
        <textarea readOnly rows={8} value={m.corpo} aria-label="Mensagem para o usuário" onFocus={(e) => e.currentTarget.select()} />
        {copiado === "erro" && <p className="sub">Não deu para copiar automaticamente: selecione o texto acima e copie.</p>}
        <div className="acoes">
          <a className="botao" href={mailto} target="_blank" rel="noopener noreferrer">
            Enviar pelo meu e-mail
          </a>
          <button className="sec" onClick={() => copiar(m.corpo, "msg")}>
            {copiado === "msg" ? "Mensagem copiada" : "Copiar mensagem"}
          </button>
          <button className="sec" onClick={() => copiar(senha, "senha")}>
            {copiado === "senha" ? "Senha copiada" : "Copiar só a senha"}
          </button>
          <button className="sec" onClick={onFechar}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

/** Resumo curto das restrições na tabela de usuários. */
function resumoRestricoes(u: UsuarioApp) {
  if (u.papel === "admin") return "Acesso total";
  const r = restricoesEfetivas(u.papel, u.restricoes);
  const partes = [`${r.telas.length} de ${TELAS.length} telas`];
  if (r.soProprias) partes.push("só as próprias propostas");
  if (r.verCustos) partes.push("vê custos");
  if (u.papel === "comercial") {
    if (!r.editarPreco) partes.push("sem desconto");
    if (r.aprovarVenda) partes.push("aprova venda");
    if (r.excluir) partes.push("exclui");
  }
  return partes.join(" · ");
}

/** Caixas de restrição por usuário no cadastro. */
function RestricoesForm({ papel, r, onChange }: { papel: PapelApp; r: Restricoes; onChange: (r: Restricoes) => void }) {
  if (papel === "admin") return <p className="sub">Administrador tem acesso a todas as telas e funções.</p>;
  const leitura = papel === "consulta";
  const marcarTela = (t: Tela, v: boolean) => onChange({ ...r, telas: v ? [...r.telas, t] : r.telas.filter((x) => x !== t) });
  return (
    <fieldset className="restricoes">
      <legend>Restrições deste usuário</legend>
      <div className="restr-grupo">
        <b>Telas que pode abrir</b>
        <span className="sub">O Painel é sempre visível.</span>
        {TELAS.map(([t, nome]) => (
          <label key={t} className="check">
            <input type="checkbox" data-tela={t} checked={r.telas.includes(t)} onChange={(e) => marcarTela(t, e.target.checked)} /> {nome}
          </label>
        ))}
      </div>
      <div className="restr-grupo">
        <b>Propostas e valores</b>
        {leitura && <span className="sub">Consulta só lê: negociar, aprovar e excluir não se aplicam.</span>}
        {RESTRICOES_ROTULOS.map(([k, nome, dica]) => {
          const desliga = leitura && (k === "editarPreco" || k === "aprovarVenda" || k === "excluir");
          return (
            <label key={k} className="check" title={dica}>
              <input type="checkbox" data-restr={k} checked={!desliga && r[k]} disabled={desliga || (k === "pdfGerencial" && !r.verCustos)} onChange={(e) => onChange({ ...r, [k]: e.target.checked, ...(k === "verCustos" && !e.target.checked ? { pdfGerencial: false } : {}) })} />
              <span>
                {nome}
                <small>{dica}</small>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function GestaoUsuarios() {
  const a = useAcesso();
  const toast = useToast();
  const eu = usuarioAtual(a);
  const [f, setF] = useState<Form | null>(null);
  const [apagar, setApagar] = useState("");
  const [redefinir, setRedefinir] = useState("");
  const [gerada, setGerada] = useState<{ nome: string; email: string; senha: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [trocas, setTrocas] = useState<Record<string, SenhaPessoal[]>>({});
  const ehAdmin = eu?.papel === "admin";
  const podeGravar = ehAdminClaude();
  // Administrador acompanha quem já trocou a temporária (e a invalida).
  useEffect(() => {
    if (!ehAdmin || !podeGravar || !db) return;
    return db.collection("senhas").onSnapshot(
      (snap: any) => {
        const m: Record<string, SenhaPessoal[]> = {};
        for (const d of snap.docs) for (const [email, reg] of Object.entries((d.data()?.porEmail ?? {}) as Pessoais)) (m[email] ??= []).push(reg);
        setTrocas(m);
      },
      () => {},
    );
  }, [ehAdmin, podeGravar]);
  useEffect(() => {
    if (!podeGravar) return;
    for (const u of Object.values(a.usuarios)) {
      if (!u.temporaria || !u.hash) continue;
      const r = trocas[u.login]?.find((x) => x.versaoBase === u.versaoSenha);
      if (r) invalidarTemporaria(u, r.atualizadoEm).catch(() => {});
    }
  }, [trocas, a.usuarios, podeGravar]);
  if (!ehAdmin || !eu) return null;
  const lista = Object.values(a.usuarios).sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
  const situacaoSenha = (u: UsuarioApp) => {
    if (u.temporaria && u.hash) return trocas[u.login]?.some((x) => x.versaoBase === u.versaoSenha) ? "Definida pelo usuário" : "Temporária (aguardando troca)";
    if (u.temporaria || u.trocadaEm) return "Definida pelo usuário";
    return "Definida";
  };
  const salvar = async () => {
    if (!f) return;
    setOcupado(true);
    try {
      const senha = f.novo ? gerarSenhaTemporaria() : undefined;
      await salvarUsuario({ login: f.login, nome: f.nome, papel: f.papel, ativo: f.ativo, senha, temporaria: !!senha, restricoes: f.restricoes }, f.novo);
      if (senha) setGerada({ nome: f.nome.trim(), email: normalizarLogin(f.login), senha });
      else toast.ok("Usuário atualizado.");
      setF(null);
    } catch (e) {
      toast.erro(e);
    } finally {
      setOcupado(false);
    }
  };
  const novaTemporaria = async (login: string) => {
    const u = a.usuarios[login];
    if (!u) return;
    try {
      const senha = gerarSenhaTemporaria();
      await salvarUsuario({ login, nome: u.nome, papel: u.papel, ativo: u.ativo, senha, temporaria: true }, false);
      setGerada({ nome: u.nome, email: login, senha });
    } catch (e) {
      toast.erro(e);
    }
  };
  return (
    <div className="cartao" id="usuarios">
      {toast.el}
      <h2>Usuários e senhas</h2>
      <p className="sub">
        Cada usuário entra com o e-mail. Ao cadastrar, a plataforma gera uma senha temporária para você enviar; no primeiro acesso o próprio usuário cria a senha dele, que ninguém mais conhece. As senhas não ficam gravadas, só uma impressão (hash) que não permite recuperá-las. Para quem esqueceu, gere uma nova senha temporária. O papel e as restrições de cada usuário (telas, propostas, preço, aprovação, PDF gerencial, exclusão) limitam o que o compartilhamento do Claude já permite.
      </p>
      {!podeGravar && <Aviso tipo="alerta">Para cadastrar ou alterar usuários, você precisa ser dono ou Editor no compartilhamento do Claude.</Aviso>}
      <div className="scroll">
        <table className="tab stack">
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Papel</th>
              <th>Situação</th>
              <th>Senha</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lista.map((u) => (
              <tr key={u.login}>
                <td data-l="Nome">
                  {u.nome}
                  {u.login === eu.login && <small className="fict"> (você)</small>}
                </td>
                <td data-l="E-mail">
                  <code>{u.login}</code>
                </td>
                <td data-l="Papel">
                  {nomePapel(u.papel)}
                  <small className="restr-resumo">{resumoRestricoes(u)}</small>
                </td>
                <td data-l="Situação">{u.ativo ? "Ativo" : "Desativado"}</td>
                <td data-l="Senha">{situacaoSenha(u)}</td>
                <td className="acoes-l">
                  {podeGravar && (
                    <>
                      <button className="link" onClick={() => setF({ login: u.login, nome: u.nome, papel: u.papel, ativo: u.ativo, novo: false, restricoes: restricoesEfetivas(u.papel, u.restricoes) })}>
                        Editar
                      </button>
                      {u.login !== eu.login && (
                        <>
                          <button className="link" onClick={() => setRedefinir(u.login)}>
                            Nova senha temporária
                          </button>
                          <button className="link" onClick={() => setApagar(u.login)}>
                            Excluir
                          </button>
                        </>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {podeGravar && !f && (
        <div className="acoes">
          <button onClick={() => setF({ login: "", nome: "", papel: "comercial", ativo: true, novo: true, restricoes: restricoesEfetivas("comercial") })}>Novo usuário</button>
        </div>
      )}
      {f && (
        <div className="form-usuario">
          <h3>{f.novo ? "Novo usuário" : `Editar ${f.nome}`}</h3>
          <div className="g3">
            <label className="campo">
              <span>Nome</span>
              <input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
            </label>
            <label className="campo">
              <span>E-mail (usuário)</span>
              <input type="email" inputMode="email" value={f.login} disabled={!f.novo} onChange={(e) => setF({ ...f, login: e.target.value })} autoCapitalize="none" spellCheck={false} autoComplete="off" />
            </label>
            <label className="campo">
              <span>Papel</span>
              <select value={f.papel} onChange={(e) => setF({ ...f, papel: e.target.value as PapelApp, restricoes: restricoesEfetivas(e.target.value as PapelApp) })}>
                {PAPEIS.map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
              <em>{PAPEIS.find((p) => p[0] === f.papel)?.[2]}</em>
            </label>
            <label className="check">
              <input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativo (pode entrar)
            </label>
          </div>
          <RestricoesForm papel={f.papel} r={f.restricoes} onChange={(r) => setF({ ...f, restricoes: r })} />
          {f.novo && <p className="sub">Ao salvar, a plataforma gera uma senha temporária e mostra a mensagem para você enviar ao e-mail do usuário.</p>}
          <div className="acoes">
            <button className="sec" onClick={() => setF(null)}>
              Cancelar
            </button>
            <button onClick={salvar} disabled={ocupado}>
              {ocupado ? "Salvando…" : f.novo ? "Cadastrar e gerar senha temporária" : "Salvar usuário"}
            </button>
          </div>
        </div>
      )}
      {gerada && <SenhaGerada {...gerada} onFechar={() => setGerada(null)} />}
      {redefinir && (
        <Confirmar
          texto={`Gerar uma nova senha temporária para ${a.usuarios[redefinir]?.nome ?? redefinir}? A senha atual dele deixa de valer.`}
          onNao={() => setRedefinir("")}
          onSim={() => {
            const l = redefinir;
            setRedefinir("");
            novaTemporaria(l);
          }}
        />
      )}
      {apagar && (
        <Confirmar
          texto={`Excluir o usuário ${a.usuarios[apagar]?.nome ?? apagar}? Ele não poderá mais entrar.`}
          onNao={() => setApagar("")}
          onSim={async () => {
            const l = apagar;
            setApagar("");
            try {
              await excluirUsuario(l);
              toast.ok("Usuário excluído.");
            } catch (e) {
              toast.erro(e);
            }
          }}
        />
      )}
    </div>
  );
}
