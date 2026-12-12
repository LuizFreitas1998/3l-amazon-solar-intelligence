# 3L Amazon Solar Intelligence

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/LuizFreitas1998/3l-amazon-solar-intelligence) · ver [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md)

Plataforma de engenharia fotovoltaica, orçamento, vendas e viabilidade financeira da 3L Amazon.

**Estado atual: Fase 1 (MVP).** Leitura e validação da conta de energia, dimensionamento On Grid e Off Grid, composição de custos (BOM automática), motor de precificação por base de incidência, comissões, viabilidade financeira de até 30 anos com memória de cálculo, e proposta em PDF nas versões comercial e gerencial.

| Documento | Conteúdo |
|---|---|
| [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md) | Instalação local, banco de dados, variáveis de ambiente e hospedagem |
| [docs/MANUAL.md](docs/MANUAL.md) | Manual de utilização por perfil |
| [docs/ARQUITETURA.md](docs/ARQUITETURA.md) | Arquitetura, modelo de dados, motor de cálculo e fórmulas |
| [docs/PLANO-DE-TESTES.md](docs/PLANO-DE-TESTES.md) | Plano de testes e critérios de aceitação |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Fases seguintes e integrações pendentes |

## Início rápido

```bash
cp .env.example .env          # ajuste DATABASE_URL e SESSION_SECRET
npm install
npm run db:migrate            # cria as tabelas
npm run db:seed               # dados demonstrativos FICTÍCIOS + usuários demo
npm run dev                   # http://localhost:3000
npm test                      # testes do motor de cálculo
```

Usuários demo (senha `Solar3L@demo2026`, troque em produção): `admin@demo.3lamazon`, `diretoria@`, `engenharia@`, `comercial@`, `financeiro@` (mesmo domínio `demo.3lamazon`).

## Stack

Next.js 16 (App Router, Server Actions) · TypeScript · Tailwind CSS 4 · PostgreSQL (compatível com Supabase) via Drizzle ORM · autenticação própria (bcrypt + JWT em cookie httpOnly) com perfis de acesso · Recharts · @react-pdf/renderer · Vitest · Claude API (opcional) para leitura de contas.

## Princípios

- Todo cálculo técnico e financeiro roda num **motor determinístico** (`src/lib/engine`), testado contra uma implementação de referência independente em Python. A IA nunca calcula: apenas transcreve a fatura, sempre com validação humana.
- **Integrações externas não são simuladas.** As que dependem de credencial aparecem como “depende de credencial” (ver Configurações).
- **Dados demonstrativos são fictícios** e marcados como tal na interface, no dashboard e no PDF.

## Versão dentro do Claude

A pasta `claude-app/` gera uma versão página única da plataforma que roda como artefato no Claude
(dados salvos no próprio Claude, leitura de conta pela IA do Claude, PDFs gerados no navegador).
Usa o mesmo motor de cálculo de `src/lib`. Para gerar: `cd claude-app && npm install && npm run build`
(resultado em `claude-app/dist/index.html`).
