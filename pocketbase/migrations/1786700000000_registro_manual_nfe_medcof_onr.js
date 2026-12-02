/// <reference path="../pb_data/types.d.ts" />
// =============================================================================
// v0.0.880 — Registro MANUAL de 3 NF-e emitidas FORA do sistema (MEDCOF, 07/11/2026)
// =============================================================================
// A RD Engenharia emitiu direto no emissor/contador (sem passar pelo módulo
// Fiscal) três NF-e em duplicidade para a MEDCOF EDUCAÇÃO S.A. (unidade
// Curitiba), nº 24694, 24696 e 24699, série 1, R$ 56.948,93 cada. O
// destinatário manifestou "Operação Não Realizada" nas três e o cancelamento
// extemporâneo está em protocolo no SIPET-SP.
//
// Esta migration cria os 3 registros na coleção `invoices` (idempotente —
// pula número já existente) com:
//   - provedor = 'manual'  → registro manual, NÃO emitida pelo módulo;
//   - status   = 'Cancelada' → convenção que Contabilidade/Financeiro já
//     usam para excluir notas da receita (status != "Cancelada" nos
//     dashboards/pricings; Contabilidade só soma lançamento ativo);
//   - status_produto = 'Cancelado' (NF-e de produto com ONR);
//   - lancamento_financeiro_auto = false e NENHUM recebível/filha → não
//     vira contas a receber;
//   - chave de acesso nos campos de texto existentes (chave_acesso_nfse +
//     observacoes). 24694 fica SEM chave (a conferir na DANFE).
//
// Complemento de rastreabilidade na Contabilidade: cria em
// `accounting_invoices` os lançamentos correspondentes já marcados
// status_lancamento='cancelado' (mesma convenção do hook v0.0.663 /
// backfill novembro 2026): aparecem na seção "Notas canceladas — NÃO somam
// ao faturamento" e ficam fora da somatória.
//
// NÃO altera nenhum registro existente (REC-0109, REC-0110, 24691, 24692...).
// SEM migration de schema: usa somente campos já existentes.
// =============================================================================
migrate(
  (app) => {
    const NOTAS = [
      {
        numero: '24694',
        chave: '',
        obsExtra:
          'Chave de acesso a conferir na DANFE. Registro manual — NF-e emitida fora do sistema (emissor/contador), em duplicidade com 24691/24692.',
      },
      {
        numero: '24696',
        chave: '35261134324237000140550010000246961299944518',
        obsExtra:
          'Chave de acesso: 35261134324237000140550010000246961299944518. Registro manual — NF-e emitida fora do sistema (emissor/contador), em duplicidade com 24691/24692.',
      },
      {
        numero: '24699',
        chave: '352611343242370001405500100002469991163024257',
        obsExtra:
          'Chave de acesso: 352611343242370001405500100002469991163024257. Registro manual — NF-e emitida fora do sistema (emissor/contador), em duplicidade com 24691/24692.',
      },
    ]

    const OBS_ONR =
      'Operação Não Realizada — manifestação do destinatário em 07/11/2026. Cancelamento extemporâneo em protocolo no SIPET-SP.'

    // ---------- cliente: MEDCOF EDUCAÇÃO S.A., unidade Curitiba ----------
    let medcofId = ''
    try {
      const medcofs = app.findRecordsByFilter('customers', 'nome_razao ~ "MEDCOF"', '', 50, 0)
      if (medcofs && medcofs.length > 0) {
        for (let i = 0; i < medcofs.length; i++) {
          const cidade = String(medcofs[i].getString('cidade') || '').trim()
          if (cidade.toLowerCase() === 'curitiba') {
            medcofId = medcofs[i].id
            break
          }
        }
        if (!medcofId) medcofId = medcofs[0].id
      }
    } catch (errCli) {
      console.log('[MIGRACAO_880] erro ao buscar cliente MEDCOF: ' + errCli)
    }
    if (!medcofId) {
      throw new Error('Cliente MEDCOF (unidade Curitiba) não encontrado no cadastro — nada criado.')
    }

    const colInvoices = app.findCollectionByNameOrId('invoices')
    const colAcc = app.findCollectionByNameOrId('accounting_invoices')

    for (let n = 0; n < NOTAS.length; n++) {
      const nota = NOTAS[n]

      // ---------- idempotência: número já existe? ----------
      let jaExiste = null
      try {
        jaExiste = app.findFirstRecordByFilter('invoices', 'numero = "' + nota.numero + '"')
      } catch (_) {}
      if (jaExiste) {
        console.log('[MIGRACAO_880] nota ' + nota.numero + ' já existe — nada feito.')
        continue
      }

      const observacoes = OBS_ONR + ' ' + nota.obsExtra

      const inv = new Record(colInvoices)
      inv.set('numero', nota.numero)
      inv.set('cliente', medcofId)
      inv.set('tipo', 'produto')
      inv.set('data_emissao', '2026-11-07 00:00:00.000Z')
      inv.set('status', 'Cancelada')
      inv.set('provedor', 'manual')
      inv.set('valor', 56948.93)
      inv.set('valor_produtos', 56948.93)
      inv.set('valor_servicos', 0)
      inv.set('numero_nfe_oficial', nota.numero)
      inv.set('serie_nfe_oficial', '1')
      if (nota.chave) {
        inv.set('chave_acesso_nfse', nota.chave)
      }
      inv.set('status_produto', 'Cancelado')
      inv.set('status_servico', 'NaoEmitida')
      inv.set('nota_divisao', 'unica')
      inv.set('tipo_documento_financeiro', 'nota_fiscal')
      inv.set('lancamento_financeiro_auto', false)
      inv.set(
        'financeiro_status_detalhe',
        'Registro manual — não gera receita (Operação Não Realizada)',
      )
      inv.set('observacoes', observacoes)
      inv.set(
        'historico_status',
        JSON.stringify([
          {
            status_anterior: '',
            novo_status: 'Cancelada',
            motivo: OBS_ONR + ' Registro manual da nota emitida fora do sistema.',
            data: '2026-11-07',
          },
        ]),
      )
      app.save(inv)
      console.log(
        '[MIGRACAO_880] invoice criada: NF-e ' +
          nota.numero +
          '/1 — MEDCOF Curitiba — R$ 56.948,93 — 07/11/2026 — Cancelada (ONR) — manual.',
      )

      // ---------- Contabilidade: lançamento já CANCELADO (não soma) ----------
      let lancExiste = null
      try {
        lancExiste = app.findFirstRecordByFilter(
          'accounting_invoices',
          'invoice_id = "' + inv.id + '"',
        )
      } catch (_) {}
      if (lancExiste) {
        console.log('[MIGRACAO_880] lançamento contábil da nota ' + nota.numero + ' já existe.')
        continue
      }
      const lanc = new Record(colAcc)
      lanc.set('invoice_id', inv.id)
      lanc.set('origem_lancamento', 'manual')
      lanc.set('competencia', '2026-11')
      lanc.set('data_emissao', '2026-11-07')
      lanc.set('tipo', 'produto')
      lanc.set('numero_nota', nota.numero)
      lanc.set('valor_total', 56948.93)
      lanc.set('cliente', 'MEDCOF EDUCAÇÃO S.A.')
      lanc.set('observacao', OBS_ONR + ' ' + nota.obsExtra)
      lanc.set('status_lancamento', 'cancelado')
      try {
        lanc.set('cancel_motivo', OBS_ONR)
      } catch (_) {}
      app.save(lanc)
      console.log(
        '[MIGRACAO_880] lançamento contábil CANCELADO criado para NF-e ' +
          nota.numero +
          ' (não soma ao faturamento).',
      )
    }
  },
  (app) => {
    // Rollback: apaga apenas o que esta migration criou (lançamentos manuais
    // das 3 notas + as invoices), sem tocar em nada mais.
    const NOTAS = ['24694', '24696', '24699']
    for (let n = 0; n < NOTAS.length; n++) {
      try {
        const inv = app.findFirstRecordByFilter('invoices', 'numero = "' + NOTAS[n] + '"')
        if (!inv) continue
        try {
          const lances = app.findRecordsByFilter(
            'accounting_invoices',
            'invoice_id = "' + inv.id + '"',
            '',
            10,
            0,
          )
          for (let l = 0; l < lances.length; l++) app.delete(lances[l])
        } catch (_) {}
        app.delete(inv)
      } catch (errDel) {
        console.log('[MIGRACAO_880] rollback nota ' + NOTAS[n] + ': ' + errDel)
      }
    }
  },
)
