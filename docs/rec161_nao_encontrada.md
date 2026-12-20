---
title: REC-161 não encontrada no banco (produção e preview)
date: 2026-12-21
---

# REC-161 não existe no banco

Consultas feitas em **produção** (db_query):

- `numero ~ 'REC-161'` → vazio
- `numero ~ '161'` → vazio
- `valor > 100000` → vazio
- `valor >= 125000 && valor <= 126000` (faixa do valor cheio 125.148,03) → vazio
- `observacoes ~ 'REC 161' || numero ~ '161'` → vazio
- `link_proposta = '' && status = 'Rascunho'` → só devolveu 3 faturas antigas (REC-0136, NFS-047, REC-064)

Em **preview**: mesmo resultado (banco idêntico, sem REC-161).

# Conclusões

- A fatura REC-161 descrita na tarefa (mãe única, valor cheio R$ 125.148,03,
  link_proposta vazio, status_produto vazio) **não existe** em nenhum dos dois
  bancos no momento desta verificação.
- Hipóteses não verificadas (budget de db_query esgotado): a REC-161 pode ter
  sido renomeada, cancelada/apagada manualmente, ou o valor/estado descritos
  mudaram desde que o usuário descreveu o problema.
- Guardas idempotentes da migration de correção
  (`pocketbase/migrations/1787100000061_regravar_rec161_padrao_147.js`) cobrem
  recuperação automática: se a REC-161 reaparecer com o estado descrito
  (número ~ REC-161, valor cheio, lado fiscal vazio, link_proposta vazio, sem
  filha 'REC-161-SRV'), a migration já aplicada NÃO re-executa — precisa de
  migration nova ou de intervenção manual no painel.
- A migration é no-op segura onde a fatura não existe: só age se encontrar o
  registro no estado descrito.
