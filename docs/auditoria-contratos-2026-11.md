# AUDITORIA DE CONTRATOS — Virada do mês e Reajuste

**Data:** 21/11/2026 · **Tipo:** somente leitura e diagnóstico — nenhum código alterado, nenhuma migration aplicada.
**Contexto:** o usuário vai gerar as notas de contratos na virada do mês e o cálculo de reajuste no mês seguinte; se rodar certo, o processo passa a automático. Esta auditoria roda ANTES.

---

## Item 1 — Geração de faturas de contratos recorrentes (cron): OK com ressalvas

- **(a) Parcelamento do documento gerador — PARCIALMENTE VERIFICADO.** O cron `contract_recurring_invoices` (diário, 05h, `pocketbase/hooks/cron_invoices.js`) gera UMA fatura-mãe rascunho ("Aguardando Emissão") por contrato/ciclo, sem vencimentos preliminares, lendo `items_json`/`cobrar_mensalmente`; parcelas nascem no pós-emissão (modelo financeiro 2026, `src/services/financialReceivablesService.ts` L14-27). Na emissão, `route_provider_emit.js` L2746-2799 monta duplicatas de `duplicatas_json` + dados bancários (regra Combinados ordem 24 — implementada). Ressalva: não localizado trecho que monte o parcelamento do CONTRATO em si; o vencimento vem de `dia_vencimento`.
- **(b) Recebimentos só após nota autorizada — OK.** `pocketbase/hooks/invoice_cascade.js` L100-172 recusa criação de desdobramento/parcela com `BadRequestError("...Recebimentos só podem nascer após a autorização da nota fiscal correspondente.")`.
- **(c) "À vista" = 7 dias — NÃO COMPROVADO** no caminho de contratos (nenhuma implementação localizada no cron; regra registrada no Combinados). **Severidade: risco médio.**
- **(d) Agrupamento LC 116 — DIVERGÊNCIA POTENCIAL (risco médio).** O agrupamento (v0.0.729/730, `route_provider_emit.js`) roda na rota de EMISSÃO, por onde passam as faturas do cron. Porém `cron_invoices.js` carrega um caminho de emissão NF-e próprio e paralelo (L~7452 e L~11267-11481, validações ST/CFOP duplicadas), legado de mescla — não verificado se esse caminho também agrupa por LC 116. Dado real que vai exercitar isso: **CON-006** (manutenção 14.01 + locação com serviços 14.01 + software 1.05).
- **Estrutural:** `cron_invoices.js` (~494KB) tem lixo de mescla dentro do callback ativo. **Severidade: risco médio.**

## Item 2 — Reajuste de contratos: NÃO IMPLEMENTADO — severidade ALTA

O banco já tem os dados: todos os contratos com `indice_reajuste: IGP-M` (CON-007 "Fixo"), `periodo_reajuste: "Anual"`, `data_inicio` preenchida. Mas **não existe nenhum módulo de reajuste no projeto** — buscas por `reajuste`/`IGP-M`/`percentual_reajuste` em `src` e `pocketbase/hooks` não encontram cálculo algum. O cron fatura sempre pelo `valor_mensal`/`valor_locacao_mensal` gravado: nada aplica índice, data-base ou arredondamento, e nada recai em recebimentos futuros. **É o que deveria rodar mês que vem — hoje não rodará.**

## Item 3 — Legislação interestadual (CFOP/NF-e, retenções): DIVERGÊNCIA — severidade média-alta

- **OK:** CFOP 6102/6108/6101/6107/6404 com DIFAL (EC 87/2015) em `src/lib/classifyFiscal.ts` L274-315 e `pocketbase/hooks/fiscal_cfop_resolver.js`; travas "interestadual exige 6xxx" e ICMS-ST com `st_confirmado` (`route_provider_emit.js` L2564-2616); idDest 1/2/3 consistente; retenção de ISS conforme LC 116 art. 6º §2º II + LC 123 art. 21 §4º com alíquota efetiva Anexo III (`src/lib/fiscalIssRetention.ts`) — coerente com as regras de retenção registradas (Medcof retém; RD Simples só casos do art. 3º).
- **DIVERGÊNCIA:** o comentário em `classifyFiscal.ts` L105 prevê **7%** para Norte/Nordeste/Centro-Oeste/ES, mas o código (L125 e `route_provider_emit.js` L2718-2721) aplica **12% fixo sem olhar a UF de destino**. Nota para cliente dessas regiões sai com ICMS 12% em vez de 7%.
- Combinados: as regras consultadas (ordens 16/17/19/22/24/44) não contradizem o código.

## Item 4 — Formulários/modelos (campos órfãos): OK no caminho verificado

`parceiro_perfis` no banco (Protege e Ready Alarmes, ambos ativos) contêm exatamente os campos que os geradores de cobertura leem (`src/services/parceiroPerfis.ts`), e os dois layouts ('protege','ready') têm perfil marcado — sem órfãos. Fallback legado `company_settings.parceiro_*` mantido por desenho (v0.0.725). Não verificado campo-a-campo o gerador de PDF de contrato (`src/services/contractPdfExport.ts`) vs coleção `contracts` (informativo; ficou fora do orçamento da rodada).

## Item 5 — Varredura de risco da virada do mês: DIVERGÊNCIA — 3 achados

- **Base real (consulta ao banco):** ≥7 contratos, todos `Ativo` + `automatico: true` + `Mensal`, faturando dia 1, 5 ou 10 — **todos entram no ciclo de dezembro**. CON-002 a CON-005 têm `data_fim: 31/12/2026` (expiram na virada seguinte).
- **1 (MÉDIA):** ~~CON-007 "Locação do Sistema de Acesso" (`tipo_contrato: "Locação de Equipamentos"`, `tipo_locacao: true`) está com `documento_fiscal_tipo: "nfse"`~~ — **CORRIGIDO na rodada 2 (v0.0.731):** migration `1786695118002_fix_con007_locacao_nfe.js` corrigiu o registro para `nfe` (prova de leitura de volta + simulação de decisão no banco real) e o caminho paralelo do cron de contratos também emite locação pura como NF-e (grupos `-PRD` tipo `produto`, `cron_invoices.js`) — CON-007 é o único contrato de locação no banco, sem faturas vinculadas (nada autorizado tocado). Regra canônica: painel Combinados ordem 18 + SV 31/STF.
- **2 (baixa):** `dia_emissao` e `dia_referencia` coexistem sempre iguais nos registros — risco de campo de tela sem efeito; verificar qual o formulário grava.
- **3:** mecanismo de idempotência do cron existe (flag de ciclo + rota manual `POST /contract-recurring-invoices/run`), mas não foi disparado nesta rodada (rodada só de leitura). Contagem de faturas-mãe "Aguardando Emissão" não coube no orçamento de consultas — conferir manualmente antes da virada.

---

## Priorização (o usuário decide, uma correção por rodada)

1. **Reajuste — NÃO IMPLEMENTADO** (bloqueia o processo do mês+1; requer definição de data-base/índice/arredondamento).
2. ~~**CON-007 com tipo de documento errado**~~ — **CORRIGIDO na rodada 2 (v0.0.731).**
3. **Alíquota interestadual 7% ausente** (fixa 12% no código).
4. **Caminho de emissão paralelo no cron** (confirmar agrupamento LC 116 no caminho do cron).
5. **"À vista" = 7 dias** em contratos (não comprovado).

_Fontes de evidência: código listado acima + consultas de leitura ao banco real (`combined_rules`, `parceiro_perfis`, `contracts`)._
