migrate(
  (app) => {
    // 1. Limpar o registro de teste de sanção disciplinar do funcionário Eduardo Soares Estevão de Almeida
    try {
      const eduardo = app.findFirstRecordByData('employees', 'id', 'bnlyipje7vclt59')
      if (eduardo) {
        // Remover a sanção de teste mantendo os outros campos intactos
        const rawSancoes = eduardo.getString('sancoes')
        let sancoes = []
        try {
          sancoes = JSON.parse(rawSancoes) || []
        } catch (_) {
          sancoes = []
        }

        // Filtrar excluindo a sanção de Advertência Verbal de teste
        const sancoesFiltradas = sancoes.filter((s) => {
          // Identificador específico xc5y6sa ou tipo Advertência Verbal de teste
          if (s.id === 'xc5y6sa') return false
          if (s.tipo === 'Advertência Verbal' && s.data === '2026-10-09') return false
          return true
        })

        eduardo.set('sancoes', sancoesFiltradas)
        app.save(eduardo)
      }
    } catch (e) {
      // Caso não localize pelo ID exato, busca por filtro
      try {
        const records = app.findRecordsByFilter('employees', 'nome ~ "Eduardo Soares"')
        for (const rec of records) {
          const rawSancoes = rec.getString('sancoes')
          let sancoes = []
          try {
            sancoes = JSON.parse(rawSancoes) || []
          } catch (_) {
            sancoes = []
          }
          const sancoesFiltradas = sancoes.filter((s) => {
            if (s.id === 'xc5y6sa') return false
            if (s.tipo === 'Advertência Verbal') return false
            return true
          })
          rec.set('sancoes', sancoesFiltradas)
          app.save(rec)
        }
      } catch (_) {}
    }
  },
  (app) => {
    // Reversão opcional/não necessária para limpeza de dado de teste
  },
)
