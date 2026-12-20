// pocketbase/hooks/invoice_cascade.js
// Regra estrutural de cascata entre faturas-mãe e faturas-filhas (desdobradas ou recebíveis de parcelas)
// Requisitos do usuário:
// 1. DELETE de fatura-mãe:
//    - Se qualquer filha tiver pagamento registrado (status === 'Paga' || status === 'Parcialmente Paga' ||
//      status_produto === 'Pago' || status_servico === 'Pago'), BLOQUEAR a exclusão da mãe com HTTP 400
//      e mensagem clara em português indicando quais parcelas/filhas estão pagas.
//    - Caso nenhuma filha esteja paga: excluir todas as filhas na mesma operação (com itens vinculados).
// 2. UPDATE de fatura-mãe quando cancelada ou estornada (status === 'Cancelada' ou estorno para 'Rascunho'):
//    - Se status novo for 'Cancelada':
//      - Se houver filha paga, BLOQUEAR o cancelamento da mãe com HTTP 400 avisando as parcelas pagas.
//      - Se não houver filha paga, propagar 'Cancelada' para todas as filhas com histórico registrado.
// 3. Funções e variáveis são mantidas inline dentro de cada callback para compatibilidade estrita com o pool de JSVM do PocketBase.

/**
 * Hook de exclusão (DELETE) de invoices
 */
onRecordDeleteRequest((e) => {
  if (e.record.collection().name !== 'invoices') {
    e.next()
    return
  }

  // Função auxiliar inline para verificar pagamento
  const checkIsPaid = (rec) => {
    if (!rec) return false
    const st = String(rec.getString('status') || '').trim()
    const stProd = String(rec.getString('status_produto') || '').trim()
    const stSrv = String(rec.getString('status_servico') || '').trim()
    if (st === 'Paga' || st === 'Parcialmente Paga') return true
    if (stProd === 'Pago' || stSrv === 'Pago') return true
    const dpProd = rec.getString('data_pagamento_produto')
    const dpSrv = rec.getString('data_pagamento_servico')
    if (dpProd || dpSrv) return true
    return false
  }

  const invoiceId = e.record.id

  // 1. Verificar se a fatura a ser excluída possui faturas filhas (fatura_pai = invoiceId)
  let childInvoices = []
  try {
    childInvoices = $app.findRecordsByFilter(
      'invoices',
      `fatura_pai = "${invoiceId}"`,
      '-created',
      500,
      0,
    )
  } catch (errFind) {
    childInvoices = []
  }

  if (!childInvoices || childInvoices.length === 0) {
    e.next()
    return
  }

  // 2. Verificar se alguma filha está paga
  const paidChildren = []
  for (let i = 0; i < childInvoices.length; i++) {
    const child = childInvoices[i]
    if (checkIsPaid(child)) {
      const num = child.getString('numero') || child.id
      const val = child.getFloat('valor') || 0
      paidChildren.push(`parcela/filha ${num} (R$ ${val.toFixed(2)})`)
    }
  }

  if (paidChildren.length > 0) {
    throw new BadRequestError(
      `Exclusão bloqueada: a fatura-mãe possui ${paidChildren.length} parcela(s)/filha(s) com pagamento já registrado: ${paidChildren.join(', ')}. Estorne o pagamento antes de excluir.`,
    )
  }

  // 3. Nenhuma filha está paga: excluir todas as filhas em cascata
  for (let i = 0; i < childInvoices.length; i++) {
    const child = childInvoices[i]
    // Limpar fatura_pai antes do delete para que o hook do filho não re-busque netos
    child.set('fatura_pai', '')
    $app.save(child)

    // Excluir itens da fatura filha
    try {
      const items = $app.findRecordsByFilter('invoice_items', `fatura = "${child.id}"`, '', 100, 0)
      for (let j = 0; j < items.length; j++) {
        $app.delete(items[j])
      }
    } catch (_) {}

    $app.delete(child)
    console.log(
      `[invoice_cascade] Fatura filha ${child.id} (${child.getString('numero')}) excluída em cascata da mãe ${invoiceId}.`,
    )
  }

  e.next()
}, 'invoices')

/**
 * Hook de criação (CREATE) de invoices:
 * REGRA PERMANENTE DO USUÁRIO:
 * Recebimentos e desdobramentos (-PRD/-SRV ou parcelas com fatura_pai)
 * SÓ podem nascer DEPOIS que a nota fiscal do respectivo bloco estiver AUTORIZADA.
 * Recusa a criação de desdobramento/filho se a fatura_pai não tiver a nota do bloco autorizada ou se a nota ainda não foi emitida.
 */
