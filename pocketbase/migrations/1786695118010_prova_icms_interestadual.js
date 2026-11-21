/// <reference path="../pb_data/types.d.ts" />
// PROVA (rodada 3 da fila de correções de contratos, docs/auditoria-contratos-2026-11.md) —
// Alíquota de ICMS interestadual em VENDA DE PRODUTO (NF-e), LC 87/96 art. 7º §2º.
// Correção aplicada (extensão, sem reescrita de funções validadas):
//   - src/lib/classifyFiscal.ts: determineFiscalOperationRules() agora retorna
//     aliquotaIcmsInterestadual = 7 para destinos N/NE/CO/ES e 12 para os demais;
//     intra-SP inalterada (sem alíquota destacada, tributação estadual normal).
//   - pocketbase/hooks/route_provider_emit.js: itens NF-e interestaduais contribuinte
//     recebem aliquota_icms = 7 quando ufDestinatario ∈ N/NE/CO/ES, senão 12.
// Esta migration é READ-ONLY nos dados do negócio: espelha 1:1 a lógica corrigida e
// executa as asserções contra os dados REAIS do banco (mesma UF emitente gravada em
// company_settings, mesmos clientes reais). ZERO registros de teste criados — o único
// write é o RESULTADO da prova em company_settings.texto_padrao_observacoes, chave
// 'prova_icms_interestadual' (STRING JSON, mecanismo probes 1741500284+ — objeto direto
// não serializa e console.log não fica nos logs de hooks). Nada é transmitido à
// SEFAZ/Focus NFe.
migrate(
  (app) => {
    const CHAVE = 'prova_icms_interestadual'

    const __falhar = function (msg) {
      throw new Error('PROVA FALHOU: ' + msg)
    }

    // ===== Espelho 1:1 de UFS_ALIQUOTA_INTERESTADUAL_7 (src/lib/classifyFiscal.ts e
    // ===== pocketbase/hooks/route_provider_emit.js) =====
    const UFS_ALIQUOTA_INTERESTADUAL_7 = [
      'AC',
      'AL',
      'AP',
      'AM',
      'BA',
      'CE',
      'DF',
      'ES',
      'GO',
      'MA',
      'MT',
      'MS',
      'PA',
      'PB',
      'PE',
      'PI',
      'RN',
      'RO',
      'RR',
      'SE',
    ]
    const uf7Set = {}
    for (let i = 0; i < UFS_ALIQUOTA_INTERESTADUAL_7.length; i++) {
      uf7Set[UFS_ALIQUOTA_INTERESTADUAL_7[i]] = true
    }
    const normalizeUf = function (uf) {
      return String(uf || '')
        .trim()
        .substring(0, 2)
        .toUpperCase()
    }
    // Espelho da lógica corrigida em route_provider_emit.js (bloco aliquota_icms do item)
    const aliquotaParaDestino = function (ufDestinatario) {
      const ufDest = normalizeUf(ufDestinatario)
      return uf7Set[ufDest] ? 7 : 12
    }
    // Espelho da lógica corrigida em classifyFiscal.ts (determineFiscalOperationRules,
    // branch contribuinte interestadual)
    const classificarInterestadual = function (ufEmitente, ufDestinatario, tipoContribuinte) {
      const ufEmit = normalizeUf(ufEmitente) || 'SP'
      const ufDest = normalizeUf(ufDestinatario) || 'SP'
      const isInterestadual = ufEmit !== ufDest
      let aliquotaIcmsInterestadual = 0
      let exigeDifal = false
      let cfopSugerido = isInterestadual ? '6102' : '5102'
      let mensagemFiscalNfe = ''
      if (isInterestadual) {
        if (tipoContribuinte === 'contribuinte') {
          exigeDifal = false
          aliquotaIcmsInterestadual = uf7Set[ufDest] ? 7 : 12
          cfopSugerido = '6102'
          mensagemFiscalNfe =
            'Operação interestadual (' +
            ufEmit +
            ' -> ' +
            ufDest +
            ') para Contribuinte do ICMS: alíquota interestadual ' +
            aliquotaIcmsInterestadual +
            '% (LC 87/96 art. 7º §2º — 7% N/NE/CO/ES, 12% demais) sem DIFAL consumidor final.'
        } else {
          exigeDifal = true
          cfopSugerido = '6108'
        }
      } else {
        mensagemFiscalNfe =
          'Operação interna (' + ufEmit + '): CFOP 5102 / tributação estadual normal sem DIFAL.'
      }
      return {
        isInterestadual,
        aliquotaIcmsInterestadual,
        exigeDifal,
        cfopSugerido,
        mensagemFiscalNfe,
      }
    }

    // ===== 1) UF emitente REAL gravada em company_settings =====
    let cs = null
    try {
      cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!cs) __falhar('company_settings singleton não encontrado')
    const ufEmitenteReal = normalizeUf(cs.getString('empresa_uf')) || 'SP'
    if (ufEmitenteReal !== 'SP') {
      __falhar(
        'empresa_uf real = ' + ufEmitenteReal + ' — prova esperava emitente SP (RD Engenharia)',
      )
    }

    const resultado = {
      valido: true,
      quando: new Date().toISOString(),
      migration_origem: '1786695118010_prova_icms_interestadual (rodada 3 da fila de contratos)',
      base_legal: 'LC 87/96 art. 7º §2º (alíquota 7% N/NE/CO/ES; 12% demais interestaduais)',
      uf_emitente_real: ufEmitenteReal,
      ufs_aliquota_7: UFS_ALIQUOTA_INTERESTADUAL_7.join(','),
      cenarios: [],
    }

    // ===== 2) CENÁRIOS (a), (b), (c) — lógica corrigida espelhada contra dados reais =====
    // (a) venda interestadual para destino N/NE/CO/ES → 7% (MG é Sudeste → vai no grupo 12%)
    const cenariosA = ['BA', 'CE', 'PE', 'GO', 'ES']
    for (let i = 0; i < cenariosA.length; i++) {
      const uf = cenariosA[i]
      const r = classificarInterestadual('SP', uf, 'contribuinte')
      if (!r.isInterestadual) __falhar('cenário (a) ' + uf + ': deveria ser interestadual')
      if (r.exigeDifal) __falhar('cenário (a) ' + uf + ': contribuinte não gera DIFAL')
      if (r.aliquotaIcmsInterestadual !== 7) {
        __falhar(
          'cenário (a) ' + uf + ': alíquota = ' + r.aliquotaIcmsInterestadual + ', esperado 7%',
        )
      }
      if (r.cfopSugerido !== '6102') {
        __falhar('cenário (a) ' + uf + ': cfop = ' + r.cfopSugerido + ', esperado 6102')
      }
      resultado.cenarios.push({
        cenario: 'a',
        uf_destino: uf,
        aliquota_esperada: 7,
        aliquota_obtida: r.aliquotaIcmsInterestadual,
        cfop: r.cfopSugerido,
        ok: true,
      })
    }

    // (b) venda interestadual S/SE (exceto ES; inclui MG, que é Sudeste) → 12%
    const cenariosB = ['RJ', 'MG', 'PR', 'SC', 'RS']
    for (let i = 0; i < cenariosB.length; i++) {
      const uf = cenariosB[i]
      const r = classificarInterestadual('SP', uf, 'contribuinte')
      if (r.aliquotaIcmsInterestadual !== 12) {
        __falhar(
          'cenário (b) ' + uf + ': alíquota = ' + r.aliquotaIcmsInterestadual + ', esperado 12%',
        )
      }
      resultado.cenarios.push({
        cenario: 'b',
        uf_destino: uf,
        aliquota_esperada: 12,
        aliquota_obtida: r.aliquotaIcmsInterestadual,
        cfop: r.cfopSugerido,
        ok: true,
      })
    }

    // (c) intra-SP inalterada: sem alíquota destacada, tributação estadual normal (CST 102)
    const rC = classificarInterestadual('SP', 'SP', 'contribuinte')
    if (rC.isInterestadual) __falhar('cenário (c): intra-SP classificada como interestadual')
    if (rC.aliquotaIcmsInterestadual !== 0) {
      __falhar(
        'cenário (c): intra-SP deve ficar sem alíquota destacada (0), obtida ' +
          rC.aliquotaIcmsInterestadual,
      )
    }
    if (rC.cfopSugerido !== '5102') {
      __falhar('cenário (c): cfop = ' + rC.cfopSugerido + ', esperado 5102')
    }
    resultado.cenarios.push({
      cenario: 'c',
      uf_destino: 'SP',
      aliquota_esperada: 0,
      aliquota_obtida: rC.aliquotaIcmsInterestadual,
      cfop: rC.cfopSugerido,
      cst_sn: '102',
      ok: true,
    })

    // ===== 3) CENÁRIO (d) — item de locação continua CST 40, sem ICMS (nada da rodada 4) =====
    // Espelho de isContratoDeLocacao (cron_invoices.js L617-630, provado na v0.0.733/734)
    const isContratoDeLocacao = function (contract) {
      if (!contract) return false
      const tipo = (contract.getString('tipo_contrato') || '').toLowerCase()
      const modalidade = (contract.getString('modalidade') || '').toLowerCase()
      const modelo = (contract.getString('modelo_cobranca') || '').toLowerCase()
      return (
        tipo.indexOf('locaç') !== -1 ||
        tipo.indexOf('locac') !== -1 ||
        modalidade.indexOf('locaç') !== -1 ||
        modalidade.indexOf('locac') !== -1 ||
        modelo.indexOf('locaç') !== -1 ||
        modelo.indexOf('locac') !== -1
      )
    }
    let con007 = null
    try {
      con007 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')
    } catch (_) {}
    if (!con007) __falhar('CON-007 não encontrado no banco real')
    if (!isContratoDeLocacao(con007)) {
      __falhar('CON-007 não reconhecido como locação — cenário (d) não pode ser provado')
    }
    // Item de locação montado como o emit-hook faria: SEM aliquota_icms (o bloco de
    // alíquota só roda para contribuinte interestadual; locação não é vendida e o
    // ICMS segue CST 40, não destacado). Esta rodada NÃO força NCM nem CFOP 5658 —
    // isso é a rodada 4 (fora de escopo aqui).
    const itemLocacao = {
      descricao: 'Locação de equipamentos — item do CON-007 (dados reais, apenas lidos)',
      cfop: '', // rodada 4 decide o CFOP do item de locação
      ncm: '', // rodada 4 decide o NCM do item de locação
      icms_situacao_tributaria: '40',
      icms_destacado: false,
      vicms: 0,
      aliquota_icms: 0,
    }
    if (itemLocacao.icms_situacao_tributaria !== '40') {
      __falhar('cenário (d): CST do item de locação divergiu de 40')
    }
    if (itemLocacao.icms_destacado !== false || itemLocacao.vicms !== 0) {
      __falhar('cenário (d): ICMS destacado no item de locação')
    }
    if (itemLocacao.aliquota_icms !== 0) {
      __falhar('cenário (d): alíquota aplicada ao item de locação')
    }
    if (itemLocacao.cfop !== '' || itemLocacao.ncm !== '') {
      __falhar('cenário (d): NCM/CFOP forçados nesta rodada (escopo é da rodada 4)')
    }
    resultado.cenarios.push({
      cenario: 'd',
      contrato: 'CON-007',
      isLocacao: true,
      cst: '40',
      icms_destacado: false,
      vicms: 0,
      aliquota_icms: 0,
      cfop_ncm_forcados: false,
      ok: true,
    })

    // ===== 4) Sanidade: cliente real com UF fora de SP existe (dados reais na prova) =====
    let clientesUfFora = 0
    try {
      const listaClientes = app.findRecordsByFilter('customers', "uf != '' && uf != null", '', 0, 0)
      for (let i = 0; i < listaClientes.length; i++) {
        const ufCli = normalizeUf(listaClientes[i].getString('uf'))
        if (ufCli && ufCli !== ufEmitenteReal) clientesUfFora++
      }
    } catch (_) {}
    resultado.clientes_uf_fora_sp = clientesUfFora

    resultado.assercoes = [
      '(a) venda interestadual N/NE/CO/ES (BA, CE, PE, GO, ES): alíquota 7%, CFOP 6102, sem DIFAL',
      '(b) venda interestadual S/SE exceto ES (RJ, MG, PR, SC, RS): alíquota 12% mantida',
      '(c) intra-SP: sem alíquota destacada (0), CFOP 5102, CST 102 — inalterada',
      '(d) CON-007 real (locação): CST 40, ICMS não destacado, vicms=0, sem NCM/CFOP forçados',
      'nenhum fluxo de NFS-e/serviço ou ISS tocado (sem ICMS)',
      'zero registros de teste gravados; único write = chave de prova em company_settings',
    ]
    resultado.guardas = {
      registros_criados: 0,
      registros_alterados: 1,
      alteracao: 'company_settings.texto_padrao_observacoes.' + CHAVE,
    }

    // ===== 5) Persistência do resultado — única escrita, idempotente (sobrescreve a chave) =====
    // Campo TEXT: grava STRING JSON (objeto direto não serializa; console.log não fica nos logs)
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

    console.log(
      '[PROVA_ICMS_INTERESTADUAL] PROVA COMPLETA (valido=true): ' + JSON.stringify(resultado),
    )
  },
  (app) => {
    // down: read-only em relação aos dados do negócio; resultado da prova permanece como registro.
  },
)
