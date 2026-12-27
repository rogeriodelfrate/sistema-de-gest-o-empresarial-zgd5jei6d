# Varredura pré-emissão — 2026-12-27 (~21:30) — 100% somente leitura

Diagnóstico de liberação para emissão da REC-171 e da REC-170-SRV.
Nenhuma leitura gravou, alterou ou migrou nada; nenhum contador mudou; nenhum commit.
Prova antes/depois: REC-171 reconsultada ao final com `updated=2026-12-26 19:00:03.075Z` idêntico.

## Veredito

- **NADA BLOQUEIA A REC-171.**
- **NADA BLOQUEIA A REC-170-SRV.**

## REC-171 (invoices `um7q96mrgrb9tb0`) — NFS-e R$ 350,00, São Paulo 3550308

| Ponto                     | Status | Evidência                                                                                                                                                                                                                                                                  |
| ------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estado da fatura          | OK     | `status='Emitida'`, `status_servico='Erro'` (só a NFS-e), ref `REC171_SRV_my4rye1n`, `numero_rps='96'`, `valor=350,00`, `valor_desconto=0`                                                                                                                                 |
| Município de prestação    | OK     | `endereco_execucao=2ygfqbtt8sxn62l` → Cond Eden West, São Paulo/SP, IBGE **3550308**                                                                                                                                                                                       |
| Contador RPS              | OK     | `fiscal_settings` (5mtzvoqx4dpelzc): `proximo_numero_nfse=96` (referência da última DPS), `serie_nfse=1`, `numeracao_ajuste_manual=true`. RPS 96 foi rejeitado e o contador só avança em AUTORIZADA (guarda v0.0.1124) → retransmissão usa **RPS 97** (ref+1), sem colisão |
| Item                      | OK     | `invoice_items` xg3jjup6mv0ukr2 "Visita Técnica": `lc116='14.01'`, **`lc116_codigo6='14.01.01'`** (gravado 26/12 18:07, migration 1787100000082), `codigo_municipal='07498'`, `codigo_emissao='14.01'`, `cnae='43.21-5-00'`; sem NCM/CEST/CFOP (NFS-e, correto)            |
| Derivação cTribNac        | OK     | cTribNac sai **do item** (14.01.01, 6 dígitos); derivação eliminada v0.0.1173+ — o [E0312] passado com 14.02.01 não se repete                                                                                                                                              |
| Produto de origem         | OK     | SVC-0421 (`31agapf2i3re62f`) consistente com o item (decisão final 26/12); não é não faturável → passa pelas guardas                                                                                                                                                       |
| Observação não bloqueante | —      | `verificacao_json` traz divergência NUMERACAO antiga (">1629 vs 96"), checagem obsoleta da era da faixa queimada; FIX REC-161 (v0.0.1128) já a removeu do caminho de emissão — ignorar na tela                                                                             |

## REC-170-SRV (invoices `m5o0xdhx6ugguy4`) — NFS-e R$ 23.089,97, Salvador 2927408

| Ponto                   | Status | Evidência                                                                                                                                                                                                                                                                                                                                               |
| ----------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estado da fatura        | OK     | `status='Rascunho'`, `status_servico='Pendente'`, `tipo='servico'`, `nota_divisao='desdobrada_servico'`, `fatura_pai=gui2xlmszcvsjbr` (REC-170 mãe, CON-023); nunca transmitida (`numero_provedor`/`numero_rps` vazios)                                                                                                                                 |
| Valores                 | OK     | `valor=23089,97` (cheio), **`valor_desconto=2309,00` no cabeçalho** → base líquida do ISS = **R$ 20.780,97** (fonte primária = cabeçalho)                                                                                                                                                                                                               |
| Município de incidência | OK     | `endereco_execucao=fqopjwokawzb5z8` → Medcof Salvador, Salvador/BA, IBGE **2927408**                                                                                                                                                                                                                                                                    |
| Itens (7)               | OK     | Todos com `lc116='14.06'`, `codigo_municipal='07285'`, cnae preenchido, `lc116_codigo6` vazio no item. Negação de formato inválido ("14.0614…", "1.05", "..") → **0 linhas**                                                                                                                                                                            |
| cTribNac vazio          | OK     | Exceção Salvador (v0.0.1197/1198) OMITE o cTribNac do payload nos 3 caminhos (padrão da REC-0125 autorizada), sem derivação (NFS-047); `cIndOp` 100301 por grupo 14.06 (REGRA 44, derivação permitida)                                                                                                                                                  |
| regApTribSN / retenção  | OK     | `regApTribSN=2` (decisão 21/12, ISS Salvador fora do DAS), `tpRetISSQN=1` (ISS não retido)                                                                                                                                                                                                                                                              |
| Simulação v2            | PASSA  | Migration somente-leitura `10000000000008_sim_rec170_salvador_v2.js` lida e suas checagens **replicadas ao vivo**: município 2927408 ✓, codigo_municipal presente ✓, cTribNac vazio → omitido → `guardaE0312Passa=true` → **VEREDITO PASSA — EMISSÃO LIBERADA**. (Migrations são travadas ao aplicar; re-aplicar seria escrita, por isso a replicação.) |
| RPS a transmitir        | OK     | ref+1 = **97** (98 se a REC-171 sair primeiro; guarda de numeração evita uso duplo)                                                                                                                                                                                                                                                                     |