onRecordCreateRequest((e) => {
  if (e.record.collection().name !== 'invoices') {
    e.next()
    return
  }

  const faturaPaiId = e.record.getString('fatura_pai')
  const notaDivisao = e.record.getString('nota_divisao')
  const num = e.record.getString('numero') || ''
  const isDesdobramento =
    Boolean(faturaPaiId) &&
    (notaDivisao === 'desdobrada_produto' ||
      notaDivisao === 'desdobrada_servico' ||
      num.endsWith('-PRD') ||
      num.endsWith('-SRV'))

  if (isDesdobramento) {
    let mother = null
    try {
      mother = $app.findRecordById('invoices', faturaPaiId)
    } catch (_) {
      mother = null
    }

    if (!mother) {
      throw new BadRequestError('Criação recusada: fatura-mãe vinculada não foi encontrada.')
    }

    const tipoFilho = e.record.getString('tipo') // 'produto' ou 'servico'
    const isProd =
      tipoFilho === 'produto' || notaDivisao === 'desdobrada_produto' || num.endsWith('-PRD')
    const isSrv =
      tipoFilho === 'servico' || notaDivisao === 'desdobrada_servico' || num.endsWith('-SRV')

    // PRÉ-GRAVAÇÃO FISCAL (fix REC-161): o desdobramento NOVO nasce ANTES da
    // emissão, como Rascunho aguardando a nota do bloco (lado fiscal 'Pendente').
    // Essa criação é LEGÍTIMA e não pode ser bloqueada — é o modelo CON-023
    // (proposta mista: mãe NF-e de materiais + filha NFS-e de serviços).
    // A regra do usuário segue valendo para RECEBIMENTOS/PARCELAS: fatura filha
    // SEM lado fiscal pendente (ou com provedor/status de emissão) só nasce
    // depois da nota do bloco autorizada.
    const motherProvedor = mother.getString('provedor') || ''
    const motherNumProvedor = mother.getString('numero_provedor') || ''
    const childNumProvedor = e.record.getString('numero_provedor') || ''
    const childStatus = e.record.getString('status') || ''
    const childStatusProd = e.record.getString('status_produto') || ''
    const childStatusSrv = e.record.getString('status_servico') || ''

    // Se o próprio registro está sendo criado no fluxo de emissão fiscal (status Emitida com numero_provedor/oficial preenchido), é permitido
    const isEmissaoFiscal =
      Boolean(childNumProvedor) ||
      childStatus === 'Emitida' ||
      childStatus === 'Paga' ||
      Boolean(e.record.getString('numero_nfe_oficial')) ||
      Boolean(e.record.getString('numero_rps'))

    // Pré-gravação fiscal: filho nasce SEM provedor, Rascunho, com o lado fiscal
    // do seu bloco em 'Pendente' (aguardando emissão) — igual à mãe REC-161.
    const isPreGravacaoFiscal =
      String(childStatus) === 'Rascunho' &&
      !String(childNumProvedor) &&
      (String(childStatusProd) === 'Pendente' || String(childStatusSrv) === 'Pendente')

    if (!isEmissaoFiscal && !isPreGravacaoFiscal) {
      // Bloqueia se a fatura mãe ainda não teve nota emitida/autorizada para o bloco
      const hasMotherEmission =
        Boolean(motherNumProvedor) &&
        motherNumProvedor !== 'manual' &&
        mother.getString('status') !== 'Rascunho'

      if (!hasMotherEmission) {
        throw new BadRequestError(
          `Criação de desdobramento (${num || (isProd ? 'Produto' : 'Serviço')}) recusada: a nota fiscal do bloco ainda não foi autorizada. Recebimentos só podem nascer após a autorização da nota fiscal correspondente.`,
        )
      }
    }
  }

  e.next()
}, 'invoices')

/**
 * Hook de atualização (UPDATE) de invoices:
 * Cancela ou reverte filhas quando a fatura-mãe for cancelada/revertida
 */
