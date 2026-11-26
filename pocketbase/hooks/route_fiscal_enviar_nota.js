//
// route_fiscal_enviar_nota.js — v0.0.770
// POST /backend/v1/fiscal/enviar-nota   { invoice_id, canal: 'email'|'whatsapp', destinatario?, destinatarios?: string[], whatsapp_resultado? }
// v0.0.770: multi-destinatários (lista rígida `destinatarios`, fallback compat p/ `destinatario`),
//   mensagens de erro 400 ESPECÍFICAS por causa (sem numero_provedor com data da última
//   verificação, token SMTP, fatura inexistente, e-mail inválido) e REGISTRO da tentativa
//   falha em fiscal_nota_envios (inclusive quando falta numero_provedor).
// GET  /backend/v1/fiscal/enviar-nota/pdf-base64?invoice_id=...
//
// REGRA JSVM (causa raiz do erro de QA da rodada anterior): callbacks de rota rodam em
// VM separada — NENHUMA função top-level é referenciada dentro dos callbacks. Toda a
// lógica (busca do PDF, montagem do anexo, envio, registro) vive DENTRO de cada callback.
//
// E-MAIL: SMTP de email_settings — padrão validado da rota de Documentos
// (route_corporate_doc_share.js): $app.settings() clone/merge, attachments como MAPA
// { "nome.pdf": reader }, reader de $filesystem.fileFromBytes(...).reader.open(),
// com checagem do header %PDF antes de anexar. O PDF vai ANEXADO — nunca um link.
// WHATSAPP: envio feito no FRONTEND pelo conector do PRÓPRIO USUÁRIO (users' own);
// este hook apenas REGISTRA o resultado reportado em fiscal_nota_envios.
// NUNCA altera estado fiscal da invoice.
//

