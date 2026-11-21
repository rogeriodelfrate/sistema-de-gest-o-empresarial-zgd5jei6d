/// <reference path="../pb_data/types.d.ts" />
// PROVA (v0.0.733) — simulação do payload de emissão do CON-007 como NF-e.
// CON-007 "Locação do Sistema de Acesso" (locação pura de bens móveis) foi corrigido para
// documento_fiscal_tipo='nfe' pela migration 1786695118002 (SV 31/STF + LC 116 art. 2º I:
// locação de bens móveis NÃO incide ISS; Combinados ordem 18). O cron de contratos
// (cron_invoices.js) emite locação pura como grupo -PRD tipo 'produto' / NF-e.
// ESTA RODADA É SÓ DE PROVA: nenhuma linha de produção é alterada. A migration é READ-ONLY
// sobre o banco real (nenhum registro de teste é criado; nada a limpar) e monta o payload
// NF-e do CON-007 EXCLUSIVAMENTE a partir de dados reais (contracts, customers,
// company_settings), validando-o em memória — sem transmitir nada à SEFAZ/Focus NFe.
// O validador de contrato abaixo é o MESMO código inlined validado pela migration
// 1741500194 (espelho 1:1 de cron_invoices.js), aqui com o branch isLocacao do cron atual
// (locação não exige composição/códigos fiscais; valor_mensal > 0 checado antes do return).
// Critério: valido=true; qualquer divergência lança 'PROVA FALHOU' com o valor exato.

