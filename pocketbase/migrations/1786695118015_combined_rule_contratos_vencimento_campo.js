/// <reference path="../pb_data/types.d.ts" />
// RODADA 7 — atualização do painel Combinados (regra aprovada pelo usuário, verbal):
// "Os contratos já têm campo para data de vencimento. Portanto nenhum deles será à
//  vista. Essa condição é para Ordens de serviço e propostas faturadas. Os contratos
//  seguem as datas previstas no campo de vencimento." + nota parcelada leva TODAS as
//  datas de vencimento no campo de vencimento da nota (duplicatas_json).
//
// Idempotente (RODADA 8): procura SOMENTE regra que fale de "à vista" junto de
// vencimento/contrato (a busca textual ampla anterior matchava e sobrescreveria a
// regra NÃO RELACIONADA "Contas a receber (vencimentos) separados das notas
// fiscais" — verificado no DB real). Se nenhuma existir, CRIA regra nova (slug próprio).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')

    const TITULO =
      'Vencimentos: contratos vencem SEMPRE pelo campo de vencimento do contrato; "à vista" (= 7 dias da emissão) aplica-se SOMENTE a OS e propostas faturadas'
    const DESCRICAO =
      'Contratos (locação e serviços) NUNCA são "à vista": a fatura gerada (cron, rotina manual ou agendada, para contratos novos e antigos) vence sempre pelo dia gravado no campo de vencimento (dia_vencimento) do contrato — sem fallback para emissão+7 e sem interpretação da forma de pagamento. A condição "à vista" (= 7 dias da data de emissão) vale exclusivamente para Ordens de Serviço e propostas faturadas. Recebimentos e contratos de locação: as faturas seguem o parcelamento do documento gerador e os recebimentos nascem após a nota autorizada. Nota fiscal PARCELADA (ex.: 3x) grava TODAS as datas de vencimento no campo de vencimento da nota (duplicatas_json da fatura-mãe: 1ª parcela emissão+7, demais +30/+60 dias), e o emissor leva essas duplicatas reais no payload da NF-e/NFS-e e nas informações complementares.'
    const OBS =
      'Regra verbal do usuário (fechamento RODADA 7, v0.0.741+): nenhum contrato é à vista; contratos seguem as datas do campo de vencimento. Prova: chave prova_avista_contratos_duplicatas em company_settings.texto_padrao_observacoes.'

    // RODADA 8 (correção): o matcher amplo anterior ("título contém vencimento")
    // matchava a regra NÃO RELACIONADA "Contas a receber (vencimentos) separados
    // das notas fiscais" (slug contas-a-receber-separados-das-notas) e a
    // SOBRESCREVERIA — verificado no DB real (nenhuma regra existente fala de
    // "à vista"). Alvo válido só se o texto falar de "à vista" junto de
    // vencimento/contrato; caso contrário CRIA regra nova (slug próprio).
    let alvo = null
    try {
      const cand = app.findRecordsByFilter('combined_rules', 'id != ""', 'ordem', 200, 0)
      for (let i = 0; i < cand.length; i++) {
        const t = String(cand[i].getString('titulo') || '').toLowerCase()
        const d = String(cand[i].getString('descricao') || '').toLowerCase()
        const slug = String(cand[i].getString('slug') || '').toLowerCase()
        const ehRegraAlvo =
          (t.indexOf('vista') !== -1 || d.indexOf('vista') !== -1) &&
          (t.indexOf('vencimento') !== -1 ||
            d.indexOf('vencimento') !== -1 ||
            t.indexOf('contrato') !== -1 ||
            d.indexOf('contrato') !== -1)
        const ehSlugDestaNova = slug === 'contratos-vencimento-campo-proprio-avista-so-os-propostas'
        if (ehSlugDestaNova || ehRegraAlvo) {
          alvo = cand[i]
          break
        }
      }
    } catch (_) {
      alvo = null
    }

    const hoje = new Date().toISOString().slice(0, 10)
    if (alvo) {
      alvo.set('titulo', TITULO)
      alvo.set('descricao', DESCRICAO)
      alvo.set('status', 'ativo')
      alvo.set('data_ultima_atualizacao', hoje)
      alvo.set('observacao_pendente', OBS)
      app.save(alvo)
    } else {
      // Máxima ordem atual + 1 (a lista visível é ordenada por ordem)
      let maxOrdem = 0
      try {
        const todos = app.findRecordsByFilter('combined_rules', 'id != ""', '-ordem', 1, 0)
        if (todos.length > 0) maxOrdem = todos[0].getInt('ordem') || 0
      } catch (_) {}
      const rec = new Record(col, {
        slug: 'contratos-vencimento-campo-proprio-avista-so-os-propostas',
        titulo: TITULO,
        descricao: DESCRICAO,
        categoria: 'Contratos & Comercial',
        status: 'ativo',
        ordem: (maxOrdem || 45) + 1,
        data_registro: hoje,
        data_ultima_atualizacao: hoje,
        observacao_pendente: OBS,
      })
      app.save(rec)
    }
  },
  (app) => {
    // down: idempotente — remove apenas a regra criada por esta migration (pelo slug)
    try {
      const rec = app.findFirstRecordByFilter(
        'combined_rules',
        'slug = "contratos-vencimento-campo-proprio-avista-so-os-propostas"',
      )
      if (rec) app.delete(rec)
    } catch (_) {}
  },
)
