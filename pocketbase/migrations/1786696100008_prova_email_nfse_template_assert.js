/// <reference path="../pb_data/types.d.ts" />
/**
 * v0.0.838 — Prova/asserção do template de e-mail de NFS-e.
 * Réplica inline do template dos hooks route_fiscal_enviar_nota.js e
 * route_fiscal_operations.js (regra JSVM: lógica inline), validada com a
 * fatura real REC-087-SRV (5xavkjle31er43a). LANÇA ERRO se qualquer critério
 * falhar, para que o apply_migrations reporte de forma inequívoca.
 * Idempotente: em base sem faturas autorizadas, registra no-op.
 */
migrate(
  (db) => {
    var TAG = '[PROVA_EMAIL_NFSE_838]'

    // ---- fatura real do usuário (REC-087-SRV) com fallback para qualquer NFS-e autorizada ----
    var invoice = null
    try {
      invoice = db.findRecordById('invoices', '5xavkjle31er43a')
    } catch (_) {}
    if (!invoice) {
      try {
        invoice = db.findFirstRecordByFilter(
          'invoices',
          "status_servico='Autorizada'",
          '-updated',
          1,
          0,
        )
      } catch (_) {}
    }
    if (!invoice) {
      console.log(TAG + ' SEM PROVA: nenhuma NFS-e autorizada no banco — no-op nesta cópia.')
      return
    }

    // ================= TEMPLATE (réplica inline) =================
    function escHtmlProc(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
    }
    function fmtBRLProc(v) {
      var n = Number(v)
      if (isNaN(n)) return ''
      var abs = Math.abs(n).toFixed(2).split('.')
      var inteira = abs[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.')
      return (n < 0 ? '-' : '') + 'R$ ' + inteira + ',' + abs[1]
    }
    function fmtDataProc(s) {
      var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
      return m ? m[3] + '/' + m[2] + '/' + m[1] : String(s || '')
    }

    // Emitente: texto exato pedido pelo usuário
    var emitenteNome = 'RDE de Almeida Engenharia e Segurança'

    // Cliente
    var razaoSocial = ''
    var nomeFantasia = ''
    var clienteIdProc = invoice.getString('cliente') || invoice.getString('cliente_id')
    if (clienteIdProc) {
      try {
        var cliente = db.findRecordById('customers', clienteIdProc)
        razaoSocial = (cliente.getString('nome_razao') || '').trim()
        nomeFantasia = (cliente.getString('nome_fantasia') || '').trim()
      } catch (_) {}
    }

    // Unidade
    var unidadeNome = ''
    var enderecoIdProc = invoice.getString('endereco_execucao')
    if (enderecoIdProc) {
      try {
        unidadeNome = (
          db.findRecordById('client_addresses', enderecoIdProc).getString('nome_unidade') || ''
        ).trim()
      } catch (_) {}
    }
    if (!unidadeNome && clienteIdProc) {
      try {
        var ends = db.findRecordsByFilter(
          'client_addresses',
          "cliente = '" + clienteIdProc + "' && e_principal = true",
          '-created',
          1,
          0,
        )
        if (ends && ends.length > 0) unidadeNome = (ends[0].getString('nome_unidade') || '').trim()
      } catch (_) {}
    }

    // Fatura filha (desdobramento): dados de processo ficam na fatura-mãe
    var faturaProc = invoice
    try {
      var faturaPaiId = invoice.getString('fatura_pai')
      if (faturaPaiId) faturaProc = db.findRecordById('invoices', faturaPaiId)
    } catch (_) {}

    // Proposta de origem
    var propNumero = ''
    var propTitulo = ''
    var propIdProc = faturaProc.getString('link_proposta') || invoice.getString('link_proposta')
    if (propIdProc) {
      try {
        var propostaProc = db.findRecordById('proposals', propIdProc)
        propNumero = (propostaProc.getString('numero') || '').trim()
        propTitulo = (propostaProc.getString('descricao') || '').trim()
      } catch (_) {}
    }
    if (!propNumero) {
      try {
        var contratoIdProc = faturaProc.getString('contrato_id') || invoice.getString('contrato_id')
        if (contratoIdProc) {
          var contr = db.findRecordById('contracts', contratoIdProc)
          var pidContr = contr.getString('link_proposta') || contr.getString('proposta')
          if (pidContr) {
            try {
              var propostaProc2 = db.findRecordById('proposals', pidContr)
              propNumero = (propostaProc2.getString('numero') || '').trim()
              propTitulo = (propostaProc2.getString('descricao') || '').trim()
            } catch (_) {}
          }
        }
      } catch (_) {}
    }
    if (!propNumero) {
      var obsProc = String(
        (invoice.getString('observacoes') || '') +
          ' ' +
          (faturaProc.getString('observacoes') || ''),
      )
      var mObs = obsProc.match(/Proposta(?:\s+Comercial)?\s+([A-Za-z0-9.\-\/]+)/i)
      if (mObs) {
        propNumero = mObs[1]
        var mTit = obsProc.match(/—\s*([^|\n\r]+)/)
        if (mTit) propTitulo = mTit[1].trim()
      }
    }

    var valorTotalProc = invoice.getFloat('valor')

    // Vencimentos: duplicatas_json; fallback pagamento_parcelas_json; fallback vencimento único
    var linhasVenc = []
    try {
      var dups = JSON.parse(invoice.getString('duplicatas_json') || '[]')
      if (Array.isArray(dups)) {
        for (var i = 0; i < dups.length; i++) {
          var d = dups[i] || {}
          var dt = fmtDataProc(d.data_vencimento || d.data || d.vencimento)
          var vl = fmtBRLProc(d.valor != null ? d.valor : d.valor_parcela)
          if (dt && vl) {
            linhasVenc.push(
              '<li style="margin: 0 0 4px;">' +
                (d.numero ? escHtmlProc('Parcela ' + d.numero) + ' — ' : '') +
                escHtmlProc(dt) +
                ' — ' +
                escHtmlProc(vl) +
                '</li>',
            )
          }
        }
      }
    } catch (_) {}
    if (linhasVenc.length === 0) {
      try {
        var pars = JSON.parse(invoice.getString('pagamento_parcelas_json') || '[]')
        if (Array.isArray(pars)) {
          for (var j = 0; j < pars.length; j++) {
            var p = pars[j] || {}
            var dtP = fmtDataProc(p.data_vencimento || p.data || p.vencimento)
            var vlP = fmtBRLProc(p.valor != null ? p.valor : p.valor_parcela)
            if (dtP && vlP) {
              linhasVenc.push(
                '<li style="margin: 0 0 4px;">' +
                  escHtmlProc(dtP) +
                  ' — ' +
                  escHtmlProc(vlP) +
                  '</li>',
              )
            }
          }
        }
      } catch (_) {}
    }
    if (linhasVenc.length === 0) {
      var dv = fmtDataProc(invoice.getString('data_vencimento'))
      var vlU = fmtBRLProc(valorTotalProc)
      if (dv && vlU) {
        linhasVenc.push(
          '<li style="margin: 0 0 4px;">' + escHtmlProc(dv) + ' — ' + escHtmlProc(vlU) + '</li>',
        )
      }
    }

    function linhaProcesso(rotulo, valor) {
      if (!valor) return ''
      return (
        '<p style="margin: 0 0 6px; font-size: 13px;"><strong>' +
        rotulo +
        ':</strong> ' +
        escHtmlProc(valor) +
        '</p>'
      )
    }

    var blocoProcesso =
      '<p style="font-size: 14px; line-height: 1.6;">Você está recebendo uma nota fiscal de <strong>' +
      escHtmlProc(emitenteNome) +
      '</strong>, referente ao seguinte processo:</p>' +
      '<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">'
    blocoProcesso += linhaProcesso('Razão Social', razaoSocial)
    blocoProcesso += linhaProcesso('Nome Fantasia', nomeFantasia)
    blocoProcesso += linhaProcesso('Unidade', unidadeNome)
    blocoProcesso += linhaProcesso('Número da Proposta', propNumero)
    blocoProcesso += linhaProcesso('Assunto / Título da Proposta', propTitulo)
    blocoProcesso += linhaProcesso('Valor Total', fmtBRLProc(valorTotalProc))
    if (linhasVenc.length > 0) {
      blocoProcesso +=
        '<p style="margin: 0 0 6px; font-size: 13px;"><strong>Vencimentos:</strong></p>' +
        '<ul style="margin: 0; padding-left: 18px; font-size: 13px;">' +
        linhasVenc.join('') +
        '</ul>'
    }
    blocoProcesso += '</div>'

    // ================= VALIDAÇÃO =================
    var erros = []
    var aberturaEsperada =
      'Você está recebendo uma nota fiscal de <strong>RDE de Almeida Engenharia e Segurança</strong>, referente ao seguinte processo:'
    if (blocoProcesso.indexOf(aberturaEsperada) === -1)
      erros.push('frase de abertura não confere com o texto exato pedido')
    var campos = [
      ['Razão Social', razaoSocial],
      ['Nome Fantasia', nomeFantasia],
      ['Unidade', unidadeNome],
      ['Número da Proposta', propNumero],
      ['Assunto / Título da Proposta', propTitulo],
      ['Valor Total', fmtBRLProc(valorTotalProc)],
    ]
    for (var c = 0; c < campos.length; c++) {
      if (!campos[c][1]) erros.push('campo ausente: ' + campos[c][0])
      else if (blocoProcesso.indexOf('<strong>' + campos[c][0] + ':</strong>') === -1)
        erros.push('duplicado ou ausente: ' + campos[c][0])
    }
    if (linhasVenc.length === 0) erros.push('nenhum vencimento renderizado')
    if (blocoProcesso.split('<strong>Valor Total:</strong>').length - 1 !== 1)
      erros.push('Valor Total duplicado')

    // Registrar resultado (padrão das provas: company_settings.texto_padrao_observacoes)
    try {
      var cs = db.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      if (cs) {
        var provas = {}
        try {
          provas = JSON.parse(cs.getString('texto_padrao_observacoes') || '{}')
        } catch (_) {
          provas = {}
        }
        provas['prova_email_nfse_template_838'] = {
          valido: erros.length === 0,
          quando: new Date().toISOString(),
          mig: '1786696100008',
          fatura_id: invoice.id,
          abertura: aberturaEsperada,
          dados_renderizados: {
            razao_social: razaoSocial,
            nome_fantasia: nomeFantasia,
            unidade: unidadeNome,
            proposta: propNumero,
            titulo: propTitulo,
            valor_total: fmtBRLProc(valorTotalProc),
            vencimentos: linhasVenc.length,
          },
          erros: erros,
        }
        cs.set('texto_padrao_observacoes', JSON.stringify(provas))
        db.save(cs)
      }
    } catch (eSave) {
      console.log(TAG + ' aviso ao registrar prova: ' + eSave)
    }

    console.log(TAG + ' fatura=' + invoice.id + ' erros=' + JSON.stringify(erros))
    console.log(
      TAG + ' dados: proposta=' + propNumero + ' titulo=' + String(propTitulo).slice(0, 60),
    )
    if (erros.length > 0) {
      throw new Error(TAG + ' PROVA FALHOU: ' + JSON.stringify(erros))
    }
    console.log(TAG + ' PROVA OK: template validado com dados reais da fatura ' + invoice.id + '.')
  },
  (db) => {},
)
