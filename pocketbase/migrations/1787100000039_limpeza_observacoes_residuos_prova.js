// Limpeza na FONTE: remove definitivamente os resíduos JSON de prova
// (prova_cron_lc116_locacao, prova_avista_7dias, prova_modulo_fiscal_reg,
// prova_email_nfse_template_838, residuos_finais, falhas, provas...) que
// rotinas de teste de rodadas antigas gravaram em
// company_settings.texto_padrao_observacoes — e que a prévia de impressão
// das propostas estava renderizando ao lado do texto legítimo.
//
// PRESERVA todo texto legítimo: só remove chaves cujo nome é comprovadamente
// de prova (padrão prova_*) ou chaves de metadados das provas
// (residuos_finais/falhas/provas). Na dúvida, preserva (regra do usuário).
// Defesa em renderização: src/lib/observacoesProvaFilter.ts.
// Idempotente: numa 2ª execução não há mais chaves de prova → no-op.

migrate(
  (app) => {
    const settings = app.findFirstRecordByFilter('company_settings', 'id != ""')
    if (!settings) return

    const bruto = settings.getString('texto_padrao_observacoes') || ''
    if (bruto.trim() === '') return

    let obj = null
    try {
      const parsed = JSON.parse(bruto)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed
      }
    } catch (_) {
      obj = null
    }

    let novo = ''
    let removidas = []

    if (obj) {
      const legitimas = Object.keys(obj).filter(
        (k) => !/^prova/i.test(k) && !/^(residuos_finais|falhas|provas)$/i.test(k),
      )
      removidas = Object.keys(obj).filter((k) => !legitimas.includes(k))
      if (removidas.length === 0) return // nada a limpar — no-op
      const preservado = {}
      legitimas.forEach((k) => {
        preservado[k] = obj[k]
      })
      novo = Object.keys(preservado).length > 0 ? JSON.stringify(preservado) : ''
    } else {
      // texto livre: remove apenas blocos {"prova_...":{...}} embutidos
      novo = String(bruto).replace(
        /\{\s*"(?:prova|residuos_finais|falhas|provas)[^"]*"\s*:[\s\S]*?\}(?=\s*\{|$)/g,
        '',
      )
      if (novo === bruto) return // nada mudou — no-op
      removidas = ['blocos_json_embutidos']
    }

    settings.set('texto_padrao_observacoes', novo)
    app.save(settings)
    console.log(
      '[1787100000039] texto_padrao_observacoes: removidas ' +
        removidas.length +
        ' chave(s) de prova: ' +
        removidas.join(', '),
    )
  },
  (app) => {
    // downgrade: não recria resíduos (irreversível por design)
  },
)