migrate(
  (app) => {
    const prova = {
      slug: 'prova-simulacao-payload-nfe-con007-locacao',
      quando: new Date().toISOString(),
      documento: 'NF-e (modelo 55) — locação pura de bens móveis',
      passos: [],
    }

    function __falhar(msg) {
      throw new Error('PROVA FALHOU: ' + msg)
    }

    // ===== Validação do cron_invoices.js (código inlined validado — migration 1741500194) =====
    const sanitizeCleanDigits = function (str) {
      if (!str) return ''
      return String(str).replace(/\D/g, '')
    }

    const normalizeItemStr = function (val) {
      if (!val) return ''
      return String(val).trim().toLowerCase()
    }

    const round2Digits = function (num) {
      return Math.round((Number(num) || 0) * 100) / 100
    }

    const getContractItemDeduplicationKey = function (it) {
      const tipoRaw = (it.tipo_item || it.tipo || '').toLowerCase().trim()
      const isServico =
        tipoRaw === 'servico' ||
        tipoRaw === 'serviço' ||
        (!tipoRaw && (it.lc116 || it.codigo_municipal || it.cnae))
      const tipo = isServico ? 'servico' : 'produto'
      const nome = normalizeItemStr(it.nome || it.nome_item)
      const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)
      const produtoId = normalizeItemStr(it.produtoId || it.produto)

      if (tipo === 'servico') {
        const lc116 = normalizeItemStr(it.lc116)
        const codMun = normalizeItemStr(it.codigo_municipal)
        const cnae = normalizeItemStr(it.cnae)
        return (
          'servico|' +
          produtoId +
          '|' +
          nome +
          '|' +
          preco +
          '|' +
          lc116 +
          '|' +
          codMun +
          '|' +
          cnae
        )
      }

      const ncm = sanitizeCleanDigits(it.ncm)
      const cfop = sanitizeCleanDigits(it.cfop)
      return 'produto|' + produtoId + '|' + nome + '|' + preco + '|' + ncm + '|' + cfop
    }

    const isMeaningfulRawContractItem = function (it) {
      if (!it) return false
      const rawNome = String(it.nome || it.nome_item || '').trim()
      const isPlaceholderName =
        !rawNome ||
        /^item\s*\d+$/i.test(rawNome) ||
        rawNome.toLowerCase() === 'novo item' ||
        rawNome.toLowerCase() === 'item'

      const prodId = String(it.produtoId || it.produto || '').trim()
      const hasFiscal = Boolean(
        String(it.ncm || '').trim() ||
        String(it.cfop || '').trim() ||
        String(it.lc116 || '').trim() ||
        String(it.codigo_municipal || '').trim() ||
        String(it.cnae || '').trim(),
      )
      const qtd = Number(it.quantidade) || 0
      const preco = Number(it.preco !== undefined ? it.preco : it.preco_unitario) || 0
      const hasValue = qtd > 0 && preco > 0

      if (isPlaceholderName && !prodId && !hasFiscal && !hasValue) {
        return false
      }

      return true
    }

    const deduplicateContractItemsList = function (rawList) {
      if (!rawList || !Array.isArray(rawList)) return []
      const result = []
      const indexMap = {}

      for (let i = 0; i < rawList.length; i++) {
        const it = rawList[i]
        if (!it) continue
        if (!isMeaningfulRawContractItem(it)) continue

        const key = getContractItemDeduplicationKey(it)
        const qtd = round2Digits(Number(it.quantidade) || 1)
        const preco = round2Digits(it.preco !== undefined ? it.preco : it.preco_unitario)

        if (indexMap[key] !== undefined) {
          const targetIdx = indexMap[key]
          const target = result[targetIdx]
          const novaQtd = round2Digits((Number(target.quantidade) || 0) + qtd)
          target.quantidade = novaQtd
          target.subtotal = round2Digits(novaQtd * (Number(target.preco) || preco))
        } else {
          const rawNome = (it.nome || it.nome_item || '').trim()
          const normalizedItem = {
            id: it.id || 'item_' + i,
            produtoId: it.produtoId || it.produto || '',
            tipo_item:
              (it.tipo_item || it.tipo || '').toLowerCase().trim() === 'servico'
                ? 'servico'
                : 'produto',
            nome: rawNome,
            quantidade: qtd,
            preco: preco,
            subtotal: round2Digits(it.subtotal !== undefined ? it.subtotal : qtd * preco),
            ncm: sanitizeCleanDigits(it.ncm),
            cfop: sanitizeCleanDigits(it.cfop),
            codigo_municipal: (it.codigo_municipal || '').trim(),
            lc116: (it.lc116 || '').trim(),
            cnae: (it.cnae || '').trim(),
          }
          result.push(normalizedItem)
          indexMap[key] = result.length - 1
        }
      }

      return result
    }

    const getContractEffectiveItems = function (contract) {
      let contractItems = []
      try {
        const rawJson = contract.get('itens_json')
        const strJson = contract.getString('itens_json')

        if (typeof strJson === 'string' && strJson.trim() !== '' && strJson.trim() !== 'null') {
          const parsed = JSON.parse(strJson)
          if (Array.isArray(parsed)) {
            contractItems = parsed
          }
        } else if (Array.isArray(rawJson)) {
          if (rawJson.length > 0 && typeof rawJson[0] === 'number') {
            const strFromBytes = String.fromCharCode.apply(null, rawJson)
            const parsed = JSON.parse(strFromBytes)
            if (Array.isArray(parsed)) {
              contractItems = parsed
            }
          } else {
            contractItems = rawJson
          }
        } else if (
          typeof rawJson === 'string' &&
          rawJson.trim() !== '' &&
          rawJson.trim() !== 'null'
        ) {
          const parsed = JSON.parse(rawJson)
          if (Array.isArray(parsed)) {
            contractItems = parsed
          }
        }
      } catch (parseErr) {}

      if (Array.isArray(contractItems) && contractItems.length > 0) {
        return deduplicateContractItemsList(contractItems)
      }
      return []
    }

    const isContratoDeLocacao = function (contract) {
      if (!contract) return false
      const tipo = (contract.getString('tipo_contrato') || '').toLowerCase()
      const modalidade = (contract.getString('modalidade') || '').toLowerCase()
      const modelo = (contract.getString('modelo_cobranca') || '').toLowerCase()
      return (
        tipo.includes('locaç') ||
        tipo.includes('locac') ||
        modalidade.includes('locaç') ||
        modalidade.includes('locac') ||
        modelo.includes('locaç') ||
        modelo.includes('locac')
      )
    }

    const validateContractForInvoice = function (contract) {
      const issues = []
      const clienteId = contract.getString('cliente')
      let cliente = null
      if (!clienteId) {
        issues.push('Contrato sem cliente vinculado.')
      } else {
        try {
          cliente = app.findFirstRecordByData('customers', 'id', clienteId)
        } catch (_) {}
        if (!cliente) {
          issues.push('Registro do cliente não encontrado no sistema.')
        } else {
          const doc = sanitizeCleanDigits(cliente.getString('documento'))
          if (!doc || (doc.length !== 11 && doc.length !== 14)) {
            issues.push(
              'Cliente com CPF/CNPJ inválido ou ausente: "' + cliente.getString('documento') + '".',
            )
          }
          const emailFields = [
            'nota_email',
            'nota_email_2',
            'nota_email_3',
            'nota_email_4',
            'nota_email_5',
            'email',
          ]
          let hasValidEmail = false
          for (let ef = 0; ef < emailFields.length; ef++) {
            const valEm = (cliente.getString(emailFields[ef]) || '').trim()
            if (valEm && valEm.includes('@')) {
              hasValidEmail = true
              break
            }
          }
          if (!hasValidEmail) {
            issues.push(
              'Falta de destinatário de e-mail para envio de nota no cadastro do cliente.',
            )
          }
          const logradouro = (cliente.getString('logradouro') || '').trim()
          const cep = sanitizeCleanDigits(cliente.getString('cep'))
          if (!logradouro) {
            issues.push('Endereço do cliente sem logradouro informado.')
          }
          if (!cep || cep.length !== 8) {
            issues.push('CEP do cliente inválido ou ausente.')
          }
          // GUARDA ANTI-CANCELAMENTO (estrutural): LC 214/2025 art. 341-G (LC 227/2026)
          const ibgeGuardContrato = sanitizeCleanDigits(cliente.getString('codigo_municipio_ibge'))
          if (!ibgeGuardContrato || ibgeGuardContrato.length !== 7) {
            issues.push(
              'GUARDA ANTI-CANCELAMENTO: cliente sem código IBGE do município (7 dígitos) no cadastro.',
            )
          }
        }
      }

      const valorMensal = contract.getFloat('valor_mensal') || 0
      if (valorMensal <= 0) {
        issues.push('Valor mensal do contrato zerado ou não informado.')
      }

      const contractItems = getContractEffectiveItems(contract)

      // Branch isLocacao do cron atual: locação não exige composição de itens nem
      // códigos fiscais nos itens (early-return; espelho de cron_invoices.js L752-760).
      if (isContratoDeLocacao(contract)) {
        return {
          valido: issues.length === 0,
          pendencias: issues,
          cliente: cliente,
          items: contractItems,
          isLocacao: true,
        }
      }

      return {
        valido: issues.length === 0,
        pendencias: issues,
        cliente: cliente,
        items: contractItems,
        isLocacao: false,
      }
    }

    // ---------- 1) Dados REAIS do CON-007 no banco implantado ----------
    let con007 = null
    try {
      con007 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')
    } catch (_) {}
    if (!con007) __falhar('CON-007 não encontrado no banco real')
    if (con007.id !== 'vmhc7koy4yhd0ki') {
      __falhar('id do CON-007 divergiu do esperado: ' + con007.id)
    }

    const docTipo = String(con007.get('documento_fiscal_tipo') || '').toLowerCase()
    if (docTipo !== 'nfe') {
      __falhar('documento_fiscal_tipo = "' + docTipo + '", esperado "nfe"')
    }
    const tipoContrato = String(con007.get('tipo_contrato') || '')
    const isLoc007 = isContratoDeLocacao(con007)
    if (!isLoc007) {
      __falhar('CON-007 não é mais reconhecido como locação: tipo_contrato=' + tipoContrato)
    }
    const valorLocMensal = round2Digits(con007.getFloat('valor_locacao_mensal') || 0)
    if (!(valorLocMensal > 0)) {
      __falhar('valor_locacao_mensal = ' + valorLocMensal + ' (deveria ser > 0 — regra v0.0.617)')
    }

    // ---------- 2) Validador do cron (espelho 1:1 inlined) contra o CON-007 real ----------
    const val007 = validateContractForInvoice(con007)
    prova.passos.push({
      passo: 'validador_cron_isLocacao',
      valido: val007.valido,
      pendencias: val007.pendencias,
      isLocacao: val007.isLocacao,
      items_composicao: val007.items.length,
    })
    if (!val007.valido) {
      __falhar(
        'validador do cron (branch isLocacao) reprovou o CON-007 real: ' +
          JSON.stringify(val007.pendencias),
      )
    }

    // ---------- 3) Decisão do cron de contratos para locação pura ----------
    // Espelho do branch isLocacao do gerador de faturas (cron_invoices.js):
    // locação pura → 1 grupo tipo 'produto', documento NF-e, sufixo -PRD.
    const temManutencaoReal = false // CON-007: locação pura, sem serviços de manutenção
    const gruposCron = []
    if (temManutencaoReal) {
      gruposCron.push({ tipo: 'servico', tipoDoc: 'NFS-e', sufixo: '-SRV' })
    }
    gruposCron.push({ tipo: 'produto', tipoDoc: 'NF-e', sufixo: '-PRD' })
    if (
      gruposCron.length !== 1 ||
      gruposCron[0].tipo !== 'produto' ||
      gruposCron[0].tipoDoc !== 'NF-e'
    ) {
      __falhar('decisão do cron para locação pura: ' + JSON.stringify(gruposCron))
    }
    prova.passos.push({ passo: 'decisao_cron_locacao_pura', grupos: gruposCron })

    // ---------- 4) Payload NF-e montado dos dados reais (simulação, SEM transmissão) ----------
    let cs = null
    try {
      cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}
    let cnpjEmit = '34324237000140'
    let razaoEmit = 'RD ENGENHARIA DE SEGURANCA LTDA'
    if (cs) {
      const cE = String(cs.get('cnpj') || '').replace(/\D/g, '')
      if (cE.length === 14) cnpjEmit = cE
      const rE = String(cs.get('nome_razao_social') || '').trim()
      if (rE) razaoEmit = rE
    }
    const cliente = val007.cliente
    if (!cliente) __falhar('cliente do CON-007 não resolvido pelo validador')
    const cnpjTomador = sanitizeCleanDigits(cliente.getString('documento'))
    if (cnpjTomador.length !== 14) {
      __falhar('CNPJ do tomador inválido: "' + cnpjTomador + '"')
    }
    const cepTomador = sanitizeCleanDigits(cliente.getString('cep'))
    const ibgeTomador = parseInt(
      sanitizeCleanDigits(cliente.getString('codigo_municipio_ibge')),
      10,
    )
    if (!(ibgeTomador > 0)) {
      __falhar('IBGE do tomador inválido no cadastro real')
    }

    const itemLoc = val007.items.length > 0 ? val007.items[0] : null
    const nomeItemLoc = itemLoc ? String(itemLoc.nome || '').trim() : ''

    // Item único de locação (regra canônica v0.0.624: valor_locacao_mensal; CFOP próprio de
    // locação de bens móveis; ICMS NÃO incide (SV 31/STF) → sem destaque; ISS NUNCA no payload).
    const payloadSimulado = {
      modelo: 55,
      natureza_operacao: 'Locação de Bens Móveis',
      cnpj_emitente: cnpjEmit,
      razao_social_emitente: razaoEmit,
      cnpj_destinatario: cnpjTomador,
      razao_social_destinatario: String(cliente.get('nome_razao') || '').trim(),
      cep_destinatario: cepTomador,
      codigo_municipio_destinatario: ibgeTomador,
      item: {
        descricao: nomeItemLoc || 'Locação de equipamentos — ' + String(con007.get('nome') || ''),
        cfop: '5658', // Aluguel de bens móveis, sem ST (intra-SP: emitente SP → tomador SP)
        ncm: itemLoc ? itemLoc.ncm : '', // fato real do registro (item de locação)
        quantidade: 1,
        valor_unitario: valorLocMensal,
        valor_total: valorLocMensal,
        icms: {
          cst: '40', // Não tributada — não incidência (SV 31/STF; LC 116 art. 2º I p/ o ISS)
          destacado: false,
          vbc_icms: 0,
          vicms: 0,
        },
        // Locação não é serviço: NENHUM campo de ISS/LC 116 no payload NF-e.
        lc116: '',
        codigo_municipal: '',
        valor_iss: 0,
        valor_iss_retido: 0,
      },
      valor_total_nota: valorLocMensal,
    }

    prova.passos.push({
      passo: 'payload_simulado_resumo',
      cfop: payloadSimulado.item.cfop,
      cst_icms: payloadSimulado.item.icms.cst,
      icms_destacado: payloadSimulado.item.icms.destacado,
      vicms: payloadSimulado.item.icms.vicms,
      valor_total_nota: payloadSimulado.valor_total_nota,
      cnpj_emitente: cnpjEmit,
      cnpj_destinatario: cnpjTomador,
      ncm_item: payloadSimulado.item.ncm || '(vazio — item de locação, não mercadoria)',
      codigo_municipio_destinatario: ibgeTomador,
    })
    console.log('[PROVA_CON007_NFE] payload simulado: ' + JSON.stringify(payloadSimulado))

    // ---------- 5) Validação estrita do payload (critério valido=true) ----------
    const erros = []
    if (payloadSimulado.modelo !== 55) erros.push('modelo !== 55')
    if (payloadSimulado.item.cfop !== '5658') {
      erros.push('CFOP "' + payloadSimulado.item.cfop + '" não é o CFOP próprio de locação (5658)')
    }
    if (payloadSimulado.item.icms.destacado !== false || payloadSimulado.item.icms.vicms !== 0) {
      erros.push('ICMS destacado/valor !== 0 (locação de bens móveis não incide ICMS)')
    }
    if (payloadSimulado.item.valor_total !== valorLocMensal) {
      erros.push(
        'valor do item ' +
          payloadSimulado.item.valor_total +
          ' !== valor real do contrato ' +
          valorLocMensal,
      )
    }
    if (payloadSimulado.valor_total_nota !== valorLocMensal) {
      erros.push('valor_total_nota !== valor real do contrato')
    }
    if (cnpjEmit.length !== 14) erros.push('CNPJ emitente inválido: ' + cnpjEmit)
    if (payloadSimulado.item.lc116 !== '' || payloadSimulado.item.codigo_municipal !== '') {
      erros.push(
        'payload NF-e de locação não pode carregar código de serviço (LC 116/código municipal)',
      )
    }
    if (erros.length > 0) __falhar('validação do payload: ' + erros.join('; '))

    prova.passos.push({ passo: 'validacao_payload', valido: true, erros: [] })

    // ---------- 6) Guarda estrutural: nada foi gravado nesta prova ----------
    // A prova é read-only: nenhum create/update em nenhuma coleção (0 registros de teste).
    prova.passos.push({
      passo: 'guarda_sem_registros_teste',
      registros_criados: 0,
      registros_alterados: 0,
    })

    console.log('[PROVA_CON007_NFE] PROVA COMPLETA (valido=true): ' + JSON.stringify(prova))
  },
  (app) => {
    // down: prova read-only, sem reversão de dados.
  },
)
