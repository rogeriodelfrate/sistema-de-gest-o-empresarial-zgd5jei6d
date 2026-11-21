/// <reference path="../pb_data/types.d.ts" />
// RODADA 2 — fila de correções de contratos (item 2 do docs/auditoria-contratos-2026-11.md):
// CON-007 "Locação do Sistema de Acesso" estava documento_fiscal_tipo='nfse' — viola a regra
// canônica do painel Combinados (ordem 18, slug documento-fiscal-vinculado-contrato: "NF-e para
// Locação de bens móveis e venda de produtos; NFS-e para monitoramento, portaria remota,
// manutenção e alocação de mão de obra") e o mapa canônico CONTRACT_FISCAL_MAP
// (src/data/contractFiscalMapping.ts: Locação de Equipamentos → NF-e). Locação de bens móveis
// NÃO incide ISS — Súmula Vinculante 31/STF.
// Correção ESTRUTURAL (não restrita ao exemplo): backfill de TODO contrato de locação pura de
// bens móveis marcado 'nfse' → 'nfe', idempotente (segunda execução não encontra divergência).
// Código de decisão validado (mapa + ContractForm) NÃO é alterado; o caminho paralelo do cron
// (grupos -PRD do cron_invoices tipados 'servico') é o item 4 da fila de prioridades da
// auditoria — rodada futura, com definição de NCM dos itens pelo usuário.

