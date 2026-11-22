// pocketbase/hooks/route_corporate_drive_docs.js
// Documentos Corporativos (Administrativo > Documentos): listagem AO VIVO das pastas
// do Google Drive. Cada aba do app espelha UMA pasta (modo owner, conta do builder):
//   crea                -> 010 - Documentos › Documentos › CREA
//   empresa             -> 010 - Documentos › Documentos › Empresa
//   seguranca_trabalho  -> 010 - Documentos › Documentos › Segurança do Trabalho
//   certidoes           -> 010 - Documentos › Documentos › Capacidade Técnica
// As pastas "Documentação Pronampe Jul21" e "Documentação Emprestimo Caixa2024"
// NÃO são mapeadas (fora do escopo, por decisão do usuário).
// SOMENTE LEITURA — nenhum dado de documento é gravado no banco; o Drive é a fonte.
// Funções utilitárias inline no callback (scoping de VM pool do PocketBase).

routerAdd(
  'GET',
  '/backend/v1/corporate/drive-docs',
  (e) => {
    // Pastas oficiais por categoria (IDs reais do Drive, nunca nomes)
    const PASTAS_POR_CATEGORIA = {
      crea: { id: '1HJea04UtaFOWt0XpFCFxSmnwv7F3-a82', nome: 'CREA' },
      empresa: { id: '1KlXWSJLu6H2rs5kq0E5X0BtNJFnCw3sD', nome: 'Empresa' },
      seguranca_trabalho: {
        id: '1H7AF48HxabTD0hp_x60KXnRjm7fVOY_i',
        nome: 'Segurança do Trabalho',
      },
      certidoes: { id: '1iMDieR7rTIADdcnzMcqNBhBEv1mIhQBX', nome: 'Capacidade Técnica' },
    }

    // Aceita somente IDs conhecidos — nunca um ID arbitrário vindo da query
    function fnResolverCategoria(cat) {
      const key = String(cat || '').trim()
      return PASTAS_POR_CATEGORIA[key] || null
    }

    function fnMimeTypeParaTipo(mime) {
      const m = String(mime || '')
      if (m === 'application/vnd.google-apps.folder') return 'pasta'
      if (m.indexOf('pdf') >= 0) return 'pdf'
      if (m.indexOf('word') >= 0 || m.indexOf('document') >= 0) return 'documento'
      if (m.indexOf('spreadsheet') >= 0 || m.indexOf('ms-excel') >= 0 || m.indexOf('excel') >= 0)
        return 'planilha'
      if (m.indexOf('presentation') >= 0) return 'apresentacao'
      if (m.indexOf('image/') === 0) return 'imagem'
      return 'arquivo'
    }

    const reqInfo = e.requestInfo()
    const categoriaParam = String(reqInfo.query['categoria'] || '').trim()

    // Uma categoria específica ou todas (para contadores das abas)
    const categorias = categoriaParam
      ? [categoriaParam]
      : ['crea', 'empresa', 'seguranca_trabalho', 'certidoes']

    const documentos = []
    const erros = []
    let driveConectado = false
    let driveErro = ''

    if (typeof $connectors === 'undefined' || typeof $connectors.executeAsOwner !== 'function') {
      driveErro = 'Conector do Google Drive não está habilitado neste app (modo owner).'
    } else {
      for (let ci = 0; ci < categorias.length; ci++) {
        const cat = categorias[ci]
        const pasta = fnResolverCategoria(cat)
        if (!pasta) {
          erros.push({ categoria: cat, motivo: 'Categoria sem pasta mapeada no Drive.' })
          continue
        }

        try {
          let pageToken = ''
          let pageCount = 0
          const maxPages = 10

          while (pageCount < maxPages) {
            pageCount++
            const listParams = {
              folderId: pasta.id,
              q: 'trashed = false',
              orderBy: 'name_natural asc',
              pageSize: 200,
              fields:
                'nextPageToken, files(id, name, mimeType, size, modifiedTime, webViewLink, iconLink)',
              supportsAllDrives: true,
              includeItemsFromAllDrives: true,
            }
            if (pageToken) listParams.pageToken = pageToken

            const listRes = $connectors.executeAsOwner('GOOGLEDRIVE_FIND_FILE', listParams)

            if (listRes && listRes.successful && listRes.data) {
              driveConectado = true
              const files = Array.isArray(listRes.data.files) ? listRes.data.files : []

              for (let i = 0; i < files.length; i++) {
                const f = files[i]
                documentos.push({
                  id: 'drive_' + (f.id || ''),
                  drive_file_id: f.id || '',
                  categoria: cat,
                  pasta_nome: pasta.nome,
                  titulo: f.name || 'Sem nome',
                  tipo: fnMimeTypeParaTipo(f.mimeType),
                  mime_type: f.mimeType || '',
                  tamanho_bytes: Number(f.size) || 0,
                  data_modificacao: f.modifiedTime || '',
                  link_visualizacao:
                    f.webViewLink ||
                    (f.id ? 'https://drive.google.com/file/d/' + f.id + '/view' : ''),
                  subtipo: '',
                })
              }

              pageToken = listRes.data.nextPageToken || ''
              if (!pageToken) break
            } else {
              const errMsg =
                listRes && listRes.error
                  ? listRes.error.message || listRes.error.description || String(listRes.error)
                  : 'erro desconhecido do conector'
              console.log('[corporate-docs] Erro ao listar pasta ' + pasta.nome + ': ' + errMsg)
              erros.push({ categoria: cat, motivo: 'Google Drive respondeu: ' + errMsg })
              driveErro = 'O Google Drive respondeu com erro: ' + errMsg
              break
            }
          }
        } catch (err) {
          const msg = err && err.message ? err.message : String(err)
          console.log('[corporate-docs] Exceção ao listar pasta ' + pasta.nome + ': ' + msg)
          erros.push({ categoria: cat, motivo: 'Exceção: ' + msg })
          driveErro = 'Exceção ao consultar o Google Drive: ' + msg
        }
      }
    }

    return e.json(200, {
      ok: erros.length === 0,
      drive_connected: driveConectado,
      drive_error: driveErro,
      erros: erros,
      total: documentos.length,
      documentos: documentos,
    })
  },
  $apis.requireAuth(),
)
