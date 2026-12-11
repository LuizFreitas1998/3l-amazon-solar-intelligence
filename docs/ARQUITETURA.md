# Arquitetura

```
src/
  app/
    login/                 autenticação (Server Actions)
    (app)/                 área logada: layout com menu lateral e sessão obrigatória
      page.tsx             dashboard executivo
      clientes/ contas/ propostas/ equipamentos/ comissoes/ configuracoes/
    api/
      contas/[id]/arquivo  download autenticado do documento original
      propostas/[id]/pdf   PDF comercial/gerencial
  lib/
    engine/                MOTOR DETERMINÍSTICO (puro, sem I/O)
      finance.ts           VPL, TIR, TIRM, payback, PMT
      ongrid.ts            dimensionamento On Grid, balanço mensal, Lei 14.300
      offgrid.ts           dimensionamento Off Grid por perfil de cargas
      bom.ts               lista de materiais e custos a partir do dimensionamento
      pricing.ts           precificação por base de incidência + DRE
      commissions.ts       regras, faixas, bônus, rateio, liberação e estorno
      viability.ts         fluxo de caixa até 30 anos e indicadores
    proposta.ts            orquestra o cálculo completo (navegador e servidor)
    redacao.ts             remove custos/margens para perfis sem permissão
    permissions.ts         matriz de permissões por módulo
    session.ts             sessão JWT (cookie httpOnly) e auditoria
    ai/conta.ts            leitura de faturas com Claude (opcional)
    pdf/PropostaPDF.tsx    documento da proposta
  db/schema.ts             modelo de dados (Drizzle)
  proxy.ts                 redireciona para /login sem cookie de sessão
scripts/seed.ts            dados demonstrativos fictícios
tests/                     testes do motor + referência Python independente
```

## Segurança
- Senhas com bcrypt (custo 12); sessão JWT HS256 de 12 h em cookie httpOnly, `SameSite=Lax`, `Secure` em produção.
- Toda página e Server Action chama `exigirSessao(modulo)`, que relê o usuário no banco (usuário desativado perde acesso na hora).
- Restrição por campo: para perfis sem `custos`, o servidor **não envia** custos, margens, DRE nem comissões de terceiros ao navegador (`redacao.ts`), e ao salvar restaura do banco os campos sensíveis (`mesclarSensiveis`). Custos de equipamentos são sempre relidos do catálogo no servidor.
- Auditoria de login, criação, edição, validação, mudanças de status, PDFs e configurações.
- Versionamento: cada salvamento grava um snapshot completo em `versoes_proposta`.

## Fórmulas principais
- PR = Π(1 − perdaᵢ)
- Potência de referência: kWp = E_mensal ÷ (HSP médio × 30 × PR)
- Potência definitiva (sazonal): kWp = E_anual_alvo ÷ Σ(HSPₘ × diasₘ × PR), com E_anual_alvo = Σ max(Cₘ − disponibilidade, 0) × % atendimento
- Balanço mensal: autoconsumo = min(G × simultaneidade, C); compensada = min(créditos + injetada, max(importada − disponibilidade, 0)); conta com FV = max(importada − compensada, disponibilidade) × tarifa + compensada × Fio B × %Fio B(ano) + CIP
- Fio B (Lei 14.300, art. 27, GD II): 15 % (2023), 30 %, 45 %, 60 %, 75 %, 90 % (2028); 2029+ = premissa configurável. GD I: isento até 2045.
- Off Grid: capacidade nominal = E_diária × autonomia ÷ (DoD × η); kWp = E_diária ÷ (HSP pior mês × PR × η)
- Preço: P = (1 − t)·C ÷ ((1 − t)(1 − R) − m), R = Σ alíquotas efetivas sobre receita (por base), t = alíquotas sobre o lucro; com t = 0, P = C ÷ (1 − R − m)
- Viabilidade: VPL, TIR (bisseção), TIRM, payback interpolado, ROI = (Σ fluxos − CAPEX)/CAPEX, IL = VP entradas/CAPEX, LCOE = VP custos/VP geração.
