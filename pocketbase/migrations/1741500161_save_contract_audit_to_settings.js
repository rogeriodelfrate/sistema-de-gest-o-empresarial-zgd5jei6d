// pocketbase/migrations/1741500161_save_contract_audit_to_settings.js
// Salva o relatório de conferência de todos os contratos em company_settings (campo audit_contratos_json)
// para que possamos ler ou validar formalmente.

migrate((app) => {
  const sanitizeCleanDigits = function (str) {
    if (!str) return ''
    return String(str).replace(/\D/g, '')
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
          issues.push('Falta de destinatário de e-mail para envio de nota no cadastro do cliente.')
        }
        const logradouro = (cliente.getString('logradouro') || '').trim()
        const cep = sanitizeCleanDigits(cliente.getString('cep'))
        if (!logradouro) {
          issues.push('Endereço do cliente sem logradouro informado.')
        }
        if (!cep || cep.length !== 8) {
          issues.push('CEP do cliente inválido ou ausente.')
        }
      }
    }

    const valorMensal = contract.getFloat('valor_mensal') || 0
    if (valorMensal <= 0) {
      issues.push('Valor mensal do contrato zerado ou não informado.')
    }

    let contractItems = []
    try {
      const rawJson = contract.get('itens_json')
      if (rawJson) {
        if (Array.isArray(rawJson)) {
          contractItems = rawJson
        } else if (typeof rawJson === 'string') {
          contractItems = JSON.parse(rawJson)
        }
      }
    } catch (_) {
      issues.push('Erro ao decodificar a lista de itens do contrato (itens_json inválido).')
    }

    if (contractItems.length === 0) {
      issues.push('Nenhum item vinculado à composição do contrato.')
    } else {
      for (let k = 0; k < contractItems.length; k++) {
        const it = contractItems[k]
        const itNome = it?.nome || `Item ${k + 1}`
        const tipoItem = (it?.tipo_item || it?.tipo || '').toLowerCase()
        const isServico = tipoItem === 'servico' || (!tipoItem && (it.lc116 || it.codigo_municipal))
        const isProduto = tipoItem === 'produto' || (!tipoItem && it.ncm)

        if (!isServico && !isProduto) {
          issues.push(`Item "${itNome}": tipo indefinido (precisa ser produto/locação ou serviço).`)
        }
        if (isServico) {
          const codMun = (it.codigo_municipal || '').trim()
          const lc116 = (it.lc116 || '').trim()
          if (!codMun && !lc116) {
            issues.push(`Item de serviço "${itNome}" sem Código Municipal nem LC 116.`)
          }
        }
        if (isProduto) {
          const ncm = sanitizeCleanDigits(it.ncm)
          const cfop = sanitizeCleanDigits(it.cfop)
          if (!ncm || ncm.length < 4) {
            issues.push(`Item de material/locação "${itNome}" sem NCM fiscal válido.`)
          }
          if (!cfop || cfop.length < 4) {
            issues.push(`Item de material/locação "${itNome}" sem CFOP cadastrado.`)
          }
        }
      }
    }

    return {
      valido: issues.length === 0,
      pendencias: issues,
      cliente: cliente,
      items: contractItems,
    }
  }

  const allContracts = app.findRecordsByFilter('contracts', '', 'numero', 200, 0)
  const auditReport = []

  for (let i = 0; i < allContracts.length; i++) {
    const c = allContracts[i]
    const val = validateContractForInvoice(c)
    auditReport.push({
      numero: c.getString('numero'),
      nome: c.getString('nome'),
      cliente: val.cliente
        ? val.cliente.getString('nome_razao') || val.cliente.getString('nome_fantasia')
        : 'Sem cliente',
      valido: val.valido,
      pendencias: val.pendencias,
      status: c.getString('status'),
      recorrente: c.getBool('recorrente'),
      automatico: c.getBool('automatico'),
      dia_referencia: c.getInt('dia_referencia') || c.getInt('dia_emissao') || 1,
      valor_mensal: c.getFloat('valor_mensal'),
    })
  }

  // Tentar salvar na collection fiscal_settings ou company_settings observacoes
  let fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
  if (fs) {
    fs.set(
      'numeracao_avancada_info',
      JSON.stringify({
        data_auditoria: new Date().toISOString(),
        total: auditReport.length,
        aptos: auditReport.filter((r) => r.valido).length,
        com_pendencias: auditReport.filter((r) => !r.valido).length,
        contratos: auditReport,
      }),
    )
    app.save(fs)
  }
})