onRecordUpdateRequest((e) => {
  if (e.record.collection().name !== 'invoices') {
    e.next()
    return
  }

  const checkIsPaid = (rec) => {
    if (!rec) return false
    const st = String(rec.getString('status') || '').trim()
    const stProd = String(rec.getString('status_produto') || '').trim()
    const stSrv = String(rec.getString('status_servico') || '').trim()
    if (st === 'Paga' || st === 'Parcialmente Paga') return true
    if (stProd === 'Pago' || stSrv === 'Pago') return true
    const dpProd = rec.getString('data_pagamento_produto')
    const dpSrv = rec.getString('data_pagamento_servico')
    if (dpProd || dpSrv) return true
    return false
  }

  const invoiceId = e.record.id

  // Se este update já estiver marcado com flag de propagação na observação ou similar, evitar loop
  let original
  try {
    original = $app.findRecordById('invoices', invoiceId)
  } catch (_) {
    e.next()
    return
  }

  const oldStatus = original.getString('status')
  const newStatus = e.record.getString('status')

  // Se o status não mudou, nada a propagar
  if (oldStatus === newStatus) {
    e.next()
    return
  }

  // Verificar se possui filhas
  let childInvoices = []
  try {
    childInvoices = $app.findRecordsByFilter(
      'invoices',
      `fatura_pai = "${invoiceId}"`,
      '-created',
      500,
      0,
    )
  } catch (_) {
    childInvoices = []
  }

  if (!childInvoices || childInvoices.length === 0) {
    e.next()
    return
  }

  // CENÁRIO A: Cancelamento da fatura-mãe (status -> 'Cancelada')
  if (newStatus === 'Cancelada') {
    const paidChildren = []
    for (let i = 0; i < childInvoices.length; i++) {
      const child = childInvoices[i]
      if (checkIsPaid(child)) {
        const num = child.getString('numero') || child.id
        const val = child.getFloat('valor') || 0
        paidChildren.push(`${num} (R$ ${val.toFixed(2)})`)
      }
    }

    if (paidChildren.length > 0) {
      throw new BadRequestError(
        `Cancelamento bloqueado: a fatura-mãe possui parcela(s)/filha(s) já pagas (${paidChildren.join(', ')}). Estorne os pagamentos antes de cancelar a fatura-mãe.`,
      )
    }

    // Propagar cancelamento para todas as filhas
    const authUser = e.auth
    const usuarioNome = authUser
      ? authUser.getString('name') || authUser.getString('email')
      : 'Sistema'
    const usuarioId = authUser ? authUser.id : ''

    for (let i = 0; i < childInvoices.length; i++) {
      const child = childInvoices[i]
      const prevChildStatus = child.getString('status') || 'Rascunho'
      if (prevChildStatus === 'Cancelada') continue

      let hist = []
      try {
        hist = child.get('historico_status') || []
        if (!Array.isArray(hist)) hist = []
      } catch (_) {
        hist = []
      }

      hist.unshift({
        data: new Date().toISOString(),
        usuario: usuarioId,
        usuario_nome: usuarioNome,
        status_anterior: prevChildStatus,
        novo_status: 'Cancelada',
        motivo: `Cancelamento automático em cascata da fatura-mãe (${original.getString('numero') || invoiceId})`,
      })

      child.set('status', 'Cancelada')
      child.set('historico_status', hist)
      $app.save(child)
      console.log(
        `[invoice_cascade] Fatura filha ${child.id} (${child.getString('numero')}) cancelada em cascata da mãe ${invoiceId}.`,
      )
    }
  }

  // CENÁRIO B: Reversão/estorno de status da fatura-mãe para 'Rascunho'
  if (oldStatus === 'Emitida' && newStatus === 'Rascunho') {
    const authUser = e.auth
    const usuarioNome = authUser
      ? authUser.getString('name') || authUser.getString('email')
      : 'Sistema'
    const usuarioId = authUser ? authUser.id : ''

    for (let i = 0; i < childInvoices.length; i++) {
      const child = childInvoices[i]
      if (checkIsPaid(child)) continue // Não reverte filha paga

      const prevChildStatus = child.getString('status')
      if (prevChildStatus === 'Rascunho') continue

      let hist = []
      try {
        hist = child.get('historico_status') || []
        if (!Array.isArray(hist)) hist = []
      } catch (_) {
        hist = []
      }

      hist.unshift({
        data: new Date().toISOString(),
        usuario: usuarioId,
        usuario_nome: usuarioNome,
        status_anterior: prevChildStatus,
        novo_status: 'Rascunho',
        motivo: `Reversão automática em cascata da fatura-mãe (${original.getString('numero') || invoiceId})`,
      })

      child.set('status', 'Rascunho')
      child.set('historico_status', hist)
      $app.save(child)
    }
  }

  e.next()
}, 'invoices')
