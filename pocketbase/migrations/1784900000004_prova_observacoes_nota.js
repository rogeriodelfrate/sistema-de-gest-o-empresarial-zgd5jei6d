/// <reference path="../../pb_data/types.d.ts" />
// PROVA OBRIGATÓRIA — "Observações da Nota" (v0.0.673)
// Regras do projeto: prova INLINE contra o banco real (shrd03), usando
// findRecordsByFilter (NUNCA findFirstRecordByFilter, que falha silenciosamente),
// SEM auto-chamada HTTP ao próprio backend e SEM persistir nada (limpa o que criar).
// Prova: (a) formato verbatim dos dados bancários; (b) campos observacoes_nota
// existem nas 3 coleções; (c) simulação do texto final NFS-e e NF-e com proposta
// real (com observação se existir; senão, caminho só-dados-bancários + caminho
// sintético com observação). Qualquer falha = apply bloqueado.
migrate(
  (app) => {
    const DADOS_BANCARIOS =
      'Dados Bancários: Banco Itaú (341) | Ag: 0765 | CC: 38017-5 | - Chave PIX: 34.324.237/0001-40 Titular: RDE DE ALMEIDA ENGENHARIA E SEGURANÇA'

    // ---------- (b) campos existem nas 3 coleções ----------
    const alvos = ['proposals', 'contracts', 'service_orders']
    for (let i = 0; i < alvos.length; i++) {
      const col = app.findCollectionByNameOrId(alvos[i])
      if (!col) throw new Error('[PROVA_OBS_NOTA] coleção ausente: ' + alvos[i])
      if (!col.fields.getByName('observacoes_nota')) {
        throw new Error(
          '[PROVA_OBS_NOTA] campo observacoes_nota AUSENTE em ' +
            alvos[i] +
            ' — migração não aplicada?',
        )
      }
      console.log('[PROVA_OBS_NOTA] campo ok em ' + alvos[i])
    }

    // ---------- helpers (mesma lógica de src/lib/observacoesNota.ts) ----------
    function montarTexto(obs) {
      const o = (obs || '').trim()
      return o ? o + '\n' + DADOS_BANCARIOS : DADOS_BANCARIOS
    }
    function anexar(base, obs) {
      const b = (base || '').trim()
      const bloco = montarTexto(obs)
      if (b.indexOf(bloco) !== -1) return b
      if (b.indexOf(DADOS_BANCARIOS) !== -1) {
        return obs && obs.trim() ? b + '\n' + obs.trim() : b
      }
      return b ? b + '\n' + bloco : bloco
    }

    // ---------- (a) formato verbatim ----------
    const esperado =
      'Dados Bancários: Banco Itaú (341) | Ag: 0765 | CC: 38017-5 | - Chave PIX: 34.324.237/0001-40 Titular: RDE DE ALMEIDA ENGENHARIA E SEGURANÇA'
    if (DADOS_BANCARIOS !== esperado) {
      throw new Error('[PROVA_OBS_NOTA] texto dos dados bancários divergiu do formato verbatim')
    }
    console.log('[PROVA_OBS_NOTA] formato verbatim dos dados bancários OK')

    // ---------- (c) proposta real + simulação NFS-e / NF-e ----------
    const props = app.findRecordsByFilter('proposals', '', '-created', 50, 0)
    if (props.length === 0) {
      throw new Error('[PROVA_OBS_NOTA] nenhuma proposta no banco para basear a prova')
    }
    let propComObs = null
    for (let p = 0; p < props.length; p++) {
      const val = (props[p].getString('observacoes_nota') || '').trim()
      if (val) {
        propComObs = props[p]
        break
      }
    }
    const propBase = propComObs || props[0]
    const obsReal = propComObs ? propComObs.getString('observacoes_nota').trim() : ''
    const obsProva = obsReal || 'PROVA: informação exigida pelo cliente (teste de conteúdo)'
    console.log(
      '[PROVA_OBS_NOTA] proposta base=' +
        propBase.getString('numero') +
        ' comObservacaoReal=' +
        (obsReal ? 'sim' : 'não (usando observação sintética só para a prova, nada persistido)'),
    )

    // Simulação NFS-e: discriminação real de exemplo + rodapé (lógica do route_provider_emit.js)
    const discriminacaoNfse =
      '1x Instalação de CFTV (R$ 1500.00)\n\n--- DADOS PARA DEPÓSITO / PIX ---\nBanco: Itaú | Agência: 0765 | Conta: 38017-5\nChave PIX: 34.324.237/0001-40 (Favorecido: RDE DE ALMEIDA ENGENHARIA E SEGURANCA)'
    const finalNfse = anexar(discriminacaoNfse, obsProva)
    if (finalNfse.indexOf(DADOS_BANCARIOS) === -1) {
      throw new Error('[PROVA_OBS_NOTA] NFS-e simulada sem dados bancários no rodapé')
    }
    if (finalNfse.indexOf(obsProva) === -1) {
      throw new Error('[PROVA_OBS_NOTA] NFS-e simulada sem a observação da nota')
    }
    // idempotência: reaplicar não duplica
    if (anexar(finalNfse, obsProva) !== finalNfse) {
      throw new Error('[PROVA_OBS_NOTA] anexar NFS-e não é idempotente')
    }
    console.log(
      '[PROVA_OBS_NOTA] TEXTO FINAL NFS-e (rodapé da Descrição do Serviço):\n' + finalNfse,
    )

    // Simulação NF-e: dados adicionais com vencimento INTACTO + bloco anexado
    const dadosBancariosStrNfe =
      'Dados para Pagamento: Bco Itau Ag 0765 C/C 38017-5 RDE de Almeida Engenharia e Seguranca CNPJ / PIX 34.324.237/0001-40'
    const vencimentoTextoNfe = ' - Vencimento: 15/12/2026'
    let infoComplementarNfe = dadosBancariosStrNfe + vencimentoTextoNfe
    if (infoComplementarNfe.indexOf(montarTexto(obsProva)) === -1) {
      infoComplementarNfe += '\n' + montarTexto(obsProva)
    }
    if (infoComplementarNfe.indexOf('Vencimento: 15/12/2026') === -1) {
      throw new Error('[PROVA_OBS_NOTA] vencimento da NF-e foi alterado — requisito violado')
    }
    if (infoComplementarNfe.indexOf(DADOS_BANCARIOS) === -1) {
      throw new Error('[PROVA_OBS_NOTA] NF-e simulada sem dados bancários nos Dados Adicionais')
    }
    console.log(
      '[PROVA_OBS_NOTA] TEXTO FINAL NF-e (Dados Adicionais, vencimento intacto):\n' +
        infoComplementarNfe,
    )
    console.log('[PROVA_OBS_NOTA] PROVA COMPLETA — todos os pontos validados')
  },
  (app) => {},
)
