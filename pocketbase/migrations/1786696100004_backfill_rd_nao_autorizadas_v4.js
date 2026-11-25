/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// 1786696100004_backfill_rd_nao_autorizadas_v4.js
// BACKFILL IDEMPOTENTE v4 — corrige a causa do ZERO gravado pela v3
// (1786696100001): todas as 3 notas caíram em "valor_total: cannot be blank",
// pois a v3 lia n.valor_liquido no TOPO do objeto e o payload real não traz o
// valor nesse nível (valor_total é REQUIRED; PocketBase trata 0 como vazio).
// Diferença para a v3 (que fica intacta como histórico): EXTRAÇÃO TOLERANTE do
// valor por nota, com ORIGEM sempre registrada nas observações:
//   (1) campos plausíveis em todos os níveis: valor_liquido, valor,
//       servico.valor_liquido, servico.valor_servicos, valor_servicos,
//       valor_total, valorLiquido, valorServicos (formato BR "R$ 56.515,90"
//       e número puro normalizados);
//   (2) regex sobre o JSON DA PRÓPRIA nota (JSON.stringify(n) — não do payload
//       inteiro, que mistura as 4 notas): primeiro "valor...": "<texto>", depois
//       padrões "R$ 1.234,56" e "1234.56";
//   (3) último recurso (caso 24694, http=404): NÃO inventa — busca o valor REAL
//       na fatura do ERP referenciada no campo ref da nota (invoices, via
//       numero_provedor = ref, fallback ~ref e prefixo REC-<n>): usa
//       valor_total/valor da fatura e cita "valor da fatura ERP <ref> (nota não
//       localizada no provedor)". Sem fatura => nota pulada com motivo no diag.
// Todo o resto da v3 é mantido: chaves sintéticas NAUT-<numero>, status
// Cancelada/Rejeitada/Nao Localizada lidos do status real em auditoria_provedor
// (marcador 'leitura_status_rd_detalhe'), expansão do select status, emitente
// de fiscal_settings, dedupe idempotente (reexecutar só atualiza, inclusive
// preenchendo valor_total=0 de execuções anteriores) e diagnóstico em
// auditoria_provedor (marcador 'backfill_rd_v4_diag'); rollback apaga só NAUT-*.
// Não toca na emissão, no envio automático (DESATIVADO), no cron_dfe_inbound
// nem no mapeamento fiscal.
// ============================================================================
migrate(
  (app) => {
    var logs = []
    var MARCADOR_DIAG = 'backfill_rd_v4_diag'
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

    // ---- helpers de valor (definidos no topo do callback — JSVM) ----
    // Normaliza "R$ 56.515,90" | "56.515,90" | "56515.9" | 56515.9 => 56515.9
    function normValor(v) {
      if (v === null || v === undefined) return 0
      var s = String(v).trim()
      if (!s) return 0
      if (typeof v === 'number') return v > 0 ? v : 0
      s = s.replace(/[^\d,\.]/g, '')
      if (!s) return 0
      var temVirgula = s.indexOf(',') >= 0
      var temPonto = s.indexOf('.') >= 0
      if (temVirgula && temPonto) {
        // padrão BR: ponto = milhar, vírgula = decimal
        s = s.replace(/\./g, '').replace(',', '.')
      } else if (temVirgula) {
        s = s.replace(',', '.')
      } else if (temPonto) {
        // ponto só pode ser decimal se seguido de exatamente 2 dígitos no fim
        var partes = s.split('.')
        var ultima = partes[partes.length - 1]
        if (partes.length > 2 || ultima.length !== 2) {
          s = partes.join('') // separador de milhar ("56.515" => 56515)
        }
      }
      var n = parseFloat(s)
      return n > 0 ? n : 0
    }

    // Procura o valor em todos os níveis plausíveis do objeto da nota
    function extrairValorNota(n) {
      var candidatos = []
      candidatos.push(n.valor_liquido)
      candidatos.push(n.valor)
      if (n.servico && typeof n.servico === 'object') {
        candidatos.push(n.servico.valor_liquido)
        candidatos.push(n.servico.valor_servicos)
        candidatos.push(n.servico.valor_total)
      }
      if (n.valores && typeof n.valores === 'object') {
        candidatos.push(n.valores.valor_liquido)
        candidatos.push(n.valores.valor_servicos)
        candidatos.push(n.valores.valor_total)
      }
      candidatos.push(n.valor_servicos)
      candidatos.push(n.valor_total)
      candidatos.push(n.valorLiquido)
      candidatos.push(n.valorServicos)
      for (var i = 0; i < candidatos.length; i++) {
        var num = normValor(candidatos[i])
        if (num > 0) {
          return { valor: num, origem: 'campo ' + caminhoValor(i) }
        }
      }
      // Regex sobre o JSON DA PRÓPRIA nota (não do payload inteiro)
      try {
        var j = JSON.stringify(n)
        // (a) qualquer campo textual "valor...": "R$ 1.234,56"
        var re = /"valor[^"]*"\s*:\s*"([^"]+)"/g
        var m
        while ((m = re.exec(j)) !== null) {
          var numA = normValor(m[1])
          if (numA > 0) {
            return { valor: numA, origem: 'regex campo ' + m[1] }
          }
        }
        // (b) padrão monetário "R$ 1.234,56" em qualquer texto
        var mBr = j.match(/R\$\s?([\d\.]+,\d{2})/)
        if (mBr) {
          var numBr = normValor(mBr[1])
          if (numBr > 0) return { valor: numBr, origem: 'regex R$ ' + mBr[1] }
        }
        // (c) número decimal com ponto ("1234.56")
        var mPonto = j.match(/([\d]{1,3}(?:\.\d{3})+|\d+)\.(\d{2})(?!\d)/)
        if (mPonto) {
          var numP = normValor(mPonto[0])
          if (numP > 0) return { valor: numP, origem: 'regex decimal ' + mPonto[0] }
        }
      } catch (errRe) {}
      return { valor: 0, origem: '' }
    }

    function caminhoValor(i) {
      var mapa = [
        'valor_liquido',
        'valor',
        'servico.valor_liquido',
        'servico.valor_servicos',
        'servico.valor_total',
        'valores.valor_liquido',
        'valores.valor_servicos',
        'valores.valor_total',
        'valor_servicos',
        'valor_total',
        'valorLiquido',
        'valorServicos',
      ]
      return mapa[i] || 'posicao ' + i
    }

    // ---- 1. Garante que o select status aceite os valores novos (idempotente) ----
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
          fStatus.values = atuais // atribuição direta (padrão v3 validado)
          app.save(colInb)
          logs.push('select status ampliado: ' + atuais.join(','))
        }
      }
    } catch (errCol) {
      logs.push('ERRO ampliando select status: ' + String(errCol))
    }

    // ---- 2. Lê o status REAL da auditoria ----
    var aud = null
    var notas = null
    try {
      var lista = app.findRecordsByFilter(
        'auditoria_provedor',
        "marcador = '" + MARCADOR + "'",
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
      console.warn('[BACKFILL_RD_V4] auditoria sem marcadores conhecidos — nada a fazer')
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
        var resumo = '[BACKFILL_RD_V4] ' + logs.join(' | ')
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
        console.warn('[BACKFILL_RD_V4] diag não gravado: ' + String(errDiag))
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
        var ext = extrairValorNota(n)
        statusPorNota[numero] = {
          statusErp: statusErp,
          situacao: situacao,
          http: http,
          statusProvedor: st,
          ref: String(n.ref || ''),
          dataEmissao: String(n.data_emissao || '').slice(0, 10),
          valor: ext.valor,
          origemValor: ext.origem,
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

    // ---- 4. Fallback de valor: fatura REAL do ERP via ref (nada inventado) ----
    function valorDaFaturaErp(ref, numero) {
      if (!ref) return { valor: 0, fonte: '' }
      var inv = null
      try {
        var le = app.findRecordsByFilter(
          'invoices',
          "numero_provedor = '" + ref + "'",
          '-created',
          1,
          0,
        )
        if (le && le.length) inv = le[0]
      } catch (errF1) {
        logs.push(numero + ' erro busca fatura por ref: ' + String(errF1))
      }
      if (!inv && ref) {
        try {
          var refSeg = ref.replace(/['"\\]/g, '')
          var le2 = app.findRecordsByFilter(
            'invoices',
            "numero_provedor ~ '" + refSeg + "'",
            '-created',
            1,
            0,
          )
          if (le2 && le2.length) inv = le2[0]
        } catch (errF2) {
          logs.push(numero + ' erro busca fatura ~ref: ' + String(errF2))
        }
      }
      if (!inv) {
        // último recurso: prefixo REC-<n> da ref (padrão do ERP)
        var m = String(ref).match(/^REC(\d+)/i)
        if (m && m[1]) {
          try {
            var le3 = app.findRecordsByFilter(
              'invoices',
              "numero = 'REC-" + m[1].padStart(3, '0') + "'",
              '-created',
              1,
              0,
            )
            if (le3 && le3.length) inv = le3[0]
          } catch (errF3) {
            logs.push(numero + ' erro busca fatura por numero: ' + String(errF3))
          }
        }
      }
      if (!inv) return { valor: 0, fonte: '' }
      var v = inv.getFloat('valor_total') || inv.getFloat('valor') || 0
      if (v > 0) {
        return {
          valor: v,
          fonte:
            'valor da fatura ERP ' +
            String(inv.getString('numero') || '') +
            ' (' +
            ref +
            ') — nota não localizada no provedor',
        }
      }
      return { valor: 0, fonte: '' }
    }

    // ---- 5. Grava/atualiza as 3 notas ----
    var alvos = ['24696', '24699', '24694']
    for (var a = 0; a < alvos.length; a++) {
      var numero = alvos[a]
      var dado = statusPorNota[numero]
      if (!dado) {
        logs.push(numero + ': SEM status real na auditoria — pulado (nada inventado)')
        continue
      }
      // Origem do valor: payload do provedor -> fatura ERP do ref -> NADA
      var origemValorFinal = dado.origemValor || ''
      if (!dado.valor && dado.ref) {
        var fat = valorDaFaturaErp(dado.ref, numero)
        if (fat.valor > 0) {
          dado.valor = fat.valor
          origemValorFinal = fat.fonte
        }
      }
      if (!dado.valor) {
        logs.push(numero + ': SEM valor real em nenhuma fonte — pulado (nada inventado)')
        continue
      }
      var existente = null
      try {
        var leX = app.findRecordsByFilter(
          'inbound_invoices',
          "chave_acesso = 'NAUT-" + numero + "'",
          '-created',
          1,
          0,
        )
        if (leX && leX.length) existente = leX[0]
      } catch (errE1) {
        logs.push(numero + ' erro busca chave: ' + String(errE1))
      }
      if (!existente) {
        try {
          var le2X = app.findRecordsByFilter(
            'inbound_invoices',
            "numero_nota = '" + numero + "' && tipo_documento = 'nfse'",
            '-created',
            1,
            0,
          )
          if (le2X && le2X.length) existente = le2X[0]
        } catch (errE2) {
          logs.push(numero + ' erro busca numero: ' + String(errE2))
        }
      }
      try {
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
          (dado.ref ? ' ref=' + dado.ref : '') +
          ' valor=' +
          dado.valor.toFixed(2) +
          ' origem_valor=' +
          origemValorFinal
        if (existente) {
          var mudou = false
          if (existente.getString('status') !== dado.statusErp) {
            existente.set('status', dado.statusErp)
            existente.set('situacao_provedor', dado.situacao)
            mudou = true
          }
          // Reparo: execução anterior pode ter ficado com valor 0/ausente
          if ((existente.getFloat('valor_total') || 0) <= 0 && dado.valor > 0) {
            existente.set('valor_total', dado.valor)
            mudou = true
          }
          if (
            !existente.getString('observacoes') ||
            existente.getString('observacoes').indexOf('origem_valor=') < 0
          ) {
            existente.set('observacoes', obs)
            mudou = true
          }
          if (mudou) {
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
        rec.set('emitente_nome', nomeEmit) // REQUIRED
        rec.set('emitente_cnpj', cnpjEmit)
        rec.set('destinatario_cnpj', cnpjEmit)
        rec.set('status', dado.statusErp)
        rec.set('situacao_provedor', dado.situacao)
        rec.set('origem', 'Digitação Manual') // select
        rec.set('data_entrada', hoje)
        if (dado.dataEmissao) rec.set('data_emissao', dado.dataEmissao)
        rec.set('valor_total', dado.valor) // REQUIRED — só grava com valor real
        if (dado.valor) rec.set('valor_produtos', dado.valor)
        rec.set('dispensa_estoque_servico', true)
        rec.set('observacoes', obs)
        rec.set(
          'status_automacao',
          'Backfill 1786696100004 v4 — status real lido da auditoria do provedor',
        )
        app.save(rec)
        logs.push(numero + ': CRIADO status=' + dado.statusErp + ' valor=' + dado.valor.toFixed(2))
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
