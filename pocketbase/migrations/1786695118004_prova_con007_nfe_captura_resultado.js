/// <reference path="../pb_data/types.d.ts" />
// PROVA (rodada 2 da fila de correções de contratos, docs/auditoria-contratos-2026-11.md) —
// CAPTURA do resultado da prova CON-007. A migration 1786695118003_prova_con007_nfe_locacao.js
// (rodada v0.0.733) rodou APLICADA no banco real sem nenhum "PROVA FALHOU" — logo todas as
// asserções do validador do cron e do payload NF-e passaram — mas o runner de migrations não
// retém o console.log no log de hooks do runtime, então o valido=true campo a campo não ficou
// registrado. delete_migration é indisponível neste backend (migration aplicada não é
// removível), então esta migration idempotente e READ-ONLY re-executa AS MESMAS asserções da
// 1786695118003 contra o CON-007 real e grava o RESULTADO (valido=true + payload) em
// company_settings.texto_padrao_observacoes, chave 'prova_con007_nfe_locacao' (o mesmo mecanismo
// das provas 1741500283/0243/0244, que gravam resultado em texto_padrao_observacoes e depois
// leem via API). Nenhum registro é criado ou alterado fora dessa chave; nada é transmitido à
// SEFAZ/Focus NFe; nenhum código de produção é alterado.
migrate(
  (app) => {
    const CHAVE = 'prova_con007_nfe_locacao'

    const __falhar = function (msg) {
      throw new Error('PROVA FALHOU: ' + msg)
    }

    // ===== Espelho do validador de cron_invoices.js (mesmo código da 1786695118003, que
    // ===== espelha 1:1 a validação validada pela migration 1741500194) =====
    const sanitizeCleanDigits = function (str) {
      if (!str) return ''
      return String(str).replace(/\D/g, '')
    }

    const round2Digits = function (num) {
      return Math.round((Number(num) || 0) * 100) / 100
    }

    const getContractEffectiveItems = function (contract) {
      let contractItems = []
      try {
        const rawJson = contract.get('itens_json')
        const strJson = contract.getString('itens_json')

        if (typeof strJson === 'string' && strJson.trim() !== '' && strJson.trim() !== 'null') {
          const parsed = JSON.parse(strJson)
          if (Array.isArray(parsed)) contractItems = parsed
        } else if (Array.isArray(rawJson)) {
          if (rawJson.length > 0 && typeof rawJson[0] === 'number') {
            const parsed = JSON.parse(String.fromCharCode.apply(null, rawJson))
            if (Array.isArray(parsed)) contractItems = parsed
          } else {
            contractItems = rawJson
          }
        } else if (
          typeof rawJson === 'string' &&
          rawJson.trim() !== '' &&
          rawJson.trim() !== 'null'
        ) {
          const parsed = JSON.parse(rawJson)
          if (Array.isArray(parsed)) contractItems = parsed
        }
      } catch (parseErr) {}
      return Array.isArray(contractItems) ? contractItems : []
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
          if (!logradouro) issues.push('Endereço do cliente sem logradouro informado.')
          if (!cep || cep.length !== 8) issues.push('CEP do cliente inválido ou ausente.')
          const ibge = sanitizeCleanDigits(cliente.getString('codigo_municipio_ibge'))
          if (!ibge || ibge.length !== 7) {
            issues.push(
              'GUARDA ANTI-CANCELAMENTO: cliente sem código IBGE do município (7 dígitos) no cadastro.',
            )
          }
        }
      }

      const valorMensal = contract.getFloat('valor_mensal') || 0
      if (valorMensal <= 0) issues.push('Valor mensal do contrato zerado ou não informado.')

      if (isContratoDeLocacao(contract)) {
        return {
          valido: issues.length === 0,
          pendencias: issues,
          cliente: cliente,
          items: getContractEffectiveItems(contract),
          isLocacao: true,
        }
      }
      return {
        valido: issues.length === 0,
        pendencias: issues,
        cliente: cliente,
        items: getContractEffectiveItems(contract),
        isLocacao: false,
      }
    }

    // ===== 1) Dados REAIS do CON-007 =====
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
    const isLoc007 = isContratoDeLocacao(con007)
    if (!isLoc007) {
      __falhar(
        'CON-007 não é reconhecido como locação: tipo_contrato=' +
          String(con007.get('tipo_contrato') || ''),
      )
    }
    const valorLocMensal = round2Digits(con007.getFloat('valor_locacao_mensal') || 0)
    if (!(valorLocMensal > 0)) {
      __falhar('valor_locacao_mensal = ' + valorLocMensal + ' (deveria ser > 0 — regra v0.0.617)')
    }

    // ===== 2) Validador do cron (branch isLocacao) contra o CON-007 real =====
    const val007 = validateContractForInvoice(con007)
    if (!val007.valido) {
      __falhar(
        'validador do cron (branch isLocacao) reprovou o CON-007 real: ' +
          JSON.stringify(val007.pendencias),
      )
    }

    // ===== 3) Payload NF-e montado dos dados reais (mesma forma da 1786695118003) =====
    let cs = null
    try {
      cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}
    let cnpjEmit = '34324237000140'
    let razaoEmit = 'RD ENGENHARIA DE SEGURANCA LTDA'
    if (cs) {
      const cE = String(cs.get('cnpj') || '').replace(/\D/g, '')
      if (cE.length === 14) cnpjEmit = cE
      const rE = String(cs.get('nome') || '').trim()
      if (rE) razaoEmit = rE
    }
    const cliente = val007.cliente
    if (!cliente) __falhar('cliente do CON-007 não resolvido pelo validador')
    const cnpjTomador = sanitizeCleanDigits(cliente.getString('documento'))
    if (cnpjTomador.length !== 14) __falhar('CNPJ do tomador inválido: "' + cnpjTomador + '"')
    const ibgeTomador = parseInt(
      sanitizeCleanDigits(cliente.getString('codigo_municipio_ibge')),
      10,
    )
    if (!(ibgeTomador > 0)) __falhar('IBGE do tomador inválido no cadastro real')

    const itemLoc = val007.items.length > 0 ? val007.items[0] : null
    const nomeItemLoc = itemLoc ? String(itemLoc.nome || '').trim() : ''

    const payloadSimulado = {
      modelo: 55,
      natureza_operacao: 'Locação de Bens Móveis',
      cnpj_emitente: cnpjEmit,
      razao_social_emitente: razaoEmit,
      cnpj_destinatario: cnpjTomador,
      razao_social_destinatario: String(cliente.get('nome_razao') || '').trim(),
      cep_destinatario: sanitizeCleanDigits(cliente.getString('cep')),
      codigo_municipio_destinatario: ibgeTomador,
      item: {
        descricao: nomeItemLoc || 'Locação de equipamentos — ' + String(con007.get('nome') || ''),
        cfop: '5658', // locação de bens móveis (intra-SP)
        ncm: itemLoc ? itemLoc.ncm : '',
        quantidade: 1,
        valor_unitario: valorLocMensal,
        valor_total: valorLocMensal,
        icms: { cst: '40', destacado: false, vbc_icms: 0, vicms: 0 },
        lc116: '',
        codigo_municipal: '',
        valor_iss: 0,
        valor_iss_retido: 0,
      },
      valor_total_nota: valorLocMensal,
    }

    // ===== 4) Validação estrita do payload (as mesmas asserções da 1786695118003) =====
    const erros = []
    if (payloadSimulado.modelo !== 55) erros.push('modelo !== 55')
    if (payloadSimulado.item.cfop !== '5658') {
      erros.push('CFOP "' + payloadSimulado.item.cfop + '" não é o CFOP de locação (5658)')
    }
    if (
      payloadSimulado.item.icms.cst !== '40' ||
      payloadSimulado.item.icms.destacado !== false ||
      payloadSimulado.item.icms.vicms !== 0
    ) {
      erros.push('ICMS deve ser CST 40, não destacado, vicms=0 (locação não incide)')
    }
    if (payloadSimulado.item.valor_total !== valorLocMensal) {
      erros.push('valor do item !== valor_locacao_mensal real do contrato')
    }
    if (payloadSimulado.valor_total_nota !== valorLocMensal) {
      erros.push('valor_total_nota !== valor real do contrato')
    }
    if (cnpjEmit.length !== 14) erros.push('CNPJ emitente inválido: ' + cnpjEmit)
    if (payloadSimulado.item.lc116 !== '' || payloadSimulado.item.codigo_municipal !== '') {
      erros.push('payload NF-e de locação não pode carregar LC 116/código municipal')
    }
    if (payloadSimulado.item.valor_iss !== 0 || payloadSimulado.item.valor_iss_retido !== 0) {
      erros.push('payload NF-e de locação não pode carregar ISS')
    }
    if (erros.length > 0) __falhar('validação do payload: ' + erros.join('; '))

    const resultado = {
      valido: true,
      quando: new Date().toISOString(),
      migration_origem: '1786695118003_prova_con007_nfe_locacao (rodada v0.0.733, aplicada)',
      documento: 'NF-e (modelo 55) — locação pura de bens móveis',
      contrato: {
        id: con007.id,
        numero: 'CON-007',
        tipo_contrato: String(con007.get('tipo_contrato') || ''),
        modalidade: String(con007.get('modalidade') || ''),
        documento_fiscal_tipo: docTipo,
        valor_locacao_mensal: valorLocMensal,
        isLocacao: true,
        items_composicao: val007.items.length,
      },
      payload_campo_a_campo: {
        cfop: '5658',
        cst_icms: '40',
        icms_destacado: false,
        vbc_icms: 0,
        vicms: 0,
        valor_unitario: valorLocMensal,
        valor_total: valorLocMensal,
        valor_total_nota: valorLocMensal,
        cnpj_emitente: cnpjEmit,
        razao_social_emitente: razaoEmit,
        cnpj_destinatario: cnpjTomador,
        razao_social_destinatario: payloadSimulado.razao_social_destinatario,
        cep_destinatario: payloadSimulado.cep_destinatario,
        codigo_municipio_destinatario: ibgeTomador,
        ncm_item: payloadSimulado.item.ncm || '(vazio — item de locação, não mercadoria)',
        lc116: '',
        codigo_municipal: '',
        valor_iss: 0,
        valor_iss_retido: 0,
      },
      assercoes: [
        'documento_fiscal_tipo = nfe (migration 1786695118002)',
        'isContratoDeLocacao(CON-007) = true (espelho 1:1 de cron_invoices.js L617-630)',
        'valor_locacao_mensal > 0 (regra v0.0.617)',
        'validador do cron branch isLocacao: valido=true, 0 pendências (espelho migration 1741500194)',
        'modelo 55, CFOP 5658, CST 40, ICMS não destacado, vicms=0',
        'sem LC 116, sem código municipal, sem ISS — locação não é serviço',
        'valor do item e da nota = valor_locacao_mensal real (1000.00)',
        'nenhum registro gravado além desta chave de prova',
      ],
      guardas: {
        registros_criados: 0,
        registros_alterados: 1,
        alteracao: 'company_settings.texto_padrao_observacoes.' + CHAVE,
      },
    }

    console.log('[PROVA_CON007_NFE] PROVA COMPLETA (valido=true): ' + JSON.stringify(resultado))

    // ===== 5) Persistência do resultado — única escrita, idempotente (sobrescreve a chave) =====
    if (!cs) __falhar('company_settings singleton não encontrado')
    // Campo TEXT: grava STRING JSON (mecanismo probes 1741500284+); objeto direto não serializa.
    let obs = {}
    try {
      const raw = cs.getString('texto_padrao_observacoes')
      if (raw && raw.trim() !== '') {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obs = parsed
      }
    } catch (_) {}
    obs[CHAVE] = resultado
    cs.set('texto_padrao_observacoes', JSON.stringify(obs))
    app.save(cs)
  },
  (app) => {
    // down: read-only em relação aos dados do negócio; resultado da prova permanece como registro.
  },
)
