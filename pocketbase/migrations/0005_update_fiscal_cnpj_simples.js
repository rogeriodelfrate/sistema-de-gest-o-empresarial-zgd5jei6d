migrate(
  (app) => {
    // Atualizar fiscal_settings com os dados oficiais do usuário:
    // CNPJ 34324237000140 (34.324.237/0001-40) e regime Simples Nacional
    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      fs.set('empresa_cnpj', '34.324.237/0001-40')
      fs.set('regime_tributario', 'Simples Nacional')
      fs.set('empresa_razao_social', 'RD ENGENHARIA E SEGURANÇA LTDA')
      fs.set('empresa_ie', '126.453.909.116')
      fs.set('empresa_im', '554433')
      fs.set('provedor', 'nenhum')
      fs.set('conectado', false)
      fs.set('motivo_conexao', 'Integração em modo rascunho / manual até inserção de credenciais.')
      app.save(fs)
    } catch (_) {
      // Se não existir, criar com os dados informados
      try {
        const colFiscal = app.findCollectionByNameOrId('fiscal_settings')
        const r = new Record(colFiscal)
        r.set('singleton_key', 'only')
        r.set('empresa_cnpj', '34.324.237/0001-40')
        r.set('regime_tributario', 'Simples Nacional')
        r.set('empresa_razao_social', 'RD ENGENHARIA E SEGURANÇA LTDA')
        r.set('empresa_ie', '126.453.909.116')
        r.set('empresa_im', '554433')
        r.set('aliquota_padrao_icms', 18)
        r.set('aliquota_padrao_ipi', 0)
        r.set('provedor', 'nenhum')
        r.set('ambiente', 'homologacao')
        r.set('conectado', false)
        r.set('motivo_conexao', 'Integração em modo rascunho / manual até inserção de credenciais.')
        app.save(r)
      } catch (_) {}
    }

    // Garantir também Company Settings alinhado
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      cs.set('cnpj', '34.324.237/0001-40')
      cs.set('nome', 'RD ENGENHARIA E SEGURANÇA')
      app.save(cs)
    } catch (_) {}
  },
  (app) => {
    // Reversão segura
  },
)
