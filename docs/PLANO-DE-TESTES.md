# Plano de testes

## Automatizados (`npm test`)
`tests/engine.test.ts` (42 casos) compara o motor TypeScript com valores gerados por `tests/reference/gerar_referencias.py`, uma implementação **independente** em Python que usa `numpy-financial` para TIR, VPL, TIRM e PMT.

| Área | O que é verificado |
|---|---|
| Finanças | VPL, TIR, TIRM e PMT contra numpy-financial; TIR inexistente; payback não atingido; interpolação |
| On Grid | PR, kWp necessário, nº de módulos e inversores, geração anual, economia do ano 1 com Fio B 60 %, conservação de energia, faturamento mínimo, tabela Fio B, rejeição de entradas inválidas |
| Viabilidade | VPL, TIR, TIRM, paybacks simples/descontado, LCOE e ROI em 25 anos com reajuste, degradação, OPEX, troca de inversor e residual; mensagem de payback não atingido |
| Precificação | custo total, alíquota efetiva por base, preço recomendado e mínimo (com IRPJ/CSLL sobre lucro), DRE fechando na margem, alerta de margem, soma ≥ 100 % |
| Off Grid | consumo diário, capacidade nominal, cobertura do banco, potência de pico com partida, exigência de perfil de cargas |
| Comissões | percentual, faixas, bônus por margem, rateio, liberação proporcional, estorno |

Para regenerar as referências: `pip install numpy-financial && python3 tests/reference/gerar_referencias.py`.

## Ponta a ponta (executados no navegador)
- Login por perfil; acesso negado a módulos sem permissão (ex.: Comercial em Configurações).
- Upload de conta (imagem), download autenticado do original, validação manual.
- Criação de proposta a partir de conta validada; edição e salvamento de versão.
- Comercial não recebe custos/margens/lucro no HTML e recebe 403 no PDF gerencial.
- Venda bloqueada sem aprovação técnica; aprovação técnica → venda aprovada → comissões geradas.
- Comissão: recebimento do cliente → liberação → pagamento.
- PDFs comercial e gerencial gerados; modo escuro; layout em celular (390 px).

## Critérios de aceitação pendentes (próximas fases)
Híbrido, Zero Grid, BESS, financiamento PRICE/SAC, cenários e sensibilidade, validação elétrica de strings, testes de carga e de segurança (pentest), validação com projetos reais de cada segmento pela engenharia da 3L Amazon.
