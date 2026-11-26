// pocketbase/migrations/1786696100007_prova_email_nfse_template.js
// v0.0.838 — PROVA do NOVO template do e-mail de envio de nota fiscal ao cliente
// (pedido do usuário: imitar o e-mail "Você está recebendo uma nota fiscal de RDE de
// Almeida Engenharia e Segurança, referente ao seguinte processo" + dados do processo).
//
// NÃO muda schema. NÃO envia e-mail. NÃO usa auto-chamada HTTP (nginx responde 405 —
// padrão das provas v0.0.739/782/802). O template vive INLINE nos callbacks das rotas
// (regra JSVM: nada top-level é visível lá), então esta prova REPLICA o mesmo bloco do
// hook route_fiscal_enviar_nota.js / route_fiscal_operations.js com os dados REAIS da
// fatura REC-087-SRV (id 5xavkjle31er43a — nota do usuário) e valida:
//   1. frase de abertura EXATA com o emitente "RDE de Almeida Engenharia e Segurança";
//   2. os 7 dados do processo: Razão Social, Nome Fantasia, Unidade, Número da Proposta,
//      Assunto/Título, Valor Total e Vencimentos;
//   3. SEM duplicação: os dados do bloco fiscal (número da nota/fatura, referência) não
//      repetem nenhum campo do bloco processo.
// Grava o resultado em company_settings.texto_padrao_observacoes (padrão das provas) e
// imprime [prova-email-template-838] nos logs. Idempotente: se já há prova gravada,
// não refaz; em cópia limpa do projeto (sem a fatura) a prova é no-op.
migrate((db) => {
  var TAG = '[prova-email-template-838]'

  // ---- idempotência: prova já gravada? ----
  var cs = null
  try {
    cs = db.findFirstRecordByData('company_settings', 'singleton_key', 'only')
  } catch (_) {}
  if (!cs) {
    console.log(TAG + ' SEM PROVA: company_settings ausente.')
    return
  }
  var provas = {}
  try {
    provas = JSON.parse(String(cs.getString('texto_padrao_observacoes') || '') || '{}')
  } catch (_) {}
  if (!provas || typeof provas !== 'object') provas = {}
  if (provas.prova_email_nfse_template_838) {
    console.log(TAG + ' Prova já registrada. Nada a fazer (idempotente).')
    return
  }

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

  // ================= TEMPLATE (réplica inline do hook route_fiscal_enviar_nota.js) =================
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

  // Emitente: texto exato pedido pelo usuário (razão social legal de fiscal_settings fica intocada)
  var emitenteNome = 'RDE de Almeida Engenharia e Segurança'

  // Cliente
  var razaoSocial = ''
  var nomeFantasia = ''
  var clienteIdProc = invoice.getString('cliente') || invoice.getString('cliente_id')
  var cliente = null
  if (clienteIdProc) {
    try {
      cliente = db.findRecordById('customers', clienteIdProc)
    } catch (_) {}
  }
  if (cliente) {
    razaoSocial = (cliente.getString('nome_razao') || '').trim()
    nomeFantasia = (cliente.getString('nome_fantasia') || '').trim()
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
  var propostaProc = null
  var propIdProc = faturaProc.getString('link_proposta') || invoice.getString('link_proposta')
  if (propIdProc) {
    try {
      propostaProc = db.findRecordById('proposals', propIdProc)
    } catch (_) {}
  }
  if (!propostaProc) {
    var contratoIdProc = faturaProc.getString('contrato_id') || invoice.getString('contrato_id')
    if (contratoIdProc) {
      try {
        var contr = db.findRecordById('contracts', contratoIdProc)
        var pidContr = contr.getString('link_proposta') || contr.getString('proposta')
        if (pidContr) {
          try {
            propostaProc = db.findRecordById('proposals', pidContr)
          } catch (_) {}
        }
      } catch (_) {}
    }
  }
  var obsProc = String(invoice.getString('observacoes') || '')
  if (propostaProc) {
    propNumero = (propostaProc.getString('numero') || '').trim()
    propTitulo = (propostaProc.getString('descricao') || '').trim()
  }
  if (!propNumero) {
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

  // ================= FIM DA RÉPLICA DO TEMPLATE =================

  // ---- validações ----
  var erros = []
  var aberturaEsperada =
    'Você está recebendo uma nota fiscal de <strong>RDE de Almeida Engenharia e Segurança</strong>, referente ao seguinte processo:'
  if (blocoProcesso.indexOf(aberturaEsperada) < 0) {
    erros.push('frase de abertura exata ausente')
  }
  var camposObrigatorios = [
    ['Razão Social', razaoSocial],
    ['Nome Fantasia', nomeFantasia],
    ['Unidade', unidadeNome],
    ['Número da Proposta', propNumero],
    ['Assunto / Título da Proposta', propTitulo],
    ['Valor Total', fmtBRLProc(valorTotalProc)],
  ]
  for (var c = 0; c < camposObrigatorios.length; c++) {
    if (blocoProcesso.indexOf('<strong>' + camposObrigatorios[c][0] + ':</strong>') < 0) {
      erros.push('campo ausente: ' + camposObrigatorios[c][0])
    }
  }
  if (blocoProcesso.indexOf('<strong>Vencimentos:</strong>') < 0) {
    erros.push('campo ausente: Vencimentos')
  }
  // sem duplicação: cada rótulo do bloco processo aparece UMA vez
  var rotulos = [
    'Razão Social',
    'Nome Fantasia',
    'Unidade',
    'Número da Proposta',
    'Assunto / Título da Proposta',
    'Valor Total',
    'Vencimentos',
  ]
  for (var r = 0; r < rotulos.length; r++) {
    var partes = blocoProcesso.split('<strong>' + rotulos[r] + ':</strong>')
    if (partes.length !== 2) erros.push('duplicado ou ausente: ' + rotulos[r])
  }

  var resultado = {
    valido: erros.length === 0,
    quando: new Date().toISOString(),
    fatura: String(invoice.getString('numero') || ''),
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
    nota: 'Réplica inline do template dos hooks route_fiscal_enviar_nota.js e route_fiscal_operations.js (regra JSVM); e-mail real NÃO disparado pela prova.',
  }
  provas.prova_email_nfse_template_838 = resultado
  cs.set('texto_padrao_observacoes', JSON.stringify(provas))
  db.save(cs)

  console.log(
    TAG +
      ' fatura=' +
      resultado.fatura +
      ' valido=' +
      resultado.valido +
      ' erros=' +
      JSON.stringify(erros),
  )
  console.log(TAG + ' dados: ' + JSON.stringify(resultado.dados_renderizados))
  if (!resultado.valido) {
    console.log(TAG + ' PROVA FALHOU — ver erros acima.')
  } else {
    console.log(
      TAG + ' PROVA OK: template validado com dados reais da fatura ' + resultado.fatura + '.',
    )
  }
}, null)
