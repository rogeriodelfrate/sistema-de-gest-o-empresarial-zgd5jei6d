// pocketbase/migrations/1787100000011_fechamento_contab_cancela_maes_e_rec087.js
// =============================================================================
// FECHAMENTO DA CONTABILIDADE (peça de fechamento, v0.0.963)
// =============================================================================
// Corrige os 2 problemas restantes de NOVEMBRO/2026 achados na auditoria:
//
// PROBLEMA A — linhas-mãe duplicadas: faturas-mãe bipartidas de serviço
// (REC-090, REC-103, REC-110) geraram lançamento da MÃE citando a mesma NFS-e
// que a FILHA de serviço ativa (REC-xxx-SRV) já lançou. A mãe não deveria
// existir. Causa-raiz corrigida no hook lib_accounting_rule.js (v0.0.963):
// mãe bipartida com filha de serviço não gera lançamento.
//
// PROBLEMA B — REC-087: o lançamento ativo da mãe (NFS-e 55, R$ 20.438,95)
// aponta para NFS-e CANCELADA em 27/11 (filha REC-087-SRV 'Cancelada — Emitida
// fora do prazo'); o serviço foi reemitido em DEZEMBRO como REC-120/NFS-e 68,
// já lançado corretamente. O lançamento ativo de novembro deve sair da
// somatória.
//
// REGRAS DE SEGURANÇA:
// - NUNCA toca origem_lancamento='manual'.
// - NUNCA toca as filhas (REC-090/103/110-SRV e REC-087-SRV/PRD) nem dezembro.
// - Antes de cancelar a mãe, VALIDA no código que a filha ativa existe
//   (mesma numero_nota/NFS-e) — não cancela cegamente por numero_nota.
// - Idempotente: no-op em banco vazio ou já corrigido.
// - Sem status_servico como filtro de seleção (padrão que esconde defeitos).
// =============================================================================

