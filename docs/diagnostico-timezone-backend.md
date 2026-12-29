# Diagnóstico — Offset do relógio do backend (logs "+3h adiantados")

Rodada de 2026-12-29 · v0.0.1236 no ar · **APENAS DIAGNÓSTICO — nenhum conserto aplicado** (decisão da rodada: diagnóstico e documentação, sem tocar em código, contadores, faturas, migrations ou rotas).

## Sintoma relatado

Usuário viu log do PocketBase marcado **21:08** quando eram **18:11** no Brasil (UTC−3) — aparente adiantamento de ~3h nos horários do backend.

## Diagnóstico (a) — como os registros de log são timestampados

O PocketBase grava e serve **todos os timestamps em UTC**, com sufixo `Z`. O offset "+3h" que o usuário vê é o instante UTC lido como se fosse horário local de Brasília. **Não há relógio adiantado nem fuso errado no servidor.**

Fontes (amostras reais coletadas nesta rodada):

| Fonte                                     | Registro                                      | Interpretação                                                                                     |
| ----------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `historico_status` da REC-0174 (invoices) | `2026-12-29T21:08:40.456Z`                    | O próprio caso citado: 18:08 de Brasília, instante REAL da falha de emissão                       |
| Cron `vigilia_emissoes` (logs)            | runs em `:00, :15, :30, :45` **exatos** (UTC) | Agendador correto; se o servidor estivesse 3h adiantado, os runs cairiam fora dos quartos de hora |
| Logs de hooks pós-deploy                  | `2026-12-29 21:32:46-47Z`                     | 18:32 de Brasília — bate com a janela real da atividade                                           |
| `fiscal_settings.updated`                 | `2026-12-29 21:32:46.915Z`                    | 18:32 de Brasília, coerente com o deploy                                                          |
| `invoices.created` (amostra REC-060-PRD)  | `2026-11-17 17:07:28.282Z`                    | UTC correto do evento                                                                             |

## Diagnóstico (b) — exibição vs. dados

**É APENAS COSMÉTICO na exibição dos logs. Não há risco real de dados de fuso.**

Protegido por código existente (verificado nesta rodada):

- **dhEmi da NFS-e** — `pocketbase/hooks/lib_data_brasilia.js` é a fonte única nos 3 caminhos de emissão (manual `route_provider_emit.js`, `cron_invoices.js`, substitutiva). Fórmula: instante atual − margem 5 min − 3h, montado campo a campo em UTC, offset `-03:00` (semântica provada `[PROVA_DHEMI]`, fix E0008). Guarda estrutural bloqueia drift fora da janela ±(margem+1min)/+2min **antes** da transmissão — um relógio de servidor deslocado nunca vira dhEmi transmitida sem ser barrado.
- **Datas só-dia (data_emissao, data_vencimento, competências) e exibição** — `src/lib/formatters.ts` (`TIMEZONE_SP = 'America/Sao_Paulo'`): `formatDate`/`formatDateTime`/`formatTime` convertem para o fuso de SP na renderização; datas só-data (`YYYY-MM-DD`) são formatadas **sem deslocamento**.
- **Campos UTC puros (`created`, `updated`, `historico_status[].data`)** — gravados corretos em UTC e renderizados na tela com o fuso de SP; no armazenamento, UTC é o correto.

## Risco residual documentado (não consertado — rodada própria)

Dentro dos hooks ainda existem ~30 pontos que derivam "hoje" com `new Date().toISOString().slice(0, 10)` (ex.: `cron_invoices.js:1034-1035`, `bipartite_installments.js:552`, `contracts_rateio.js:126`, `cron_cnh_reminders.js:14`). Entre **21:00 e 00:00 de Brasília**, esse "hoje" UTC é o dia **seguinte** ao de Brasília — pode adiantar em 1 dia `data_emissao`/competência de fatura criada à noite. É um risco de dado LATENTE, distinto do offset de exibição dos logs (inofensivo).

**Conserto proposto (NÃO aplicado):** helper `hojeBrl()` em `lib_data_brasilia.js` (mesma fórmula da dhEmi, `slice(0, 10)`) e substituição dos pontos de derivação de data nos hooks — mudança estrutural que exige varredura em todos os caminhos e prova em simulação antes da emissão real (regra permanente pós-incidente 21/12).

## Conserto de exibição, se desejado (baixa prioridade)

Exibir os logs convertendo para `America/Sao_Paulo` (como o frontend já faz com `formatDateTime`). Cosmético; não muda dado algum.