## Guardas [GUARDA nao_faturavel] — grep (evidência)

- `cron_invoices.js` L708/712 [CRON-1], L2439/2443 [CRON-2], L4179/4183 [run-routine], L8088/8092 [validate-routine] — os 4 blocos.
- `lib_invoice_document_assembly.js` L229/233 [ASSEMBLY].
- `src/services/financialReceivablesService.ts` L155–158 e L330–331 [REC].
- Bônus: `route_provider_emit.js` L1538/1648/5976 (3 caminhos de emissão, v0.0.1203).
- Nenhum warn de guarda nos logs — correto: ninguém re-emitiu ainda; prova em runtime do warn segue pendente até a primeira passagem com SVC-0410.

## Vigília — nenhum caminho automático emite

- `route_vigilia_emissoes.js`: `emite:false` em todos os retornos; logs de 20:30/20:45/21:00/21:15 → "Varredura concluída SEM emitir… reemissão é SEMPRE manual".
- `route_nfe_consultar.js`: só GET/consulta; `exec-rec005-reemit` (L593) **desativada consulta-pura** (L606).
- `[ENVIO_AUTO_NFE] desativado — envio manual apenas` a cada ciclo.

## Reclassificações 26/12–27/12 — consistência

- Único serviço ATIVO com `lc116_codigo6` vazio: **SVC-0410 "Taxa de Deslocamento"** (`nao_faturavel=true`, esperado e justificado).
- Nenhum código em formato inválido (negação `!~ '.'` → 0 linhas); "14.0614.06" e "1.05" não existem mais no banco.
- Os "47 sem grupo" foram preenchidos pelas migrations 10000000000009/10.

## Logs recentes (24h+) — sem bloqueio novo

- Vigília a cada 15 min sempre "SEM emissão"; 4 faturas em erro ativo (REC-171, REC-0141-PRD, REC-099-SUBST-2, REC-099-SUBST-SUBST) — ação manual, nenhuma novidade.
- Nenhum warn/erro novo de emissão, Focus, cron falho ou guarda de nao_faturavel.
- Ruído conhecido não bloqueante: `[LIB_CARREGADA][FALHA] lib_data_brasilia.js: Invalid module` no cron da meia-noite, com `[PROVA_DHEMI][FALLBACK]` cobrindo a emissão real; `[GUARDA_FINANCEIRO]` bloqueando recebível fantasma da REC-171 em erro (projetado).

## Antes de emitir (regra pós-incidente 21/12 — aprovação de valores pelo usuário)

- **REC-171** → RPS 97, R$ 350,00, cTribNac 14.01.01, São Paulo 3550308, regApTribSN=2.
- **REC-170-SRV** → RPS 97/98, cheio R$ 23.089,97 − desconto R$ 2.309,00 = base R$ 20.780,97, cTribNac OMITIDO (exceção Salvador), cIndOp 100301, regApTribSN=2, ISS não retido, incidência Salvador 2927408.
- Observar o recebível REC-172 (R$ 350) da 1ª tentativa da REC-171 após a nova emissão.
