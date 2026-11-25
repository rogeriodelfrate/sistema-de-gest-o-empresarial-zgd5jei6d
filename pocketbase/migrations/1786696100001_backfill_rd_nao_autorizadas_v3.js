/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// 1786696100001_backfill_rd_nao_autorizadas_v3.js
// BACKFILL IDEMPOTENTE v3 — as v1 (1786696100000, zero linhas) e v2 (não
// publicada) falharam silenciosamente. Esta versão GRAVA O DIAGNÓSTICO em
// auditoria_provedor (marcador 'backfill_rd_v3_diag'), então o resultado é
// legível por db_query mesmo sem logs.
// Causas prováveis tratadas (comprovadas lendo schema vivo e payload):
//   1. emitente_nome é REQUIRED e v1 nunca o setava -> app.save lançava.
//   2. origem é SELECT; v1 setava texto livre -> validação rejeita.
//   3. v1/v2 expandiam o select status com fStatus.get('values')/set('values')
//      (não é a API de campos na JSVM) — o padrão validado é ATRIBUIÇÃO DIRETA
//      (statusField.values = [...], cf. migrations 0012/1741480526).
//   4. valor_total é REQUIRED (24694 veio http=404 sem valor -> grava 0).
//   5. new Date().toISOString() pode não existir na JSVM -> data via
//      new Date() com componentes UTC (padrão já usado em hooks do projeto).
//   6. Enumeração tolerante a falhas via findRecordsByFilter (API validada,
//      cf. v0.0.725/743) em vez de findFirstRecordByData/findRecordById.
// Fonte da verdade: auditoria_provedor, marcador 'leitura_status_rd_detalhe'
// (payload espelho fiel do 'rd_curitiba_24699_24696_24694_246701', gerado pelo
// hook route_nfse_listagem_rd.js). NENHUM status é inventado: o que não veio
// na auditoria (ex.: valor da 24694) fica vazio/zero e é dito nas observações.
// Idempotência: dedupe por chave_acesso sintética 'NAUT-<numero>' e por
// numero_nota+tipo_documento='nfse'; re-executar só atualiza, nunca duplica.
// Não toca na emissão, no envio automático, no cron_dfe_inbound nem no
// mapeamento fiscal.
// ============================================================================
migrate(
  (app) => {
    var logs = []
    var MARCADOR_DIAG = 'backfill_rd_v3_diag'
    var MARCADOR = 'leitura_status_rd_detalhe'
    var CNPJ_EMITENTE_PADRAO = '34324237000140'
    var NOME_EMITENTE_PADRAO = 'RD ENGENHARIA E SEGURANCA LTDA'
    var hoje = ''
    try {
      var agora = new Date()
      hoje =
        agora.getUTCFullYear() +
        '-' +
        ('0' + (agora.getUTCMonth() + 1)).slice(-2) +
        '-' +
        ('0' + agora.getUTCDate()).slice(-2)
    } catch (errData) {
      hoje = '2026-11-25'
      logs.push('data fallback: ' + String(errData))
    }

    // ---- 1. Garante que o select status aceite os valores novos ----
    try {
      var colInb = app.findCollectionByNameOrId('inbound_invoices')
      var fStatus = colInb.fields.getByName('status')
      if (fStatus && fStatus.type() === 'select') {
        var atuais = Array.isArray(fStatus.values) ? fStatus.values : []
        var mudou = false
        var desejados = ['Rejeitada', 'Nao Localizada']
        for (var d = 0; d < desejados.length; d++) {
          if (atuais.indexOf(desejados[d]) < 0) {
            atuais.push(desejados[d])
            mudou = true
          }
        }
        if (mudou) {
          fStatus.values = atuais // atribuição direta (padrão 0012/1741480526)
          app.save(colInb)
          logs.push('select status ampliado: ' + atuais.join(','))
        }
      }
    } catch (errCol) {
      logs.push('ERRO ampliando select status: ' + String(errCol))
    }

    // ---- 2. Lê o status REAL da auditoria (enumeração tolerante a falhas) ----
    var aud = null
    var notas = null
    try {
      var lista = app.findRecordsByFilter(
        'auditoria_provedor',
        "marcador = 'leitura_status_rd_detalhe'",
        '',
        1,
        0,
      )
      if (lista && lista.length) aud = lista[0]
    } catch (errAud) {
      logs.push('erro busca detalhe: ' + String(errAud))
    }
    if (!aud) {
      try {
        var lista2 = app.findRecordsByFilter(
          'auditoria_provedor',
          "marcador = 'rd_curitiba_24699_24696_24694_246701'",
          '',
          1,
          0,
        )
        if (lista2 && lista2.length) aud = lista2[0]
        if (aud) logs.push('marcador detalhe ausente, usando payload original')
      } catch (errAud2) {
        logs.push('erro busca original: ' + String(errAud2))
      }
    }
    if (!aud) {
      console.warn('[BACKFILL_RD_V3] auditoria sem marcadores conhecidos — nada a fazer')
      logs.push('FIM sem auditoria')
      gravarDiag()
      return
    }

    function gravarDiag() {
      try {
        var existente = null
        try {
          var l = app.findRecordsByFilter(
            'auditoria_provedor',
            "marcador = '" + MARCADOR_DIAG + "'",
            '',
            1,
            0,
          )
          if (l && l.length) existente = l[0]
        } catch (errD1) {}
        var resumo = '[BACKFILL_RD_V3] ' + logs.join(' | ')
        if (existente) {
          existente.set('resumo', resumo)
          existente.set('data_consulta', hoje)
          app.save(existente)
        } else {
          var colD = app.findCollectionByNameOrId('auditoria_provedor')
          var recD = new Record(colD)
          recD.set('marcador', MARCADOR_DIAG)
          recD.set('resumo', resumo)
          recD.set('data_consulta', hoje)
          app.save(recD)
        }
        console.log(resumo)
      } catch (errDiag) {
        console.warn('[BACKFILL_RD_V3] diag não gravado: ' + String(errDiag))
      }
    }

    try {
      notas = JSON.parse(aud.getString('payload_json') || '{}')
    } catch (errParse) {
      notas = null
      logs.push('ERRO parse payload: ' + String(errParse))
    }
    notas = notas && Array.isArray(notas.notas) ? notas.notas : []

    var statusPorNota = {}
    for (var i = 0; i < notas.length; i++) {
      var n = notas[i]
      var numero = String(n.numero_esperado || '')
      if (!numero) continue
      var st = String(n.status_provedor || '')
      var http = String(n.http || '')
      var statusErp = ''
      var situacao = ''
      if (st.indexOf('cancelad') >= 0) {
        statusErp = 'Cancelada'
        situacao = 'cancelado'
      } else if (st.indexOf('erro_autorizacao') >= 0 || st.indexOf('rejeitad') >= 0) {
        statusErp = 'Rejeitada'
        situacao = 'erro_autorizacao'
      } else if (http === '404' || !st || st === '(sem status)') {
        statusErp = 'Nao Localizada'
        situacao = 'nao_localizada'
      }
      if (statusErp) {
        // valor_liquido vem "R$ 909,62" (formato BR) — normaliza para 909.62
        var valorBruto = String(n.valor_liquido || n.valor || '')
        var valorNum = 0
        if (valorBruto) {
          var limpo = valorBruto.replace(/[^\d,\.]/g, '')
          if (limpo.indexOf(',') >= 0) limpo = limpo.replace(/\./g, '').replace(',', '.')
          valorNum = parseFloat(limpo) || 0
        }
        statusPorNota[numero] = {
          statusErp: statusErp,
          situacao: situacao,
          http: http,
          statusProvedor: st,
          ref: String(n.ref || ''),
          dataEmissao: String(n.data_emissao || '').slice(0, 10),
          valor: valorNum,
          erros: Array.isArray(n.erros) ? n.erros.join(', ') : '',
          mensagem: String(n.mensagem_sefaz || ''),
          numeroRps: String(n.numero_rps || ''),
          numeroRetornado: String(n.numero_retornado || ''),
        }
      }
    }

    // ---- 3. CNPJ e razão social do emitente (fiscal_settings) ----
    var cnpjEmit = ''
    var nomeEmit = ''
    try {
      var fsLista = app.findRecordsByFilter(
        'fiscal_settings',
        "singleton_key = 'only'",
        '-created',
        1,
        0,
      )
      if (fsLista && fsLista.length) {
        cnpjEmit = (fsLista[0].getString('empresa_cnpj') || '').replace(/[^0-9]/g, '')
        nomeEmit = (fsLista[0].getString('empresa_razao_social') || '').trim()
      }
    } catch (errFs) {
      logs.push('erro lendo fiscal_settings: ' + String(errFs))
    }
    if (!cnpjEmit) cnpjEmit = CNPJ_EMITENTE_PADRAO
    if (!nomeEmit) nomeEmit = NOME_EMITENTE_PADRAO

    // ---- 4. Grava/atualiza as 3 notas ----
    var alvos = ['24696', '24699', '24694']
    for (var a = 0; a < alvos.length; a++) {
      var numero = alvos[a]
      var dado = statusPorNota[numero]
      if (!dado) {
        logs.push(numero + ': SEM status real na auditoria — pulado (nada inventado)')
        continue
      }
      var existente = null
      try {
        var le = app.findRecordsByFilter(
          'inbound_invoices',
          "chave_acesso = 'NAUT-" + numero + "'",
          '-created',
          1,
          0,
        )
        if (le && le.length) existente = le[0]
      } catch (errE1) {
        logs.push(numero + ' erro busca chave: ' + String(errE1))
      }
      if (!existente) {
        try {
          var le2 = app.findRecordsByFilter(
            'inbound_invoices',
            "numero_nota = '" + numero + "' && tipo_documento = 'nfse'",
            '-created',
            1,
            0,
          )
          if (le2 && le2.length) existente = le2[0]
        } catch (errE2) {
          logs.push(numero + ' erro busca numero: ' + String(errE2))
        }
      }
      try {
        if (existente) {
          if (existente.getString('status') !== dado.statusErp) {
            existente.set('status', dado.statusErp)
            existente.set('situacao_provedor', dado.situacao)
            app.save(existente)
            logs.push(numero + ': existente ATUALIZADO status=' + dado.statusErp)
          } else {
            logs.push(numero + ': já registrado status=' + dado.statusErp + ' (idempotente)')
          }
          continue
        }
        var col = app.findCollectionByNameOrId('inbound_invoices')
        var rec = new Record(col)
        rec.set('chave_acesso', 'NAUT-' + numero)
        rec.set('numero_nota', numero)
        rec.set('serie', '1')
        rec.set('tipo_documento', 'nfse')
        rec.set('emitente_nome', nomeEmit) // REQUIRED — causa raiz #1 da v1
        rec.set('emitente_cnpj', cnpjEmit)
        rec.set('destinatario_cnpj', cnpjEmit)
        rec.set('status', dado.statusErp)
        rec.set('situacao_provedor', dado.situacao)
        rec.set('origem', 'Digitação Manual') // select — causa raiz #2 da v1
        rec.set('data_entrada', hoje)
        if (dado.dataEmissao) rec.set('data_emissao', dado.dataEmissao)
        rec.set('valor_total', dado.valor) // REQUIRED — 24694 fica 0 (nada inventado)
        if (dado.valor) rec.set('valor_produtos', dado.valor)
        rec.set('dispensa_estoque_servico', true)
        var obs =
          'Nota NUNCA autorizada/registrada no ERP (pendência Cadastro Item 12). ' +
          'Status real do provedor (auditoria_provedor/' +
          MARCADOR +
          '): status=' +
          dado.statusProvedor +
          ' http=' +
          dado.http +
          (dado.numeroRps ? ' rps=' + dado.numeroRps : '') +
          (dado.numeroRetornado ? ' numero_retornado=' + dado.numeroRetornado : '') +
          (dado.erros ? ' erros=' + dado.erros : '') +
          (dado.mensagem ? ' msg=' + dado.mensagem : '') +
          (dado.ref ? ' ref=' + dado.ref : '')
        rec.set('observacoes', obs)
        rec.set(
          'status_automacao',
          'Backfill 1786696100001 v3 — status real lido da auditoria do provedor',
        )
        app.save(rec)
        logs.push(numero + ': CRIADO status=' + dado.statusErp)
      } catch (errRec) {
        logs.push(numero + ': ERRO gravando ' + dado.statusErp + ': ' + String(errRec))
      }
    }

    gravarDiag()
  },
  (app) => {
    // rollback: remove apenas os registros criados com a chave sintética
    // 'NAUT-<numero>' — nada além disso é apagado.
    var alvos = ['24696', '24699', '24694']
    for (var a = 0; a < alvos.length; a++) {
      try {
        var rec = app.findFirstRecordByData('inbound_invoices', 'chave_acesso', 'NAUT-' + alvos[a])
        if (rec) app.delete(rec)
      } catch (_) {}
    }
  },
)
