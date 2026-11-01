/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 1741500147:
 * FRENTE 1:
 * 1. Remove proposta duplicada jh657mm4bhxgvrn (264/26) preservando estritamente upu45xsh0g2n9t2.
 *    Verifica se não há faturas/receivables apontando para jh657mm4bhxgvrn antes de apagar.
 * 2. Remove o receivable REC-0013 (R$ 8.170 redundante) se não houver pagamentos registrados nele.
 * 3. Atualiza REC-0012 para exibir o valor total da proposta (R$ 65.118,93) com componentes separados
 *    (produtos R$ 56.948,93 e serviços R$ 8.170,00), alinhando ao padrão das faturas mãe/desdobradas.
 *    Garante que REC 005, 006, 007 e 008 não sofram qualquer alteração (regras permanentes).
 */

migrate(
  (app) => {
    // 1. Limpeza da proposta duplicada jh657mm4bhxgvrn
    try {
      const dupProposal = app.findRecordById('proposals', 'jh657mm4bhxgvrn')
      if (dupProposal) {
        // Re-verificar que nenhuma fatura aponta para esta duplicata
        let invoicesPointing = 0
        try {
          const invs = app.findRecordsByFilter(
            'invoices',
            'link_proposta = "jh657mm4bhxgvrn"',
            '',
            10,
            0,
          )
          invoicesPointing = invs.length
        } catch (e) {
          invoicesPointing = 0
        }

        if (invoicesPointing === 0) {
          app.delete(dupProposal)
          console.log('[migration 1741500147] Proposta duplicada jh657mm4bhxgvrn removida.')
        } else {
          console.warn(
            `[migration 1741500147] Proposta jh657mm4bhxgvrn tem ${invoicesPointing} faturas vinculadas. Não apagada.`,
          )
        }
      } else {
        console.log('[migration 1741500147] Proposta jh657mm4bhxgvrn já inexistente (no-op).')
      }
    } catch (err) {
      console.log(
        '[migration 1741500147] Proposta jh657mm4bhxgvrn não encontrada ou erro seguro:',
        err,
      )
    }

    // 2. Apagar o receivable REC-0013 redundante (sem pagamentos registrados)
    try {
      const rec13List = app.findRecordsByFilter(
        'invoices',
        'numero = "REC-0013" || numero = "REC-013"',
        '',
        10,
        0,
      )
      for (let i = 0; i < rec13List.length; i++) {
        const rec = rec13List[i]
        const status = (rec.getString('status') || '').toLowerCase()
        const pagoEm = rec.getString('pago_em')
        const isPaid = status === 'paga' || status === 'pago' || Boolean(pagoEm)
        if (!isPaid) {
          // Apagar itens se houver
          try {
            const items = app.findRecordsByFilter(
              'invoice_items',
              `fatura = "${rec.id}"`,
              '',
              100,
              0,
            )
            for (let j = 0; j < items.length; j++) {
              app.delete(items[j])
            }
          } catch (_) {}
          app.delete(rec)
          console.log('[migration 1741500147] REC-0013 sem pagamentos removida com sucesso.')
        } else {
          console.warn('[migration 1741500147] REC-0013 possui pagamento. Abortando remoção.')
        }
      }
    } catch (err) {
      console.log('[migration 1741500147] Erro ao buscar REC-0013 para remoção:', err)
    }

    // 3. REC-0012 passa a exibir o VALOR TOTAL DA PROPOSTA com os dois componentes separados
    // (produtos R$ 56.948,93 / serviços R$ 8.170,00 = Total R$ 65.118,93)
    try {
      const rec12List = app.findRecordsByFilter(
        'invoices',
        'numero = "REC-0012" || numero = "REC-012"',
        '',
        10,
        0,
      )
      for (let i = 0; i < rec12List.length; i++) {
        const rec = rec12List[i]
        // REC-0012 é da Proposta 264/26 (não é OS)
        rec.set('valor_produtos', 56948.93)
        rec.set('valor_servicos', 8170.0)
        rec.set('valor_total', 65118.93)
        rec.set('valor', 65118.93)
        rec.set('fatura_bipartida', true)
        rec.set('tipo_documento_financeiro', 'fatura_mae')
        rec.set('fatura_status_produtos', 'aguardando_emissao')
        rec.set('fatura_status_servicos', 'aguardando_emissao')
        rec.set(
          'observacoes',
          'Fatura Principal — Proposta 264/26. Total R$ 65.118,93 (Produtos R$ 56.948,93 / Serviços R$ 8.170,00). Aguardando emissão das notas fiscais para geração dos vencimentos.',
        )
        app.save(rec)
        console.log(
          '[migration 1741500147] REC-0012 ajustada com valor total e componentes separados.',
        )
      }
    } catch (err) {
      console.log('[migration 1741500147] Erro ao atualizar REC-0012:', err)
    }
  },
  (app) => {
    // Reversão no-op
  },
)
