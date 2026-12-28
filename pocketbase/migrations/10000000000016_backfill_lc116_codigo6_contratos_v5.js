/// <reference path="../pb_data/types.d.ts" />
// BACKFILL lc116_codigo6 nos snapshots de contratos (itens_json) — V5 (10000000000016).
//
// Histórico: 11 (v1, chave errada), 12 (v2, produtoId), 13 (v3), 14 e 15 (com logs)
// foram APLICADOS mas a escrita em itens_json NÃO PERSISTIU (prova: db_query CON-008
// id wzmn3qadso7nybv com updated congelado em 2026-11-10 e sem lc116_codigo6).
// Hipótese de trabalho desta V5: a escrita via record.set() em campo JSON de record
// carregado dentro de migrate() não persiste nesta base — então esta versão:
//   1) grava via record API com STRING serializada (padrão do precedente que persistiu,
//      migration 1741500503 → CON-009 tem itens_json gravado até hoje);
//   2) RE-LÊ o record do banco logo após o save (readback) e CONFERE o valor;
//   3) se o readback NÃO mostrar o código, aplica FALLBACK de UPDATE SQL direto
//      (app.db().newQuery) na coluna itens_json — e re-lê de novo para provar;
//   4) registra TUDO em tmp_migration_log_v55 (coleção VISÍVEL via db_query —
//      precedente 1787100000055, cujas linhas persistiram até hoje).
//
// IDEMPOTENTE: critério de escrita é "item SEM lc116_codigo6 de 6 dígitos".
// ESCOPO: grava APENAS contracts.itens_json. NÃO toca em rota de emissão,
// cron_invoices.js, REC-171/REC-170-SRV/REC-0174, contadores de RPS, exceção Salvador.
// Código do produto SVC-0405 "Software Condfy" = 01.05.01 (decisão FINAL do usuário).

