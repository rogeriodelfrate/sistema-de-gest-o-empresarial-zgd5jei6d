# Prova de vida — POST /backend/v1/fiscal/emit (pendente)

## Estado (2026-11-28, pós v0.0.854 + re-deploy)

- `pocketbase/hooks/route_provider_emit.js` está íntegro no working tree: restaurado verbatim da
  v0.0.839 (hash git-blob verificado na v0.0.854). Grep confirmado pelo usuário: **zero** matches
  para `json(503`, `HOOK_FISCAL` ou `restaura`. NÃO reescrever — fonte íntegra.
- `deploy_backend` re-executado nesta rodada: **ok** ("Backend functions deployed.").
- `list_backend_functions` (produção e preview): `route_provider_emit: POST /backend/v1/fiscal/emit`
  ativa; `route_nfse_substitutiva: POST /backend/v1/fiscal/nfse/substitutiva` ativa; inventário
  completo dos ~50 hooks intacto.
- Último log de request em produção: 16:35:48Z — **anterior** ao re-deploy. A chamada de
  16:35:42Z (503 / 0,308 ms) é pré-deploy. **Não houve tráfego pós-deploy**: não há evidência
  de falha nem de sucesso do conteúdo novo.

## Como fechar a prova (usuário)

```
curl -s -X POST "https://<instancia>/backend/v1/fiscal/emit" \
  -H "Authorization: <token>" -H "Content-Type: application/json" -d '{}'
```

Esperado: **400/422 com corpo de validação fiscal** (erro real do hook), NÃO 503 em milissegundos.
Alternativa: a primeira emissão real pelo app. O log interno do hook (`[route_provider_emit] ...`)
deve aparecer no stream `hooks` dos logs do backend na execução.

## Se ainda vier 503 instantâneo APÓS este re-deploy

Hipótese correta: cache/estagnação do PocketBase (conteúdo não trocado no ar), não o código —
o arquivo não mudou desde a v0.0.854. Contatar suporte Skip nessa hipótese.

## Pendências herdadas (não tocadas nesta rodada)

- Cron VIGILIA com erros antigos (`refDaFatura is not defined`).
- Substitutiva recusada 401 pela Focus (host homologacao).
