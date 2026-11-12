// pocketbase/migrations/1778000002_rec0052_limpa_contaminacao_nfse.js
// REC-0052 (Medcof Salvador, contrato CON-016, software Condfy) recebeu por engano,
// na conciliação com a Focus NFe (route_nfe_consultar), os dados da NFS-e nº 26
// autorizada para a REC-0051 (Medcof Recife): mesmo número, mesma chave de acesso
// (...2626112695133908) e mesma URL de DANFSE, com status "Autorizada" — mas a
// Salvador NUNCA teve nota autorizada.
// Regra permanente: NUNCA excluir registros — esta migração corrige dados, não deleta.
// Idempotente: só age se a contaminação ainda existir; no-op caso contrário.
//
// 1. REC-0052: remove numero_rps 26, numero_nfse_oficial 26, URL da DANFSE da nota
//    26 e volta status_servico para "Pendente" (pronta para emissão com o próximo
//    RPS do contador, >= 1632); registra a correção no historico_status.
// 2. REC-0051 (NÃO TOCAR nos dados da nota): corrige apenas a convenção numero_rps
//    que a conciliação antiga gravou errado — gravava o nº OFICIAL (26) em numero_rps.
//    O RPS real da nota 26 é 1631; o nº oficial permanece em numero_nfse_oficial=26.
// 3. Garante piso proximo_numero_nfse >= 1632 (nunca regride).

migrate(
  (app) => {
    const CHAVE_NOTA_26 = '2626112695133908'

    // ---- 1) REC-0052: limpar contaminação ----
    let inv52 = null
    try {
      inv52 = app.findFirstRecordByData('invoices', 'numero_provedor', 'REC0052_SRV_mwdr86n1')
    } catch (_) {}
    if (!inv52) {
      try {
        inv52 = app.findFirstRecordByData('invoices', 'numero', 'REC-0052')
      } catch (_) {}
    }
    if (inv52) {
      const rps52 = String(inv52.getString('numero_rps') || '').trim()
      const of52 = String(inv52.getString('numero_nfse_oficial') || '').trim()
      const url52 = String(inv52.getString('url_provedor') || '')
      const contaminada = rps52 === '26' || of52 === '26' || url52.indexOf(CHAVE_NOTA_26) >= 0
      if (!contaminada) {
        console.log(
          '[migration 1778000002] REC-0052 já está limpa (no-op). rps=' +
            rps52 +
            ' oficial=' +
            of52 +
            ' status_servico=' +
            inv52.getString('status_servico'),
        )
      } else {
        const statusServAnterior = String(inv52.getString('status_servico') || 'Autorizada')
        inv52.set('numero_rps', '')
        inv52.set('numero_nfse_oficial', '')
        inv52.set('url_provedor', '')
        inv52.set('status_servico', 'Pendente')
        try {
          let hist = []
          try {
            hist = JSON.parse(inv52.getString('historico_status') || '[]')
          } catch (_) {}
          if (!Array.isArray(hist)) hist = []
          hist.unshift({
            data: new Date().toISOString(),
            usuario: 'sistema',
            usuario_nome: 'Correção estrutural (migração 1778000002)',
            status_anterior: statusServAnterior,
            novo_status: 'Pendente',
            situacao_provedor: 'divergencia_conciliacao',
            motivo:
              'CORREÇÃO REC-0052: removidos desta fatura os dados da NFS-e nº 26 (chave ' +
              '35503082234324237000140000000000002626112695133908) que pertence à fatura REC-0051 ' +
              '(Medcof Recife, RPS 1631). Esta fatura (Medcof Salvador) nunca teve nota autorizada; ' +
              'está pronta para emissão com o próximo RPS do contador (>= 1632), sem retenção e sem ' +
              'alíquota na nota (software).',
          })
          inv52.set('historico_status', JSON.stringify(hist.slice(0, 30)))
        } catch (errHist52) {
          console.warn(
            '[migration 1778000002] falha ao registrar histórico da correção:',
            errHist52,
          )
        }
        app.save(inv52)
        console.log(
          '[migration 1778000002] REC-0052 limpa: dados da nota 26 (Medcof Recife) removidos; status_servico=Pendente.',
        )
      }
    } else {
      console.log('[migration 1778000002] REC-0052 não encontrada (no-op).')
    }

    // ---- 2) REC-0051: corrigir convenção numero_rps (26 → 1631), mantendo a nota 26 intacta ----
    let inv51 = null
    try {
      inv51 = app.findFirstRecordByData('invoices', 'numero_provedor', 'REC0051_SRV_mwdqgjxa')
    } catch (_) {}
    if (!inv51) {
      try {
        inv51 = app.findFirstRecordByData('invoices', 'numero', 'REC-0051')
      } catch (_) {}
    }
    if (inv51) {
      const rps51 = String(inv51.getString('numero_rps') || '').trim()
      if (rps51 === '26') {
        inv51.set('numero_rps', '1631')
        try {
          let hist51 = []
          try {
            hist51 = JSON.parse(inv51.getString('historico_status') || '[]')
          } catch (_) {}
          if (!Array.isArray(hist51)) hist51 = []
          hist51.unshift({
            data: new Date().toISOString(),
            usuario: 'sistema',
            usuario_nome: 'Correção estrutural (migração 1778000002)',
            status_anterior: String(inv51.getString('status_servico') || 'Autorizada'),
            novo_status: String(inv51.getString('status_servico') || 'Autorizada'),
            situacao_provedor: 'autorizado',
            motivo:
              'CORREÇÃO REC-0052: ajustada a convenção do campo numero_rps desta fatura (26 → 1631). ' +
              'O 26 é o número OFICIAL da NFS-e (mantido em numero_nfse_oficial); o RPS real da nota é 1631. ' +
              'Nenhum outro dado da nota foi alterado.',
          })
          inv51.set('historico_status', JSON.stringify(hist51.slice(0, 30)))
        } catch (errHist51) {
          console.warn(
            '[migration 1778000002] falha ao registrar histórico da REC-0051:',
            errHist51,
          )
        }
        app.save(inv51)
        console.log(
          '[migration 1778000002] REC-0051: numero_rps corrigido 26 → 1631 (nota 26 e demais dados intactos).',
        )
      } else {
        console.log('[migration 1778000002] REC-0051: numero_rps=' + rps51 + ' (no-op).')
      }
    } else {
      console.log('[migration 1778000002] REC-0051 não encontrada (no-op).')
    }

    // ---- 3) Piso do contador: a Salvador emite com o próximo RPS (>= 1632) ----
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (fs) {
      const prox = fs.getInt('proximo_numero_nfse') || 0
      if (prox < 1632) {
        fs.set('proximo_numero_nfse', 1632)
        app.save(fs)
        console.log(
          '[migration 1778000002] piso proximo_numero_nfse elevado para 1632 (era ' + prox + ').',
        )
      } else {
        console.log('[migration 1778000002] proximo_numero_nfse=' + prox + ' (>= 1632, no-op).')
      }
    } else {
      console.log('[migration 1778000002] fiscal_settings ausente (no-op).')
    }
  },
  (app) => {
    // Reversão: não recontamina a fatura (os dados da nota 26 não voltam) e o
    // contador de numeração nunca regride.
  },
)