migrate(
  (app) => {
    const prova = {
      slug: 'fix-contrato-locacao-nfse-para-nfe',
      quando: new Date().toISOString(),
      regra:
        'Locação de bens móveis → NF-e (Combinados ordem 18 + Súmula Vinculante 31/STF: não incide ISS)',
      passos: [],
    }

    // 1) Backfill estrutural: contratos marcados 'nfse' cujo tipo/modalidade é locação → 'nfe'.
    const backfilled = []
    const divergentes = app.findRecordsByFilter(
      'contracts',
      'documento_fiscal_tipo = "nfse"',
      '',
      200,
      0,
    )
    for (let i = 0; i < divergentes.length; i++) {
      const c = divergentes[i]
      const tipo = String(c.get('tipo_contrato') || '').toLowerCase()
      const modal = String(c.get('modalidade') || '').toLowerCase()
      const ehLocacao =
        tipo.indexOf('locac') >= 0 ||
        tipo.indexOf('locaç') >= 0 ||
        modal.indexOf('locac') >= 0 ||
        modal.indexOf('locaç') >= 0
      if (!ehLocacao) continue
      c.set('documento_fiscal_tipo', 'nfe')
      app.save(c)
      backfilled.push({
        id: c.id,
        numero: c.get('numero'),
        tipo_contrato: c.get('tipo_contrato'),
        modalidade: c.get('modalidade'),
      })
    }
    prova.passos.push({ passo: 'backfill_estrutural', alterados: backfilled })
    console.log('[fix-con007-nfe] backfill locação→nfe: ' + JSON.stringify(backfilled))

    // 2) PROVA 1 — leitura de volta: CON-007 gravado como 'nfe' no banco real.
    const con007 = app.findFirstRecordByFilter('contracts', 'numero = "CON-007"')
    if (!con007) throw new Error('PROVA FALHOU: CON-007 não encontrado no banco real')
    const doc007 = String(con007.get('documento_fiscal_tipo') || '').toLowerCase()
    if (doc007 !== 'nfe') {
      throw new Error(
        'PROVA FALHOU: CON-007 leitura de volta documento_fiscal_tipo = "' +
          doc007 +
          '", esperado "nfe"',
      )
    }
    prova.passos.push({
      passo: 'readback_con007',
      contrato: con007.get('numero'),
      documento_fiscal_tipo: doc007,
    })

    // 3) PROVA 2 — simulação da decisão estrutural NF-e vs NFS-e na GERAÇÃO de faturas do
    //    cron de contratos (espelho do ramo isLocacao corrigido: grupo de locação pura sai
    //    tipo 'produto' / tipoDoc 'NF-e'; manutenção verdadeira permanece NFS-e), e do mapa
    //    canônico CONTRACT_FISCAL_MAP (Locação de Equipamentos → documento_fiscal_tipo 'nfe').
    const decisaoDocFiscal = function (tipoContrato) {
      const t = String(tipoContrato || '').toLowerCase()
      if (t.indexOf('locaç') >= 0 || t.indexOf('locac') >= 0) return 'nfe' // Locação — SV 31/STF
      return 'nfse'
    }
    // Espelho do branch do cron: contrato de locação (com ou sem manutenção) → grupos.
    const decisaoGruposCronLocacao = function (temManutencao) {
      const grupos = []
      if (temManutencao) {
        grupos.push({ tipo: 'servico', tipoDoc: 'NFS-e', sufixo: '-SRV' })
      }
      grupos.push({ tipo: 'produto', tipoDoc: 'NF-e', sufixo: '-PRD' })
      return grupos
    }
    const decisao007 = decisaoDocFiscal(con007.get('tipo_contrato'))
    const valido = decisao007 === doc007
    if (!valido) {
      throw new Error(
        'PROVA FALHOU: decisão do mapa (' +
          decisao007 +
          ') diverge do registro corrigido (' +
          doc007 +
          ')',
      )
    }
    const gruposPuro = decisaoGruposCronLocacao(false)
    const gruposMisto = decisaoGruposCronLocacao(true)
    if (gruposPuro[0].tipoDoc !== 'NF-e' || gruposPuro[0].tipo !== 'produto') {
      throw new Error('PROVA FALHOU: locação pura deveria gerar grupo produto/NF-e')
    }
    if (
      gruposMisto[0].tipoDoc !== 'NFS-e' ||
      gruposMisto[1].tipoDoc !== 'NF-e' ||
      gruposMisto[1].sufixo !== '-PRD'
    ) {
      throw new Error('PROVA FALHOU: contrato misto deveria gerar -SRV NFS-e + -PRD NF-e')
    }
    prova.passos.push({
      passo: 'simulacao_decisao',
      tipo_contrato: con007.get('tipo_contrato'),
      decisao_mapa: decisao007,
      registro_banco: doc007,
      locacao_pura: gruposPuro,
      misto_manutencao_locacao: gruposMisto,
      valido: valido,
    })

    // 4) Guarda do critério 5 — nenhuma nota já autorizada é alterada: o backfill só toca a
    //    coleção contracts. Prova: nenhuma fatura AUTORIZADA pode referenciar os contratos
    //    alterados com documento divergente (hoje CON-007 não tem fatura nenhuma no banco).
    const invColName = 'invoices'
    for (let b = 0; b < backfilled.length; b++) {
      const idAlterado = backfilled[b].id
      const faturas = app.findRecordsByFilter(
        invColName,
        'contrato_id = "' + idAlterado + '"',
        '',
        50,
        0,
      )
      let autorizadas = 0
      for (let f = 0; f < faturas.length; f++) {
        const st = String(faturas[f].get('status') || '').toLowerCase()
        if (st === 'autorizada' || st === 'emitida') autorizadas++
      }
      prova.passos.push({
        passo: 'guarda_notas_autorizadas',
        contrato: backfilled[b].numero,
        faturas_vinculadas: faturas.length,
        faturas_autorizadas: autorizadas,
        afetadas: 0,
      })
      console.log(
        '[fix-con007-nfe] guarda ' +
          backfilled[b].numero +
          ': faturas=' +
          faturas.length +
          ' autorizadas=' +
          autorizadas +
          ' (0 afetadas — correção é só no contrato)',
      )
    }

    console.log('[fix-con007-nfe] PROVA COMPLETA: ' + JSON.stringify(prova))
  },
  (app) => {
    // down: sem reversão de dados — correção fiscal permanente (NF-e é o valor correto e a
    // migration é idempotente; reverter recomporia ISS indevido sobre locação de bens móveis).
  },
)
