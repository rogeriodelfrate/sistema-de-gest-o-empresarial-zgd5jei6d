# Prova de deploy + carga do hook — v0.0.936 (bloco de locação na rotina manual)

**Data:** 2026-12-05 · **Commit:** 56276ad (v0.0.936) · **Escopo:** fechamento — deploy e prova em logs, sem alteração de código.

## O que foi entregue nesta rodada

A rodada anterior deixou pendente apenas o `deploy_backend`: o código do bloco de
faturamento de locação na rotina manual `run-routine` de
`pocketbase/hooks/cron_invoices.js` (NF-e separada -PRD com CFOP 5949/6949 +
reescala dos grupos de serviço + trava fail-fast `BLOQUEADO_SOMA_DIVERGENTE`,
espelhando o bloco RODADA 4 do cron agendado) já estava commitado com QA verde.
Esta rodada publicou o hook no servidor e provou a carga.

## Prova 1 — deploy_backend

`deploy_backend` retornou **"Backend functions deployed"** sem erros, na primeira
tentativa. **Nenhuma correção de código foi necessária** — o hook carregou de primeira.

## Prova 2 — logs do stream "hooks" (pós-deploy)

- Nenhuma ocorrência de erro após o deploy. O conteúdo do stream no período é
  exclusivamente execução normal:
  - `[VIGILIA]` — varredura de emissões em erro a cada 15 min, todas `info`, com
    "Fim da varredura ... analisadas=2 processadas=0 ok=0 desistidas=0 aguardando=0";
  - `[daily_alerts]` — ciclo diário de 2026-12-05 concluído com sucesso às 07:00.
- O erro mais recente no stream é de **2026-12-03** (ocorrências antigas de
  `NFSE_SUBSTITUTIVA`, das rodadas de desenvolvimento anteriores) — anterior ao
  deploy de hoje. Nenhum erro de sintaxe ou runtime na carga do hook novo.

## Prova 3 — stream "crons" (execuções agendadas ok)

Todas as execuções recentes com `status: ok`:

- `vigilia_emissoes` — execuções a cada 15 min (05:15 → 09:45), durações de 2 a 143 ms;
- `daily_email_alerts_job` — execução de 07:00, ok, 17 ms.

O cron `contract_recurring_invoices` **permanece pausado por decisão do usuário**
(nada alterado) — o caminho real de emissão de contratos é a rotina manual
`run-routine`, agora já com o bloco de locação ativo no servidor.

## Estado final

| Item                                      | Estado                 |
| ----------------------------------------- | ---------------------- |
| Deploy do hook (v0.0.936)                 | ✅ ativo no servidor   |
| Carga do hook sem erro de sintaxe/runtime | ✅ comprovada nos logs |
| Crons agendados                           | ✅ status ok           |
| Arquivos de código alterados nesta rodada | nenhum (por design)    |
| Correções necessárias                     | nenhuma                |

## Pendência deliberada (não é desta rodada)

**Prova em campo do run-routine no CON-006** (Cond. Toulouse, id 1f4ir82fleac3pf):
a emissão real deve gerar **duas notas** — NFS-e de serviços **1.090** + NF-e de
locação **110** (-PRD, CFOP 5949) — com soma **1.200** (valor_mensal do contrato já
inclui a locação). A execução da rotina manual é do usuário, conforme decidido;
nenhuma emissão foi disparada nesta rodada.
