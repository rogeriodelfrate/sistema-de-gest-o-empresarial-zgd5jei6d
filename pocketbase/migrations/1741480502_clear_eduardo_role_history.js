migrate(
  (app) => {
    // Localizar o funcionário Eduardo Soares Estevão de Almeida (id: bnlyipje7vclt59)
    try {
      const eduardo = app.findFirstRecordByData('employees', 'id', 'bnlyipje7vclt59')
      if (eduardo) {
        // Limpar o histórico de cargos deixando array vazio ou null
        eduardo.set('historico_cargos', [])
        app.save(eduardo)
      }
    } catch (e) {
      // Caso não ache por id direto, busca por nome com Eduardo
      try {
        const records = app.findRecordsByFilter('employees', 'name ~ "Eduardo" || nome ~ "Eduardo"')
        for (const rec of records) {
          rec.set('historico_cargos', [])
          app.save(rec)
        }
      } catch (_) {}
    }
  },
  (app) => {
    // Reversão não necessária / opcional
  },
)