migrate(
  (app) => {
    // ---------- helpers ----------
    function tenta(app_, colecao, filtro) {
      try {
        return app_.findRecordsByFilter(colecao, filtro, '-created', 50, 0)
      } catch (_) {
        return []
      }
    }
    function primeira(app_, colecao, filtro) {
      try {
        return app_.findFirstRecordByFilter(colecao, filtro)
      } catch (_) {
        return null
      }
    }

    // ---------- 1) REC-087: lançamento de NFS-e cancelada ----------
    var rec087 = primeira(app, 'invoices', 'numero = "REC-087" && tipo = "servico"')
    if (rec087) {
      var lanc087 = tenta(
        app,
        'accounting_invoices',
        'invoice_id = "' +
          rec087.id +
          '" && origem_lancamento = "sistema" && status_lancamento != "cancelado"',
      )
      var filha087Srv = primeira(
        app,
        'invoices',
        'fatura_pai = "' +
          rec087.id +
          '" && nota_divisao = "desdobrada_servico" && tipo = "servico"',
      )
      var notaCancelada087 =
        !!filha087Srv && String(filha087Srv.getString('status') || '').trim() === 'Cancelada'
      for (var i = 0; i < lanc087.length; i++) {
        var l087 = lanc087[i]
        // Só a linha que cita a NFS-e cancelada 55 (a da filha cancelada).
        var nn = String(l087.getString('numero_nota') || '').trim()
        if (!notaCancelada087) {
          console.log(
            '[FIX_CONTAB_FECH] REC-087: filha de serviço não está cancelada — linha ' +
              l087.id +
              ' preservada.',
          )
          continue
        }
        if (nn !== '55' && nn !== '55-SRV' && nn.indexOf('55') !== 0) {
          console.log(
            '[FIX_CONTAB_FECH] REC-087: linha ' +
              l087.id +
              ' (nota ' +
              nn +
              ') não cita a NFS-e cancelada 55 — preservada.',
          )
          continue
        }
        l087.set('status_lancamento', 'cancelado')
        l087.set(
          'cancel_motivo',
          'NFS-e 55 cancelada em 27/11/2026 (fatura REC-087-SRV cancelada — Emitida fora do prazo); serviço reemitido em 12/2026 como REC-120 / NFS-e 68, já lançado na competência correta.',
        )
        app.save(l087)
        console.log('[FIX_CONTAB_FECH] REC-087: lançamento ' + l087.id + ' cancelado (NFS-e 55).')
      }
    } else {
      console.log('[FIX_CONTAB_FECH] fatura REC-087 não encontrada — no-op.')
    }

    // ---------- 2) Mães duplicadas: REC-090 (NFS-e 56), REC-103 (59), REC-110 (63) ----------
    var maes = [
      { numero: 'REC-090', nfse: '56', valor: 4800 },
      { numero: 'REC-103', nfse: '59', valor: 1060 },
      { numero: 'REC-110', nfse: '63', valor: 1950 },
    ]
    for (var m = 0; m < maes.length; m++) {
      var cfg = maes[m]
      var mae = primeira(
        app,
        'invoices',
        'numero = "' + cfg.numero + '" && tipo = "servico" && nota_divisao = "mae"',
      )
      if (!mae) {
        console.log('[FIX_CONTAB_FECH] ' + cfg.numero + ': mãe não encontrada — no-op.')
        continue
      }

      // VALIDAÇÃO OBRIGATÓRIA: a filha de serviço ATIVA com a mesma NFS-e existe?
      var filhaAtiva = null
      var filhas = tenta(
        app,
        'invoices',
        'fatura_pai = "' + mae.id + '" && nota_divisao = "desdobrada_servico" && tipo = "servico"',
      )
      for (var f = 0; f < filhas.length; f++) {
        var fl = filhas[f]
        var nfseFilha = String(fl.getString('numero_nfse') || '').trim()
        var stFilha = String(fl.getString('status') || '').trim()
        if (nfseFilha === cfg.nfse && stFilha !== 'Cancelada' && stFilha !== 'Cancelado') {
          filhaAtiva = fl
          break
        }
      }
      if (!filhaAtiva) {
        console.log(
          '[FIX_CONTAB_FECH] ' +
            cfg.numero +
            ': SEM filha ativa da NFS-e ' +
            cfg.nfse +
            ' — lançamento da mãe NÃO é cancelado (segurança).',
        )
        continue
      }

      var lancMae = tenta(
        app,
        'accounting_invoices',
        'invoice_id = "' +
          mae.id +
          '" && origem_lancamento = "sistema" && tipo = "servico" && status_lancamento != "cancelado"',
      )
      var cancelouAlguma = false
      for (var k = 0; k < lancMae.length; k++) {
        var lm = lancMae[k]
        var nnMae = String(lm.getString('numero_nota') || '').trim()
        if (nnMae !== cfg.nfse) {
          console.log(
            '[FIX_CONTAB_FECH] ' +
              cfg.numero +
              ': lançamento ' +
              lm.id +
              ' (nota ' +
              nnMae +
              ') não é a linha duplicada da NFS-e ' +
              cfg.nfse +
              ' — preservado.',
          )
          continue
        }
        lm.set('status_lancamento', 'cancelado')
        lm.set(
          'cancel_motivo',
          'Lançamento duplicado: a fatura-mãe ' +
            cfg.numero +
            ' (bipartida) lançava a NFS-e ' +
            cfg.nfse +
            ' já lançada pela filha de serviço ativa ' +
            String(filhaAtiva.getString('numero') || filhaAtiva.id) +
            ' — o lançamento sai da filha (regra v0.0.963).',
        )
        app.save(lm)
        cancelouAlguma = true
        console.log(
          '[FIX_CONTAB_FECH] ' +
            cfg.numero +
            ': lançamento-mãe ' +
            lm.id +
            ' cancelado (duplicado da filha ' +
            String(filhaAtiva.getString('numero') || '') +
            ').',
        )
      }
      if (!cancelouAlguma) {
        console.log(
          '[FIX_CONTAB_FECH] ' + cfg.numero + ': nenhuma linha-mãe ativa a cancelar — no-op.',
        )
      }
    }

    console.log('[FIX_CONTAB_FECH] migração concluída (idempotente).')
  },
  (app) => {
    // down: nada reversível — correção pontual de dado (idempotente)
  },
)
