# Reparo de conflitos de merge — pocketbase/hooks

## Estado (2026-12-04)

Os dois hooks alvo estão ÍNTEGROS na árvore de trabalho:

- `pocketbase/hooks/route_provider_emit.js` — normLc reconstruído, correção LC 116
  (classifyItemIsServico + \_\_agruparServicosPorLc116Local + PROVA_RATEIO_LC116 +
  guarda de soma) presente; zero marcadores de conflito.
- `pocketbase/hooks/cron_invoices.js` — callback contract_recurring_invoices único e
  íntegro; zero marcadores de conflito.

## Script determinístico

`scripts/repair-conflicts.mjs` (idempotente, fail-fast via vm.Script):

- Receita cron_invoices: corta da primeira `=======` até o cronAdd canônico
  (`cronAdd('contract_recurring_invoices', '@hourly', () => {`) mais próximo do fim.
- Receita route_provider_emit: janela normLc (`var limpo = ...` até `var d = ...`
  seguido de `if (d.length >= 3)`), recolocando o bloco canônico; janela 2 pós-
  classifyItemIsServico; passada defensiva de marcadores em todo o arquivo.
- Sintaxe do resultado validada ANTES de gravar; sai 1 (quebra build) se inválido.

## Pendência (bloqueada pela plataforma)

`package.json` é protegido pelo dono (preventAI) — não posso ligar o script ao
prebuild. Se quiser a rede permanente, o dono deve incluir em "prebuild":
`node scripts/repair-conflicts.mjs --apply &&` antes dos comandos atuais.
Sem isso, uma futura colisão de patch em `======` só é pega pelo build/deploy.
