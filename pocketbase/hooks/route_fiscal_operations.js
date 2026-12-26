// pocketbase/hooks/route_fiscal_operations.js
// Endpoints de Operações Fiscais para Faturas Emitidas:
// 1. DELETE /backend/v1/fiscal/nfe/{numero_provedor}/cancelar — Cancelamento com motivo e prazo legal
// 2. POST   /backend/v1/fiscal/nfe/{numero_provedor}/cce      — Carta de Correção Eletrônica (CC-e) (NF-e)
// 3. GET    /backend/v1/fiscal/nfe/{numero_provedor}/xml      — Download do XML oficial da nota autorizada
//
// Regras de negócio SEFAZ / Prefeitura SP:
// - NF-e (modelo 55): Cancelamento regular até 24h após autorização; após isso extemporâneo; CC-e permitida (mín 15 caracteres).
// - NFS-e (São Paulo): Cancelamento até o 10º dia do mês seguinte à emissão; CC-e NÃO adotada pela prefeitura de SP.

routerAdd(
  'DELETE',
  '/backend/v1/fiscal/nfe/{numero_provedor}/cancelar',
  (e) => {
    try {
      const numProvedorParam = (e.request.pathValue('numero_provedor') || '').trim()
      if (!numProvedorParam) {
        return e.json(400, { ok: false, error: 'Identificador da nota no provedor é obrigatório.' })
      }

      // Ler corpo com justificativa
      let body = {}
      try {
        body = e.requestInfo().body || {}
      } catch (_) {}
      const justificativa = (body.justificativa || body.motivo || '').trim()
      if (!justificativa || justificativa.length < 15) {
        return e.json(400, {
          ok: false,
          error:
            'A justificativa do cancelamento é obrigatória e deve conter no mínimo 15 caracteres (exigência SEFAZ/Prefeitura).',
        })
      }

      // 1. Localizar fatura (suporta match exato, busca por id, por número ou por substring no par bipartido 'PRD;SRV')
      let invoice = null
      try {
        invoice = $app.findFirstRecordByData('invoices', 'numero_provedor', numProvedorParam)
      } catch (_) {
        try {
          invoice = $app.findFirstRecordByData('invoices', 'id', numProvedorParam)
        } catch (_) {
          try {
            invoice = $app.findFirstRecordByData('invoices', 'numero', numProvedorParam)
          } catch (_) {
            try {
              const matchedInvs = $app.findRecordsByFilter(
                'invoices',
                "numero_provedor ~ '" + numProvedorParam + "'",
                '-created',
                1,
                0,
              )
              if (matchedInvs.length > 0) {
                invoice = matchedInvs[0]
              }
            } catch (_) {}
          }
        }
      }

      // Se não encontrou a fatura mas o parâmetro é uma referência direta Focus (ex: REC006_SRV_mvgkyhfv),
      // permitir o cancelamento administrativo na Focus NFe mesmo assim!
      const invoiceNumProvedor = invoice
        ? invoice.getString('numero_provedor') || numProvedorParam
        : numProvedorParam
      // Detectar se está cancelando apenas uma ref específica
      const isIndividualPart =
        numProvedorParam.includes('_PRD_') || numProvedorParam.includes('_SRV_')
      // v0.0.1008: 'let' — quando o identificador é CHAVE DE ACESSO (nota resgatada),
      // o resolver abaixo substitui pelo ref de emissão real antes da chamada à Focus.
      let targetCancelRef = isIndividualPart ? numProvedorParam : invoiceNumProvedor
      const isServico =
        targetCancelRef.indexOf('_SRV_') >= 0 ||
        targetCancelRef.indexOf('NFS') >= 0 ||
        (invoice && invoice.getString('tipo') === 'servico' && targetCancelRef.indexOf('_PRD_') < 0)

      // 2. Carregar configurações fiscais
      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {}

      const ambiente = fs ? fs.getString('ambiente') || 'homologacao' : 'homologacao'
      // v0.0.894: aceita também 'produção' com acento — mesma normalização da
      // substitutiva (route_nfse_substitutiva.js) e da emissão normal. Antes, ambiente
      // gravado com acento casava homologacao e o cancelamento saía com o token de
      // HOMOLOGAÇÃO numa nota de PRODUÇÃO (recusa 422 por token, não por prazo).
      const isProducao =
        String(ambiente).toLowerCase() === 'producao' ||
        String(ambiente).toLowerCase() === 'produção'
      const token = fs
        ? isProducao
          ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
          : (fs.getString('token_homologacao_focus') || '').trim()
        : ''

      if (!token) {
        return e.json(400, {
          ok: false,
          error: 'Token da Focus NFe não está configurado em Configurações > Fiscal.',
        })
      }

      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'
      const authStr = token + ':'
      let basicCredentials = ''
      if (typeof btoa === 'function') {
        basicCredentials = btoa(authStr)
      } else if (typeof Buffer !== 'undefined') {
        basicCredentials = Buffer.from(authStr).toString('base64')
      } else {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
        let i = 0
        while (i < authStr.length) {
          const c1 = authStr.charCodeAt(i++)
          const c2 = authStr.charCodeAt(i++)
          const c3 = authStr.charCodeAt(i++)
          const e1 = c1 >> 2
          const e2 = ((c1 & 3) << 4) | (c2 >> 4)
          const e3 = isNaN(c2) ? 64 : ((c2 & 15) << 2) | (c3 >> 6)
          const e4 = isNaN(c2) || isNaN(c3) ? 64 : c3 & 63
          basicCredentials +=
            chars.charAt(e1) + chars.charAt(e2) + chars.charAt(e3) + chars.charAt(e4)
        }
      }
      const authHeader = 'Basic ' + basicCredentials

      // ==========================================================================
      // v0.0.1008 — RESOLUÇÃO DE REF (ADITIVA, raiz do bug Medcof).
      // Notas resgatadas guardam em numero_provedor a CHAVE DE ACESSO de 44
      // dígitos; a Focus NFe indexa NF-e somente pela ref de emissão
      // (DELETE /v2/nfe/{chave} → 404 "nota não localizada", cancelamento
      // nunca chegava à SEFAZ). Se o identificador É chave, resolve a ref de
      // emissão real ANTES de montar os candidatos. Ref comum NÃO entra aqui:
      // cancelamento segue exatamente como antes. JSVM: require INLINE no
      // callback com fallback globalThis (padrão provado v0.0.942).
      // ==========================================================================
      let cancelRefResolvida = null
      try {
        // PRIMÁRIO (v0.0.1184): template literal INLINE — ÚNICO formato que o
        // loader do JSVM reconhece (a concatenação retorna GoError Invalid module).
        var __focusRefResolver = require(`${__hooks}/lib_focus_ref_resolver.js`)
        console.log('[LIB_CARREGADA] lib_focus_ref_resolver.js (route_fiscal_operations)')
      } catch (errRefResFo) {
        __focusRefResolver =
          typeof globalThis !== 'undefined' ? globalThis.__lib_focus_ref_resolver : null
      }
      if (__focusRefResolver && __focusRefResolver.isChaveAcesso(targetCancelRef)) {
        const rImport = __focusRefResolver.importarPorChave(targetCancelRef, {
          baseUrl: baseUrl,
          authHeader: authHeader,
        })
        console.log(
          '[FOCUS_REF_RESOLVER][CANCELAMENTO] chave=' +
            targetCancelRef +
            ' ok=' +
            rImport.ok +
            ' http=' +
            rImport.http +
            ' ref_resolvida="' +
            (rImport.ref || '') +
            '" msg="' +
            (rImport.mensagem || '') +
            '" erro="' +
            (rImport.erro || '') +
            '"',
        )
        if (rImport.ok && rImport.ref) {
          cancelRefResolvida = rImport.ref
          targetCancelRef = rImport.ref
        } else {
          console.warn(
            '[FOCUS_REF_RESOLVER][CANCELAMENTO] NAO resolveu ref para a chave ' +
              numProvedorParam +
              ' — cancelamento interrompido para não disparar 404 contra a SEFAZ.',
          )
          return e.json(422, {
            ok: false,
            error:
              'Não foi possível localizar esta nota na Focus NFe pela chave de acesso ' +
              numProvedorParam +
              (rImport.mensagem ? ' — ' + rImport.mensagem : '') +
              (rImport.erro ? ' (' + rImport.erro + ')' : '') +
              '. O cancelamento não foi enviado ao órgão; verifique a nota no portal da Focus NFe.',
            chave: numProvedorParam,
            resolucao: rImport,
          })
        }
      }

      // Endpoint Focus:
      // NF-e:               DELETE /v2/nfe/{ref}   com body { justificativa }
      // NFS-e (NACIONAL):   DELETE /v2/nfsen/{ref} com body { justificativa }  <- padrão NFS-e Nacional (DPS)
      // NFS-e (municipal):  DELETE /v2/nfse/{ref}  com body { justificativa }  <- legado
      // A emissão nacional usa /v2/nfsen (route_provider_emit.js). O cancelamento de uma
      // NFS-e Nacional DEVE ir para /v2/nfsen — o endpoint municipal /v2/nfse não conhece
      // a nota e recusa ("nota não encontrada"). Mantemos fallback: tentamos primeiro o
      // endpoint nacional; se o provedor não conhecer a ref lá (nota municipal legada,
      // geralmente 404/422 "não encontrada"), tentamos o municipal.
      const endpointCandidatosCancel = isServico
        ? [
            '/v2/nfsen/' + encodeURIComponent(targetCancelRef),
            '/v2/nfse/' + encodeURIComponent(targetCancelRef),
          ]
        : ['/v2/nfe/' + encodeURIComponent(targetCancelRef)]

      const cancelPayload = { justificativa: justificativa }

      // v0.0.894: contexto completo no log — ambiente e endpoint exatos usados, para
      // o próximo teste distinguir recusa por PRAZO (>24h NF-e) de recusa por TOKEN.
      console.log(
        '[CANCELAMENTO][INICIO] ref ' +
          targetCancelRef +
          ' | ambiente fiscal_settings: "' +
          ambiente +
          '" (isProducao=' +
          isProducao +
          ') | endpoint: ' +
          baseUrl +
          endpointCandidatosCancel[0] +
          ' | motivo: ' +
          justificativa,
      )
      let resFocus = null
      let respData = null
      let statusCode = 0
      let ultimoErroRede = null
      for (let candIdx = 0; candIdx < endpointCandidatosCancel.length; candIdx++) {
        const endpoint = endpointCandidatosCancel[candIdx]
        try {
          resFocus = $http.send({
            url: baseUrl + endpoint,
            method: 'DELETE',
            body: JSON.stringify(cancelPayload),
            headers: {
              Authorization: authHeader,
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'User-Agent': 'RD-Gestao-ERP/1.0 (Cancel NFe/NFSeN)',
            },
            timeout: 30,
          })
        } catch (netErr) {
          ultimoErroRede = netErr
          break
        }

        statusCode = resFocus.statusCode
        try {
          respData = JSON.parse(resFocus.raw)
        } catch (_) {
          respData = resFocus.json || {}
        }
        // v0.0.894: RESPOSTA COMPLETA do Focus no log ([CANCELAMENTO][FOCUS_RESPOSTA]) —
        // o body inteiro permite distinguir recusa de PRAZO (cancelamento extemporâneo,
        // ex. "nota já não pode mais ser cancelada") de recusa de TOKEN/ambiente
        // (401/403/422 com "não autorizada" para nota que ESTÁ autorizada). Sem retry:
        // recusa por prazo não deve ser reenviada em loop.
        console.log(
          '[CANCELAMENTO][FOCUS_RESPOSTA] endpoint ' +
            endpoint +
            ' HTTP ' +
            statusCode +
            ' | body completo: ' +
            String(resFocus.raw).substring(0, 4000),
        )

        if (statusCode === 200 || statusCode === 202) {
          break // cancelado neste endpoint
        }
        // Se o endpoint não conhece a ref (nota emitida pelo outro padrão), tentar o próximo
        const msgBruta = String(resFocus.raw || '').toLowerCase()
        const refDesconhecida =
          statusCode === 404 ||
          msgBruta.indexOf('não encontrad') >= 0 ||
          msgBruta.indexOf('nao encontrad') >= 0 ||
          msgBruta.indexOf('not found') >= 0
        if (refDesconhecida && candIdx < endpointCandidatosCancel.length - 1) {
          console.log(
            '[route_fiscal_operations] Ref não encontrada em ' +
              endpoint +
              ' — tentando próximo endpoint de cancelamento.',
          )
          continue
        }
        break // erro real do provedor/SEFAZ: reportar
      }

      if (ultimoErroRede) {
        return e.json(500, {
          ok: false,
          error:
            'Falha de rede ao conectar com a Focus NFe para cancelamento: ' +
            String(ultimoErroRede),
        })
      }

      // Sucesso na Focus para cancelamento: HTTP 200 ou 202
      const isSuccess = statusCode === 200 || statusCode === 202

      if (!isSuccess) {
        let erroMsg =
          respData?.mensagem_sefaz ||
          respData?.mensagem ||
          respData?.error ||
          'Erro no cancelamento da nota'
        if (respData?.erros && Array.isArray(respData.erros)) {
          erroMsg +=
            ' — ' +
            respData.erros
              .map((er) => (typeof er === 'string' ? er : er.mensagem || JSON.stringify(er)))
              .join('; ')
        }
        // v0.0.1006: a RECUSA do órgão também fica registrada no histórico da nota
        // (antes o 400 voltava ao front sem rastro na fatura — impossível auditar
        // tentativas de cancelamento extemporâneo/recusadas pela SEFAZ/Prefeitura).
        if (invoice) {
          try {
            let histRecusa = []
            const rawHist = invoice.getString('historico_status')
            if (rawHist) histRecusa = JSON.parse(rawHist)
            if (!Array.isArray(histRecusa)) histRecusa = []
            histRecusa.unshift({
              data: new Date().toISOString(),
              usuario: e.auth ? e.auth.id : 'sistema',
              usuario_nome: e.auth
                ? e.auth.getString('name') || e.auth.getString('email')
                : 'Tentativa de cancelamento',
              status_anterior: invoice.getString('status') || 'Emitida',
              novo_status: invoice.getString('status') || 'Emitida',
              situacao_provedor: 'recusado',
              motivo:
                'Tentativa de cancelamento RECUSADA pelo órgão (HTTP ' +
                statusCode +
                ', ref/chave ' +
                targetCancelRef +
                '): ' +
                erroMsg,
            })
            invoice.set('historico_status', JSON.stringify(histRecusa.slice(0, 30)))
            $app.save(invoice)
          } catch (histErr) {
            console.log('[CANCELAMENTO][RECUSA] falha ao registrar histórico: ' + String(histErr))
          }
        }
        return e.json(400, {
          ok: false,
          error: 'Focus NFe/SEFAZ recusou o cancelamento (HTTP ' + statusCode + '): ' + erroMsg,
          detalhes: respData,
        })
      }

      // Atualizar status e histórico da fatura no ERP
      let existingHistory = []
      try {
        const rawHistory = invoice.getString('historico_status')
        if (rawHistory) existingHistory = JSON.parse(rawHistory)
      } catch (_) {}
      if (!Array.isArray(existingHistory)) existingHistory = []

      const userNome = e.auth
        ? e.auth.getString('name') || e.auth.getString('email')
        : 'Cancelamento Fiscal'

      const isBipartida =
        invoice.getString('nota_divisao') === 'mae' ||
        (invoice.getString('numero_provedor') || '').includes(';')

      let finalInvoiceStatus = 'Cancelada'
      let cancellationTypeNote = ''

      if (isBipartida && isIndividualPart) {
        // Se cancelou só uma parte, a outra parte continua ativa! Mantém a fatura como 'Emitida'
        finalInvoiceStatus = 'Emitida'
        cancellationTypeNote = `Cancelamento INDIVIDUAL de ${isServico ? 'NFS-e de Serviços' : 'NF-e de Materiais'} (ref ${targetCancelRef}). A outra nota do par permanece ATIVA.`
      } else {
        cancellationTypeNote = `Cancelamento da nota fiscal ref ${targetCancelRef}.`
      }

      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: e.auth ? e.auth.id : 'sistema',
        usuario_nome: userNome,
        status_anterior: invoice.getString('status') || 'Emitida',
        novo_status: finalInvoiceStatus,
        motivo: `${cancellationTypeNote} Via Focus NFe (${ambiente}). Motivo SEFAZ/Prefeitura: "${justificativa}". Retorno: ${respData?.status || 'cancelado'}.`,
      })

      if (invoice) {
        invoice.set('status', finalInvoiceStatus)
        // v0.0.894 (PEÇA 2.1): grava TAMBÉM o status de SERVIÇO — deixar 'Autorizada'
        // obsoleto fez a checagem de idempotência da substitutiva classificar nota já
        // cancelada como VIVA e devolver 409 indevido na reemissão (caso REC-099-SUBST).
        if (finalInvoiceStatus === 'Cancelada') {
          // Campo fiscal correto por tipo: NFS-e usa status_servico, NF-e usa
          // status_produto (ambos aceitam 'Cancelado' no select — schema.json).
          if (isServico) {
            invoice.set('status_servico', 'Cancelado')
          } else {
            invoice.set('status_produto', 'Cancelado')
          }
        } else if (isBipartida && isIndividualPart) {
          // Parte individual cancelada numa bipartida: a fatura segue 'Emitida'
          // (a outra parte está ativa), mas a NOTA cancelada não pode ficar
          // 'Autorizada' — a idempotência da substitutiva classificaria como viva.
          if (isServico) {
            invoice.set('status_servico', 'Cancelado')
          } else {
            invoice.set('status_produto', 'Cancelado')
          }
        }
        // Se cancelou a nota de serviço ou a nota inteira, estornar o lançamento financeiro automático
        if (finalInvoiceStatus === 'Cancelada') {
          invoice.set('lancamento_financeiro_auto', false)
          invoice.set(
            'financeiro_status_detalhe',
            `Lançamento cancelado / estornado devido ao cancelamento da nota fiscal (${targetCancelRef}) em ${new Date().toLocaleDateString('pt-BR')}`,
          )
        } else if (isBipartida && isIndividualPart && isServico) {
          invoice.set(
            'financeiro_status_detalhe',
            `NFS-e de Serviços (${targetCancelRef}) cancelada / estornada no Financeiro`,
          )
        }
        invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
        invoice.set(
          'observacoes',
          (invoice.getString('observacoes') || '') +
            ` | [CANCELAMENTO ${targetCancelRef}] em ${new Date().toISOString()} por ${userNome}: ${justificativa}`,
        )
        $app.save(invoice)
      }

      // ---- v0.0.905 (PEÇA 1): TRANSFERÊNCIA DE RECEITA para a substitutiva viva ----
      // A NFS-e substitutiva nasce com lancamento_financeiro_auto=false porque a receita já
      // foi lançada na ORIGINAL. Quando a original é CANCELADA, o estorno deixaria a
      // substitutiva SEM receita (receita perdida). Aqui, na MESMA operação de
      // cancelamento, a receita é (re)criada na fatura da substitutiva — mesma coleção e
      // mesmos campos do lançamento existente — de forma IDEMPOTENTE: se a substitutiva
      // já tiver lançamento ativo, nada é duplicado.
      let receitaTransferidaInfo = null
      if (invoice && finalInvoiceStatus === 'Cancelada') {
        try {
          // 1. Substitutiva viva mais recente desta fatura (substituindo_id aponta p/ a original)
          let substViva = null
          const substRecs = $app.findRecordsByFilter(
            'invoices',
            'substituindo_id = "' + invoice.id + '"',
            '-created',
            10,
            0,
          )
          for (let sIdx = 0; sIdx < substRecs.length; sIdx++) {
            const candSubst = substRecs[sIdx]
            const stServCand = candSubst.getString('status_servico') || ''
            const stFatCand = candSubst.getString('status') || ''
            if (stServCand === 'Autorizada' && stFatCand !== 'Cancelada') {
              substViva = candSubst
              break
            }
          }
          if (!substViva) {
            console.log(
              '[SUBSTITUTIVA][RECEITA_TRANSFERIDA] fatura ' +
                (invoice.getString('numero') || invoice.id) +
                ' cancelada SEM substitutiva viva — nada a transferir.',
            )
          } else {
            // 2. Idempotência (v0.0.990 — cancelado é estado final): a
            // substitutiva já possui QUALQUER lançamento (ativo OU cancelado)?
            // Antes a busca era só por 'ativo', e um lançamento que o usuário
            // tinha cancelado gerava um NOVO lançamento a cada cancelamento da
            // original — outra via de ressurreição de nota cancelada.
            const lancSubst = $app.findRecordsByFilter(
              'accounting_invoices',
              'invoice_id = "' + substViva.id + '"',
              '-created',
              1,
              0,
            )
            if (lancSubst && lancSubst.length > 0) {
              const statusLancSubst = String(lancSubst[0].getString('status_lancamento') || '')
              console.log(
                '[SUBSTITUTIVA][RECEITA_TRANSFERIDA] idempotente: substitutiva ' +
                  substViva.getString('numero') +
                  ' já possui lançamento ' +
                  (statusLancSubst || 'ativo') +
                  ' (R$ ' +
                  lancSubst[0].getFloat('valor_total') +
                  ') — cancelado é estado final, nada criado/reativado.',
              )
              receitaTransferidaInfo = { status: 'ja_existia', substitutiva_id: substViva.id }
            } else {
              // 3. Espelha o lançamento da original (mesma coleção/campos do existente)
              let lancOrig = null
              const lancOrigRecs = $app.findRecordsByFilter(
                'accounting_invoices',
                'invoice_id = "' + invoice.id + '"',
                '-created',
                1,
                0,
              )
              if (lancOrigRecs && lancOrigRecs.length > 0) lancOrig = lancOrigRecs[0]
              const valorReceita = lancOrig
                ? lancOrig.getFloat('valor_total') || invoice.getFloat('valor')
                : invoice.getFloat('valor')
              if (!valorReceita || valorReceita <= 0) {
                console.error(
                  '[SUBSTITUTIVA][RECEITA_TRANSFERIDA] valor da receita zerado/ausente na fatura ' +
                    (invoice.getString('numero') || invoice.id) +
                    ' — transferência NÃO realizada.',
                )
              } else {
                const accCol = $app.findCollectionByNameOrId('accounting_invoices')
                const novoLanc = new Record(accCol)
                const hojeIso = new Date().toISOString()
                novoLanc.set(
                  'data_emissao',
                  lancOrig && lancOrig.getString('data_emissao')
                    ? lancOrig.getString('data_emissao')
                    : hojeIso.slice(0, 10),
                )
                novoLanc.set(
                  'competencia',
                  lancOrig && lancOrig.getString('competencia')
                    ? lancOrig.getString('competencia')
                    : hojeIso.slice(0, 7),
                )
                novoLanc.set(
                  'tipo',
                  lancOrig && lancOrig.getString('tipo')
                    ? lancOrig.getString('tipo')
                    : invoice.getString('tipo') || 'servico',
                )
                novoLanc.set(
                  'numero_nota',
                  substViva.getString('numero_nfse') || substViva.getString('numero') || '',
                )
                novoLanc.set(
                  'cliente',
                  lancOrig && lancOrig.getString('cliente')
                    ? lancOrig.getString('cliente')
                    : invoice.getString('cliente') || '',
                )
                novoLanc.set('valor_total', valorReceita)
                novoLanc.set(
                  'observacao',
                  'Receita transferida da NFS-e original ' +
                    (invoice.getString('numero') || invoice.id) +
                    ' cancelada — substitutiva ' +
                    (substViva.getString('numero') || substViva.id),
                )
                novoLanc.set('origem_lancamento', 'sistema')
                novoLanc.set('status_lancamento', 'ativo')
                novoLanc.set('invoice_id', substViva.id)
                $app.save(novoLanc)
                // Estado financeiro da substitutiva passa a refletir a receita recebida
                substViva.set('lancamento_financeiro_auto', true)
                substViva.set(
                  'financeiro_status_detalhe',
                  'Receita transferida da NFS-e original ' +
                    (invoice.getString('numero') || invoice.id) +
                    ' cancelada — lançamento criado automaticamente no cancelamento.',
                )
                let histSubstTransf = []
                try {
                  const rawHST = substViva.getString('historico_status')
                  if (rawHST) histSubstTransf = JSON.parse(rawHST)
                } catch (_) {}
                if (!Array.isArray(histSubstTransf)) histSubstTransf = []
                histSubstTransf.unshift({
                  data: hojeIso,
                  usuario: e.auth ? e.auth.id : 'sistema',
                  usuario_nome: userNome || 'Cancelamento Fiscal',
                  status_anterior: 'sem receita própria',
                  novo_status: 'receita transferida',
                  motivo:
                    'Receita de R$ ' +
                    valorReceita.toFixed(2) +
                    ' transferida da NFS-e original ' +
                    (invoice.getString('numero') || invoice.id) +
                    ' (cancelada) para esta fatura substitutiva.',
                })
                substViva.set('historico_status', JSON.stringify(histSubstTransf.slice(0, 30)))
                $app.save(substViva)
                receitaTransferidaInfo = {
                  status: 'transferida',
                  valor: valorReceita,
                  substitutiva_id: substViva.id,
                  lancamento_id: novoLanc.id,
                }
                console.log(
                  '[SUBSTITUTIVA][RECEITA_TRANSFERIDA] receita R$ ' +
                    valorReceita +
                    ' transferida da fatura ' +
                    (invoice.getString('numero') || invoice.id) +
                    ' (cancelada) para a substitutiva ' +
                    substViva.getString('numero') +
                    ' — lançamento id ' +
                    novoLanc.id,
                )
              }
            }
          }
        } catch (errTransf) {
          console.error(
            '[SUBSTITUTIVA][RECEITA_TRANSFERIDA] FALHA ao transferir receita para a substitutiva: ' +
              String(errTransf && errTransf.message ? errTransf.message : errTransf),
          )
        }
      }

      return e.json(200, {
        ok: true,
        message:
          isBipartida && isIndividualPart
            ? `Nota individual (${isServico ? 'NFS-e Serviços' : 'NF-e Materiais'}) cancelada com sucesso! A outra nota do par permanece ativa.`
            : 'Nota fiscal cancelada com sucesso junto à SEFAZ/Prefeitura!',
        fatura_id: invoice ? invoice.id : null,
        numero_fatura: invoice ? invoice.getString('numero') : targetCancelRef,
        ref_cancelada: targetCancelRef,
        is_individual: isBipartida && isIndividualPart,
        status: finalInvoiceStatus,
        status_provedor: respData?.status || 'cancelado',
        detalhes: respData,
      })
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro interno ao processar cancelamento fiscal: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)

