# Dry-run NFS-e substitutiva — REC-099 (comprovado 2026-11-27)

Rodada de teste (sem emissão real). A chamada POST com `dry_run: true` NÃO pôde ser
executada pelo agente (sem ferramenta de HTTP POST e sem credencial de auth do backend
neste ambiente). A validação foi feita por leitura do hook deployado (v0.0.846) + 8
consultas de leitura ao banco. Nada foi gravado, nenhum arquivo de código alterado,
nenhum contador avançado.

## Como executar o dry-run real (próximo passo)

```bash
# 1. Autenticar no PocketBase (backend) e obter o token do usuário admin:
curl -s -X POST "https://sistema-de-gestao-empresarial-54858.shrd03.internal.goskip.dev/api/collections/users/auth-with-password" \
  -H "Content-Type: application/json" \
  -d '{"identity":"<EMAIL_ADMIN>","password":"<SENHA>"}'
# resposta: {"token":"eyJ...","record":{...}}

# 2. Chamar a rota da substitutiva em dry-run (NÃO emite, NÃO grava, NÃO avança contador):
curl -s -X POST "https://sistema-de-gestao-empresarial-54858.shrd03.internal.goskip.dev/backend/v1/fiscal/nfse/substitutiva" \
  -H "Authorization: <TOKEN_DO_PASSO_1>" \
  -H "Content-Type: application/json" \
  -d '{
    "invoice_id": "icd1h503c7sne0a",
    "dry_run": true,
    "justificativa": "TESTE dry-run - validacao de payload"
  }'
```

Resposta esperada (HTTP 200):

```json
{
  "ok": true,
  "dry_run": true,
  "original": {
    "id": "icd1h503c7sne0a",
    "numero": "REC-099",
    "ref_focus": "REC099_SRV_mwyuq3hz",
    "chave_acesso": "35503082234324237000140000000000005826110228123884",
    "status_servico": "Autorizada",
    "valor_servicos": 480,
    "item_lista_servico": "07285",
    "lc116": "14.06"
  },
  "payload": { "... natureza_operacao": "4", "cIndOp": "100301", "sem retencao ISS": true }
}
```

ATENÇÃO: nunca chamar a rota SEM `"dry_run": true` — isso EMITE a nota real na Focus
e avança o contador. REC-090 (`obw1hqaxvukozv1`) está fora de escopo, não tocar.

## Validação estática feita (hook route_nfse_substitutiva.js v0.0.846)

Conferido contra os dados reais do REC-099 e do cliente kfh2p6p7m4irn4z
(APM DA EMEF COM. VICENTE AMATO SOBRINHO, CNPJ 01693425000196, município 3550308):

| validação do hook                                   | dado do banco                          | resultado |
| --------------------------------------------------- | -------------------------------------- | --------- |
| tipo == 'servico'                                   | `tipo=servico`                         | OK        |
| status_servico == 'Autorizada'                      | `Autorizada`                           | OK        |
| substituida == false                                | `false`                                | OK        |
| numero_provedor único (sem `;`)                     | `REC099_SRV_mwyuq3hz`                  | OK        |
| valor_servicos > 0                                  | 480                                    | OK        |
| cliente com razão + CNPJ/CPF 11 ou 14 dígitos       | 01693425000196 (14)                    | OK        |
| codigo_municipio_ibge do tomador                    | 3550308                                | OK        |
| item_lista_servico / codigo_municipal do item       | 07285 (lc116 14.06)                    | OK        |
| chave_acesso_nfse da original                       | 3550308...23884                        | OK        |
| fiscal_settings singleton                           | proximo_numero_nfse=1678, serie_nfse=1 | OK        |
| cIndOp resolvido (lc116=14.06, sem contrato)        | 100301                                 | OK        |
| retenção ISS (orgao_publico_sem_retencao, tr vazio) | deveReter=false                        | OK        |

Payload projetado pelo hook em `dry_run:true`: `natureza_operacao='4'` (tpAtoDPS
substituição), `cIndOp=100301`, sem retenção de ISS, `chave_acesso_nfse_substituida`
= chave da REC-099, `serie_dps/numero_dps` = 1/1678.

## Provas do banco (estado antes E depois — nenhuma alteração ocorreu)

- `invoices/icd1h503c7sne0a`: `status_servico='Autorizada'`, `substituida=false`,
  `substituindo_id=''`, `substitutiva=false`, `nota_divisao='unica'`, `numero_rps=58`.
- Consulta `substituindo_id='icd1h503c7sne0a'` → 0 registros.
- Consulta `nota_divisao='substitutiva'` → 0 registros.
- `fiscal_settings/5mtzvoqx4dpelzc`: `proximo_numero_nfse=1678` inalterado,
  `updated` fixo em 2026-11-27 10:41:40 (nenhum write nesta rodada).

## Pendência (única)

Executar a chamada curl acima (passo 1 + 2) e comparar: a resposta `payload` deve
batear com o payload projetado na tabela. Se a Focus estiver envolvida em algum
passo futuro, a resposta de autorização real só aparece fora do `dry_run` — não
fazer isso sem ordem expressa do usuário.
