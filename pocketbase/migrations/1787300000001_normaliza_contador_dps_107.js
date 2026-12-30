// v0.0.1241 — NORMALIZAÇÃO DO CONTADOR DE DPS (regra permanente do usuário:
// "nota não autorizada NÃO consome DPS; próxima DPS deve ser exatamente
// max(autorizada)+1, hoje 107").
//
// Estado provado no banco (preview, 30/12): fiscal_settings.proximo_numero_nfse
// = 1702 (contaminado pela faixa queimada 1600–1699 da série RPS velha) com
// ajuste manual ATIVO; o 106 gravado manualmente era válido mas foi descartado
// pela guarda antiga. ultimo_numero_nfse_autorizado = 1722 é da série RPS
// velha (NÃO confiável — painel mostra Nota Oficial 1609) e NÃO entra na
// fórmula (decisão v0.0.1239/1240: sem piso 1700/1722 em nenhum caminho).
//
// Esta migration: (a) grava proximo_numero_nfse = 107; (b) DESLIGA o ajuste
// manual de numeração (numeracao_ajuste_manual = false), preservando todos os
// demais campos; (c) não existe campo separado de contador de DPS na coleção
// (proximo_numero_nfe / proximo_numero_cobertura são de NF-e/cobertura e não
// são tocados). Idempotente: gravar 107 de novo é no-op; no banco vazio
// (sem fiscal_settings) retorna sem tocar em nada.
migrate(
  (app) => {
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (errFs) {
      console.warn('[migr-dps107] fiscal_settings indisponível (no-op): ' + errFs)
      return
    }
    if (!fs) {
      console.log('[migr-dps107] fiscal_settings vazio — no-op.')
      return
    }

    const antes = fs.getInt('proximo_numero_nfse') || 0
    const ajusteAntes = fs.getBool('numeracao_ajuste_manual') === true
    console.log(
      '[migr-dps107] estado atual: proximo_numero_nfse=' +
        antes +
        ', numeracao_ajuste_manual=' +
        ajusteAntes +
        ' (grava 107 e desliga ajuste manual)',
    )

    fs.set('proximo_numero_nfse', 107)
    fs.set('numeracao_ajuste_manual', false)
    app.save(fs)

    console.log(
      '[migr-dps107] OK: proximo_numero_nfse 107 gravado (' +
        antes +
        ' → 107) e ajuste manual desligado (' +
        ajusteAntes +
        ' → false). Demais campos preservados.',
    )
  },
  () => {
    // down: nada a desfazer deliberadamente — o contador correto (107) é o
    // estado canônico; voltar para 1702/ajuste manual recriaria o defeito.
  },
)
