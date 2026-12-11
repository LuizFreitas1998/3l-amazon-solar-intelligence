# Roadmap

## Fase 2 – Engenharia avançada
Híbrido e BESS (simulação 24 h e 8.760 h, estratégias de backup, peak shaving, arbitragem), Zero Grid, validação elétrica (Voc corrigida por temperatura, faixa MPPT, corrente por MPPT, strings, cabos, queda de tensão, proteções), base normativa versionada, financiamento (PRICE, SAC, leasing, PPA), cenários conservador/realista/otimista e sensibilidade, comparativo entre tecnologias, PVGIS.

## Fase 3 – Gestão
CRM com funil, dashboards completos (mapa, cascata, previsto × realizado, filtros), dashboard de engenharia, gestão de projetos pós-venda com etapas e Gantt, fornecedores, importação de tabelas Excel, composição AC por distâncias e correntes, custos de execução com SINAPI, telas de faixas/metas/comissão compartilhada, armazenamento de documentos em Supabase Storage/S3, PWA offline.

## Fase 4 – Inteligência e integrações
Monitoramento de usinas (APIs de fabricantes), assistente 3L Solar AI, WhatsApp Business, assinatura eletrônica, ERP/CRM e plataformas financeira e de projetos da 3L Amazon.

## Integrações e dependências
| Integração | Situação |
|---|---|
| Leitura de contas por IA (Claude) | Implementada; requer `ANTHROPIC_API_KEY` |
| NASA POWER | Implementada; API pública, requer saída de rede do servidor (não testada no ambiente de desenvolvimento por bloqueio de rede) |
| CRESESB SunData | Sem API pública: entrada manual com fonte e período |
| Demais (WhatsApp, assinatura, fabricantes, ERP, bancos) | Não implementadas; dependem de contrato e credenciais |