// POST /backend/v1/fiscal/nfe/{numero_provedor}/cce — Carta de Correção Eletrônica (NF-e modelo 55)
routerAdd(
  'POST',
  '/backend/v1/fiscal/nfe/{numero_provedor}/cce',
  (e) => {
    try {
      const numProvedorParam = (e.request.pathValue('numero_provedor') || '').trim()
      if (!numProvedorParam) {
        return e.json(400, { ok: false, error: 'Identificador da nota no provedor é obrigatório.' })
      }

      let body = {}
      try {
        body = e.requestInfo().body || {}
      } catch (_) {}
      const correcao = (body.correcao || body.texto || '').trim()
      if (!correcao || correcao.length < 15) {
        return e.json(400, {
          ok: false,
          error:
            'O texto da Carta de Correção (CC-e) deve conter no mínimo 15 caracteres (exigência do leiaute SEFAZ).',
        })
      }
      if (correcao.length > 1000) {
        return e.json(400, {
          ok: false,
          error: 'O texto da Carta de Correção não pode ultrapassar 1000 caracteres.',
        })
      }

      // 1. Localizar fatura
      let invoice = null
      try {
        invoice = $app.findFirstRecordByData('invoices', 'numero_provedor', numProvedorParam)
      } catch (_) {
        try {
          invoice = $app.findFirstRecordByData('invoices', 'id', numProvedorParam)
        } catch (_) {
          try {
            invoice = $app.findFirstRecordByData('invoices', 'numero', numProvedorParam)
          } catch (_) {}
        }
      }

      if (!invoice) {
        return e.json(404, {
          ok: false,
          error: 'Fatura com número no provedor "' + numProvedorParam + '" não foi localizada.',
        })
      }

      const invoiceNumProvedor = invoice.getString('numero_provedor') || numProvedorParam
      const isServico =
        invoice.getString('tipo') === 'servico' || invoiceNumProvedor.indexOf('NFS') >= 0

      // NFS-e de São Paulo não adota CC-e
      if (isServico) {
        return e.json(400, {
          ok: false,
          error:
            'A Prefeitura de São Paulo não adota Carta de Correção (CC-e) para NFS-e. Para corrigir erros em serviços de SP, é necessário cancelar e emitir nova nota.',
        })
      }

      // 2. Configurações fiscais
      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {}

      const ambiente = fs ? fs.getString('ambiente') || 'homologacao' : 'homologacao'
      const isProducao = String(ambiente).toLowerCase() === 'producao'
      const token = fs
        ? isProducao
          ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
          : (fs.getString('token_homologacao_focus') || '').trim()
        : ''

      if (!token) {
        return e.json(400, {
          ok: false,
          error: 'Token da Focus NFe não está configurado em Configurações > Fiscal.',
        })
      }

      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'
      const authStr = token + ':'
      let basicCredentials = ''
      if (typeof btoa === 'function') {
        basicCredentials = btoa(authStr)
      } else if (typeof Buffer !== 'undefined') {
        basicCredentials = Buffer.from(authStr).toString('base64')
      } else {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
        let i = 0
        while (i < authStr.length) {
          const c1 = authStr.charCodeAt(i++)
          const c2 = authStr.charCodeAt(i++)
          const c3 = authStr.charCodeAt(i++)
          const e1 = c1 >> 2
          const e2 = ((c1 & 3) << 4) | (c2 >> 4)
          const e3 = isNaN(c2) ? 64 : ((c2 & 15) << 2) | (c3 >> 6)
          const e4 = isNaN(c2) || isNaN(c3) ? 64 : c3 & 63
          basicCredentials +=
            chars.charAt(e1) + chars.charAt(e2) + chars.charAt(e3) + chars.charAt(e4)
        }
      }
      const authHeader = 'Basic ' + basicCredentials

      // Endpoint Focus: POST /v2/nfe/{ref}/carta_correcao com { correcao: "texto" }
      const endpoint = '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '/carta_correcao'
      const ccePayload = { correcao: correcao }

      console.log(
        '[route_fiscal_operations] Enviando CC-e:',
        baseUrl + endpoint,
        'Texto:',
        correcao,
      )
      let resFocus = null
      try {
        resFocus = $http.send({
          url: baseUrl + endpoint,
          method: 'POST',
          body: JSON.stringify(ccePayload),
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (CC-e NFe)',
          },
          timeout: 30,
        })
      } catch (netErr) {
        return e.json(500, {
          ok: false,
          error: 'Falha de rede ao conectar com a Focus NFe para CC-e: ' + String(netErr),
        })
      }

      let respData = null
      try {
        respData = JSON.parse(resFocus.raw)
      } catch (_) {
        respData = resFocus.json || {}
      }

      const statusCode = resFocus.statusCode
      console.log(
        '[route_fiscal_operations] CC-e response HTTP:',
        statusCode,
        'Raw:',
        String(resFocus.raw).substring(0, 400),
      )

      const isSuccess = statusCode === 200 || statusCode === 201 || statusCode === 202
      if (!isSuccess) {
        let erroMsg =
          respData?.mensagem_sefaz ||
          respData?.mensagem ||
          respData?.error ||
          'Erro no envio da Carta de Correção'
        if (respData?.erros && Array.isArray(respData.erros)) {
          erroMsg +=
            ' — ' +
            respData.erros
              .map((er) => (typeof er === 'string' ? er : er.mensagem || JSON.stringify(er)))
              .join('; ')
        }
        return e.json(400, {
          ok: false,
          error:
            'Focus NFe/SEFAZ recusou a Carta de Correção (HTTP ' + statusCode + '): ' + erroMsg,
          detalhes: respData,
        })
      }

      // Gravar histórico
      let existingHistory = []
      try {
        const rawHistory = invoice.getString('historico_status')
        if (rawHistory) existingHistory = JSON.parse(rawHistory)
      } catch (_) {}
      if (!Array.isArray(existingHistory)) existingHistory = []

      const userNome = e.auth
        ? e.auth.getString('name') || e.auth.getString('email')
        : 'Operador Fiscal'
      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: e.auth ? e.auth.id : 'sistema',
        usuario_nome: userNome,
        status_anterior: invoice.getString('status') || 'Emitida',
        novo_status: invoice.getString('status') || 'Emitida',
        motivo: `Carta de Correção (CC-e) registrada na SEFAZ via Focus NFe (${ambiente}): "${correcao}". Status: ${respData?.status || 'registrado'}.`,
      })

      invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
      invoice.set(
        'observacoes',
        (invoice.getString('observacoes') || '') +
          ` | CC-e emitida em ${new Date().toISOString()}: ${correcao}`,
      )
      $app.save(invoice)

      return e.json(200, {
        ok: true,
        message: 'Carta de Correção (CC-e) transmitida e registrada com sucesso na SEFAZ!',
        fatura_id: invoice.id,
        numero_fatura: invoice.getString('numero'),
        status_provedor: respData?.status || 'autorizado',
        detalhes: respData,
      })
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Erro interno ao emitir Carta de Correção: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)

