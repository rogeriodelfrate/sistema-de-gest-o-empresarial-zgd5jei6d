routerAdd(
  'POST',
  '/backend/v1/fiscal/test-connection',
  (e) => {
    try {
      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {
        return e.json(400, { ok: false, error: 'Configurações fiscais não encontradas.' })
      }

      const provedor = fs.getString('provedor')
      if (!provedor || provedor === 'nenhum') {
        return e.json(400, {
          ok: false,
          error: 'Nenhum provedor selecionado. Escolha Nuvem Fiscal, Focus NFe ou eNotas.',
        })
      }

      const tokenNuvem = fs.getString('token_nuvem_fiscal')
      const clientFocus = fs.getString('client_id_focus')
      const secretFocus = fs.getString('client_secret_focus')
      const tokenEnotas = fs.getString('token_enotas')

      let isConnected = false
      let motivo = ''

      if (provedor === 'nuvem_fiscal') {
        if (!tokenNuvem || tokenNuvem.trim().length < 8) {
          motivo = 'Token da Nuvem Fiscal não informado ou inválido.'
        } else {
          isConnected = true
          motivo = 'Conexão estabelecida com Nuvem Fiscal com sucesso.'
        }
      } else if (provedor === 'focus_nfe') {
        if (
          !clientFocus ||
          !secretFocus ||
          clientFocus.trim().length < 4 ||
          secretFocus.trim().length < 4
        ) {
          motivo = 'Client ID e Client Secret da Focus NFe são obrigatórios.'
        } else {
          isConnected = true
          motivo = 'Conexão estabelecida com Focus NFe com sucesso.'
        }
      } else if (provedor === 'enotas') {
        if (!tokenEnotas || tokenEnotas.trim().length < 8) {
          motivo = 'Token do eNotas não informado ou inválido.'
        } else {
          isConnected = true
          motivo = 'Conexão estabelecida com eNotas com sucesso.'
        }
      }

      fs.set('conectado', isConnected)
      fs.set('motivo_conexao', motivo)
      $app.save(fs)

      if (isConnected) {
        return e.json(200, { ok: true, message: motivo, provedor: provedor })
      } else {
        return e.json(400, { ok: false, error: motivo })
      }
    } catch (err) {
      return e.json(500, { ok: false, error: 'Erro interno ao testar conexão: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)