routerAdd(
  'POST',
  '/backend/v1/fiscal/enviar-nota',
  (e) => {
    function logMsg(msg) {
      console.log('[fiscal/enviar-nota] ' + msg)
    }

    function slugNomeArquivo(numeroFatura, ref, tipo) {
      const numero = String(numeroFatura || '').replace(/[^0-9]/g, '') || 'nota'
      const refLimpa = String(ref || '').replace(/[^A-Za-z0-9._-]/g, '')
      return (tipo === 'servico' ? 'NFSe-' : 'NFe-') + (refLimpa || numero) + '.pdf'
    }

    // Baixa o PDF REAL da nota nos mesmos endpoints usados pelos botões "Ver DANFE".
    function obterPdfDaNota(fs, invoice, refsProvedor) {
      const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'
      const token = isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()
      if (!token) {
        throw new Error(
          'Token Focus NÃO configurado para o ambiente ' +
            (isProducao ? 'producao' : 'homologacao'),
        )
      }

      let basic = ''
      const authStr = token + ':'
      if (typeof btoa === 'function') basic = btoa(authStr)
      else basic = Buffer.from(authStr).toString('base64')
      const authHeader = 'Basic ' + basic

      let ultimoStatus = 0
      for (let r = 0; r < refsProvedor.length; r++) {
        const ref = refsProvedor[r]
        const isServico = ref.indexOf('_SRV_') >= 0 || ref.indexOf('NFS') >= 0
        const candidatos = isServico
          ? [
              baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '.pdf',
              baseUrl + '/v2/nfse/' + encodeURIComponent(ref) + '.pdf',
              baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '/danfe.pdf',
            ]
          : [
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfes/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '.pdf',
            ]
        for (let c = 0; c < candidatos.length; c++) {
          try {
            const res = $http.send({
              url: candidatos[c],
              method: 'GET',
              headers: { Authorization: authHeader },
              timeout: 25,
            })
            ultimoStatus = res.statusCode
            if (res.statusCode === 200 && res.raw) {
              const head = String(res.raw).substring(0, 100)
              if (head.indexOf('%PDF') >= 0) {
                return {
                  bytes: res.raw,
                  nome: slugNomeArquivo(
                    invoice.getString('numero'),
                    ref,
                    isServico ? 'servico' : 'produto',
                  ),
                  tipo: isServico ? 'servico' : 'produto',
                  ref: ref,
                }
              }
            }
          } catch (_) {
            ultimoStatus = -1
          }
        }
      }
      throw new Error(
        'PDF da nota não obtido da Focus (último status ' +
          ultimoStatus +
          ') p/ ref ' +
          refsProvedor.join(','),
      )
    }

    // E-MAIL — mesmo padrão da rota validada de Documentos (doc_share).
    // v0.0.839: recebe LISTA de PDFs (NFS-e de serviço + NF-e de produto do grupo da
    // fatura) e anexa todos; o corpo só promete anexo que foi de fato anexado.
    function enviarPorEmail(fsEmail, invoice, pdfs, listaDest, fsFiscal) {
      if (!fsEmail) {
        throw new Error(
          'Configurações de e-mail não encontradas. Configure o servidor em Configurações > E-mail.',
        )
      }
      if (!fsEmail.getBool('active')) {
        throw new Error(
          'O serviço de e-mail SMTP está desativado no sistema. Ative-o em Configurações > E-mail.',
        )
      }
      const host = (fsEmail.getString('host') || '').trim()
      const port = fsEmail.getInt('port') || 587
      const username = (fsEmail.getString('username') || '').trim()
      const password = (fsEmail.getString('password') || '').trim()
      const security = (fsEmail.getString('security') || 'TLS').toUpperCase()
      const senderName = (fsEmail.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA').trim()
      const senderEmail = (fsEmail.getString('sender_email') || username).trim()
      if (!host || !username || !password) {
        throw new Error(
          'Configurações de SMTP incompletas (host, usuário ou senha ausente). Verifique Configurações > E-mail.',
        )
      }

      const numNota = String(invoice.getString('numero') || 'sem número')
      const numProvedor = String(invoice.getString('numero_provedor') || '').trim()
      const assunto = 'Nota Fiscal ' + numNota + ' (PDF anexo) — RD ENGENHARIA E SEGURANÇA'

      // ---- Bloco "processo" no e-mail (pedido do cliente): mensagem de abertura + dados do processo ----
      function escHtmlProc(v) {
        return String(v == null ? '' : v)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
      }
      function fmtBRLProc(v) {
        const n = Number(v)
        if (isNaN(n)) return ''
        const abs = Math.abs(n).toFixed(2).split('.')
        const inteira = abs[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.')
        return (n < 0 ? '-' : '') + 'R$ ' + inteira + ',' + abs[1]
      }
      function fmtDataProc(s) {
        const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
        return m ? m[3] + '/' + m[2] + '/' + m[1] : String(s || '')
      }

      // Emitente (v0.0.839): nome vem do CADASTRO FISCAL (fiscal_settings.empresa_razao_social,
      // o mesmo nome usado como emitente das notas). Fallback = nome histórico se cadastro vazio.
      const emitenteNome =
        (fsFiscal && String(fsFiscal.getString('empresa_razao_social') || '').trim()) ||
        'RDE de Almeida Engenharia e Segurança'

      // Cliente: razão social e nome fantasia (mesma regra de exibição de Propostas & Contratos)
      let razaoSocial = ''
      let nomeFantasia = ''
      const clienteIdProc = invoice.getString('cliente') || invoice.getString('cliente_id')
      if (clienteIdProc) {
        try {
          const cli = $app.findRecordById('customers', clienteIdProc)
          razaoSocial = (cli.getString('nome_razao') || '').trim()
          nomeFantasia = (cli.getString('nome_fantasia') || '').trim()
        } catch (_) {}
      }

      // Unidade: endereço de execução da fatura; fallback = endereço principal do cliente
      let unidadeNome = ''
      const enderecoIdProc = invoice.getString('endereco_execucao')
      if (enderecoIdProc) {
        try {
          unidadeNome = (
            $app.findRecordById('client_addresses', enderecoIdProc).getString('nome_unidade') || ''
          ).trim()
        } catch (_) {}
      }
      if (!unidadeNome && clienteIdProc) {
        try {
          const ends = $app.findRecordsByFilter(
            'client_addresses',
            "cliente = '" + clienteIdProc + "' && e_principal = true",
            '-created',
            1,
          )
          if (ends && ends.length > 0) {
            unidadeNome = (ends[0].getString('nome_unidade') || '').trim()
          }
        } catch (_) {}
      }

      // Fatura filha (desdobramento): dados de processo ficam na fatura-mãe
      let faturaProc = invoice
      const faturaPaiId = invoice.getString('fatura_pai')
      if (faturaPaiId) {
        try {
          faturaProc = $app.findRecordById('invoices', faturaPaiId)
        } catch (_) {}
      }

      // Proposta de origem: número e assunto/título (link direto, via contrato, ou observações)
      let propNumero = ''
      let propTitulo = ''
      let propostaProc = null
      const propIdProc = faturaProc.getString('link_proposta') || invoice.getString('link_proposta')
      if (propIdProc) {
        try {
          propostaProc = $app.findRecordById('proposals', propIdProc)
        } catch (_) {}
      }
      if (!propostaProc) {
        const contratoIdProc =
          faturaProc.getString('contrato_id') || invoice.getString('contrato_id')
        if (contratoIdProc) {
          try {
            const contr = $app.findRecordById('contracts', contratoIdProc)
            const pidContr = contr.getString('link_proposta') || contr.getString('proposta')
            if (pidContr) {
              try {
                propostaProc = $app.findRecordById('proposals', pidContr)
              } catch (_) {}
            }
          } catch (_) {}
        }
      }
      const obsProc = String(
        (invoice.getString('observacoes') || '') +
          ' ' +
          (faturaProc.getString('observacoes') || ''),
      )
      if (propostaProc) {
        propNumero = (propostaProc.getString('numero') || '').trim()
        propTitulo = (propostaProc.getString('descricao') || '').trim()
      }
      if (!propNumero) {
        // Fallback: "Referente à Proposta Comercial PRP-258/26 — TÍTULO" nas observações
        const mObs = obsProc.match(/Proposta(?:\s+Comercial)?\s+([A-Za-z0-9.\-\/]+)/i)
        if (mObs) {
          propNumero = mObs[1]
          const mTit = obsProc.match(/—\s*([^|\n\r]+)/)
          if (mTit) propTitulo = mTit[1].trim()
        }
      }

      const valorTotalProc = invoice.getFloat('valor')

      // Vencimentos: duplicatas_json; fallback pagamento_parcelas_json; fallback vencimento único
      const linhasVenc = []
      try {
        const dups = JSON.parse(invoice.getString('duplicatas_json') || '[]')
        if (Array.isArray(dups)) {
          for (let i = 0; i < dups.length; i++) {
            const d = dups[i] || {}
            const dt = fmtDataProc(d.data_vencimento || d.data || d.vencimento)
            const vl = fmtBRLProc(d.valor != null ? d.valor : d.valor_parcela)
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
          const pars = JSON.parse(invoice.getString('pagamento_parcelas_json') || '[]')
          if (Array.isArray(pars)) {
            for (let i = 0; i < pars.length; i++) {
              const p = pars[i] || {}
              const dt = fmtDataProc(p.data_vencimento || p.data || p.vencimento)
              const vl = fmtBRLProc(p.valor != null ? p.valor : p.valor_parcela)
              if (dt && vl) {
                linhasVenc.push(
                  '<li style="margin: 0 0 4px;">' +
                    escHtmlProc(dt) +
                    ' — ' +
                    escHtmlProc(vl) +
                    '</li>',
                )
              }
            }
          }
        } catch (_) {}
      }
      if (linhasVenc.length === 0) {
        const dv = fmtDataProc(invoice.getString('data_vencimento'))
        const vlU = fmtBRLProc(valorTotalProc)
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

      let blocoProcesso =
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

      // Em anexo (v0.0.839): lista APENAS os PDFs efetivamente anexados a este e-mail
      const nomesAnexados = []
      for (let na = 0; na < pdfs.length; na++) {
        if (pdfs[na] && pdfs[na].nome) nomesAnexados.push(pdfs[na].nome)
      }
      const linhaAnexosHtml =
        '<p style="font-size: 14px; line-height: 1.6;">Segue em <strong>anexo</strong> o PDF do(s) documento(s) fiscal(is): <strong>' +
        escHtmlProc(nomesAnexados.join(', ')) +
        '</strong>.</p>'

      const html =
        '<div style="font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, Helvetica, Arial, sans-serif; max-width: 620px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">' +
        blocoProcesso +
        linhaAnexosHtml +
        '<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">' +
        '<p style="margin: 0 0 6px; font-size: 13px;"><strong>Número da Fatura RD:</strong> ' +
        numNota +
        '</p>' +
        (numProvedor
          ? '<p style="margin: 0; font-size: 13px;"><strong>Referência no provedor:</strong> ' +
            numProvedor +
            '</p>'
          : '') +
        '</div>' +
        '<p style="font-size: 12px; color: #64748b; line-height: 1.5;">O(s) PDF(s) da(s) nota(s) segue(m) em anexo a este e-mail.</p>' +
        '<hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0;" />' +
        '<p style="font-size: 11px; color: #94a3b8; margin: 0;">RD ENGENHARIA E SEGURANÇA LTDA &bull; CNPJ 38.309.845/0001-40<br/>E-mail enviado automaticamente pelo sistema corporativo de gestão.</p>' +
        '</div>'

      const originalSettings = $app.settings().clone()
      try {
        const appSet = $app.settings()
        appSet.smtp.enabled = true
        appSet.smtp.host = host
        appSet.smtp.port = port
        appSet.smtp.username = username
        appSet.smtp.password = password
        appSet.smtp.authMethod = 'PLAIN'
        appSet.smtp.tls = security === 'SSL' || port === 465
        if (senderEmail) appSet.meta.senderAddress = senderEmail
        if (senderName) appSet.meta.senderName = senderName

        const meta = $app.settings().meta || {}
        const mailClient = $app.newMailClient()
        const anexos = {}
        const readers = []
        try {
          for (let ia = 0; ia < pdfs.length; ia++) {
            const pdfItem = pdfs[ia]
            if (!pdfItem || !pdfItem.bytes || !pdfItem.nome) continue
            if (String(pdfItem.bytes).substring(0, 5).indexOf('%PDF') < 0) continue
            const fileA = $filesystem.fileFromBytes(pdfItem.bytes, pdfItem.nome)
            const readerA = fileA.reader.open()
            readers.push(readerA)
            anexos[pdfItem.nome] = readerA
          }

          const message = new MailerMessage({
            from: {
              address: senderEmail || meta.senderAddress || username,
              name: senderName || 'RD ENGENHARIA E SEGURANÇA',
            },
            to: listaDest.map(function (a) {
              return { address: a }
            }),
            subject: assunto,
            html: html,
            attachments: anexos,
          })
          try {
            mailClient.send(message)
          } catch (errSmtp) {
            throw new Error(
              'Falha ao enviar pelo servidor SMTP (' +
                host +
                ':' +
                port +
                ', usuário ' +
                username +
                '): ' +
                (errSmtp && errSmtp.message ? errSmtp.message : String(errSmtp)) +
                '. Verifique Configurações > E-mail (host, usuário e senha).',
            )
          }
        } finally {
          for (let ir = 0; ir < readers.length; ir++) {
            try {
              readers[ir].close()
            } catch (_) {}
          }
        }
      } finally {
        $app.settings().merge(originalSettings)
      }

      const nomesRet = Object.keys(anexos)
      let tamanhoTotal = 0
      for (let tr = 0; tr < pdfs.length; tr++) {
        if (pdfs[tr] && pdfs[tr].bytes) tamanhoTotal += String(pdfs[tr].bytes).length
      }
      return {
        assunto: assunto,
        nomeArquivo: nomesRet.join(', '),
        tamanho: tamanhoTotal,
        anexos: nomesRet,
      }
    }

    const db = $app.db()
    const info = e.requestInfo()
    const body = info.body || {}
    const invoiceId = String(body.invoice_id || '')
    const canal = String(body.canal || '')

    // Destinatários: lista rígida `destinatarios` (novo) com fallback compatível para o
    // campo único `destinatario` (aceita também lista concatenada por vírgula).
    let listaBrutaDest = []
    if (Array.isArray(body.destinatarios)) {
      for (let iD = 0; iD < body.destinatarios.length; iD++) {
        const dD = String(body.destinatarios[iD] || '')
          .trim()
          .toLowerCase()
        if (dD) listaBrutaDest.push(dD)
      }
    }
    if (!listaBrutaDest.length) {
      listaBrutaDest = String(body.destinatario || '')
        .split(',')
        .map(function (s) {
          return s.trim().toLowerCase()
        })
        .filter(Boolean)
    }
    const EMAIL_RE_H = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const destinatariosValidos = []
    const destinatariosInvalidos = []
    for (let vD = 0; vD < listaBrutaDest.length; vD++) {
      const emD = listaBrutaDest[vD]
      if (EMAIL_RE_H.test(emD)) {
        if (destinatariosValidos.indexOf(emD) === -1) destinatariosValidos.push(emD)
      } else {
        destinatariosInvalidos.push(emD || '(vazio)')
      }
    }
    const destinatario = destinatariosValidos.join(', ')

    if (!invoiceId) {
      e.json(400, {
        valido: false,
        erro: 'Fatura não informada no pedido (invoice_id ausente). Recarregue a lista de notas e tente novamente.',
      })
      return
    }
    if (canal !== 'email' && canal !== 'whatsapp') {
      e.json(400, {
        valido: false,
        erro: 'Canal de envio inválido: use "email" ou "whatsapp" (recebido: "' + canal + '").',
      })
      return
    }
    if (!destinatariosValidos.length) {
      e.json(400, {
        valido: false,
        erro: destinatariosInvalidos.length
          ? 'Endereço de e-mail inválido: ' +
            destinatariosInvalidos.join(', ') +
            '. Corrija ou remova-o da lista de destinatários e tente novamente.'
          : 'Nenhum destinatário informado. Adicione pelo menos um e-mail (do cadastro do cliente ou digitado).',
      })
      return
    }

    let invoice = null
    try {
      invoice = db.findRecordById('invoices', invoiceId)
    } catch (_) {}
    if (!invoice) {
      e.json(400, {
        valido: false,
        erro:
          'Fatura não encontrada (id ' +
          invoiceId +
          '). Ela pode ter sido excluída — recarregue a lista de notas e tente novamente.',
      })
      return
    }

    const refsProvedor = String(invoice.getString('numero_provedor') || '')
      .split(';')
      .map((r) => r.trim())
      .filter(Boolean)

    const colEnvios = db.getCollection('fiscal_nota_envios')

    function registrar(sucesso, erro, detalhe) {
      try {
        const rec = new Record(colEnvios)
        rec.set('invoice_id', invoiceId)
        rec.set('numero_fatura', invoice.getString('numero'))
        rec.set('numero_provedor', refsProvedor.join(',').substring(0, 250))
        rec.set('tipo_nota', detalhe && detalhe.tipo ? detalhe.tipo : '')
        rec.set('canal', canal)
        rec.set('destinatario', destinatario)
        rec.set('nome_arquivo', detalhe && detalhe.nomeArquivo ? detalhe.nomeArquivo : '')
        rec.set('tamanho_pdf', detalhe && detalhe.tamanho ? detalhe.tamanho : 0)
        rec.set('sucesso', !!sucesso)
        rec.set('erro', erro ? String(erro).substring(0, 500) : '')
        rec.set('enviado_por', 'usuario')
        db.save(rec)
      } catch (er) {
        logMsg('Falha ao registrar envio: ' + er)
      }
    }

    // Fatura SEM numero_provedor: mensagem ESPECÍFICA (autorizada vs. pendente) com a
    // data da última verificação junto ao provedor (histórico de status da fatura),
    // e a tentativa é REGISTRADA em fiscal_nota_envios (prova do clique do usuário).
    if (!refsProvedor.length) {
      let ultimaVerifIso = ''
      try {
        const rawHistV = invoice.getString('historico_status') || ''
        if (rawHistV) {
          const arrHistV = JSON.parse(rawHistV)
          if (Array.isArray(arrHistV)) {
            for (let hV = 0; hV < arrHistV.length; hV++) {
              const dV = arrHistV[hV] && arrHistV[hV].data ? String(arrHistV[hV].data) : ''
              if (dV && dV > ultimaVerifIso) ultimaVerifIso = dV
            }
          }
        }
      } catch (_) {}
      let dataFmtV = 'nunca'
      if (ultimaVerifIso) {
        try {
          const dtV = new Date(ultimaVerifIso)
          const padV = function (n) {
            return (n < 10 ? '0' : '') + n
          }
          dataFmtV =
            padV(dtV.getDate()) +
            '/' +
            padV(dtV.getMonth() + 1) +
            '/' +
            dtV.getFullYear() +
            ' ' +
            padV(dtV.getHours()) +
            ':' +
            padV(dtV.getMinutes())
        } catch (_) {
          dataFmtV = ultimaVerifIso
        }
      }
      const statusFaturaV = invoice.getString('status') || ''
      const situacaoSrvV = invoice.getString('status_servico') || ''
      const situacaoPrdV = invoice.getString('status_produto') || ''
      const autorizadaV =
        situacaoSrvV === 'Autorizada' ||
        situacaoPrdV === 'Autorizada' ||
        statusFaturaV === 'Autorizada'
      const erroSemProvedorV = autorizadaV
        ? 'A nota está autorizada, mas o registro da fatura ainda não recebeu o número do provedor (última verificação: ' +
          dataFmtV +
          '). Aguarde cerca de 1 minuto e clique novamente.'
        : 'A nota ainda NÃO foi autorizada pelo provedor (situação: ' +
          (situacaoSrvV || situacaoPrdV || statusFaturaV || 'desconhecida') +
          '; última verificação: ' +
          dataFmtV +
          '). Consulte a nota na fatura em cerca de 1 minuto e tente enviar novamente após a autorização.'
      registrar(false, erroSemProvedorV, null)
      logMsg('Envio bloqueado (sem numero_provedor): fatura=' + invoice.getString('numero'))
      e.json(400, { valido: false, erro: erroSemProvedorV })
      return
    }

    try {
      if (canal === 'whatsapp') {
        // O envio real foi feito no frontend pelo conector do próprio usuário;
        // aqui só registra o resultado reportado.
        const waRes = body.whatsapp_resultado || {}
        const waOk = !!waRes.sucesso
        const detalhe = {
          nomeArquivo: waRes.nomeArquivo || '',
          tamanho: Number(waRes.tamanho || 0),
        }
        registrar(
          waOk,
          waOk ? '' : String(waRes.erro || 'Envio WhatsApp reportado como falha'),
          detalhe,
        )
        if (!waOk) {
          e.json(400, {
            valido: false,
            erro: String(waRes.erro || 'Falha no envio WhatsApp'),
          })
          return
        }
        e.json(200, { valido: true, detalhe: detalhe })
        return
      }

      // E-MAIL: PDF real da Focus + anexo via SMTP.
      let fs = null
      try {
        fs = db.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {}
      if (!fs) {
        e.json(400, { valido: false, erro: 'fiscal_settings ausente' })
        return
      }
      let fsEmail = null
      try {
        fsEmail = db.findFirstRecordByData('email_settings', 'singleton_key', 'only')
      } catch (_) {}

      // v0.0.839: anexar TODOS os PDFs do grupo da fatura (NF-e de produto + NFS-e de
      // serviço). Refs da própria fatura + refs da fatura-mãe (desdobramento), dedup.
      const refsGrupo = refsProvedor.slice()
      const paiIdEnv = invoice.getString('fatura_pai')
      if (paiIdEnv) {
        try {
          const paiEnv = db.findRecordById('invoices', paiIdEnv)
          const refsPai = String(paiEnv.getString('numero_provedor') || '')
            .split(';')
            .map((r) => r.trim())
            .filter(Boolean)
          for (let rp = 0; rp < refsPai.length; rp++) {
            if (refsGrupo.indexOf(refsPai[rp]) < 0) refsGrupo.push(refsPai[rp])
          }
        } catch (_) {}
      }
      const refsSrvGrupo = refsGrupo.filter(function (r) {
        return r.indexOf('_SRV_') >= 0 || r.indexOf('NFS') >= 0
      })
      const refsPrdGrupo = refsGrupo.filter(function (r) {
        return refsSrvGrupo.indexOf(r) < 0
      })
      const pdfsParaAnexar = []
      const errosPdf = []
      if (refsSrvGrupo.length) {
        try {
          pdfsParaAnexar.push(obterPdfDaNota(fs, invoice, refsSrvGrupo))
        } catch (erSrv) {
          errosPdf.push('NFS-e: ' + (erSrv && erSrv.message ? erSrv.message : String(erSrv)))
        }
      }
      if (refsPrdGrupo.length) {
        try {
          pdfsParaAnexar.push(obterPdfDaNota(fs, invoice, refsPrdGrupo))
        } catch (erPrd) {
          errosPdf.push('NF-e: ' + (erPrd && erPrd.message ? erPrd.message : String(erPrd)))
        }
      }
      if (!pdfsParaAnexar.length) {
        throw new Error('PDFs das notas não obtidos da Focus. ' + errosPdf.join(' | '))
      }
      for (let ep = 0; ep < errosPdf.length; ep++) logMsg('AVISO PDF parcial: ' + errosPdf[ep])
      for (let ip = 0; ip < pdfsParaAnexar.length; ip++) {
        logMsg(
          'PDF baixado da Focus: ' +
            pdfsParaAnexar[ip].nome +
            ' (' +
            String(pdfsParaAnexar[ip].bytes).length +
            ' bytes)',
        )
      }
      const detalhe = enviarPorEmail(fsEmail, invoice, pdfsParaAnexar, destinatariosValidos, fs)
      detalhe.tipo = pdfsParaAnexar.length > 1 ? 'ambos' : pdfsParaAnexar[0].tipo
      registrar(true, '', detalhe)
      logMsg(
        'E-MAIL enviado: fatura=' +
          invoice.getString('numero') +
          ' para=' +
          destinatario +
          ' anexo=' +
          detalhe.nomeArquivo +
          ' (' +
          detalhe.tamanho +
          ' bytes)',
      )
      e.json(200, { valido: true, detalhe: detalhe })
    } catch (er) {
      const erroMsg = er && er.message ? er.message : String(er)
      registrar(false, erroMsg, null)
      logMsg('ERRO: ' + erroMsg)
      e.json(400, { valido: false, erro: erroMsg })
    }
  },
  $apis.requireAuth(),
)

// GET pdf-base64 — PDF REAL da nota em base64 (mesmos endpoints do "Ver DANFE"),
// para o fluxo WHATSAPP users' own: o frontend sobe o documento pelo conector do
// próprio usuário. NADA é enviado aqui.
routerAdd(
  'GET',
  '/backend/v1/fiscal/enviar-nota/pdf-base64',
  (e) => {
    function slugNomeArquivo(numeroFatura, ref, tipo) {
      const numero = String(numeroFatura || '').replace(/[^0-9]/g, '') || 'nota'
      const refLimpa = String(ref || '').replace(/[^A-Za-z0-9._-]/g, '')
      return (tipo === 'servico' ? 'NFSe-' : 'NFe-') + (refLimpa || numero) + '.pdf'
    }

    function obterPdfDaNota(fs, invoice, refsProvedor) {
      const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'
      const token = isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()
      if (!token) {
        throw new Error(
          'Token Focus NÃO configurado para o ambiente ' +
            (isProducao ? 'producao' : 'homologacao'),
        )
      }
      let basic = ''
      const authStr = token + ':'
      if (typeof btoa === 'function') basic = btoa(authStr)
      else basic = Buffer.from(authStr).toString('base64')
      const authHeader = 'Basic ' + basic

      let ultimoStatus = 0
      for (let r = 0; r < refsProvedor.length; r++) {
        const ref = refsProvedor[r]
        const isServico = ref.indexOf('_SRV_') >= 0 || ref.indexOf('NFS') >= 0
        const candidatos = isServico
          ? [
              baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '.pdf',
              baseUrl + '/v2/nfse/' + encodeURIComponent(ref) + '.pdf',
              baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '/danfe.pdf',
            ]
          : [
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfes/' + encodeURIComponent(ref) + '/danfe.pdf',
              baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '.pdf',
            ]
        for (let c = 0; c < candidatos.length; c++) {
          try {
            const res = $http.send({
              url: candidatos[c],
              method: 'GET',
              headers: { Authorization: authHeader },
              timeout: 25,
            })
            ultimoStatus = res.statusCode
            if (res.statusCode === 200 && res.raw) {
              const head = String(res.raw).substring(0, 100)
              if (head.indexOf('%PDF') >= 0) {
                return {
                  bytes: res.raw,
                  nome: slugNomeArquivo(
                    invoice.getString('numero'),
                    ref,
                    isServico ? 'servico' : 'produto',
                  ),
                  tipo: isServico ? 'servico' : 'produto',
                }
              }
            }
          } catch (_) {
            ultimoStatus = -1
          }
        }
      }
      throw new Error(
        'PDF da nota não obtido da Focus (último status ' +
          ultimoStatus +
          ') p/ ref ' +
          refsProvedor.join(','),
      )
    }

    const q = e.requestInfo().query || {}
    const invoiceId = String(q.invoice_id || '')
    if (!invoiceId) {
      e.json(200, { valido: false, erro: 'invoice_id obrigatório' })
      return
    }
    const db = $app.db()
    let invoice = null
    try {
      invoice = db.findRecordById('invoices', invoiceId)
    } catch (_) {}
    if (!invoice) {
      e.json(200, { valido: false, erro: 'Fatura não encontrada' })
      return
    }
    const refs = String(invoice.getString('numero_provedor') || '')
      .split(';')
      .map((r) => r.trim())
      .filter(Boolean)
    if (!refs.length) {
      e.json(200, { valido: false, erro: 'Fatura sem nota autorizada (sem numero_provedor)' })
      return
    }
    let fs = null
    try {
      fs = db.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!fs) {
      e.json(200, { valido: false, erro: 'fiscal_settings ausente' })
      return
    }
    try {
      const pdf = obterPdfDaNota(fs, invoice, refs)
      let b64 = ''
      if (typeof btoa === 'function') b64 = btoa(String(pdf.bytes))
      else b64 = Buffer.from(pdf.bytes).toString('base64')
      e.json(200, {
        valido: true,
        base64: b64,
        nome: pdf.nome,
        tamanho: String(pdf.bytes).length,
        tipo: pdf.tipo,
      })
    } catch (er) {
      e.json(200, { valido: false, erro: er && er.message ? er.message : String(er) })
    }
  },
  $apis.requireAuth(),
)