// GET /backend/v1/fiscal/nfe/{numero_provedor}/xml — Download do XML oficial da nota
routerAdd('GET', '/backend/v1/fiscal/nfe/{numero_provedor}/xml', (e) => {
  try {
    const numProvedorParam = (e.request.pathValue('numero_provedor') || '').trim()
    if (!numProvedorParam) {
      return e.string(400, 'Identificador da nota no provedor é obrigatório.')
    }

    let invoice = null
    try {
      invoice = $app.findFirstRecordByData('invoices', 'numero_provedor', numProvedorParam)
    } catch (_) {
      try {
        invoice = $app.findFirstRecordByData('invoices', 'id', numProvedorParam)
      } catch (_) {
        try {
          invoice = $app.findFirstRecordByData('invoices', 'numero', numProvedorParam)
        } catch (_) {}
      }
    }

    const invoiceNumProvedor = invoice
      ? invoice.getString('numero_provedor') || numProvedorParam
      : numProvedorParam
    const isServico = invoice
      ? invoice.getString('tipo') === 'servico' || invoiceNumProvedor.indexOf('NFS') >= 0
      : false

    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    const ambiente = fs ? fs.getString('ambiente') || 'homologacao' : 'homologacao'
    const isProducao = String(ambiente).toLowerCase() === 'producao'
    const token = fs
      ? isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()
      : ''

    if (!token) {
      return e.string(400, 'Token da Focus NFe não configurado.')
    }

    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const authStr = token + ':'
    let basicCredentials = ''
    if (typeof btoa === 'function') {
      basicCredentials = btoa(authStr)
    } else if (typeof Buffer !== 'undefined') {
      basicCredentials = Buffer.from(authStr).toString('base64')
    } else {
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
      let i = 0
      while (i < authStr.length) {
        const c1 = authStr.charCodeAt(i++)
        const c2 = authStr.charCodeAt(i++)
        const c3 = authStr.charCodeAt(i++)
        const e1 = c1 >> 2
        const e2 = ((c1 & 3) << 4) | (c2 >> 4)
        const e3 = isNaN(c2) ? 64 : ((c2 & 15) << 2) | (c3 >> 6)
        const e4 = isNaN(c2) || isNaN(c3) ? 64 : c3 & 63
        basicCredentials +=
          chars.charAt(e1) + chars.charAt(e2) + chars.charAt(e3) + chars.charAt(e4)
      }
    }
    const authHeader = 'Basic ' + basicCredentials

    // Endpoints Focus para XML:
    // NF-e: /v2/nfe/{ref}.xml ou /v2/nfe/{ref}/xml
    // NFS-e: /v2/nfse/{ref}.xml ou /v2/nfse/{ref}/xml
    const xmlCandidates = isServico
      ? [
          '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor) + '.xml',
          '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor) + '/xml',
        ]
      : [
          '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '.xml',
          '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '/xml',
          '/v2/nfe/' + encodeURIComponent(invoiceNumProvedor) + '?completa=1',
        ]

    for (let k = 0; k < xmlCandidates.length; k++) {
      const endpoint = xmlCandidates[k]
      try {
        const resFocus = $http.send({
          url: baseUrl + endpoint,
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/xml, text/xml, application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (XML NFe)',
          },
          timeout: 20,
        })

        if (resFocus.statusCode === 200 && resFocus.raw) {
          const rawContent = String(resFocus.raw)
          if (rawContent.indexOf('<') >= 0 && rawContent.indexOf('xml') >= 0) {
            e.response
              .header()
              .set('Content-Disposition', 'attachment; filename="' + invoiceNumProvedor + '.xml"')
            return e.blob(200, 'application/xml', resFocus.raw)
          }
          // Se veio JSON com caminho_xml
          try {
            const j = JSON.parse(rawContent)
            if (j.caminho_xml_nota_fiscal || j.caminho_xml) {
              const xmlUrl = baseUrl + (j.caminho_xml_nota_fiscal || j.caminho_xml)
              return e.redirect(302, xmlUrl)
            }
          } catch (_) {}
        }
      } catch (_) {}
    }

    return e.html(
      404,
      '<html><body style="font-family:sans-serif;padding:30px;text-align:center;">' +
        '<h3 style="color:#b91c1c;">XML Não Disponível</h3>' +
        '<p>O XML da nota fiscal "' +
        invoiceNumProvedor +
        '" ainda não foi gerado ou a nota não está autorizada na SEFAZ.</p>' +
        '</body></html>',
    )
  } catch (err) {
    return e.string(500, 'Erro ao obter XML da nota: ' + String(err))
  }
})

