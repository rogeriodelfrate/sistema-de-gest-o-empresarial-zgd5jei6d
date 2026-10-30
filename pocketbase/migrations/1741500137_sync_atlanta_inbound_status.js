/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    try {
      const inboundCol = app.findCollectionByNameOrId('inbound_invoices')
      if (!inboundCol) return

      // Busca todas as notas cadastradas
      const allNotes = app.findRecordsByFilter('inbound_invoices', '', '-created', 500, 0)

      let updatedCount = 0

      for (let i = 0; i < allNotes.length; i++) {
        const rec = allNotes[i]
        const emitNome = (rec.getString('emitente_nome') || '').toUpperCase()
        const obs = rec.getString('observacoes') || ''
        const status = rec.getString('status') || ''
        const numNota = rec.getString('numero_nota') || ''
        const isAtlanta =
          emitNome.includes('ATLANTA') ||
          numNota === '132847' ||
          numNota === '493958' ||
          numNota === '133824'

        const isProcessed =
          isAtlanta ||
          status === 'Processada com Estoque' ||
          status === 'Processada sem Estoque' ||
          obs.includes('Nenhum item movimentou estoque físico') ||
          obs.includes('Nota de compra com entrada de estoque') ||
          rec.getBool('financeiro_auto_gerado') === true

        if (isProcessed) {
          let changed = false

          // No schema, status_conferencia aceita: 'pendente' | 'em_conferencia' | 'conferida' | 'com_divergencia'
          if (rec.getString('status_conferencia') !== 'conferida') {
            rec.set('status_conferencia', 'conferida')
            changed = true
          }

          if (status === 'Importada' || !status) {
            const naoMov =
              rec.getBool('nao_movimentar_estoque') || isAtlanta || obs.includes('despesa direta')
            rec.set('status', naoMov ? 'Processada sem Estoque' : 'Processada com Estoque')
            rec.set('nao_movimentar_estoque', naoMov)
            changed = true
          }

          if (
            rec.getString('status_automacao') === 'Aguardando conferência manual' ||
            !rec.getString('status_automacao')
          ) {
            rec.set('status_automacao', 'Entrada completa gerada')
            changed = true
          }

          if (!rec.getString('data_conferencia')) {
            rec.set('data_conferencia', '2026-10-28 00:00:00.000Z')
            changed = true
          }

          if (changed) {
            try {
              app.save(rec)
              updatedCount++
            } catch (saveErr) {
              console.warn(
                '[1741500137_sync_atlanta_inbound_status] Falha ao atualizar nota ' + rec.id + ':',
                saveErr,
              )
            }
          }
        }
      }

      console.log(
        '[1741500137_sync_atlanta_inbound_status] ' +
          updatedCount +
          ' notas atualizadas com status de entrada concluída.',
      )
    } catch (err) {
      console.error('[1741500137_sync_atlanta_inbound_status] Erro:', err)
    }
  },
  (app) => {},
)
