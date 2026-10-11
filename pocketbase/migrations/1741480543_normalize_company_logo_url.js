migrate(
  (app) => {
    // Normalizar company_settings para que o logo_url contenha o caminho padrão limpo
    // e singleton_key seja 'only'
    try {
      const records = app.findRecordsByFilter('company_settings', '', '', 10, 0)
      for (const cs of records) {
        const currentLogo = cs.getString('logo_url')
        // Se o logo_url contiver hash de build do Vite ou variações antigas,
        // normaliza para '/assets/logo-3d-trasnparente-84129.png'
        if (
          !currentLogo ||
          currentLogo.includes('logo-3d') ||
          currentLogo.includes('trasnparente') ||
          currentLogo.includes('transparente') ||
          currentLogo.includes('logo-2d') ||
          currentLogo.includes('logo-rd')
        ) {
          cs.set('logo_url', '/assets/logo-3d-trasnparente-84129.png')
        }
        if (!cs.getString('singleton_key')) {
          cs.set('singleton_key', 'only')
        }
        app.save(cs)
        console.log('company_settings logo_url normalizado com sucesso:', cs.getString('logo_url'))
      }
    } catch (err) {
      console.log('Aviso ao normalizar company_settings logo_url:', err)
    }
  },
  (app) => {
    // rollback suave se necessário
  },
)
