// pocketbase/migrations/10000000000005_backfill_fiscal_rec171_cindop.js
// =====================================================================
// E0008 — Backfill pontual: REC-171 (fatura de OS nascida crua).
//
// POR QUE UMA NOVA (a 10000000000004 aplicou mas ficou parcial p/ REC-171):
// a v2 completou status_servico/valor_servicos/item_lista_servico, mas
// codigo_indicador_operacao ficou vazio porque o cadastro do produto
// (Visita Técnica, SVC-0421) não tem lc116_codigo6 — e a regra "nunca
// inventar" da série de backfills venceu. A emissão NFS-e Nacional precisa
// de cIndOp de 6 dígitos (NFS-e Nacional cIndOp exige 6 dígitos oficiais).
//
// FONTE DO VALOR (mesmo critério das backfills anteriores + fallback
// estrutural JÁ EM USO em todo o sistema de emissão — cron_invoices.js,
// route_provider_emit.js e lib_nfse_nacional.js usam cIndOp || '100301'):
//  1) lc116_codigo6 do item de serviço da fatura (se o cadastro vier a ter);
//  2) lc116_codigo6 do produto vinculado;
//  3) '100301' — fallback estrutural (montagem/Instalação), idêntico ao que
//     a emissão aplicaria de qualquer forma neste mesmo caminho.
//
// IDEMPOTENTE: só age se codigo_indicador_operacao estiver vazio; nunca
// sobrescreve valor existente; intocável se já autorizada ou cancelada.
// =====================================================================

migrate(
  (app) => {
    const ALVO_NUMERO = 'REC-171'

    let alvo = null
    try {
      alvo = app.findFirstRecordByFilter(
        'invoices',
        "numero = {:num} && numero_nfse = '' && numero_nfe_oficial = '' && status != 'Cancelada'",
        { num: ALVO_NUMERO },
      )
    } catch (errSel) {
      alvo = null
      console.error('[BACKFILL_REC171] Falha ao localizar fatura-alvo:', errSel)
    }
    if (!alvo) {
      console.log('[BACKFILL_REC171] REC-171 não encontrada ou já autorizada/cancelada — no-op.')
      return
    }

    function txt(rec, campo) {
      return String(rec.get(campo) || '').trim()
    }

    if (txt(alvo, 'codigo_indicador_operacao') !== '') {
      console.log('[BACKFILL_REC171] codigo_indicador_operacao já preenchido — no-op.')
      return
    }

    // 1) lc116_codigo6 do primeiro item de serviço da fatura (se houver).
    let itC6 = ''
    try {
      const itens = app.findRecordsByFilter('invoice_items', 'fatura = {:id}', 'created', 50, 0, {
        id: alvo.id,
      })
      for (let k = 0; k < itens.length; k++) {
        const c6 = txt(itens[k], 'lc116_codigo6')
        if (c6) {
          itC6 = c6
          break
        }
      }
    } catch (_) {
      itC6 = ''
    }

    // 2) lc116_codigo6 do produto vinculado ao primeiro item.
    if (!itC6) {
      try {
        const itens = app.findRecordsByFilter('invoice_items', 'fatura = {:id}', 'created', 1, 0, {
          id: alvo.id,
        })
        if (itens.length > 0) {
          const produtoId = txt(itens[0], 'produto')
          if (produtoId) {
            const produto = app.findRecordById('products', produtoId)
            itC6 = txt(produto, 'lc116_codigo6')
          }
        }
      } catch (_) {
        itC6 = ''
      }
    }

    // 3) Fallback estrutural — mesmo 'cIndOp || 100301' da emissão.
    const valorFinal = itC6 || '100301'
    alvo.set('codigo_indicador_operacao', valorFinal)
    app.save(alvo)
    console.log(
      '[BACKFILL_REC171] REC-171 (' + alvo.id + '): codigo_indicador_operacao=' + valorFinal,
    )
  },
  (app) => {
    // Down: no-op deliberado — backfill é apenas completamento de campo vazio.
  },
)