migrate((app) => {
  const TAG = '[LC116_BACKFILL_V5]'
  const LOGC = 'tmp_migration_log_v55'

  function logRow(tag, message) {
    try {
      const col = app.findCollectionByNameOrId(LOGC)
      const rec = new Record(col)
      rec.set('tag', String(tag || '').slice(0, 200))
      rec.set('message', String(message || '').slice(0, 900))
      app.save(rec)
    } catch (errLog) {
      console.error(TAG + ' falha ao gravar log em ' + LOGC + ': ' + String(errLog))
    }
  }

  function codigoDoItem(it) {
    const c =
      it && it.lc116_codigo6 !== undefined && it.lc116_codigo6 !== null
        ? String(it.lc116_codigo6)
        : ''
    return c.replace(/\D/g, '')
  }

  // Resolve o código a partir do cadastro de produtos, MESMA ORIGEM do lookup da
  // emissão ([LOOKUP_CODIGO6], v0.0.1212): produtoId primeiro, fallback por nome.
  function resolverCodigo(produtoId, nome) {
    let prod = null
    try {
      if (produtoId) prod = app.findRecordById('products', produtoId)
    } catch (_) {
      prod = null
    }
    if (prod) {
      const c = String(prod.getString('lc116_codigo6') || '').trim()
      if (c.replace(/\D/g, '').length === 6) return c
    }
    if (nome) {
      try {
        const prods = app.findRecordsByFilter(
          'products',
          'nome ~ "' + String(nome).replace(/"/g, '') + '"',
          '',
          5,
          0,
        )
        for (let i = 0; i < prods.length; i++) {
          const c = String(prods[i].getString('lc116_codigo6') || '').trim()
          if (c.replace(/\D/g, '').length === 6) return c
        }
      } catch (_) {}
    }
    return ''
  }

  logRow(
    TAG,
    'INÍCIO — backfill lc116_codigo6 em contracts.itens_json (ESCOPO: APENAS contracts.itens_json)',
  )

  let contracts = []
  try {
    contracts = app.findRecordsByFilter('contracts', '', 'numero', 1000, 0)
  } catch (errQ) {
    logRow(TAG, 'FALHA ao listar contracts: ' + String(errQ))
    contracts = []
  }

  let alterados = 0
  let viaFallbackSql = 0
  let semCodigo = 0
  const detalhes = []

  for (let ci = 0; ci < contracts.length; ci++) {
    const c = contracts[ci]
    const numero = c.getString('numero') || c.id
    let itens = null
    let eraString = false
    try {
      const raw = c.get('itens_json')
      if (raw === null || raw === undefined) continue
      if (Array.isArray(raw)) {
        itens = raw
      } else {
        const s = String(raw)
        eraString = true
        try {
          itens = JSON.parse(s)
        } catch (_) {
          continue
        }
      }
    } catch (_) {
      continue
    }
    if (!Array.isArray(itens) || itens.length === 0) continue

    let mudou = false
    const antes = []
    for (let ii = 0; ii < itens.length; ii++) {
      const it = itens[ii]
      if (!it || typeof it !== 'object' || Array.isArray(it)) continue
      if (codigoDoItem(it).length === 6) continue
      const produtoId = String(it.produtoId || it.produto || '').trim()
      const nome = String(it.nome || '').trim()
      const codigo = resolverCodigo(produtoId, nome)
      if (!codigo) {
        semCodigo++
        antes.push('#' + ii + ' ' + (nome || produtoId || '(sem nome)'))
        continue
      }
      // Reconstroi o item com lc116_codigo6 como PRIMEIRA chave — assim o preview
      // truncado do db_query prova a gravação sem depender do fim do texto.
      const novo = { lc116_codigo6: codigo }
      for (const k in it) {
        if (Object.prototype.hasOwnProperty.call(it, k) && k !== 'lc116_codigo6') novo[k] = it[k]
      }
      itens[ii] = novo
      mudou = true
    }

    if (!mudou) continue

    const jsonStr = JSON.stringify(itens)
    // VIA 1 — record API com STRING serializada (padrão do precedente persistido).
    let okVia1 = false
    try {
      c.set('itens_json', jsonStr)
      app.save(c)
      // READBACK imediato: reabrir o record do banco e conferir.
      let rb = null
      try {
        rb = app.findRecordById('contracts', c.id)
      } catch (_) {
        rb = null
      }
      if (rb) {
        let rbItens = null
        try {
          const rawRb = rb.get('itens_json')
          rbItens = Array.isArray(rawRb) ? rawRb : JSON.parse(String(rawRb))
        } catch (_) {
          rbItens = null
        }
        let persistiu = false
        if (Array.isArray(rbItens)) {
          for (let rbi = 0; rbi < rbItens.length; rbi++) {
            if (codigoDoItem(rbItens[rbi]).length === 6) {
              persistiu = true
              break
            }
          }
        }
        if (persistiu) {
          okVia1 = true
          alterados++
          detalhes.push(numero + ':OK(record)')
        } else {
          detalhes.push(numero + ':readback vazio via record — tentando SQL')
        }
      }
    } catch (errSave) {
      detalhes.push(numero + ':ERRO save(' + String(errSave).slice(0, 120) + ')')
    }

    // VIA 2 — fallback: UPDATE SQL direto na coluna itens_json (se VIA 1 não provou).
    if (!okVia1) {
      try {
        app
          .db()
          .newQuery('UPDATE contracts SET itens_json = {:json} WHERE id = {:id}')
          .bind({ json: jsonStr, id: c.id })
          .execute()
        let rb2 = null
        try {
          rb2 = app.findRecordById('contracts', c.id)
        } catch (_) {
          rb2 = null
        }
        if (rb2) {
          let rb2Itens = null
          try {
            const raw2 = rb2.get('itens_json')
            rb2Itens = Array.isArray(raw2) ? raw2 : JSON.parse(String(raw2))
          } catch (_) {
            rb2Itens = null
          }
          let persistiu2 = false
          if (Array.isArray(rb2Itens)) {
            for (let rj = 0; rj < rb2Itens.length; rj++) {
              if (codigoDoItem(rb2Itens[rj]).length === 6) {
                persistiu2 = true
                break
              }
            }
          }
          if (persistiu2) {
            viaFallbackSql++
            detalhes.push(numero + ':OK(sql)')
          } else {
            detalhes.push(numero + ':FALHOU TAMBEM VIA SQL (verificar manualmente)')
          }
        }
      } catch (errSql) {
        detalhes.push(numero + ':ERRO sql(' + String(errSql).slice(0, 120) + ')')
      }
    }
  }

  // ===== Verificação final dentro da própria migration =====
  let provaCon008 = 'CON-008 não encontrado'
  try {
    const c8 = app.findFirstRecordByData('contracts', 'numero', 'CON-008')
    if (c8) {
      const raw8 = c8.get('itens_json')
      const s8 = Array.isArray(raw8) ? JSON.stringify(raw8) : String(raw8 || '')
      const tem = s8.indexOf('01.05.01') !== -1
      provaCon008 =
        'CON-008 itens_json contém 01.05.01 = ' +
        (tem ? 'SIM' : 'NÃO') +
        ' | head: ' +
        s8.slice(0, 260)
    }
  } catch (errP) {
    provaCon008 = 'ERRO na verificação: ' + String(errP)
  }

  logRow(
    TAG,
    'RESUMO — contratos listados: ' +
      contracts.length +
      ' | alterados via record: ' +
      alterados +
      ' | via fallback SQL: ' +
      viaFallbackSql +
      ' | itens sem código resolvível: ' +
      semCodigo +
      ' | detalhes: ' +
      detalhes.join(' ; ').slice(0, 700),
  )
  logRow(TAG, 'PROVA_READBACK ' + provaCon008)
  logRow(TAG, 'FIM — escopo confirmado: APENAS contracts.itens_json (nada mais foi gravado)')
  console.log(TAG + ' fim — alterados(record)=' + alterados + ' alterados(sql)=' + viaFallbackSql)
})
