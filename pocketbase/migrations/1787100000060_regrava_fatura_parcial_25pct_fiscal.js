/// <reference path="../pb_data/types.d.ts" />
/**
 * Migration 1787100000060 — LADO FISCAL DA FATURA PARCIAL 25% DA 438/26 (REC-150)
 *
 * A REC-149 (parcial 25%) foi apagada pelo usuário após a falha de emissão e
 * RECRIADA como REC-150 — nasceu de novo SEM o lado fiscal (status_servico
 * vazio, nota_divisao 'unica', tipo_documento_financeiro vazio), porque a
 * correção na fonte (InvoiceForm) cobria só link_proposta, não o caminho
 * "Nova Fatura" por link_orcamento.
 *
 * Alvo: fatura com numero='REC-150'; se inexistente, fallback determinístico
 * (valor=11196.69 && link_proposta vazio && tipo='servico' && status='Rascunho').
 *
 * Grava SOMENTE o lado fiscal NFS-e (padrão emitível da REC-148):
 *   status_servico='Pendente', nota_divisao='desdobrada_servico',
 *   tipo_documento_financeiro='fatura_mae', provedor='manual' se vazio.
 * NÃO TOCA: valor, valor_servicos, status, link_proposta, link_orcamento,
 * historico_status, itens, descontos. REC-148 jamais é tocada.
 * IDEMPOTENTE (guarda: só se status_servico vazio), com logs início/fim/aborto.
 */
migrate(
  (app) => {
    console.log('[migra 060 parcial 25%] INÍCIO — gravação do lado fiscal NFS-e')

    var inv = null
    var alvos = app.findRecordsByFilter('invoices', "numero = 'REC-150'", '-created', 1, 0)
    if (alvos.length > 0) {
      inv = alvos[0]
    } else {
      console.log('[migra 060 parcial 25%] REC-150 ausente — usando fallback por perfil')
      var fallback =
        "valor = 11196.69 && link_proposta = '' && tipo = 'servico' && status = 'Rascunho'"
      var cands = app.findRecordsByFilter('invoices', fallback, '-created', 1, 0)
      if (cands.length > 0) inv = cands[0]
    }
    if (!inv) {
      console.log('[migra 060 parcial 25%] ABORTO: nenhuma fatura-alvo encontrada')
      return
    }
    var invId = inv.get('id')

    var statusAtual = String(inv.get('status_servico') || '')
    if (statusAtual !== '') {
      console.log(
        '[migra 060 parcial 25%] ABORTO: status_servico já preenchido ("' +
          statusAtual +
          '") — nada a fazer',
      )
      return
    }

    console.log(
      '[migra 060 parcial 25%] fatura id=' +
        invId +
        ' numero=' +
        String(inv.get('numero') || '') +
        ' valor=' +
        (Number(inv.get('valor')) || 0).toFixed(2) +
        ' status=' +
        String(inv.get('status') || '') +
        ' status_servico=(vazio) nota_divisao=' +
        String(inv.get('nota_divisao') || '(vazio)') +
        ' tipo_documento_financeiro=' +
        String(inv.get('tipo_documento_financeiro') || '(vazio)'),
    )

    inv.set('status_servico', 'Pendente')
    inv.set('nota_divisao', 'desdobrada_servico')
    inv.set('tipo_documento_financeiro', 'fatura_mae')
    if (!String(inv.get('provedor') || '')) inv.set('provedor', 'manual')
    app.save(inv)

    console.log(
      '[migra 060 parcial 25%] FIM — fatura regravada: status_servico=Pendente ' +
        'nota_divisao=desdobrada_servico tipo_documento_financeiro=fatura_mae',
    )
  },
  (app) => {
    // Revert: no-op (correção de dados pontual, não de estrutura)
  },
)
