# Auditoria do sistema de emissão de notas fiscais — 19/12/2026

**Somente diagnóstico.** Nenhuma alteração de código, banco ou migration foi feita neste run (regra combinada: consertos só em rodada seguinte, com aprovação).

## (a) Caminhos auditados × veredito

| Caminho                                                     | Veredito                                            | Evidência                                                                                                                                                                                 |
| ----------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cron de contratos (`pocketbase/hooks/cron_invoices.js`)     | OK para o estado atual (não emite)                  | Linhas 15–19 e 53–55: job pausado (migration 1741500251); callback ativo (24–1653) só gera REC- com `status='Rascunho'` (linha 1574) e itens (1602–1646); não monta payload para o Focus. |
| Rota manual (`pocketbase/hooks/route_provider_emit.js`)     | NÃO VERIFICADO nesta rodada                         | Leitura integral não coube no orçamento do run; auditar em rodada dedicada (valor + `valor_desconto` + `desconto_incondicionado` + guarda vProd−vDesc).                                   |
| NFS-e substitutiva (`/backend/v1/fiscal/nfse/substitutiva`) | NÃO VERIFICADO                                      | Mesmo motivo.                                                                                                                                                                             |
| Devolução / demais montadores de payload                    | NÃO VERIFICADO                                      | Mesmo motivo.                                                                                                                                                                             |
| Desconto incondicionado em TODOS os caminhos                | NÃO VERIFICADO fora do cron (que não envia payload) | —                                                                                                                                                                                         |

## (b) Falhas encontradas

1. **Numeração RPS abaixo da faixa queimada — risco latente (pode bloquear em volume).**
   Quatro RECs emitidas com sucesso em 18/12 — REC-0152 (`1oh4ty2b913tkiz`), REC-0153 (`9lvqgpgjlx51zse`), REC-0155 (`fs3bit8ls3ybva4`), REC-0156 (`w0ys9bvhrle10xf`), todas `status='Emitida'`, `status_servico='Autorizada'`, `provedor='focus_nfe'` — carregam `verificacao_status='Divergências'` com regra NUMERACAO: `"numero_rps esperado > 1629 (faixa queimada — piso vigente desde 2026-11-13), encontrado 90/91/92/93"`. As notas passaram, mas o verificador interno do próprio sistema aponta a série abaixo do piso.
   **Ação sugerida:** conferir o piso gravado em `fiscal_settings` vs. a sequência real do provedor antes de faturar em volume.

2. **Padrão de número REC inconsistente — cosmético.**
   A REC nova do fluxo de faturamento nasceu `REC-157` (id `viko3e6o90jc9vi`), sem o `padStart(4)` usado pelo cron (`'REC-' + String(maxSeq+1).padStart(4,'0')`, cron_invoices.js linha 284 → `REC-0156`). Não quebra a sequência (regex `/REC-?(\d+)/`, linha 269, resolve 157 > 156); só estética/ordenação alfabética.

3. **Cron reativado nasceria sem `valor_desconto` — risco latente condicionado.**
   A gravação de itens no cron (linhas 1602–1646) nunca grava `valor_desconto` (campo criado pela migration 1787100000055; armadilha JSVM: `record.set()` em campo inexistente descarta em silêncio). Hoje é inofensivo (o cron não emite); se reativado sem repasse de desconto, toda REC de contrato sairia com desconto zerado. O próprio arquivo já registra as pré-condições de reativação (linhas 20–23: idempotência por competência + schedule mensal).

## (c) Varredura de RECs do banco (registro a registro)

Conferidas: **REC-157** (Rascunho, `status_servico='Pendente'`, `status_produto` vazio, `nota_divisao='desdobrada_servico'`, `link_proposta` preenchido, `tipo_documento_financeiro='fatura_mae'` — coerente com v0.0.1091/1093; entra na aba Fiscal), **REC-0156, REC-0155, REC-0153, REC-0152** (Emitidas/Autorizadas, só-serviço — coerentes). A consulta truncou; RECs anteriores a 0152 ficam para a rodada completa.

## (d) Ordem de conserto recomendada

1. Piso de numeração RPS (`fiscal_settings` × sequência real) — antes de faturar em volume.
2. Auditoria integral de `route_provider_emit.js` (rota manual) — rodada dedicada.
3. Em seguida, rota substitutiva e devolução (mesmo checklist de desconto/guardas).
4. Padding `REC-XXXX` no fluxo novo (cosmético, por último).
5. Ao reativar o cron algum dia: repasse de `valor_desconto` nos itens + idempotência por competência.
