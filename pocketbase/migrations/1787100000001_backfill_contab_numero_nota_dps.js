/// <reference path="../pb_data/types.d.ts" />
/**
 * migration 1787100000001 — backfill numero_nota da Contabilidade (NFS-e com DPS).
 *
 * v0.0.946 corrigiu a CAUSA (hook lib_accounting_rule.js): o número da nota na
 * Contabilidade usa a precedência numero_nfe_oficial → numero (fatura REC) →
 * numero_rps (DPS) por ÚLTIMO. Lançamentos JÁ GRAVADOS antes da correção ficaram
 * com o número do DPS/RPS no campo (ex.: r4a9xu8es84ymap com 1707, fatura REC-0139).
 *
 * Este backfill REPROCESSA os lançamentos-sistema de NFS-e existentes com a MESMA
 * precedência: para cada lançamento cuja fatura vinculada tem numero_nfe_oficial
 * ou numero, grava esse valor em numero_nota (e atualiza a observação). Fatura sem
 * nenhum dos dois → lançamento fica como está. Idempotente: na segunda passada o
 * numero_nota já bate com a precedência → zero alterações. Em banco vazio não faz
 * nada (condição seleciona apenas lançamentos-sistema de serviço com invoice_id).
 *
 * Autorização do usuário: "Pode corrigir os lançamentos já feitos" (2026-12-05).
 */
migrate(
  (app) => {
    let corrigidos = 0
    let deixados = 0
    // Seleção por CONDIÇÃO (nunca por id fixo): lançamentos-sistema de serviço
    // com fatura vinculada. Para cada um, decide pela precedência se muda.
    const lancamentos = app.findRecordsByFilter(
      'accounting_invoices',
      'origem_lancamento = "sistema" && tipo = "servico" && invoice_id != ""',
      '-created',
      500,
      0,
    )
    for (let i = 0; i < lancamentos.length; i++) {
      const lanc = lancamentos[i]
      const numeroAnterior = String(lanc.getString('numero_nota') || '').trim()
      let invoice = null
      try {
        invoice = app.findRecordById('invoices', lanc.getString('invoice_id'))
      } catch (_) {
        deixados++
        continue
      }
      if (!invoice) {
        deixados++
        continue
      }
      // MESMA precedência do hook corrigido (lib_accounting_rule.js):
      // oficial → fatura (REC) → DPS/RPS por último.
      let numeroNovo = String(invoice.getString('numero_nfe_oficial') || '').trim()
      if (!numeroNovo) numeroNovo = String(invoice.getString('numero') || '').trim()
      if (!numeroNovo) {
        // Fatura sem oficial e sem número comercial: deixa o lançamento como está.
        deixados++
        continue
      }
      if (numeroNovo === numeroAnterior) {
        deixados++
        continue
      }
      lanc.set('numero_nota', numeroNovo)
      try {
        lanc.set(
          'observacao',
          'Lançamento automático — NFS-e serviços ' +
            numeroNovo +
            ' (fatura ' +
            String(invoice.getString('numero') || invoice.id) +
            ')',
        )
      } catch (_) {}
      app.save(lanc)
      console.log(
        '[1787100000001] lançamento ' +
          lanc.id +
          ' (fatura ' +
          lanc.getString('invoice_id') +
          '): numero_nota ' +
          numeroAnterior +
          ' → ' +
          numeroNovo,
      )
      corrigidos++
    }
    console.log(
      '[1787100000001] backfill numero_nota Contabilidade: ' +
        corrigidos +
        ' corrigido(s), ' +
        deixados +
        ' deixado(s) como está',
    )
  },
  (app) => {
    // rollback: não restaura números de DPS (dado corrigido por autorização explícita)
  },
)
