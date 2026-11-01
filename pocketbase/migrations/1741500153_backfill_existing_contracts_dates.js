migrate(
  (app) => {
    // Backfill inteligente para registros criados antes da adição dos campos dia_vencimento e dia_emissao
    // Se dia_vencimento for 0 ou nulo, mas dia_referencia for válido, backfill com dia_referencia.
    // Se valor_visita_improdutiva for nulo/indefinido (ou 0 em registros antigos onde não havia o campo),
    // podemos deixar como null ou preservar.
    const contracts = app.findRecordsByFilter(
      'contracts',
      'dia_vencimento = 0 || dia_vencimento = null',
      '',
      100,
    )
    for (const c of contracts) {
      const diaRef = c.getInt('dia_referencia')
      if (diaRef > 0) {
        c.set('dia_vencimento', diaRef)
        c.set('dia_emissao', diaRef)
      }
      // Se composicao_campos tiver SLA e prazo_chamado_urgente estiver vazio:
      const comp = c.get('composicao_campos')
      if (comp && typeof comp === 'object' && comp.sla && !c.getString('prazo_chamado_urgente')) {
        const slaVal = String(comp.sla).trim()
        c.set('prazo_chamado_urgente', /^\d+$/.test(slaVal) ? `até ${slaVal} horas` : slaVal)
      }
      app.save(c)
    }
  },
  () => {},
)
