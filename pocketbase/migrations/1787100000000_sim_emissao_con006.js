/// <reference path="../pb_data/types.d.ts" />
// SIMULAÇÃO DE EMISSÃO — CONTRATO CON-006 (Cond. Toulouse, id 1f4ir82fleac3pf)
// MIGRAÇÃO SOMENTE LEITURA (idempotente; no-op em banco vazio). NÃO altera dado,
// coleção, regra nem rota: replica em memória as decisões EXATAS do ramo de
// rotina manual de cron_invoices.js (o caminho que emite — o cron
// contract_recurring_invoices está PAUSADO) sobre os dados REAIS do contrato e
// registra a prova em [SIM_CON006]. Re-executar nunca duplica nada: nada é criado.
//
// Fluxo replicado (cron_invoices.js, rota /backend/v1/contracts/run-routine):
//   1. itens cobráveis = itens_json filtrado (cobrar_mensalmente !== false && informativo !== true)
//   2. ramo NÃO-locacao: serviceItems (tipo_item/tipo = 'servico') e productItems ('produto');
//      se nenhum tipado e há itens, cabeçalho documento_fiscal_tipo decide (nfe → produto)
//   3. REGRA 44 (Combinados): UMA NFS-e POR CÓDIGO LC 116 EXATO dos itens de serviço
//   4. RODADA 4 v0.0.878 (caso misto CON-006, ESTRUTURAL): valor_locacao_mensal > 0 &&
//      incluir_servicos_locacao === true ⇒ NF-e de locação adicional na MESMA competência
//      (bloco "Locação de equipamentos - Ref. MM/YYYY", sufixo -PRD, isLocacaoPura)

migrate(
  (app) => {
    try {
      const contract = app.findRecordById('contracts', '1f4ir82fleac3pf')
      if (!contract) {
        console.log(
          '[SIM_CON006] contrato 1f4ir82fleac3pf não encontrado — simulação não aplica (no-op).',
        )
        return
      }

      const cNum = contract.getString('numero') || 'CON-006'
      const vMensal = contract.getFloat('valor_mensal') || 0
      const vLocExtra = contract.getFloat('valor_locacao_mensal') || 0
      const incluirLoc = contract.getBool('incluir_servicos_locacao') === true
      const docFiscalTipo = (contract.getString('documento_fiscal_tipo') || '').toLowerCase()

      // passo 1 — itens cobráveis (mesmo filtro do run-routine)
      let itensCobraveis = []
      try {
        const parsed = JSON.parse(contract.getString('itens_json') || '[]')
        if (Array.isArray(parsed)) itensCobraveis = parsed
      } catch (_) {
        itensCobraveis = []
      }
      itensCobraveis = itensCobraveis.filter(function (it) {
        return it && it.cobrar_mensalmente !== false && it.informativo !== true
      })

      // passo 2 — separação serviço/produto (mesmo critério do run-routine)
      let serviceItems = itensCobraveis.filter(function (it) {
        const t = String(it.tipo_item || it.tipo || '').toLowerCase()
        return t === 'servico' || t === 'serviço'
      })
      let productItems = itensCobraveis.filter(function (it) {
        const t = String(it.tipo_item || it.tipo || '').toLowerCase()
        return t === 'produto'
      })
      if (serviceItems.length === 0 && productItems.length === 0 && itensCobraveis.length > 0) {
        if (docFiscalTipo === 'nfe') {
          productItems = itensCobraveis
        } else {
          serviceItems = itensCobraveis
        }
      }

      // passo 3 — REGRA 44: agrupamento por LC 116 exato
      const gruposLc116 = {}
      const ordemChaves = []
      for (let i = 0; i < serviceItems.length; i++) {
        const it = serviceItems[i]
        const chave = String(it.lc116 || '').trim() || '__SEM_LC116__'
        if (!gruposLc116[chave]) {
          gruposLc116[chave] = { lc116: chave, itens: [], total: 0 }
          ordemChaves.push(chave)
        }
        gruposLc116[chave].itens.push(it)
        gruposLc116[chave].total =
          Math.round(
            (gruposLc116[chave].total +
              (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0))) *
              100,
          ) / 100
      }

      // passo 4 — NF-e de locação (rodada 4, v0.0.878)
      const geraNfeLocacao = vLocExtra > 0 && incluirLoc

      // resultado
      let totalGeral = 0
      let qtdServico = 0
      for (let g = 0; g < ordemChaves.length; g++) {
        const grp = gruposLc116[ordemChaves[g]]
        if (grp.itens.length === 0) continue
        qtdServico++
        totalGeral = Math.round((totalGeral + grp.total) * 100) / 100
        for (let k = 0; k < grp.itens.length; k++) {
          const it = grp.itens[k]
          console.log(
            '[SIM_CON006] NFS-e ' +
              qtdServico +
              ' (LC 116 ' +
              grp.lc116 +
              '): item="' +
              String(it.nome || '') +
              '" qtd=' +
              (Number(it.quantidade) || 1) +
              ' preco=' +
              (Number(it.preco) || 0) +
              ' subtotal=' +
              (Number(it.subtotal) || (Number(it.quantidade) || 1) * (Number(it.preco) || 0)) +
              ' codigo_municipal=' +
              String(it.codigo_municipal || '') +
              ' cnae=' +
              String(it.cnae || ''),
          )
        }
        console.log(
          '[SIM_CON006] NFS-e ' +
            qtdServico +
            ' total do grupo LC 116 ' +
            grp.lc116 +
            ' = R$ ' +
            grp.total,
        )
      }
      if (geraNfeLocacao) {
        totalGeral = Math.round((totalGeral + vLocExtra) * 100) / 100
        console.log(
          '[SIM_CON006] NF-e de locação (-PRD, isLocacaoPura, CFOP 5949 sem NCM): item="Locação de equipamentos - Ref." valor = R$ ' +
            vLocExtra,
        )
      }

      console.log(
        '[SIM_CON006] RESULTADO CON-006 (' +
          cNum +
          '): valor_mensal=' +
          vMensal +
          ', valor_locacao_mensal=' +
          vLocExtra +
          ', incluir_servicos_locacao=' +
          incluirLoc +
          ' => ' +
          qtdServico +
          ' NFS-e (agrupadas por LC 116) + ' +
          (geraNfeLocacao ? 1 : 0) +
          ' NF-e de locação; SOMA DOS DOCUMENTOS = R$ ' +
          totalGeral,
      )
      console.log(
        '[SIM_CON006] Veredito: ' +
          (qtdServico === 1 && ordemChaves[0] === '14.01' && geraNfeLocacao && totalGeral === 1310
            ? 'CORRETO — 1 NFS-e (LC 116 14.01, R$ 1200, ISS só na base de serviço) + 1 NF-e de locação (R$ 110). Soma = R$ 1310,00. A locação NÃO entra na NFS-e por decisão canônica (SV 31/STF + Combinados ordem 18, v0.0.731/v0.0.878): sai como NF-e. Regra 44 não separa porque há um único código LC 116 (14.01).'
            : 'DIVERGÊNCIA — conferir logs acima.'),
      )
    } catch (errSim) {
      console.error('[SIM_CON006] falha na simulação (não bloqueante): ' + String(errSim))
    }
  },
  (app) => {
    // rollback no-op: a migração não altera dado algum
  },
)
