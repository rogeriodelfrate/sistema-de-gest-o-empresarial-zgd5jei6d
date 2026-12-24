// pocketbase/migrations/1787100000066_backfill_faturas_cruas_fiscal_e0008.js
//
// E0008 (v0.0.1168) — BACKFILL ESTRUTURAL das faturas cruas de OS que nasceram
// por caminhos fora do montador central (ex.: REC-171, criada pelo formulário
// de fatura com origem OS). A v0.0.1160 corrigiu APENAS o caminho do prompt
// "OS Concluída → Gerar Fatura" (migration 10000000000001); os outros caminhos
// ficaram de fora — este backfill cobre TODOS, com o MESMO critério.
//
// CRITÉRIO (idempotente — re-executar não muda nada; no-op em banco vazio):
//   fatura com link_os != '' && status = 'Rascunho' &&
//   status_servico = '' && status_produto = '' &&
//   numero_nfse = '' && numero_nfe_oficial = ''
// Para cada uma:
//   - Itens SEM lc116/codigo_municipal/cnae: copiar do cadastro do produto
//     vinculado (o que já tem fica INTACTO; não inventa cfop se o cadastro
//     não tem — mesmo critério da v0.0.1160);
//   - status_servico = 'Pendente' (select que ACEITA 'Pendente' — memória do
//     projeto; invoices.status NÃO aceita);
//   - valor_servicos = valor − valor_frete quando valor_servicos = 0.
//
// NADA é apagado; nenhum outro campo é tocado. Callback migrate() recebe `app`
// (não $app) — convenção do projeto. A LÓGICA vem do MONTADOR CENTRAL
// (completarFiscalFatura) — regra única, sem cópia divergente.

migrate(
  (app) => {
    // Montador central: require INLINE no callback (padrão provado v0.0.942),
    // com fallback globalThis.
    let asm = null
    try {
      asm = require(`${__hooks}/lib_invoice_document_assembly.js`)
    } catch (_) {
      asm = null
    }
    if (!asm && typeof globalThis !== 'undefined' && globalThis.__libInvoiceDocumentAssembly) {
      asm = globalThis.__libInvoiceDocumentAssembly
    }
    if (!asm || typeof asm.completarFiscalFatura !== 'function') {
      console.warn('[backfill-e0008] Montador central indisponível — abortando sem alterar nada')
      return
    }

    const faturas = app.findRecordsByFilter(
      'invoices',
      "link_os != '' && status = 'Rascunho' && status_servico = '' && status_produto = '' && numero_nfse = '' && numero_nfe_oficial = ''",
      'created',
      500,
      0,
    )

    let faturasCorrigidas = 0
    let itensCorrigidos = 0

    for (let i = 0; i < faturas.length; i++) {
      const fatura = faturas[i]
      try {
        const res = asm.completarFiscalFatura(app, fatura)
        if (res && (res.alterados.length > 0 || res.itensAlterados > 0)) {
          if (res.alterados.length > 0) {
            app.save(fatura)
            faturasCorrigidas++
          }
          itensCorrigidos += res.itensAlterados
          console.log(
            '[backfill-e0008] fatura ' +
              String(fatura.get('numero')) +
              ' (' +
              fatura.id +
              ') corrigida: ' +
              res.alterados.join(', ') +
              '; itens completados: ' +
              res.itensAlterados,
          )
        }
      } catch (err) {
        console.warn('[backfill-e0008] Erro em ' + String(fatura.get('numero')) + ':', err)
      }
    }

    console.log(
      '[backfill-e0008] fim: ' +
        faturasCorrigidas +
        ' fatura(s), ' +
        itensCorrigidos +
        ' item(ns) corrigido(s)',
    )
  },
  (app) => {
    // down: no-op deliberado — os dados são do domínio do usuário; reverter
    // significaria recriar o defeito.
  },
)
