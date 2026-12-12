/**
 * Controle de acesso por usuário e senha da versão Claude.
 * Senhas nunca são gravadas: só um hash PBKDF2-SHA256 com sal próprio por usuário.
 * A sessão fica na aba (sessionStorage) e expira em 8 horas.
 * Este login fica por cima do compartilhamento do Claude: ele limita o que cada pessoa faz,
 * mas quem não recebeu o link do Claude nem chega a esta tela.
 */
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { dbPronto, definirPapel, ehAdminClaude, useEstado, type PapelApp } from "./store";
import { Aviso, dataBR, useToast, Confirmar } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface UsuarioApp {
  login: string;
  nome: string;
  papel: PapelApp;
  ativo: boolean;
  sal: string;
  hash: string;
  iteracoes: number;
  /** Aumenta a cada troca de senha: derruba sessões abertas com a senha antiga. */
  versaoSenha: number;
  criadoEm: string;
  atualizadoEm: string;
}

export const PAPEIS: [PapelApp, string, string][] = [
  ["admin", "Administrador", "Tudo, inclusive custos, margens, comissões e cadastro de usuários."],
  ["comercial", "Comercial", "Cria e edita clientes e propostas, sem ver custos nem margens."],
  ["consulta", "Consulta", "Só consulta, sem ver custos."],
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

/* ---------- estado: usuários (do banco) e sessão (da aba) ---------- */

interface Sessao {
  login: string;
  versaoSenha: number;
  expira: number;
}
interface EstadoAcesso {
  carregado: boolean;
  semBanco: boolean;
  erro?: string;
  usuarios: Record<string, UsuarioApp>;
  sessao: Sessao | null;
}
let ea: EstadoAcesso = { carregado: false, semBanco: false, usuarios: {}, sessao: lerSessao() };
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
let papelAplicado: PapelApp | undefined | null = null;
function sincronizarPapel() {
  const p = usuarioAtual()?.papel;
  if (p !== papelAplicado) {
    papelAplicado = p;
    definirPapel(p);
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
  // Calcula o hash mesmo quando o usuário não existe, para responder no mesmo tempo.
  const ok = u ? await conferirSenha(u, senha) : (await derivar(senha, new Uint8Array(16), ITERACOES), false);
  if (!ok || !u?.ativo) {
    const n = (f?.n ?? 0) + 1;
    falhas[login] = { n, ate: n >= 5 ? Date.now() + Math.min(300, 15 * 2 ** (n - 5)) * 1000 : 0 };
    throw new Error(u && !u.ativo && ok ? "Este usuário está desativado. Fale com o administrador." : "E-mail ou senha incorretos.");
  }
  delete falhas[login];
  const s: Sessao = { login, versaoSenha: u.versaoSenha, expira: Date.now() + DURACAO_MS };
  gravarSessao(s);
  mudarA({ sessao: s });
}

function falhaGravar(e: any): never {
  if (e?.code === "invalid_argument" || e?.code === "permission_denied")
    throw new Error("Só o dono ou um Editor do compartilhamento no Claude pode gravar usuários.");
  throw new Error(`Não foi possível salvar o usuário (${e?.code ?? e?.message ?? "erro"}).`);
}

export async function salvarUsuario(dados: { login: string; nome: string; papel: PapelApp; ativo: boolean; senha?: string }, novo: boolean) {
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
  const doc: Omit<UsuarioApp, "login"> = {
    nome: dados.nome.trim(),
    papel: dados.papel,
    ativo: dados.ativo,
    sal: senha?.sal ?? atual!.sal,
    hash: senha?.hash ?? atual!.hash,
    iteracoes: senha?.iteracoes ?? atual!.iteracoes,
    versaoSenha: senha ? (atual?.versaoSenha ?? 0) + 1 : atual!.versaoSenha,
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

/** Mostra a tela de entrada até haver um usuário válido; depois, o app. */
export function PortaoAcesso({ children }: { children: ReactNode }) {
  const a = useAcesso();
  useEstado(); // redesenha quando as permissões do Claude chegam
  useEffect(() => {
    sincronizarPapel();
  }, [a]);
  if (!a.carregado)
    return (
      <Moldura titulo="Carregando…">
        <p className="sub">Conectando ao armazenamento do Claude.</p>
      </Moldura>
    );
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
  if (!Object.keys(a.usuarios).length) {
    if (ehAdminClaude()) return <TelaPrimeiroAdmin />;
    return (
      <Moldura titulo="Acesso ainda não liberado">
        <p className="sub">O administrador ainda não cadastrou os usuários desta plataforma. Peça a ele o seu usuário e senha.</p>
      </Moldura>
    );
  }
  if (!usuarioAtual(a)) return <TelaEntrar />;
  return <>{children}</>;
}

/** Nome, papel e botão Sair na barra lateral. */
export function CartaoUsuario() {
  const a = useAcesso();
  const u = usuarioAtual(a);
  if (!u) return null;
  return (
    <div className="usuario-lat">
      <div>
        <b>{u.nome}</b>
        <span>{nomePapel(u.papel)}</span>
      </div>
      <button className="sec claro" onClick={sair}>
        Sair
      </button>
    </div>
  );
}

/* ---------- cadastro de usuários (Configurações, só administrador) ---------- */

type Form = { login: string; nome: string; papel: PapelApp; ativo: boolean; senha: string; novo: boolean };

export function GestaoUsuarios() {
  const a = useAcesso();
  const toast = useToast();
  const eu = usuarioAtual(a);
  const [f, setF] = useState<Form | null>(null);
  const [apagar, setApagar] = useState("");
  const [ocupado, setOcupado] = useState(false);
  if (eu?.papel !== "admin") return null;
  const podeGravar = ehAdminClaude();
  const lista = Object.values(a.usuarios).sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
  const salvar = async () => {
    if (!f) return;
    setOcupado(true);
    try {
      await salvarUsuario({ login: f.login, nome: f.nome, papel: f.papel, ativo: f.ativo, senha: f.senha || undefined }, f.novo);
      toast.ok(f.novo ? "Usuário criado." : f.senha ? "Usuário e senha atualizados." : "Usuário atualizado.");
      setF(null);
    } catch (e) {
      toast.erro(e);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div className="cartao" id="usuarios">
      {toast.el}
      <h2>Usuários e senhas</h2>
      <p className="sub">
        Quem entra na plataforma e o que cada um pode fazer. As senhas não ficam gravadas: só uma impressão (hash) que não permite recuperá-las. Para quem esqueceu, defina uma senha nova. O papel limita o que o compartilhamento do Claude já permite: quem é só Leitor no Claude continua só consultando.
      </p>
      {!podeGravar && <Aviso tipo="alerta">Para cadastrar ou alterar usuários, você precisa ser dono ou Editor no compartilhamento do Claude.</Aviso>}
      <div className="scroll">
        <table className="tab">
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Papel</th>
              <th>Situação</th>
              <th>Atualizado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lista.map((u) => (
              <tr key={u.login}>
                <td>
                  {u.nome}
                  {u.login === eu.login && <small className="fict"> (você)</small>}
                </td>
                <td>
                  <code>{u.login}</code>
                </td>
                <td>{nomePapel(u.papel)}</td>
                <td>{u.ativo ? "Ativo" : "Desativado"}</td>
                <td>{dataBR(u.atualizadoEm)}</td>
                <td className="acoes-l">
                  {podeGravar && (
                    <>
                      <button className="link" onClick={() => setF({ login: u.login, nome: u.nome, papel: u.papel, ativo: u.ativo, senha: "", novo: false })}>
                        Editar
                      </button>
                      {u.login !== eu.login && (
                        <button className="link" onClick={() => setApagar(u.login)}>
                          Excluir
                        </button>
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
          <button onClick={() => setF({ login: "", nome: "", papel: "comercial", ativo: true, senha: "", novo: true })}>Novo usuário</button>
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
              <select value={f.papel} onChange={(e) => setF({ ...f, papel: e.target.value as PapelApp })}>
                {PAPEIS.map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
              <em>{PAPEIS.find((p) => p[0] === f.papel)?.[2]}</em>
            </label>
            <CampoSenha id="gu-senha" rotulo={f.novo ? "Senha" : "Nova senha (deixe vazio para manter)"} valor={f.senha} onChange={(v) => setF({ ...f, senha: v })} auto="new-password" />
            <label className="check">
              <input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativo (pode entrar)
            </label>
          </div>
          <p className="sub">Senha com pelo menos 8 caracteres, letras e números. Combine a senha com a pessoa por um canal seguro; ela não aparece de novo aqui.</p>
          <div className="acoes">
            <button className="sec" onClick={() => setF(null)}>
              Cancelar
            </button>
            <button onClick={salvar} disabled={ocupado}>
              {ocupado ? "Salvando…" : "Salvar usuário"}
            </button>
          </div>
        </div>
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
