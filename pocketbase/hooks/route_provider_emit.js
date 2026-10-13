// pocketbase/hooks/route_provider_emit.js
// Endpoint oficial para emissão de notas fiscais via provedor (Focus NFe, Nuvem Fiscal, etc.)
// POST /backend/v1/fiscal/emit
// Autenticado com $apis.requireAuth()

routerAdd(
  'POST',
  '/backend/v1/fiscal/emit',
  (e) => {
    function encodeBase64(str) {
      if (typeof btoa === 'function') {
        return btoa(str)
      }
      if (typeof Buffer !== 'undefined') {
        return Buffer.from(str).toString('base64')
      }
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
      let output = ''
      let chr1, chr2, chr3, enc1, enc2, enc3, enc4
      let i = 0
      const input = String(str)
      while (i < input.length) {
        chr1 = input.charCodeAt(i++)
        chr2 = input.charCodeAt(i++)
        chr3 = input.charCodeAt(i++)

        enc1 = chr1 >> 2
        enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
        enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
        enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63

        output += chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
      }
      return output
    }

    function cleanDigits(val) {
      return String(val || '').replace(/\D/g, '')
    }

    try {
      const body = e.requestInfo().body || {}
      const invoiceId = (body.invoice_id || '').trim()

      if (!invoiceId) {
        return e.json(400, { ok: false, error: 'ID da fatura é obrigatório.' })
      }

      let invoice = null
      try {
        invoice = $app.findFirstRecordByData('invoices', 'id', invoiceId)
      } catch (_) {
        return e.json(404, { ok: false, error: 'Fatura não encontrada.' })
      }

      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {}

      if (!fs || fs.getString('provedor') === 'nenhum' || !fs.getBool('conectado')) {
        return e.json(400, {
          ok: false,
          error:
            'Nenhum provedor fiscal conectado. Configure e teste as credenciais na aba Fiscal antes de emitir.',
        })
      }

      const provedor = fs.getString('provedor')
      const ambiente = fs.getString('ambiente') || 'homologacao'
      const isProducao = String(ambiente).toLowerCase() === 'producao'

      // Carregar dados da empresa emissora
      let cs = null
      try {
        cs = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      } catch (_) {}

      // Carregar dados do cliente / tomador
      let cliente = null
      const clienteId = invoice.getString('cliente')
      if (clienteId) {
        try {
          cliente = $app.findFirstRecordByData('customers', 'id', clienteId)
        } catch (_) {}
      }

      // Carregar itens da fatura (ou da proposta vinculada caso a fatura não tenha invoice_items)
      let items = $app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${invoice.id}"`,
        'created',
        100,
        0,
      )

      const itensFiscalPayload = []
      let totalItems = 0

      if (items.length > 0) {
        for (let i = 0; i < items.length; i++) {
          const it = items[i]
          const sub =
            it.getFloat('subtotal') ||
            it.getFloat('quantidade') * it.getFloat('preco_unitario') ||
            0
          totalItems += sub

          let codMunicipal = it.getString('codigo_municipal') || ''
          let codLc116 = it.getString('lc116') || ''
          let codEmissao = it.getString('codigo_emissao') || ''
          let cnaeItem = it.getString('cnae') || ''
          let ncmItem = it.getString('ncm') || ''
          let cfopItem = it.getString('cfop') || ''

          const prodId = it.getString('produto')
          if (prodId) {
            try {
              const p = $app.findFirstRecordByData('products', 'id', prodId)
              if (p) {
                if (!codMunicipal) codMunicipal = p.getString('codigo_municipal') || ''
                if (!codLc116) codLc116 = p.getString('lc116') || ''
                if (!codEmissao) codEmissao = p.getString('codigo_emissao') || ''
                if (!cnaeItem) cnaeItem = p.getString('cnae') || ''
                if (!ncmItem) ncmItem = p.getString('ncm') || ''
                if (!cfopItem) cfopItem = p.getString('cfop') || ''
              }
            } catch (_) {}
          }

          itensFiscalPayload.push({
            item: it.getString('nome_item') || 'Item de serviço',
            quantidade: it.getFloat('quantidade') || 1,
            preco_unitario: it.getFloat('preco_unitario') || sub,
            subtotal: sub,
            ncm: ncmItem,
            cfop: cfopItem,
            codigo_emissao: codEmissao,
            codigo_servico_municipal: codMunicipal,
            lc116: codLc116,
            cnae: cnaeItem,
          })
        }
      } else {
        // Fallback: buscar itens do orçamento vinculado
        const orcamentoId = invoice.getString('link_orcamento')
        if (orcamentoId) {
          try {
            const qItems = $app.findRecordsByFilter(
              'quote_items',
              `orcamento = "${orcamentoId}"`,
              'created',
              100,
              0,
            )
            for (let q = 0; q < qItems.length; q++) {
              const qi = qItems[q]
              const sub =
                qi.getFloat('subtotal') ||
                qi.getFloat('quantidade') * qi.getFloat('preco_unitario') ||
                0
              totalItems += sub

              let codMunicipal = ''
              let codLc116 = ''
              let cnaeItem = ''
              let ncmItem = ''
              let cfopItem = ''

              const prodId = qi.getString('produto')
              if (prodId) {
                try {
                  const p = $app.findFirstRecordByData('products', 'id', prodId)
                  if (p) {
                    codMunicipal = p.getString('codigo_municipal') || ''
                    codLc116 = p.getString('lc116') || ''
                    cnaeItem = p.getString('cnae') || ''
                    ncmItem = p.getString('ncm') || ''
                    cfopItem = p.getString('cfop') || ''
                  }
                } catch (_) {}
              }

              itensFiscalPayload.push({
                item: qi.getString('nome_item') || 'Item de serviço',
                quantidade: qi.getFloat('quantidade') || 1,
                preco_unitario: qi.getFloat('preco_unitario') || sub,
                subtotal: sub,
                ncm: ncmItem,
                cfop: cfopItem,
                codigo_servico_municipal: codMunicipal,
                lc116: codLc116,
                cnae: cnaeItem,
              })
            }
          } catch (_) {}
        }
      }

      const valorNota = invoice.getFloat('valor') || totalItems || 0
      const isServico = invoice.getString('tipo') === 'servico'

      // =========================================================================
      // TRATAMENTO FOCUS NFE (chamada HTTP real obrigatória)
      // =========================================================================
      if (provedor === 'focus_nfe') {
        const token = isProducao
          ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
          : (fs.getString('token_homologacao_focus') || '').trim()

        if (!token) {
          return e.json(400, {
            ok: false,
            error:
              'Token da Focus NFe não informado para o ambiente de ' +
              (isProducao ? 'Produção' : 'Homologação') +
              '. Configure em Configurações > Fiscal antes de emitir.',
          })
        }

        const baseUrl = isProducao
          ? 'https://api.focusnfe.com.br'
          : 'https://homologacao.focusnfe.com.br'
        const authHeader = 'Basic ' + encodeBase64(token + ':')

        // Referência única da nota na Focus NFe.
        // Formato: identificador limpo sem caracteres especiais (ex: REC002_<timestamp>)
        // para permitir reemissões caso a fatura tenha sido revertida.
        const safeInvNum = cleanDigits(invoice.getString('numero')) || invoice.id.slice(0, 8)
        const refFocus = 'REC' + safeInvNum + '_' + Date.now().toString(36)

        // CNPJ emitente
        const cnpjEmitente = cleanDigits(
          fs.getString('empresa_cnpj') || (cs ? cs.getString('cnpj') : '') || '34324237000140',
        )
        const imEmitente = (
          fs.getString('empresa_im') ||
          (cs ? cs.getString('im') : '') ||
          '554433'
        ).trim()

        // Tomador / Cliente
        const docCliente = cliente ? cleanDigits(cliente.getString('documento')) : ''
        const isCnpjTomador = docCliente.length === 14
        const tomadorPayload = {
          razao_social: cliente
            ? (cliente.getString('nome_razao') || 'Tomador').substring(0, 115)
            : 'Tomador do Serviço',
          email: cliente ? (cliente.getString('email') || '').trim() : '',
          telefone: cliente ? cleanDigits(cliente.getString('telefone')).substring(0, 11) : '',
          endereco: {
            logradouro: cliente
              ? (cliente.getString('logradouro') || 'Logradouro').substring(0, 125)
              : 'Logradouro',
            numero: cliente ? (cliente.getString('numero') || 'S/N').substring(0, 10) : 'S/N',
            complemento: cliente ? (cliente.getString('complemento') || '').substring(0, 60) : '',
            bairro: cliente ? (cliente.getString('bairro') || 'Centro').substring(0, 60) : 'Centro',
            codigo_municipio: cliente
              ? (cliente.getString('codigo_municipio_ibge') || '3550308').trim()
              : '3550308',
            uf: cliente ? (cliente.getString('uf') || 'SP').substring(0, 2).toUpperCase() : 'SP',
            cep: cliente ? cleanDigits(cliente.getString('cep')) || '01001000' : '01001000',
          },
        }
        if (isCnpjTomador) {
          tomadorPayload.cnpj = docCliente
        } else if (docCliente.length === 11) {
          tomadorPayload.cpf = docCliente
        }

        // Discriminação dos itens
        let discriminacao = ''
        if (itensFiscalPayload.length > 0) {
          discriminacao = itensFiscalPayload
            .map((it) => `${it.quantidade}x ${it.item} (R$ ${it.subtotal.toFixed(2)})`)
            .join(' | ')
        }
        if (!discriminacao) {
          discriminacao =
            invoice.getString('observacoes') ||
            `Prestação de serviços de engenharia e segurança eletrônica ref. fatura ${invoice.getString('numero')}`
        }

        // Resolução do código do serviço para NFS-e na Focus NFe:
        // Na prefeitura de São Paulo (código IBGE 3550308), o código de serviço municipal
        // (ex: '07498' para manutenção e reparação de aparelhos elétricos/eletrônicos/CFTV)
        // DEVE ser informado tanto em codigo_tributario_municipio quanto em item_lista_servico.
        // O envio de códigos genéricos da LC 116 (ex: '14.02' ou '1402') gera rejeição 306 na SEFAZ/Prefeitura:
        // "Código de Serviço informado (1402) da NFS-e inexistente".
        const codMunicipalItem = (
          itensFiscalPayload.find((it) => it.codigo_servico_municipal)?.codigo_servico_municipal ||
          ''
        ).trim()
        const codMunicipalFs = (fs.getString('codigo_municipal') || '').trim()
        const codLc116Item = (itensFiscalPayload.find((it) => it.lc116)?.lc116 || '').trim()
        const codEmissaoItem = (
          itensFiscalPayload.find((it) => it.codigo_emissao)?.codigo_emissao || ''
        ).trim()

        const codigoMunPrestador = '3550308' // São Paulo/SP (sede da RD)
        const isSaoPaulo = codigoMunPrestador === '3550308'

        // Código municipal limpo (5 dígitos em SP, ex: 07498)
        const codMunicipalFinal = codMunicipalItem || codMunicipalFs || '07498'

        // Código LC 116 com ponto (ex: 14.02)
        const codLc116Final = codLc116Item || codEmissaoItem || '14.02'

        // Em São Paulo, tanto item_lista_servico quanto codigo_tributario_municipio usam o CÓDIGO MUNICIPAL.
        // Em outros municípios, item_lista_servico usa LC 116 e codigo_tributario_municipio usa o código municipal/CNAE.
        const itemListaServicoEnvio = isSaoPaulo ? codMunicipalFinal : codLc116Final
        const codMunTribEnvio = codMunicipalFinal

        let postEndpoint = ''
        let requestPayload = {}

        if (isServico) {
          // NFS-e (Serviço) na Focus NFe
          postEndpoint = '/v2/nfse?ref=' + encodeURIComponent(refFocus)
          requestPayload = {
            data_emissao: new Date().toISOString(),
            natureza_operacao: '1', // 1: Tributação no município
            optante_simples_nacional: true,
            incentivador_cultural: false,
            prestador: {
              cnpj: cnpjEmitente,
              inscricao_municipal: imEmitente,
              codigo_municipio: codigoMunPrestador, // São Paulo/SP
            },
            tomador: tomadorPayload,
            servico: {
              valor_servicos: valorNota,
              iss_retido: false,
              item_lista_servico: itemListaServicoEnvio,
              codigo_tributario_municipio: codMunTribEnvio,
              discriminacao: discriminacao.substring(0, 2000),
              codigo_municipio: tomadorPayload.endereco.codigo_municipio || '3550308',
            },
          }
        } else {
          // NF-e (Produto) na Focus NFe — Leiaute padrão SEFAZ v4.00 (sem campos IBS/CBS da versão 2)
          // A Focus NFe direciona para v4.00 padrão do WebService da SEFAZ
          postEndpoint = '/v2/nfe?ref=' + encodeURIComponent(refFocus)
          const itemsNfe = itensFiscalPayload.map((it, idx) => ({
            numero_item: idx + 1,
            codigo_produto: 'PROD-' + (idx + 1),
            descricao: it.item.substring(0, 120),
            cfop: it.cfop || '5102',
            quantidade_comercial: it.quantidade,
            quantidade_tributavel: it.quantidade,
            valor_unitario_comercial: it.preco_unitario,
            valor_unitario_tributavel: it.preco_unitario,
            unidade_comercial: 'UN',
            unidade_tributavel: 'UN',
            valor_bruto: it.subtotal,
            codigo_ncm: cleanDigits(it.ncm) || '85258019',
            inclui_no_total: 1,
            icms_origem: 0,
            icms_situacao_tributaria: '102', // Simples Nacional sem permissão de crédito
            pis_situacao_tributaria: '07',
            cofins_situacao_tributaria: '07',
          }))

          requestPayload = {
            natureza_operacao: 'Venda de mercadoria',
            data_emissao: new Date().toISOString(),
            tipo_documento: 1, // 1: Saída
            local_destino: 1, // 1: Operação interna
            finalidade_emissao: 1, // 1: Normal
            consumidor_final: 1, // 1: Consumidor final
            presenca_comprador: 9, // 9: Operação não presencial, outros
            cnpj_emitente: cnpjEmitente,
            inscricao_estadual_emitente: cleanDigits(fs.getString('empresa_ie') || '126453909116'),
            nome_emitente: fs.getString('empresa_razao_social') || 'RD ENGENHARIA E SEGURANCA LTDA',
            regime_tributario_emitente: 1, // 1: Simples Nacional (CRT=1)
            nome_destinatario: tomadorPayload.razao_social,
            cnpj_destinatario: tomadorPayload.cnpj,
            cpf_destinatario: tomadorPayload.cpf,
            indicador_inscricao_estadual_destinatario: 9, // 9: Não Contribuinte
            logradouro_destinatario: tomadorPayload.endereco.logradouro,
            numero_destinatario: tomadorPayload.endereco.numero,
            bairro_destinatario: tomadorPayload.endereco.bairro,
            municipio_destinatario: cliente
              ? cliente.getString('cidade') || 'Sao Paulo'
              : 'Sao Paulo',
            uf_destinatario: tomadorPayload.endereco.uf,
            cep_destinatario: tomadorPayload.endereco.cep,
            valor_total: valorNota,
            valor_produtos: valorNota,
            modalidade_frete: 9, // 9: Sem frete
            formas_pagamento: [
              {
                forma_pagamento: '99', // 99: Outros
                valor_pagamento: valorNota,
              },
            ],
            items: itemsNfe,
          }
        }

        // =======================================================================
        // EXECUÇÃO DA CHAMADA HTTP REAL À FOCUS NFE
        // =======================================================================
        let resFocus = null
        try {
          console.log(
            '[route_provider_emit] POST Focus NFe:',
            baseUrl + postEndpoint,
            'Payload:',
            JSON.stringify(requestPayload),
          )
          resFocus = $http.send({
            url: baseUrl + postEndpoint,
            method: 'POST',
            body: JSON.stringify(requestPayload),
            headers: {
              Authorization: authHeader,
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'User-Agent': 'RD-Gestao-ERP/1.0 (FocusNFe Emit)',
            },
            timeout: 30,
          })
          console.log(
            '[route_provider_emit] Response status:',
            resFocus.statusCode,
            'Raw:',
            String(resFocus.raw).substring(0, 500),
          )
        } catch (netErr) {
          return e.json(500, {
            ok: false,
            error:
              'Falha de rede ao conectar com a Focus NFe (' +
              baseUrl +
              '): ' +
              String(netErr) +
              '. A fatura permaneceu em Rascunho.',
          })
        }

        let respData = null
        try {
          respData = JSON.parse(resFocus.raw)
        } catch (_) {
          respData = resFocus.json || {}
        }

        const statusCode = resFocus.statusCode

        // Focus NFe responde:
        // 201: Aceito / Criado (emissão em processamento ou autorizada síncrona)
        // 202: Em processamento assíncrono
        // 200: Sucesso / Já processado
        const isSuccessHttp = statusCode === 200 || statusCode === 201 || statusCode === 202

        // Função auxiliar para montar mensagem de erro rica (código, mensagem e correção)
        function formatFocusError(data, defaultMsg) {
          if (!data) return defaultMsg
          const parts = []
          if (data.codigo_sefaz || data.codigo_status || data.codigo) {
            const cod = data.codigo_sefaz || data.codigo_status || data.codigo
            parts.push(`[Código SEFAZ ${cod}]`)
          }
          if (data.mensagem_sefaz) {
            parts.push(data.mensagem_sefaz)
          } else if (data.mensagem) {
            parts.push(data.mensagem)
          } else if (data.error) {
            parts.push(data.error)
          }
          if (data.correcao) {
            parts.push(`Correção sugerida: ${data.correcao}`)
          }
          if (Array.isArray(data.erros) && data.erros.length > 0) {
            const lista = data.erros
              .map((er) => {
                if (typeof er === 'string') return er
                const campo = er.campo ? `Campo '${er.campo}': ` : ''
                const cod = er.codigo ? `(${er.codigo}) ` : ''
                const msg = er.mensagem || er.descricao || er.correcao || 'Erro'
                const corr =
                  er.correcao && er.correcao !== er.mensagem ? ` -> Sugestão: ${er.correcao}` : ''
                return `${campo}${cod}${msg}${corr}`
              })
              .join('; ')
            parts.push(lista)
          }
          return parts.length > 0 ? parts.join(' — ') : defaultMsg
        }

        if (!isSuccessHttp) {
          // Extrair mensagem de erro amigável da Focus
          let erroMsg = formatFocusError(
            respData,
            'Erro retornado pela Focus NFe (HTTP ' + statusCode + ')',
          )

          if (statusCode === 401 || statusCode === 403) {
            erroMsg =
              'Acesso não autorizado na Focus NFe (' +
              (isProducao ? 'Produção' : 'Homologação') +
              '). Verifique se o token cadastrado em Configurações > Fiscal está correto e ativo.'
          }

          // A fatura PERMANECE em Rascunho (não altera status nem gera numero fantasma)
          return e.json(400, {
            ok: false,
            error: 'Focus NFe recusou a emissão: ' + erroMsg,
            status_code: statusCode,
            detalhes: respData,
          })
        }

        // Se HTTP foi 200/201/202, verificar se a Focus NFe já respondeu com status imediato de rejeição
        // (ex: status: 'erro_autorizacao', 'rejeitado', etc.)
        const statusProvedor = (respData && respData.status) || 'processando_autorizacao'
        if (
          statusProvedor === 'erro_autorizacao' ||
          statusProvedor === 'rejeitado' ||
          statusProvedor === 'erro'
        ) {
          const rejeicaoMsg = formatFocusError(
            respData,
            'Rejeição na SEFAZ: ' +
              (respData?.mensagem_sefaz || respData?.status || 'Erro de validação'),
          )

          // Registrar no histórico auditável sem mudar status (permanece Rascunho)
          let existingHistory = []
          try {
            const rawHist = invoice.getString('historico_status')
            if (rawHist) existingHistory = JSON.parse(rawHist)
          } catch (_) {}
          if (!Array.isArray(existingHistory)) existingHistory = []

          existingHistory.unshift({
            data: new Date().toISOString(),
            usuario: e.auth ? e.auth.id : 'sistema',
            usuario_nome: e.auth
              ? e.auth.getString('name') || e.auth.getString('email')
              : 'Emissão Fiscal',
            status_anterior: invoice.getString('status') || 'Rascunho',
            novo_status: 'Rascunho',
            motivo: `Tentativa de emissão recusada pela SEFAZ/Focus (${ambiente}): ${rejeicaoMsg}`,
          })

          invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
          $app.save(invoice)

          return e.json(400, {
            ok: false,
            error: `Focus NFe retornou status "${statusProvedor}": ${rejeicaoMsg}. A fatura permaneceu como Rascunho.`,
            status_provedor: statusProvedor,
            detalhes: respData,
          })
        }

        // Sucesso no envio ao provedor
        // O identificador oficial no sistema é a referência enviada ou número retornado
        const numeroOficialProvedor = (respData && (respData.numero || respData.ref)) || refFocus
        const danfeUrl =
          (respData && (respData.url_danfse || respData.caminho_danfe || respData.url)) ||
          `/backend/v1/fiscal/nfe/${encodeURIComponent(refFocus)}/danfe`

        // Gravar histórico auditável
        let existingHistory = []
        try {
          const rawHist = invoice.getString('historico_status')
          if (rawHist) existingHistory = JSON.parse(rawHist)
        } catch (_) {}
        if (!Array.isArray(existingHistory)) existingHistory = []

        existingHistory.unshift({
          data: new Date().toISOString(),
          usuario: e.auth ? e.auth.id : 'sistema',
          usuario_nome: e.auth
            ? e.auth.getString('name') || e.auth.getString('email')
            : 'Emissão Fiscal',
          status_anterior: invoice.getString('status') || 'Rascunho',
          novo_status: 'Emitida',
          motivo: `Enviada com sucesso à Focus NFe (${ambiente}) com ref "${refFocus}". Status provedor: ${statusProvedor}.`,
        })

        invoice.set('status', 'Emitida')
        invoice.set('provedor', 'focus_nfe')
        invoice.set('numero_provedor', refFocus)
        invoice.set('url_provedor', `/backend/v1/fiscal/nfe/${encodeURIComponent(refFocus)}/danfe`)
        invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
        invoice.set(
          'observacoes',
          (invoice.getString('observacoes') || '') +
            ` | Enviado com sucesso via Focus NFe (${ambiente}) em ${new Date().toISOString()} (Ref: ${refFocus})`,
        )

        $app.save(invoice)

        return e.json(200, {
          ok: true,
          message: `Nota enviada com sucesso à Focus NFe (${ambiente})!`,
          numero_provedor: refFocus,
          url_provedor: `/backend/v1/fiscal/nfe/${encodeURIComponent(refFocus)}/danfe`,
          status_provedor: statusProvedor,
          itens_processados: itensFiscalPayload.length,
        })
      }

      // =========================================================================
      // OUTROS PROVEDORES (ex: nuvem_fiscal ou enotas)
      // =========================================================================
      return e.json(400, {
        ok: false,
        error:
          'Provedor "' +
          provedor +
          '" ainda não possui integração direta configurada para emissão automática. Utilize Focus NFe ou registre a emissão manualmente.',
      })
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Falha interna no endpoint fiscal de emissão: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)
