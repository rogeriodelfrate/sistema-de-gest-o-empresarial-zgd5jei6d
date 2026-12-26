// pocketbase/hooks/lib_accounting_guarda_autorizacao.js
// =============================================================================
// Referência da GUARDA DE AUTORIZAÇÃO SEFAZ (v0.0.1192) — MUDANÇA 1 da rodada
// REC-171. A função CANÔNICA vive EMBUTIDA INLINE no GATILHO 1 de
// lib_accounting_rule.js (regra provada da VM, v0.0.1182 e cabeçalho deste
// arquivo irmão: require de lib nesta VM dá "GoError: Invalid module" e
// helpers top-level não são vistos dentro de callbacks — embutido é o caminho
// de produção; prova em produção 13:30 de 26/12/2026).
//
// REGRA: lançamento automático de receita SÓ com a NOTA realmente AUTORIZADA
// no provedor — o campo fiscal que emissão, consulta e cron gravam e que a
// interface usa para exibir "Autorizada":
//   - tipo 'servico' → invoices.status_servico === 'Autorizada'
//   - tipo 'produto' → invoices.status_produto === 'Autorizada'
// Bipartida: a fatura-mãe de serviço lança pela parte de SERVIÇO (v0.0.960),
// então basta status_servico === 'Autorizada'.
// =============================================================================
