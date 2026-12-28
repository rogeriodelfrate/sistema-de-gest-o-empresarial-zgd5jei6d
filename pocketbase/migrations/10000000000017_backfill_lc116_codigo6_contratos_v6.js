/// <reference path="../pb_data/types.d.ts" />
// BACKFILL lc116_codigo6 nos snapshots de contratos (itens_json) — V6 (10000000000017).
//
// DIAGNÓSTICO FECHADO por prova (2026-12-28, log [LC116_BACKFILL_V5] em
// tmp_migration_log_v55 id sbs78lxcuoq58hb / pubb4vmvmsvsh40):
//   o head de itens_json do CON-008 gravado pelo PROVA_READBACK da v5 é
//   "[91,123,34,99,102,111,112,34 ..." — JSON como []byte (array de CÓDIGOS DE BYTE).
//   É exatamente o comportamento documentado em runtime em cron_invoices.js
//   (getContractEffectiveItems: "campos JSON do SQLite vêm como []byte").
//   O PARSE da v5 falhou porque String(raw) sobre []byte produz
//   "[91,123,34,..." — String() NÃO decodifica bytes em JSON; e o `continue`
//   silencioso engoliu os 34 contratos (zero detalhes, zero semCodigo).
//
// CONSERVA da v5: escopo APENAS contracts.itens_json (a coleção de log
// tmp_migration_log_v55 é a única outra escrita); critério idempotente
// "item sem lc116_codigo6 de 6 dígitos"; resolução pelo cadastro de produtos
// (produtoId primeiro, fallback por nome — SVC-0405 "Software Condfy" = 01.05.01,
// decisão FINAL do usuário); lc116_codigo6 como PRIMEIRA chave do item
// reconstruído; readback imediato após o save; fallback SQL se o record não
// persistir; tudo logado em tmp_migration_log_v55 com tag [LC116_BACKFILL_V6].
//
// NÃO toca em: rota de emissão, cron_invoices.js, REC-171 / REC-170-SRV /
// REC-0174 / REC-0147, contadores de RPS, exceção Salvador, produtos.

