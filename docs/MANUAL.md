# Manual de utilização

## Perfis
| Perfil | O que faz |
|---|---|
| Administrador | Tudo, incluindo usuários, políticas e auditoria |
| Diretoria | Vê custos, margens e lucro; aprova margens abaixo do mínimo |
| Engenharia | Valida contas, dimensiona, aprova/reprova tecnicamente |
| Comercial | Clientes, contas, propostas e preço negociado; **não vê custos, margens nem comissões de terceiros**; vê o próprio extrato |
| Financeiro | Custos, comissões (recebimentos, pagamentos, estornos) |
| Compras | Banco de equipamentos e preços |

## Fluxo principal
1. **Clientes** → cadastre PF/PJ, coordenadas e unidades consumidoras.
2. **Contas de energia** → anexe a fatura (PDF/foto) e preencha ou revise os campos. Campos essenciais vazios ficam em vermelho; leituras de IA com baixa confiança em amarelo. O painel lateral mostra consumo médio/anual, custo efetivo do kWh, pendências e inconsistências. Clique **Confirmar e validar dados**: só contas validadas alimentam o dimensionamento.
3. **Nova proposta** → escolha cliente, tipo (On Grid / Off Grid) e conta validada. Consumo, tipo de ligação e tarifas são preenchidos a partir da conta.
4. **Consumo e irradiação** → informe 12 valores de HSP com fonte e período (CRESESB manual ou “Importar da NASA POWER”), tarifa, Fio B e enquadramento (GD I / GD II).
5. **Dimensionamento** → escolha módulo e inversor, ajuste perdas, percentual de atendimento (botões de simulação 50–110 %), DC/AC e simultaneidade. Resultados, balanço mês a mês e memória de cálculo atualizam na hora. No Off Grid, cadastre as cargas, a autonomia e a tecnologia de bateria.
6. **Composição de custos** (perfis autorizados) → BOM automática a partir do dimensionamento e do banco de equipamentos, custos de instalação e itens adicionais. Os custos de instalação são premissas da empresa, definidas em **Configurações → Custos de instalação** e copiadas para cada nova proposta; na proposta, podem ser ajustados só para ela. Enquanto não forem definidos, a proposta fica com pendência e não pode ser aprovada.
7. **Precificação** → tributos/comissões/taxas por base de incidência, margens desejada e mínima, preço negociado e DRE do projeto. Preço abaixo do mínimo gera alerta e, se salvo por quem não é diretoria, a proposta fica **aguardando aprovação de margem**.
8. **Viabilidade** → premissas, payback simples e descontado, TIR, TIRM, VPL, ROI, IL, B/C, LCOE, CO₂ evitado, fluxo de caixa anual e memória de cálculo. Quando não há retorno no horizonte, o sistema informa “não atingido”.
9. **Salvar** → recalcula no servidor e grava uma nova versão (histórico de versões).
10. **Status técnico** → Engenharia aprova ou reprova. Alteração técnica em proposta aprovada volta para “em análise”.
11. **Aprovar venda** → exige aprovação técnica e margem aprovada; gera as comissões e congela a proposta (para mudar, “Gerar revisão”).
12. **PDF comercial** (cliente, sem custos) e **PDF gerencial** (diretoria, com custos, tributos, DRE e comissões).

## Comissões
Geradas na aprovação da venda pela regra padrão (Configurações). Fluxo: venda aprovada → contrato assinado → provisionada → recebimentos do cliente liberam a comissão proporcionalmente → pagamento parcial/total. Cancelamento aplica estorno conforme o percentual retido informado.

## Configurações (administrador)
Usuários e perfis, matriz de permissões, política comercial padrão (margens, tributos, regra de comissão), premissas financeiras (inclusive fator de emissão e sua fonte), texto institucional da proposta, status das integrações e registro de auditoria.

## Leitura automática de contas por IA
1. Crie uma chave em console.anthropic.com → **API Keys** (conta da empresa; cobrança por uso).
2. Em **Configurações → Integrações**, cole a chave e clique **Testar e salvar**. A plataforma confere a chave na Anthropic antes de guardar.
3. Em **Contas de energia → Nova conta**, anexe a fatura (PDF ou foto) com a opção **Ler o documento automaticamente com IA ao salvar** marcada. Em contas já salvas, use **Ler com IA**.
4. Confira os campos (os de baixa confiança vêm destacados) e clique **Confirmar e validar dados**. Só contas validadas alimentam o dimensionamento.

## Dimensionamento manual (padrão)
Não é preciso fatura nem IA para dimensionar.
1. **Propostas → Nova proposta**: escolha cliente e tipo (On Grid ou Off Grid). Deixe "Importar dados de uma conta" em **Não importar**.
2. Aba **Consumo e irradiação**: digite o consumo dos 12 meses e a irradiação (HSP) dos 12 meses. Se só tiver a média, use **Mesmo valor nos 12 meses**. Informe tarifa com tributos, Fio B, iluminação pública, tipo de ligação, enquadramento e ano de início. Se tiver TE, TUSD e tributos separados, use **Calcular a tarifa com tributos**.
3. Aba **Dimensionamento**: escolha o módulo e o inversor (e a bateria, no Off Grid) no banco de equipamentos ou selecione **Digitar dados manualmente** e preencha descrição, potência, área (módulo), capacidade e tensão (bateria), garantia e custo unitário. Ajuste perdas, atendimento do consumo, relação DC/AC e simultaneidade; no Off Grid, cadastre o perfil de cargas.
4. A faixa **Pendências** lista o que falta. Quando ela some, salve a versão e siga para aprovação técnica e venda.