// POST /backend/v1/fiscal/nfe/{numero_provedor}/reenviar-email
// Item 3: Reenvio manual e controlado de PDF da nota fiscal ao cliente via SMTP próprio (Configurações > E-mail)
routerAdd(
  'POST',
  '/backend/v1/fiscal/nfe/{numero_provedor}/reenviar-email',
  (e) => {
    try {
      const numProvedorParam = (e.request.pathValue('numero_provedor') || '').trim()
      if (!numProvedorParam) {
        return e.json(400, { ok: false, error: 'Identificador da nota fiscal é obrigatório.' })
      }

      let body = {}
      try {
        body = e.requestInfo().body || {}
      } catch (_) {}

      // 1. Localizar a fatura
      let invoice = null
      try {
        invoice = $app.findFirstRecordByData('invoices', 'numero_provedor', numProvedorParam)
      } catch (_) {
        try {
          invoice = $app.findFirstRecordByData('invoices', 'id', numProvedorParam)
        } catch (_) {
          try {
            invoice = $app.findFirstRecordByData('invoices', 'numero', numProvedorParam)
          } catch (_) {}
        }
      }

      // Se numProvedorParam for uma ref que está no histórico ou split de uma fatura
      if (!invoice) {
        try {
          const matchingInvoices = $app.findRecordsByFilter(
            'invoices',
            `numero_provedor ~ '${numProvedorParam}' || observacoes ~ '${numProvedorParam}' || historico_status ~ '${numProvedorParam}'`,
            '-created',
            1,
          )
          if (matchingInvoices && matchingInvoices.length > 0) {
            invoice = matchingInvoices[0]
          }
        } catch (_) {}
      }

      // 2. Determinar destinatários (cliente) — suporta até 5 e-mails simultâneos
      let cliente = null
      let explicitTarget = (body.email || body.target_email || '').trim()
      let clienteNome = ''

      if (invoice) {
        const clienteId = invoice.getString('cliente_id')
        if (clienteId) {
          try {
            cliente = $app.findRecordById('customers', clienteId)
          } catch (_) {}
        }
      }

      // Lista de todos os e-mails válidos do cliente para envio de notas
      const allRecipientEmails = []

      // Se o usuário passou e-mail(s) explícito(s) no modal (pode ser separado por vírgula ou ponto-e-vírgula)
      if (explicitTarget) {
        const parts = explicitTarget.split(/[,;\n]+/)
        for (let p = 0; p < parts.length; p++) {
          const em = parts[p].trim()
          if (em && em.includes('@') && !allRecipientEmails.includes(em)) {
            allRecipientEmails.push(em)
          }
        }
      }

      if (cliente) {
        clienteNome =
          cliente.getString('razao_social') ||
          cliente.getString('nome_razao') ||
          cliente.getString('nome_fantasia') ||
          ''

        // Se nenhum e-mail foi passado no body, coletar os e-mails de nota do cliente
        if (allRecipientEmails.length === 0) {
          const candidateFields = [
            'nota_email',
            'nota_email_2',
            'nota_email_3',
            'nota_email_4',
            'nota_email_5',
            'email',
            'email_xml',
            'email_financeiro',
          ]
          for (let f = 0; f < candidateFields.length; f++) {
            const val = (cliente.getString(candidateFields[f]) || '').trim()
            if (val && val.includes('@') && !allRecipientEmails.includes(val)) {
              allRecipientEmails.push(val)
            }
          }
        } else {
          // Se passou um target explicitamente mas há emails secundários cadastrados nota_email_2..5,
          // podemos checar se o body enviou apenas 1 e enriquecer com os demais se desejado
          const extraFields = ['nota_email_2', 'nota_email_3', 'nota_email_4', 'nota_email_5']
          for (let f = 0; f < extraFields.length; f++) {
            const val = (cliente.getString(extraFields[f]) || '').trim()
            if (val && val.includes('@') && !allRecipientEmails.includes(val)) {
              allRecipientEmails.push(val)
            }
          }
        }
      }

      if (allRecipientEmails.length === 0) {
        return e.json(400, {
          ok: false,
          error:
            'Nenhum e-mail de envio válido foi encontrado no cadastro do cliente nem informado na requisição. Verifique o cadastro do cliente em Clientes.',
        })
      }

      const primaryEmail = allRecipientEmails[0]
      const ccEmails = allRecipientEmails.slice(1)

      // 3. Obter configurações do SMTP próprio
      let smtpRec = null
      try {
        smtpRec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
      } catch (_) {
        return e.json(400, {
          ok: false,
          error:
            'Configurações de SMTP não encontradas. Configure o servidor em Configurações > E-mail.',
        })
      }

      if (!smtpRec.getBool('active')) {
        return e.json(400, {
          ok: false,
          error:
            'O serviço de e-mail SMTP está desativado no sistema. Ative-o em Configurações > E-mail.',
        })
      }

      const host = (smtpRec.getString('host') || '').trim()
      const port = smtpRec.getInt('port') || 587
      const username = (smtpRec.getString('username') || '').trim()
      const password = (smtpRec.getString('password') || '').trim()
      const security = (smtpRec.getString('security') || 'TLS').toUpperCase()
      const senderName = (smtpRec.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA').trim()
      const senderEmail = (smtpRec.getString('sender_email') || username).trim()

      if (!host || !username || !password) {
        return e.json(400, {
          ok: false,
          error:
            'Configurações de SMTP incompletas (host, usuário ou senha ausente). Verifique Configurações > E-mail.',
        })
      }

      // 4. Obter link direto ou URL pública do PDF da nota (Focus NFe)
      const isServico =
        numProvedorParam.indexOf('_SRV_') >= 0 ||
        numProvedorParam.indexOf('NFS') >= 0 ||
        (invoice &&
          invoice.getString('tipo') === 'servico' &&
          numProvedorParam.indexOf('_PRD_') < 0)

      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {}

      const ambiente = fs ? fs.getString('ambiente') || 'homologacao' : 'homologacao'
      const isProducao = String(ambiente).toLowerCase() === 'producao'
      const token = fs
        ? isProducao
          ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
          : (fs.getString('token_homologacao_focus') || '').trim()
        : ''

      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'

      let authHeader = ''
      if (token) {
        const authStr = token + ':'
        let encoded = ''
        if (typeof btoa === 'function') {
          encoded = btoa(authStr)
        } else if (typeof Buffer !== 'undefined') {
          encoded = Buffer.from(authStr).toString('base64')
        } else {
          const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
          let i = 0
          while (i < authStr.length) {
            const chr1 = authStr.charCodeAt(i++)
            const chr2 = authStr.charCodeAt(i++)
            const chr3 = authStr.charCodeAt(i++)
            const enc1 = chr1 >> 2
            const enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
            const enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
            const enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
            encoded +=
              chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
          }
        }
        authHeader = 'Basic ' + encoded
      }

      // Consultar status e URL do PDF na Focus
      let directDanfeUrl = ''
      let numeroNotaFocus = ''
      if (token) {
        const ep = isServico
          ? '/v2/nfse/' + encodeURIComponent(numProvedorParam) + '?completa=1'
          : '/v2/nfe/' + encodeURIComponent(numProvedorParam) + '?completa=1'
        try {
          const rFocus = $http.send({
            url: baseUrl + ep,
            method: 'GET',
            headers: {
              Authorization: authHeader,
              Accept: 'application/json',
              'User-Agent': 'RD-Gestao-ERP/1.0 (Email Resend Check)',
            },
            timeout: 15,
          })
          if (rFocus.statusCode === 200) {
            let jData = null
            try {
              jData = JSON.parse(rFocus.raw)
            } catch (_) {
              jData = rFocus.json || {}
            }
            if (jData) {
              numeroNotaFocus = jData.numero || jData.numero_nfe || jData.numero_nfse || ''
              if (jData.url_danfse && String(jData.url_danfse).startsWith('http')) {
                directDanfeUrl = jData.url_danfse
              } else if (jData.caminho_danfe) {
                directDanfeUrl = jData.caminho_danfe.startsWith('http')
                  ? jData.caminho_danfe
                  : baseUrl + jData.caminho_danfe
              } else if (jData.url_danfe && String(jData.url_danfe).startsWith('http')) {
                directDanfeUrl = jData.url_danfe
              } else if (jData.url && String(jData.url).startsWith('http')) {
                directDanfeUrl = jData.url
              }
            }
          }
        } catch (_) {}
      }

      // Link público de fallback através do proxy interno
      const appHost = 'https://preview.goskip.app'
      const fallbackDanfeUrl =
        directDanfeUrl ||
        `${appHost}/backend/v1/fiscal/nfe/${encodeURIComponent(numProvedorParam)}/danfe`

      const tipoDocNome = isServico ? 'NFS-e (Serviços)' : 'NF-e (Materiais)'
      const numNotaStr = numeroNotaFocus ? `nº ${numeroNotaFocus}` : `ref. ${numProvedorParam}`
      const subject = `Documento Fiscal ${tipoDocNome} ${numNotaStr} — RD Engenharia e Segurança`

      // ---- Bloco "processo" (pedido do cliente): mensagem de abertura + dados do processo ----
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

      // Emitente: nome pelo qual o cliente conhece a empresa (texto exato pedido pelo usuário;
      // a razão social legal em fiscal_settings permanece intocada — é dado da NFS-e)
      const emitenteNome = 'RDE de Almeida Engenharia e Segurança'

      // Cliente: razão social e nome fantasia (mesma regra de exibição de Propostas & Contratos)
      let razaoSocial = ''
      let nomeFantasia = ''
      let clienteIdProc = invoice
        ? invoice.getString('cliente') || invoice.getString('cliente_id')
        : ''
      if (clienteIdProc && !cliente) {
        try {
          cliente = $app.findRecordById('customers', clienteIdProc)
        } catch (_) {}
      }
      if (cliente) {
        razaoSocial = (
          cliente.getString('nome_razao') ||
          cliente.getString('razao_social') ||
          ''
        ).trim()
        nomeFantasia = (cliente.getString('nome_fantasia') || '').trim()
        if (!clienteIdProc) clienteIdProc = cliente.id
      }

      // Unidade: endereço de execução da fatura; fallback = endereço principal do cliente
      let unidadeNome = ''
      if (invoice) {
        const enderecoIdProc = invoice.getString('endereco_execucao')
        if (enderecoIdProc) {
          try {
            unidadeNome = (
              $app.findRecordById('client_addresses', enderecoIdProc).getString('nome_unidade') ||
              ''
            ).trim()
          } catch (_) {}
        }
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

      // Proposta de origem: número e assunto/título (link direto, via contrato, ou observações)
      let propNumero = ''
      let propTitulo = ''
      if (invoice) {
        // Fatura filha (desdobramento): dados de processo ficam na fatura-mãe
        let faturaProc = invoice
        const faturaPaiId = invoice.getString('fatura_pai')
        if (faturaPaiId) {
          try {
            faturaProc = $app.findRecordById('invoices', faturaPaiId)
          } catch (_) {}
        }
        const propIdProc =
          faturaProc.getString('link_proposta') || invoice.getString('link_proposta')
        if (propIdProc) {
          try {
            const propostaProc = $app.findRecordById('proposals', propIdProc)
            propNumero = (propostaProc.getString('numero') || '').trim()
            propTitulo = (propostaProc.getString('descricao') || '').trim()
          } catch (_) {}
        }
        if (!propNumero) {
          const contratoIdProc =
            faturaProc.getString('contrato_id') || invoice.getString('contrato_id')
          if (contratoIdProc) {
            try {
              const contr = $app.findRecordById('contracts', contratoIdProc)
              const pidContr = contr.getString('link_proposta') || contr.getString('proposta')
              if (pidContr) {
                try {
                  const propostaProc = $app.findRecordById('proposals', pidContr)
                  propNumero = (propostaProc.getString('numero') || '').trim()
                  propTitulo = (propostaProc.getString('descricao') || '').trim()
                } catch (_) {}
              }
            } catch (_) {}
          }
        }
        if (!propNumero) {
          // Fallback: "Referente à Proposta Comercial PRP-258/26 — TÍTULO" nas observações (da fatura ou da mãe)
          const obsProc = String(
            (invoice.getString('observacoes') || '') +
              ' ' +
              (faturaProc.getString('observacoes') || ''),
          )
          const mObs = obsProc.match(/Proposta(?:\s+Comercial)?\s+([A-Za-z0-9.\-\/]+)/i)
          if (mObs) {
            propNumero = mObs[1]
            const mTit = obsProc.match(/—\s*([^|\n\r]+)/)
            if (mTit) propTitulo = mTit[1].trim()
          }
        }
      }

      const valorTotalProc = invoice ? invoice.getFloat('valor') : 0

      // Vencimentos: duplicatas_json; fallback pagamento_parcelas_json; fallback vencimento único
      const linhasVenc = []
      if (invoice) {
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
      }
      if (linhasVenc.length === 0 && invoice) {
        try {
          const pars = JSON.parse(invoice.getString('pagamento_parcelas_json') || '[]')
          if (Array.isArray(pars)) {
            for (let i = 0; 0 === 0 && i < pars.length; i++) {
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
      if (linhasVenc.length === 0 && invoice) {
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

      const htmlBody = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 620px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">
          ${blocoProcesso}
          <p style="font-size: 14px; line-height: 1.6;">
            Disponibilizamos o documento fiscal eletrônico (${tipoDocNome}) emitido pela <strong>RD Engenharia e Segurança</strong>.
          </p>
          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
            <p style="margin: 0 0 6px; font-size: 13px;"><strong>Tipo de Documento:</strong> ${tipoDocNome}</p>
            ${numeroNotaFocus ? `<p style="margin: 0 0 6px; font-size: 13px;"><strong>Número da Nota:</strong> ${numeroNotaFocus}</p>` : ''}
            <p style="margin: 0 0 6px; font-size: 13px;"><strong>Referência:</strong> ${numProvedorParam}</p>
            ${invoice ? `<p style="margin: 0; font-size: 13px;"><strong>Fatura RD:</strong> ${invoice.getString('numero')}</p>` : ''}
          </div>
          <div style="text-align: center; margin: 28px 0;">
            <a href="${fallbackDanfeUrl}" target="_blank" style="display: inline-block; padding: 12px 28px; background-color: #0f766e; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 14px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
              Visualizar / Baixar PDF da Nota Fiscal
            </a>
          </div>
          <p style="font-size: 12px; color: #64748b; line-height: 1.5;">
            Caso o botão acima não abra, você também pode copiar e colar o link a seguir no seu navegador:<br/>
            <a href="${fallbackDanfeUrl}" style="color: #0f766e; word-break: break-all;">${fallbackDanfeUrl}</a>
          </p>
          <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
          <p style="font-size: 11px; color: #94a3b8; margin: 0;">
            RD ENGENHARIA E SEGURANÇA LTDA &bull; CNPJ 38.309.845/0001-40<br/>
            E-mail enviado automaticamente pelo sistema corporativo de gestão.
          </p>
        </div>
      `

      // Disparar via MailClient com as credenciais do email_settings
      const originalSettings = $app.settings().clone()
      const settings = $app.settings()
      settings.smtp.enabled = true
      settings.smtp.host = host
      settings.smtp.port = port
      settings.smtp.username = username
      settings.smtp.password = password
      settings.smtp.authMethod = 'PLAIN'
      settings.smtp.tls = security === 'SSL' || port === 465

      if (senderEmail) settings.meta.senderAddress = senderEmail
      if (senderName) settings.meta.senderName = senderName

      try {
        const mailClient = $app.newMailClient()
        const message = new MailerMessage({
          from: {
            address: senderEmail || username,
            name: senderName || 'RD ENGENHARIA E SEGURANÇA',
          },
          to: [{ address: primaryEmail }],
          cc: ccEmails.map((em) => ({ address: em })),
          subject: subject,
          html: htmlBody,
        })
        mailClient.send(message)
      } finally {
        $app.settings().merge(originalSettings)
      }

      // Registrar o reenvio no histórico da fatura se ela existir
      if (invoice) {
        let existingHistory = []
        try {
          const rawHist = invoice.getString('historico_status')
          if (rawHist) existingHistory = JSON.parse(rawHist)
        } catch (_) {}
        if (!Array.isArray(existingHistory)) existingHistory = []

        const userNome = e.auth ? e.auth.getString('name') || e.auth.getString('email') : 'Usuário'

        const destinatariosStr = allRecipientEmails.join(', ')
        existingHistory.unshift({
          data: new Date().toISOString(),
          usuario: e.auth ? e.auth.id : 'sistema',
          usuario_nome: userNome,
          status_anterior: invoice.getString('status') || 'Emitida',
          novo_status: invoice.getString('status') || 'Emitida',
          motivo: `PDF da nota fiscal (${tipoDocNome} ${numNotaStr}) reenviado com sucesso para o cliente nos e-mails [${destinatariosStr}] via SMTP próprio.`,
        })

        invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
        $app.save(invoice)
      }

      const destinatariosStr = allRecipientEmails.join(', ')
      return e.json(200, {
        ok: true,
        message: `PDF da nota fiscal enviado com sucesso para ${destinatariosStr} via servidor SMTP configurado!`,
        destinatario: primaryEmail,
        destinatarios: allRecipientEmails,
        copia_oculta_ou_cc: ccEmails,
        tipo_documento: tipoDocNome,
        numero_nota: numeroNotaFocus,
        referencia: numProvedorParam,
        url_pdf: fallbackDanfeUrl,
      })
    } catch (err) {
      return e.json(500, {
        ok: false,
        error: 'Falha ao enviar e-mail com PDF da nota fiscal: ' + String(err),
      })
    }
  },
  $apis.requireAuth(),
)