migrate((app) => {
  const TAG = '[LC116_BACKFILL_V6]'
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

  // Mesmo helper de runtime de cron_invoices.js (getContractEffectiveItems):
  // campos JSON do SQLite chegam como []byte — array de números que precisa ser
  // decodificado para UTF-8 antes de JSON.parse.
  function __decodeUtf8Bytes(raw) {
    try {
      if (raw === null || raw === undefined) return raw
      const s = String(raw)
      if (!/[\u0080-\u00FF]/.test(s)) return s
      const bytes = []
      for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i)
        if (c < 128) {
          bytes.push(c)
        } else if (c > 255) {
          return s
        } else {
          bytes.push(c)
        }
      }
      try {
        return decodeURIComponent(
          bytes.map((b) => '%' + ('00' + b.toString(16)).slice(-2)).join(''),
        )
      } catch (_) {
        return s
      }
    } catch (_) {
      return raw
    }
  }

  // PADRÃO DO PRECEDENTE (cron_invoices.getContractEffectiveItems — leitura em
  // runtime que funciona): getString primeiro; se vier []byte (array de números),
  // decodifica UTF-8; se vier array nativo, usa direto. NUNCA String(raw) cru.
  function lerItensJson(rec) {
    const raw = rec.get('itens_json')
    const str = rec.getString('itens_json')
    if (typeof str === 'string' && str.trim() !== '' && str.trim() !== 'null') {
      try {
        const parsed = JSON.parse(str)
        if (Array.isArray(parsed)) return { itens: parsed, fonte: 'getString' }
      } catch (_) {}
    }
    if (Array.isArray(raw)) {
      if (raw.length > 0 && typeof raw[0] === 'number') {
        try {
          const parsed = JSON.parse(__decodeUtf8Bytes(raw))
          if (Array.isArray(parsed)) return { itens: parsed, fonte: 'bytes' }
        } catch (_) {}
      } else if (raw.length > 0 && typeof raw[0] === 'object') {
        return { itens: raw, fonte: 'array-nativo' }
      }
    } else if (typeof raw === 'string' && raw.trim() !== '' && raw.trim() !== 'null') {
      try {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) return { itens: parsed, fonte: 'string-crua' }
      } catch (_) {}
    }
    return { itens: null, fonte: 'nenhuma' }
  }

  function codigoDoItem(it) {
    const c =
      it && it.lc116_codigo6 !== undefined && it.lc116_codigo6 !== null
        ? String(it.lc116_codigo6)
        : ''
    return c.replace(/\D/g, '')
  }

  // Resolve o código a partir do cadastro de produtos, MESMA ORIGEM do lookup da
  // emissão ([LOOKUP_CODIGO6]): produtoId primeiro, fallback por nome.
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

  function itensTemCodigo6(rec) {
    const r = lerItensJson(rec)
    if (!Array.isArray(r.itens)) return false
    for (let i = 0; i < r.itens.length; i++) {
      if (codigoDoItem(r.itens[i]).length === 6) return true
    }
    return false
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

  // ===== DIAGNÓSTICO 3 — PRIMEIRA tentativa de leitura de UM único contrato =====
  if (contracts.length > 0) {
    try {
      const d = contracts[0]
      const rawD = d.get('itens_json')
      const strD = d.getString('itens_json')
      let descRaw
      try {
        descRaw =
          rawD === null || rawD === undefined
            ? '(null/undefined)'
            : String(rawD.constructor) +
              ' | len=' +
              String(rawD.length) +
              ' | head=' +
              String(rawD).slice(0, 120)
      } catch (_) {
        descRaw = String(rawD).slice(0, 120)
      }
      let descStr
      try {
        descStr =
          'getString: len=' +
          (strD ? strD.length : -1) +
          ' | head=' +
          String(strD || '').slice(0, 120)
      } catch (_) {
        descStr = 'getString: <indisponível>'
      }
      const provaLer = lerItensJson(d)
      logRow(
        TAG,
        'DIAGNOSTICO_LEITURA contrato #0 (' +
          (d.getString('numero') || d.id) +
          ') — get(' +
          descRaw +
          ') | ' +
          descStr +
          ' | parse final: fonte=' +
          provaLer.fonte +
          ' itens=' +
          (Array.isArray(provaLer.itens) ? provaLer.itens.length : 'nulo'),
      )
    } catch (errDiag) {
      logRow(TAG, 'DIAGNOSTICO_LEITURA falhou: ' + String(errDiag).slice(0, 300))
    }
  }

  let alterados = 0
  let viaFallbackSql = 0
  let semCodigo = 0
  let parseFalhou = 0
  let semItens = 0
  const detalhes = []
  const razoesParse = []

  for (let ci = 0; ci < contracts.length; ci++) {
    const c = contracts[ci]
    const numero = c.getString('numero') || c.id
    const r = lerItensJson(c)
    if (!Array.isArray(r.itens) || r.itens.length === 0) {
      parseFalhou++
      razoesParse.push(numero + ':' + r.fonte)
      continue // NENHUM continue silencioso — a razão fica registrada
    }
    if (!r.itens.length) {
      semItens++
      continue
    }

    let mudou = false
    for (let ii = 0; ii < r.itens.length; ii++) {
      const it = r.itens[ii]
      if (!it || typeof it !== 'object' || Array.isArray(it)) continue
      if (codigoDoItem(it).length === 6) continue
      const produtoId = String(it.produtoId || it.produto || '').trim()
      const nome = String(it.nome || '').trim()
      const codigo = resolverCodigo(produtoId, nome)
      if (!codigo) {
        semCodigo++
        detalhes.push(numero + '#:semCodigo:' + (nome || produtoId || '(sem nome)'))
        continue
      }
      // Reconstrói o item com lc116_codigo6 como PRIMEIRA chave — prova no
      // preview truncado do db_query sem depender do fim do texto.
      const novo = { lc116_codigo6: codigo }
      for (const k in it) {
        if (Object.prototype.hasOwnProperty.call(it, k) && k !== 'lc116_codigo6') novo[k] = it[k]
      }
      r.itens[ii] = novo
      mudou = true
    }

    if (!mudou) continue

    const jsonStr = JSON.stringify(r.itens)
    // VIA 1 — record API com STRING serializada (padrão do precedente
    // persistido, migration 1741500503).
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
      if (rb && itensTemCodigo6(rb)) {
        okVia1 = true
        alterados++
        detalhes.push(numero + ':OK(record)')
      } else if (rb) {
        detalhes.push(numero + ':readback vazio via record — tentando SQL')
      }
    } catch (errSave) {
      detalhes.push(numero + ':ERRO save(' + String(errSave).slice(0, 120) + ')')
    }

    // VIA 2 — fallback: UPDATE SQL direto na coluna itens_json.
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
          if (itensTemCodigo6(rb2)) {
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
      const r8 = lerItensJson(c8)
      const s8 = JSON.stringify(r8.itens || [])
      const tem = s8.indexOf('01.05.01') !== -1
      provaCon008 =
        'CON-008 itens_json contém 01.05.01 = ' +
        (tem ? 'SIM' : 'NÃO') +
        ' | fonte leitura: ' +
        r8.fonte +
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
      ' | parse falhou/contrato sem itens: ' +
      parseFalhou +
      ' | itens sem código resolvível: ' +
      semCodigo +
      ' | razões parse: ' +
      razoesParse.slice(0, 6).join(' ; ').slice(0, 300) +
      ' | detalhes: ' +
      detalhes.join(' ; ').slice(0, 500),
  )
  logRow(TAG, 'PROVA_READBACK ' + provaCon008)
  logRow(TAG, 'FIM — escopo confirmado: APENAS contracts.itens_json (nada mais foi gravado)')
  console.log(TAG + ' fim — alterados(record)=' + alterados + ' alterados(sql)=' + viaFallbackSql)
})
