/// <reference path="../pb_data/types.d.ts" />
// LISTAGEM somente-leitura (10000000000018): itens de contratos (contracts.itens_json)
// que ficaram SEM lc116_codigo6 de 6 dígitos após o backfill v6
// (10000000000017). O relato da v6 foi gravado numa string única truncada,
// então esta migration RELISTA, UMA LINHA DE LOG POR ITEM, para o usuário
// decidir o código de cada um.
//
// ESCOPO: APENAS leitura de contracts e products + gravação de linhas de log
// em tmp_migration_log_v55 (tag [ITENS_SEM_CODIGO6]). NADA é gravado em
// contracts, products, invoices ou qualquer coleção de negócio. Não toca em
// cron_invoices.js, rotas de emissão ou qualquer outro arquivo.

migrate((app) => {
  const TAG = '[ITENS_SEM_CODIGO6]'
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

  // PADRÃO DO PRECEDENTE (v6 / cron_invoices.getContractEffectiveItems):
  // getString primeiro; se vier []byte (array de números), decodifica UTF-8;
  // se vier array nativo, usa direto. NUNCA String(raw) cru.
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

  // MESMA função da v6: só dígitos, precisa ter exatamente 6.
  function codigoDoItem(it) {
    const c =
      it && it.lc116_codigo6 !== undefined && it.lc116_codigo6 !== null
        ? String(it.lc116_codigo6)
        : ''
    return c.replace(/\D/g, '')
  }

  function campoStr(it, chaves) {
    for (let i = 0; i < chaves.length; i++) {
      const v = it[chaves[i]]
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        return String(v).trim()
      }
    }
    return ''
  }

  function fmtNum(v) {
    if (v === undefined || v === null || v === '') return ''
    const n = Number(v)
    if (isNaN(n)) return String(v)
    return String(n)
  }

  logRow(
    TAG,
    'INÍCIO — listagem somente-leitura de itens de contratos sem lc116_codigo6 de 6 dígitos',
  )

  let contracts = []
  try {
    contracts = app.findRecordsByFilter('contracts', '', 'numero', 1000, 0)
  } catch (errQ) {
    logRow(TAG, 'FALHA ao listar contracts: ' + String(errQ))
    contracts = []
  }

  let totalItens = 0
  let semCodigo = 0
  let parseFalhou = 0
  const razoesParse = []

  for (let ci = 0; ci < contracts.length; ci++) {
    const c = contracts[ci]
    const numero = c.getString('numero') || c.id
    const r = lerItensJson(c)
    if (!Array.isArray(r.itens)) {
      parseFalhou++
      razoesParse.push(numero + ':' + r.fonte)
      continue // NENHUM continue silencioso — a razão fica registrada
    }
    totalItens += r.itens.length

    for (let ii = 0; ii < r.itens.length; ii++) {
      const it = r.itens[ii]
      if (!it || typeof it !== 'object' || Array.isArray(it)) continue
      if (codigoDoItem(it).length === 6) continue

      const nome = campoStr(it, ['nome', 'descricao', 'descrição'])
      const produtoId = campoStr(it, ['produtoId', 'produto'])
      const qtd = fmtNum(it.quantidade !== undefined ? it.quantidade : it.qtd)
      const vUnit = fmtNum(it.valorUnitario !== undefined ? it.valorUnitario : it.valor_unitario)
      const grupoLc116 = campoStr(it, ['lc116_grupo', 'grupo_lc116', 'lc116'])
      const codMunicipal = campoStr(it, ['codigo_municipal', 'codigoMunicipal'])
      const cnae = campoStr(it, ['cnae'])

      const extras = []
      if (produtoId) extras.push('produtoId=' + produtoId)
      if (qtd) extras.push('qtd=' + qtd)
      if (vUnit) extras.push('vlrUnit=' + vUnit)
      if (grupoLc116) extras.push('lc116_grupo=' + grupoLc116)
      if (codMunicipal) extras.push('cod_municipal=' + codMunicipal)
      if (cnae) extras.push('cnae=' + cnae)

      const msg =
        'contrato=' +
        numero +
        ' | item: ' +
        (nome || '(sem nome)') +
        ' | ' +
        (extras.length > 0 ? extras.join(' | ') : '(sem campos fiscais no item)')
      logRow(TAG, msg)
      semCodigo++
    }
  }

  const resumo =
    'RESUMO — contratos varridos: ' +
    contracts.length +
    ' | itens lidos: ' +
    totalItens +
    ' | itens SEM lc116_codigo6 de 6 dígitos: ' +
    semCodigo +
    (semCodigo === 0 ? ' — NENHUM item está sem código: o backfill da v6 cobriu tudo' : '') +
    (parseFalhou > 0
      ? ' | contratos com parse falhou/sem itens: ' +
        parseFalhou +
        ' (' +
        razoesParse.slice(0, 6).join(' ; ').slice(0, 300) +
        ')'
      : '')
  logRow(TAG, resumo)
  logRow(TAG, 'FIM — somente leitura: nada foi gravado em contracts/products/invoices')
  console.log(TAG + ' fim — contratos=' + contracts.length + ' semCodigo=' + semCodigo)
})
