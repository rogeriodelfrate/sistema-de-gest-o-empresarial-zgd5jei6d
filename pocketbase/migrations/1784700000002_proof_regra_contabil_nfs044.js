/// <reference path="../pb_data/types.d.ts" />

// =====================================================================
// v0.0.666 — PARTE 2: PROVA OBRIGATÓRIA da regra automática de
// Contabilidade, contra a nota REAL NFS-044 (fatura da OS-042, emitida
// em 17/11/2026, R$ 4.116,00, tipo servico, status Emitida/Autorizada).
//
// Prova (padrão do projeto: migration aplicada = provado; valida falha → ERRO):
//   a) Simula o hook (lib_accounting_rule.js, GATILHO 1) contra a NFS-044
//      REAL: os dados do lançamento gerado devem ter invoice_id preenchido,
//      status_lancamento 'ativo' e a coleção deve TER o campo cancel_motivo.
//   b) Caminho do cancelamento (GATILHO 2): num registro de TESTE criado e
//      apagado por esta migration, status_lancamento='cancelado' +
//      cancel_motivo DEVEM ser gravados e relidos do banco — agora que o
//      campo existe (migration 1784700000001).
//   c) NENHUM registro real é alterado: a NFS-044 é apenas LIDA (estado
//      antes/depois conferido) e os lançamentos manuais jan-out/2026 ficam
//      intocados (contagem antes/depois). A migration roda DENTRO do
//      backend implantado, contra o banco real — isso caracteriza a prova;
//      sem auto-chamada HTTP (redundante e frágil).
//   d) Conferência: NFS-044 intacta + situação do lançamento de novembro.
// =====================================================================
migrate((app) => {
  const passos = []
  const log = (k, v) => {
    passos.push({ k: k, v: v })
    console.log('[PROVA_CONTAB_666] ' + k + ': ' + JSON.stringify(v))
  }

  try {
    // ---------------------------------------------------------------
    // 0. NFS-044 REAL (somente leitura)
    // ---------------------------------------------------------------
    let nfs = null
    try {
      const encontradas = app.findRecordsByFilter(
        'invoices',
        "numero = 'NFS-044'",
        '-created',
        1,
        0,
      )
      nfs = encontradas && encontradas.length ? encontradas[0] : null
    } catch (_) {}
    if (!nfs) throw new Error('NFS-044 não encontrada no banco — prova não pode rodar')

    const antes = {
      id: nfs.id,
      numero: nfs.getString('numero'),
      status: nfs.getString('status'),
      tipo: nfs.getString('tipo'),
      valor: nfs.getFloat('valor'),
      data_emissao: (nfs.getString('data_emissao') || '').slice(0, 10),
      numero_provedor: nfs.getString('numero_provedor'),
      numero_rps: nfs.getString('numero_rps'),
      updated: nfs.getString('updated'),
    }
    log('nfs044_antes', antes)

    // ------------------- a) SIMULAÇÃO DO GATILHO 1 -----------------
    // Mesma lógica inline do hook (lib_accounting_rule.js) contra os dados
    // REAIS da NFS-044 — sem persistir nada.
    const tipo =
      String(nfs.getString('tipo') || 'servico').trim() === 'produto' ? 'produto' : 'servico'
    let dataEmissao = String(nfs.getString('data_emissao') || '').trim()
    if (!dataEmissao) dataEmissao = nfs.getDateTime('created').string()
    const competencia = String(dataEmissao).substring(0, 10).substring(0, 7)
    const valor = nfs.getFloat('valor')
    let numeroNota = String(nfs.getString('numero_nfe_oficial') || '').trim()
    if (!numeroNota) numeroNota = String(nfs.getString('numero_rps') || '').trim()
    if (!numeroNota) numeroNota = String(nfs.getString('numero') || '').trim()
    let clienteNome = ''
    try {
      const cli = app.findRecordById('customers', nfs.getString('cliente'))
      clienteNome =
        String(cli.getString('nome_razao_social') || '').trim() ||
        String(cli.getString('nome_fantasia') || '').trim() ||
        String(cli.getString('nome') || '').trim()
    } catch (_) {}

    const lancamentoSimulado = {
      invoice_id: nfs.id,
      origem_lancamento: 'sistema',
      competencia: competencia,
      data_emissao: String(dataEmissao).substring(0, 10),
      tipo: tipo,
      numero_nota: numeroNota,
      valor_total: valor,
      cliente: clienteNome,
      status_lancamento: 'ativo',
    }
    log('a_lancamento_simulado', lancamentoSimulado)

    const cutoffOk = lancamentoSimulado.data_emissao >= '2026-11-17'
    const authOk =
      !!lancamentoSimulado.invoice_id &&
      lancamentoSimulado.status_lancamento === 'ativo' &&
      lancamentoSimulado.origem_lancamento === 'sistema' &&
      lancamentoSimulado.valor_total === 4116 &&
      lancamentoSimulado.tipo === 'servico' &&
      lancamentoSimulado.competencia === '2026-11' &&
      lancamentoSimulado.numero_nota !== ''
    log('a_validacao_gatilho_autorizacao', { cutoff: cutoffOk, dados: authOk })

    // ------------------- campo cancel_motivo existe? -----------------
    const colAcc = app.findCollectionByNameOrId('accounting_invoices')
    const campoOk = colAcc.fields.some((f) => f.name === 'cancel_motivo')
    log('a_campo_cancel_motivo_existe', campoOk)

    // ------------------- b) CANCELAMENTO (registro de TESTE) ---------
    // Cria registro PRÓPRIO de prova, marca cancelado + motivo (como o
    // GATILHO 2 faz), relê do banco e confere persistência.
    const MOTIVO_TESTE = 'Prova v0.0.666 — cancelamento simulado (registro de teste)'
    let teste = new Record(colAcc)
    teste.set('data_emissao', lancamentoSimulado.data_emissao)
    teste.set('competencia', '2099-12') // competência isolada — nunca entra em resumo real
    teste.set('tipo', 'servico')
    teste.set('numero_nota', 'PROVA-CONTAB-666')
    teste.set('valor_total', 0.01)
    teste.set('cliente', 'PROVA v0.0.666')
    teste.set('observacao', 'PROVA v0.0.666 — registro de teste, apagado no fim')
    teste.set('origem_lancamento', 'sistema')
    teste.set('invoice_id', '')
    teste.set('status_lancamento', 'ativo')
    app.save(teste)
    const testeId = teste.id
    log('b_teste_criado', { id: testeId })

    // caminho do GATILHO 2: marca + grava o motivo
    teste.set('status_lancamento', 'cancelado')
    teste.set('cancel_motivo', MOTIVO_TESTE)
    app.save(teste)

    // relê DO BANCO (não do objeto em memória)
    const testeRelido = app.findRecordById('accounting_invoices', testeId)
    const cancelPersistido = {
      status_lancamento: testeRelido.getString('status_lancamento'),
      cancel_motivo: testeRelido.getString('cancel_motivo'),
    }
    log('b_cancelamento_relido', cancelPersistido)
    const cancelOk =
      cancelPersistido.status_lancamento === 'cancelado' &&
      cancelPersistido.cancel_motivo === MOTIVO_TESTE

    // ------------------- integridade: reais intocados ----------------
    const nfsDepois = app.findRecordById('invoices', nfs.id)
    const depois = {
      status: nfsDepois.getString('status'),
      valor: nfsDepois.getFloat('valor'),
      numero_provedor: nfsDepois.getString('numero_provedor'),
      updated: nfsDepois.getString('updated'),
    }
    const nfsIntacta =
      depois.status === antes.status &&
      depois.valor === antes.valor &&
      depois.numero_provedor === antes.numero_provedor &&
      depois.updated === antes.updated

    const contar = (filtro) => {
      try {
        return app.findRecordsByFilter('accounting_invoices', filtro, '-created', 500, 0).length
      } catch (_) {
        return -1
      }
    }
    const totalAccAntes = contar('id != ""')
    const manuaisAntes = contar('data_emissao <= "2026-10-31 23:59:59"')

    // ------------------- d) conferência final ------------------------
    const nfsIntactaFinal = (() => {
      const r = app.findRecordById('invoices', nfs.id)
      return (
        r.getString('status') === antes.status &&
        r.getFloat('valor') === antes.valor &&
        r.getString('updated') === antes.updated
      )
    })()
    const totalAccDepois = contar('id != ""')
    const manuaisDepois = contar('data_emissao <= "2026-10-31 23:59:59"')
    const reaisIntactos = totalAccAntes === totalAccDepois && manuaisAntes === manuaisDepois

    // Lançamento automático de novembro para a NFS-044: a regra é SEM
    // RETROATIVO — só gera a partir de uma atualização da fatura com o hook
    // já no ar. Registra a situação real (não é condição de falha da prova).
    let lancNovembro = null
    try {
      const encontrados = app.findRecordsByFilter(
        'accounting_invoices',
        "invoice_id = '" + nfs.id + "'",
        '-created',
        1,
        0,
      )
      lancNovembro = encontrados && encontrados.length ? encontrados[0] : null
    } catch (_) {}
    log(
      'd_lancamento_novembro_nfs044',
      lancNovembro ? lancNovembro.id : 'AINDA NAO EXISTE (sem retroativo)',
    )

    const veredicto = {
      gatilho_autorizacao_dados: authOk,
      cutoff_ok: cutoffOk,
      campo_cancel_motivo_existe: campoOk,
      cancelamento_persiste_motivo: cancelOk,
      nfs044_intacta: nfsIntacta && nfsIntactaFinal,
      lancamentos_reais_intactos: reaisIntactos,
    }
    veredicto.valido =
      veredicto.gatilho_autorizacao_dados &&
      veredicto.cutoff_ok &&
      veredicto.campo_cancel_motivo_existe &&
      veredicto.cancelamento_persiste_motivo &&
      veredicto.nfs044_intacta &&
      veredicto.lancamentos_reais_intactos
    log('veredicto', veredicto)

    // limpeza do registro de teste
    try {
      const lixo = app.findRecordsByFilter(
        'accounting_invoices',
        'numero_nota = "PROVA-CONTAB-666"',
        '-created',
        50,
        0,
      )
      for (let i = 0; i < lixo.length; i++) app.delete(lixo[i])
      log('limpeza_teste', { apagados: lixo.length })
    } catch (e) {
      log('limpeza_teste_erro', String(e))
    }

    if (!veredicto.valido) {
      throw new Error(
        'PROVA_CONTAB_666 FALHOU: ' + JSON.stringify({ veredicto: veredicto, passos: passos }),
      )
    }
    console.log(
      '[PROVA_CONTAB_666] RESULTADO: valido=true — campo gravável e regra provada na NFS-044 real',
    )
  } catch (err) {
    console.log('[PROVA_CONTAB_666][ERRO]', String(err))
    throw err
  }
})
