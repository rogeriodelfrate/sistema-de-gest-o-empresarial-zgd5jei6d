// pocketbase/hooks/route_accounting_drive_import.js
// Varredura e importação de notas fiscais do Google Drive para a Contabilidade
// Regra: SOMENTE LEITURA na varredura; gravação exclusivamente sob confirmação explícita do usuário.
// Conector: modo owner (conta do builder) via $connectors.executeAsOwner('googledrive', ...)
// ATENÇÃO: Conforme arquitetura JSVM do PocketBase, todas as funções utilitárias devem ser declaradas
// inline dentro de cada callback de routerAdd para evitar ReferenceError por scoping de VM pool.

routerAdd(
  'GET',
  '/backend/v1/accounting/drive-status',
  (e) => {
    let driveConnected = false
    try {
      if (typeof $connectors !== 'undefined' && typeof $connectors.executeAsOwner === 'function') {
        const testRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
          pageSize: 1,
          fields: 'files(id, name)',
        })
        if (testRes && testRes.successful) {
          driveConnected = true
        }
      }
    } catch (err) {
      console.log('[drive-status] Erro ao testar conector:', err && err.message ? err.message : err)
    }

    return e.json(200, {
      ok: true,
      drive_connected: driveConnected,
      modo: 'owner',
      pasta_base: 'financeiro > notas emitidas > 2026',
      competencias_disponiveis: [
        '2026-05',
        '2026-06',
        '2026-07',
        '2026-08',
        '2026-09',
        '2026-10',
        '2026-11',
      ],
    })
  },
  $apis.requireAuth(),
)

// -------------------------------------------------------------
// ROTA 2: Varredura de Notas do Google Drive
// -------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/accounting/drive-scan',
  (e) => {
    function fnIsDevolucao(name) {
      if (!name) return false
      const lower = String(name).toLowerCase()
      return (
        lower.includes('devolucao') ||
        lower.includes('devolução') ||
        lower.includes('devolucoes') ||
        lower.includes('devoluções')
      )
    }

    function fnParseFilename(filename) {
      const clean = String(filename || '')
        .replace(/\.pdf$/i, '')
        .trim()
      const lower = clean.toLowerCase()

      let tipo = 'servico'
      if (
        lower.includes('danfe') ||
        lower.includes('nf-e') ||
        lower.includes('nfe') ||
        lower.includes('produto') ||
        lower.includes('material')
      ) {
        tipo = 'produto'
      } else if (
        lower.includes('nfs-e') ||
        lower.includes('nfse') ||
        lower.includes('servico') ||
        lower.includes('serviço')
      ) {
        tipo = 'servico'
      }

      let numero = ''
      const numMatch = clean.match(
        /(?:nfs-?e|danfe|nf-?e|nota|n[ºo]|nf)\s*[:._-]?\s*(\b\d{3,7}\b)/i,
      )
      if (numMatch && numMatch[1]) {
        numero = numMatch[1]
      } else {
        const anyNum = clean.match(/\b\d{3,7}\b/)
        if (anyNum) {
          numero = anyNum[0]
        }
      }

      if (numero && !tipo) {
        if (Number(numero) >= 20000) {
          tipo = 'produto'
        } else {
          tipo = 'servico'
        }
      }

      let cliente = ''
      if (clean.includes(' - ')) {
        const parts = clean.split(' - ')
        if (parts.length >= 2) {
          cliente = parts.slice(1).join(' - ').trim()
        }
      } else if (clean.includes('_')) {
        const parts = clean.split('_')
        if (parts.length >= 3) {
          cliente = parts[2].trim()
        } else if (parts.length === 2 && isNaN(parts[1])) {
          cliente = parts[1].trim()
        }
      }

      let valor = 0
      const valorMatch = clean.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/i)
      if (valorMatch && valorMatch[1]) {
        const rawVal = valorMatch[1].replace(/\./g, '').replace(',', '.')
        valor = Number(rawVal) || 0
      }

      return { tipo, numero, cliente, valor }
    }

    function fnCheckExistingInDatabase(numero, tipo, competencia) {
      if (!numero) return { exists: false, record: null }
      try {
        const cleanNum = String(numero).replace(/\D/g, '')
        if (!cleanNum) return { exists: false, record: null }

        const filter = `numero_nota ~ "${cleanNum}" && tipo = "${tipo}"`
        const records = $app.findRecordsByFilter('accounting_invoices', filter, '-data_emissao', 5)
        for (let i = 0; i < records.length; i++) {
          const rec = records[i]
          const recNum = String(rec.getString('numero_nota')).replace(/\D/g, '')
          if (recNum === cleanNum) {
            return {
              exists: true,
              origem: 'accounting_invoices',
              id: rec.id,
              competencia: rec.getString('competencia'),
              cliente: rec.getString('cliente'),
              valor: rec.getInt('valor_total') || 0,
            }
          }
        }

        const invRecords = $app.findRecordsByFilter(
          'invoices',
          `status != "Rascunho" && (numero ~ "${cleanNum}" || numero_nfe_oficial ~ "${cleanNum}" || numero_rps ~ "${cleanNum}")`,
          '-data_emissao',
          5,
        )
        for (let j = 0; j < invRecords.length; j++) {
          const inv = invRecords[j]
          const ofNum = String(
            inv.getString('numero_nfe_oficial') || inv.getString('numero'),
          ).replace(/\D/g, '')
          if (ofNum === cleanNum) {
            return {
              exists: true,
              origem: 'invoices',
              id: inv.id,
              cliente: inv.getString('cliente'),
              valor: inv.getInt('valor') || 0,
            }
          }
        }
      } catch (err) {
        console.log('[drive-dedupe] Erro ao checar dedupe no banco:', err)
      }

      return { exists: false, record: null }
    }

    function fnResolveMonthFolderId(targetMonthObj) {
      if (!targetMonthObj) return ''

      try {
        let finId = ''
        const finRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
          q: "mimeType = 'application/vnd.google-apps.folder' and (name contains 'Financeiro' or name contains 'financeiro') and trashed = false",
          pageSize: 10,
          fields: 'files(id, name, parents)',
        })
        const finFiles =
          finRes && finRes.data && Array.isArray(finRes.data.files) ? finRes.data.files : []
        if (finFiles.length > 0) {
          const match =
            finFiles.find((f) => f.name.toLowerCase().includes('001 - financeiro')) || finFiles[0]
          finId = match.id
        }

        let neId = ''
        if (finId) {
          const neRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
            q:
              "mimeType = 'application/vnd.google-apps.folder' and (name contains 'Notas Emitidas' or name contains 'notas emitidas') and '" +
              finId +
              "' in parents and trashed = false",
            pageSize: 10,
            fields: 'files(id, name)',
          })
          const neFiles =
            neRes && neRes.data && Array.isArray(neRes.data.files) ? neRes.data.files : []
          if (neFiles.length > 0) {
            neId = neFiles[0].id
          }
        }

        if (!neId) {
          const neFallback = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
            q: "mimeType = 'application/vnd.google-apps.folder' and (name contains '001 - Notas Emitidas' or name contains 'Notas Emitidas') and trashed = false",
            pageSize: 5,
            fields: 'files(id, name)',
          })
          const fFiles =
            neFallback && neFallback.data && Array.isArray(neFallback.data.files)
              ? neFallback.data.files
              : []
          if (fFiles.length > 0) {
            neId = fFiles[0].id
          }
        }

        let yearId = ''
        if (neId) {
          const yRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
            q:
              "mimeType = 'application/vnd.google-apps.folder' and name = '2026' and '" +
              neId +
              "' in parents and trashed = false",
            pageSize: 5,
            fields: 'files(id, name)',
          })
          const yFiles = yRes && yRes.data && Array.isArray(yRes.data.files) ? yRes.data.files : []
          if (yFiles.length > 0) {
            yearId = yFiles[0].id
          }
        }

        if (yearId) {
          const mRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
            q:
              "mimeType = 'application/vnd.google-apps.folder' and (name contains '" +
              targetMonthObj.mesNum +
              "' or name contains '" +
              targetMonthObj.pasta +
              "') and '" +
              yearId +
              "' in parents and trashed = false",
            pageSize: 10,
            fields: 'files(id, name)',
          })
          const mFiles = mRes && mRes.data && Array.isArray(mRes.data.files) ? mRes.data.files : []
          if (mFiles.length > 0) {
            return mFiles[0].id
          }
          return yearId
        }
      } catch (err) {
        console.log(
          '[drive-scan] Erro ao resolver ID da pasta:',
          err && err.message ? err.message : err,
        )
      }

      return ''
    }

    const reqInfo = e.requestInfo()
    const targetComp = reqInfo.query['competencia'] || ''

    const mesesDisponiveis = [
      { competencia: '2026-05', label: 'Maio/2026', pasta: '05 - Maio', mesNum: '05' },
      { competencia: '2026-06', label: 'Junho/2026', pasta: '06 - Junho', mesNum: '06' },
      { competencia: '2026-07', label: 'Julho/2026', pasta: '07 - Julho', mesNum: '07' },
      { competencia: '2026-08', label: 'Agosto/2026', pasta: '08 - Agosto', mesNum: '08' },
      { competencia: '2026-09', label: 'Setembro/2026', pasta: '09 - Setembro', mesNum: '09' },
      { competencia: '2026-10', label: 'Outubro/2026', pasta: '10 - Outubro', mesNum: '10' },
      { competencia: '2026-11', label: 'Novembro/2026', pasta: '11 - Novembro', mesNum: '11' },
    ]

    const mesesToScan = targetComp
      ? mesesDisponiveis.filter((m) => m.competencia === targetComp)
      : mesesDisponiveis

    const resultados = []
    let driveConnected = false

    if (typeof $connectors !== 'undefined' && typeof $connectors.executeAsOwner === 'function') {
      try {
        for (let mIdx = 0; mIdx < mesesToScan.length; mIdx++) {
          const monthObj = mesesToScan[mIdx]
          const targetFolderId = fnResolveMonthFolderId(monthObj)

          if (!targetFolderId) {
            console.log('[drive-scan] Pasta não encontrada para competência:', monthObj.competencia)
            continue
          }

          let pageToken = ''
          let pageCount = 0
          const maxPages = 10

          while (pageCount < maxPages) {
            pageCount++
            const listParams = {
              q:
                "mimeType = 'application/pdf' and '" +
                targetFolderId +
                "' in parents and trashed = false",
              pageSize: 100,
              fields: 'nextPageToken, files(id, name, mimeType, size, createdTime, modifiedTime)',
            }
            if (pageToken) {
              listParams.pageToken = pageToken
            }

            const listRes = $connectors.executeAsOwner(
              'googledrive',
              'GOOGLEDRIVE_LIST_FILES',
              listParams,
            )

            if (listRes && listRes.successful && listRes.data) {
              driveConnected = true
              const files = Array.isArray(listRes.data.files) ? listRes.data.files : []

              for (let i = 0; i < files.length; i++) {
                const file = files[i]
                const name = file.name || 'documento.pdf'

                if (fnIsDevolucao(name)) {
                  resultados.push({
                    drive_file_id: file.id,
                    drive_file_name: name,
                    tamanho: file.size || 0,
                    data_arquivo: file.createdTime || file.modifiedTime || '',
                    competencia: monthObj.competencia,
                    status: 'ignorado_devolucao',
                    status_motivo: 'Arquivo de devolução desconsiderado conforme regra de negócio',
                    numero_nota: '',
                    tipo: 'servico',
                    valor_total: 0,
                    cliente: '',
                  })
                  continue
                }

                const parsed = fnParseFilename(name)
                const comp = monthObj.competencia
                const fileDate = file.createdTime || file.modifiedTime || ''

                const dedupe = fnCheckExistingInDatabase(parsed.numero, parsed.tipo, comp)

                let itemStatus = 'pronto'
                let motivo = ''

                if (dedupe.exists) {
                  itemStatus = 'ja_registrado'
                  motivo = 'Já consta registrado na base contábil (' + dedupe.origem + ')'
                } else if (!parsed.numero) {
                  itemStatus = 'pendente_revisao'
                  motivo = 'Número da nota não detectado no nome — requer transcrição/conferência'
                } else if (parsed.valor <= 0) {
                  itemStatus = 'pronto'
                  motivo = parsed.cliente
                    ? 'Nota detectada (' + parsed.cliente + ') — aguardando transcrição de valor'
                    : 'Nota detectada — aguardando transcrição de valor'
                }

                resultados.push({
                  drive_file_id: file.id,
                  drive_file_name: name,
                  tamanho: file.size || 0,
                  data_arquivo: fileDate,
                  competencia: comp,
                  status: itemStatus,
                  status_motivo: motivo,
                  numero_nota: parsed.numero,
                  tipo: parsed.tipo,
                  valor_total: parsed.valor,
                  cliente: parsed.cliente,
                  data_emissao: fileDate ? fileDate.split('T')[0] : comp + '-01',
                  transcrito: parsed.valor > 0,
                })
              }

              pageToken = listRes.data.nextPageToken || ''
              if (!pageToken) {
                break
              }
            } else {
              if (listRes && !listRes.successful) {
                console.log('[drive-scan] Conector retornou erro:', listRes.error)
              }
              break
            }
          }
        }
      } catch (err) {
        console.log(
          '[drive-scan] Exceção ao consultar Drive via conector:',
          err && err.message ? err.message : err,
        )
      }
    }

    return e.json(200, {
      ok: true,
      drive_connected: driveConnected,
      total_encontrados: resultados.length,
      meses: mesesToScan,
      arquivos: resultados,
    })
  },
  $apis.requireAuth(),
)

// -------------------------------------------------------------
// ROTA 3: Transcrição de Documento PDF específico
// -------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/accounting/drive-transcribe',
  (e) => {
    function fnIsDevolucao(name) {
      if (!name) return false
      const lower = String(name).toLowerCase()
      return (
        lower.includes('devolucao') ||
        lower.includes('devolução') ||
        lower.includes('devolucoes') ||
        lower.includes('devoluções')
      )
    }

    function fnParseFilename(filename) {
      const clean = String(filename || '')
        .replace(/\.pdf$/i, '')
        .trim()
      const lower = clean.toLowerCase()

      let tipo = 'servico'
      if (
        lower.includes('danfe') ||
        lower.includes('nf-e') ||
        lower.includes('nfe') ||
        lower.includes('produto') ||
        lower.includes('material')
      ) {
        tipo = 'produto'
      } else if (
        lower.includes('nfs-e') ||
        lower.includes('nfse') ||
        lower.includes('servico') ||
        lower.includes('serviço')
      ) {
        tipo = 'servico'
      }

      let numero = ''
      const numMatch = clean.match(
        /(?:nfs-?e|danfe|nf-?e|nota|n[ºo]|nf)\s*[:._-]?\s*(\b\d{3,7}\b)/i,
      )
      if (numMatch && numMatch[1]) {
        numero = numMatch[1]
      } else {
        const anyNum = clean.match(/\b\d{3,7}\b/)
        if (anyNum) {
          numero = anyNum[0]
        }
      }

      if (numero && !tipo) {
        if (Number(numero) >= 20000) {
          tipo = 'produto'
        } else {
          tipo = 'servico'
        }
      }

      let cliente = ''
      if (clean.includes(' - ')) {
        const parts = clean.split(' - ')
        if (parts.length >= 2) {
          cliente = parts.slice(1).join(' - ').trim()
        }
      } else if (clean.includes('_')) {
        const parts = clean.split('_')
        if (parts.length >= 3) {
          cliente = parts[2].trim()
        } else if (parts.length === 2 && isNaN(parts[1])) {
          cliente = parts[1].trim()
        }
      }

      let valor = 0
      const valorMatch = clean.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/i)
      if (valorMatch && valorMatch[1]) {
        const rawVal = valorMatch[1].replace(/\./g, '').replace(',', '.')
        valor = Number(rawVal) || 0
      }

      return { tipo, numero, cliente, valor }
    }

    function fnCheckExistingInDatabase(numero, tipo, competencia) {
      if (!numero) return { exists: false, record: null }
      try {
        const cleanNum = String(numero).replace(/\D/g, '')
        if (!cleanNum) return { exists: false, record: null }

        const filter = `numero_nota ~ "${cleanNum}" && tipo = "${tipo}"`
        const records = $app.findRecordsByFilter('accounting_invoices', filter, '-data_emissao', 5)
        for (let i = 0; i < records.length; i++) {
          const rec = records[i]
          const recNum = String(rec.getString('numero_nota')).replace(/\D/g, '')
          if (recNum === cleanNum) {
            return {
              exists: true,
              origem: 'accounting_invoices',
              id: rec.id,
              competencia: rec.getString('competencia'),
              cliente: rec.getString('cliente'),
              valor: rec.getInt('valor_total') || 0,
            }
          }
        }

        const invRecords = $app.findRecordsByFilter(
          'invoices',
          `status != "Rascunho" && (numero ~ "${cleanNum}" || numero_nfe_oficial ~ "${cleanNum}" || numero_rps ~ "${cleanNum}")`,
          '-data_emissao',
          5,
        )
        for (let j = 0; j < invRecords.length; j++) {
          const inv = invRecords[j]
          const ofNum = String(
            inv.getString('numero_nfe_oficial') || inv.getString('numero'),
          ).replace(/\D/g, '')
          if (ofNum === cleanNum) {
            return {
              exists: true,
              origem: 'invoices',
              id: inv.id,
              cliente: inv.getString('cliente'),
              valor: inv.getInt('valor') || 0,
            }
          }
        }
      } catch (err) {
        console.log('[drive-dedupe] Erro ao checar dedupe no banco:', err)
      }

      return { exists: false, record: null }
    }

    const body = e.requestInfo().body || {}
    const fileId = body.drive_file_id
    const fileName = body.drive_file_name || ''
    const competencia = body.competencia || '2026-05'

    if (fnIsDevolucao(fileName)) {
      return e.json(200, {
        ok: true,
        ignorado: true,
        motivo: 'Arquivo identificado como devolução e desconsiderado.',
        item: {
          drive_file_id: fileId,
          drive_file_name: fileName,
          status: 'ignorado_devolucao',
        },
      })
    }

    const parsed = fnParseFilename(fileName)
    let numero = parsed.numero
    let tipo = parsed.tipo
    let cliente = parsed.cliente
    let valorTotal = parsed.valor
    let dataEmissao = competencia + '-01'
    let observacao = ''
    let transcritoComSucesso = false

    if (
      fileId &&
      typeof $connectors !== 'undefined' &&
      typeof $connectors.executeAsOwner === 'function'
    ) {
      try {
        const dlRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_DOWNLOAD_FILE', {
          fileId: fileId,
        })

        let pdfMarkdown = ''
        if (dlRes && dlRes.successful && dlRes.data) {
          const dlData = dlRes.data
          const s3Url =
            dlData.downloaded_file_content && dlData.downloaded_file_content.s3url
              ? dlData.downloaded_file_content.s3url
              : ''

          if (s3Url) {
            const fetchRes = $http.send({
              url: s3Url,
              method: 'GET',
              timeout: 20,
            })

            if (fetchRes && fetchRes.statusCode === 200) {
              const fileObj = $filesystem.fileFromBytes(fetchRes.raw, fileName || 'documento.pdf')
              if (
                typeof $documents !== 'undefined' &&
                typeof $documents.toMarkdown === 'function'
              ) {
                pdfMarkdown = $documents.toMarkdown(fileObj)
              }
            }
          }
        }

        if (pdfMarkdown && pdfMarkdown.length > 10) {
          transcritoComSucesso = true

          const valPatterns = [
            /(?:valor\s+total\s+da\s+nota|valor\s+dos\s+servi[çc]os|valor\s+l[íi]quido|total\s+da\s+nota|valor\s+total\s+da\s+nf-?e)[\s:=]*r?\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*,\d{2})/i,
            /(?:valor\s+total|total)[\s:=]*r?\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*,\d{2})/i,
          ]

          for (let vp = 0; vp < valPatterns.length; vp++) {
            const vMatch = pdfMarkdown.match(valPatterns[vp])
            if (vMatch && vMatch[1]) {
              const numStr = vMatch[1].replace(/\./g, '').replace(',', '.')
              const parsedVal = Number(numStr)
              if (parsedVal > 0) {
                valorTotal = parsedVal
                break
              }
            }
          }

          if (!cliente || cliente.length < 3) {
            const tomadorMatch = pdfMarkdown.match(
              /(?:tomador\s+de\s+servi[çc]os?|tomador|destinat[áa]rio)[\s\S]*?(?:raz[ãa]o\s+social|nome)[\s:=]*([^\n\r]+)/i,
            )
            if (tomadorMatch && tomadorMatch[1]) {
              cliente = tomadorMatch[1].replace(/[*_#]/g, '').trim()
            }
          }

          if (!numero) {
            const numPdfMatch = pdfMarkdown.match(
              /(?:n[úu]mero\s+da\s+nota|n[ºo]\s+da\s+nota|nf-?e\s+n[ºo]?|nfs-?e\s+n[ºo]?)[\s:=]*(\b\d{3,7}\b)/i,
            )
            if (numPdfMatch && numPdfMatch[1]) {
              numero = numPdfMatch[1]
            }
          }

          const dateMatch = pdfMarkdown.match(
            /(?:data\s+e\s+hora\s+da\s+emiss[ãa]o|data\s+de\s+emiss[ãa]o|emiss[ãa]o)[\s:=]*(\d{2}\/\d{2}\/\d{4})/i,
          )
          if (dateMatch && dateMatch[1]) {
            const [d, m, y] = dateMatch[1].split('/')
            dataEmissao = `${y}-${m}-${d}`
          }

          const discMatch = pdfMarkdown.match(
            /(?:discrimina[çc][ãa]o\s+dos\s+servi[çc]os)[\s:=]*([\s\S]*?)(?:c[óo]digo\s+de\s+tributa[çc][ãa]o|valor\s+total|$)/i,
          )
          if (discMatch && discMatch[1]) {
            observacao = discMatch[1].replace(/[*_#]/g, '').trim().substring(0, 300)
          }
        }
      } catch (transcribeErr) {
        console.log(
          '[drive-transcribe] Erro ao transcrever PDF via $documents:',
          transcribeErr && transcribeErr.message ? transcribeErr.message : transcribeErr,
        )
      }
    }

    const dedupe = fnCheckExistingInDatabase(numero, tipo, competencia)
    let status = 'pronto'
    let statusMotivo = ''

    if (dedupe.exists) {
      status = 'ja_registrado'
      statusMotivo = 'Já consta registrado no sistema (' + dedupe.origem + ')'
    } else if (!numero || valorTotal <= 0) {
      status = 'pendente_revisao'
      statusMotivo = 'Conferir valores ou número da nota antes de salvar'
    }

    return e.json(200, {
      ok: true,
      ignorado: false,
      item: {
        drive_file_id: fileId,
        drive_file_name: fileName,
        competencia,
        data_emissao: dataEmissao,
        numero_nota: numero,
        tipo: tipo,
        valor_total: valorTotal,
        cliente: cliente || 'Cliente a conferir',
        observacao,
        status,
        status_motivo: statusMotivo,
        transcrito: transcritoComSucesso,
      },
    })
  },
  $apis.requireAuth(),
)

// -------------------------------------------------------------
// ROTA 4: Confirmação e Criação de Lançamentos em Lote (Dedupe estrito)
// -------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/accounting/drive/import',
  (e) => {
    return e.json(307, { redirect: '/backend/v1/accounting/drive-import-confirm' })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/accounting/drive-import-confirm',
  (e) => {
    function fnIsDevolucao(name) {
      if (!name) return false
      const lower = String(name).toLowerCase()
      return (
        lower.includes('devolucao') ||
        lower.includes('devolução') ||
        lower.includes('devolucoes') ||
        lower.includes('devoluções')
      )
    }

    function fnCheckExistingInDatabase(numero, tipo, competencia) {
      if (!numero) return { exists: false, record: null }
      try {
        const cleanNum = String(numero).replace(/\D/g, '')
        if (!cleanNum) return { exists: false, record: null }

        const filter = `numero_nota ~ "${cleanNum}" && tipo = "${tipo}"`
        const records = $app.findRecordsByFilter('accounting_invoices', filter, '-data_emissao', 5)
        for (let i = 0; i < records.length; i++) {
          const rec = records[i]
          const recNum = String(rec.getString('numero_nota')).replace(/\D/g, '')
          if (recNum === cleanNum) {
            return {
              exists: true,
              origem: 'accounting_invoices',
              id: rec.id,
              competencia: rec.getString('competencia'),
              cliente: rec.getString('cliente'),
              valor: rec.getInt('valor_total') || 0,
            }
          }
        }

        const invRecords = $app.findRecordsByFilter(
          'invoices',
          `status != "Rascunho" && (numero ~ "${cleanNum}" || numero_nfe_oficial ~ "${cleanNum}" || numero_rps ~ "${cleanNum}")`,
          '-data_emissao',
          5,
        )
        for (let j = 0; j < invRecords.length; j++) {
          const inv = invRecords[j]
          const ofNum = String(
            inv.getString('numero_nfe_oficial') || inv.getString('numero'),
          ).replace(/\D/g, '')
          if (ofNum === cleanNum) {
            return {
              exists: true,
              origem: 'invoices',
              id: inv.id,
              cliente: inv.getString('cliente'),
              valor: inv.getInt('valor') || 0,
            }
          }
        }
      } catch (err) {
        console.log('[drive-dedupe] Erro ao checar dedupe no banco:', err)
      }

      return { exists: false, record: null }
    }

    const body = e.requestInfo().body || {}
    const items = body.items || []

    if (!Array.isArray(items) || items.length === 0) {
      return e.json(400, {
        ok: false,
        error: 'Nenhum item informado para importação.',
      })
    }

    const criados = []
    const ignorados = []
    const erros = []

    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const numNota = String(item.numero_nota || '').trim()
      const tipo = item.tipo === 'produto' ? 'produto' : 'servico'
      const comp = String(item.competencia || '').trim()
      const fileName = String(item.drive_file_name || '').trim()

      if (fnIsDevolucao(fileName)) {
        ignorados.push({
          item,
          motivo: 'Arquivo de devolução não pode ser importado.',
        })
        continue
      }

      if (!numNota) {
        erros.push({
          item,
          motivo: 'Número da nota ausente. Requer conferência manual.',
        })
        continue
      }

      const dedupe = fnCheckExistingInDatabase(numNota, tipo, comp)
      if (dedupe.exists) {
        ignorados.push({
          item,
          motivo: 'Duplicidade evitada: ' + dedupe.origem + ' (ID ' + dedupe.id + ')',
        })
        continue
      }

      const valTotal = Number(item.valor_total) || 0
      if (valTotal <= 0) {
        erros.push({
          item,
          motivo: 'Valor total zerado ou inválido.',
        })
        continue
      }

      try {
        const collection = $app.findCollectionByNameOrId('accounting_invoices')
        const record = new Record(collection)

        record.set('numero_nota', numNota)
        record.set('tipo', tipo)
        record.set('competencia', comp || '2026-05')
        record.set('data_emissao', item.data_emissao || comp + '-01')
        record.set('cliente', item.cliente || '')
        record.set('valor_total', valTotal)
        record.set('origem', 'drive_import')
        record.set(
          'observacao',
          'Importado do Google Drive via ' +
            (fileName || 'arquivo PDF') +
            (item.observacao ? ' | ' + item.observacao : ''),
        )

        $app.save(record)

        criados.push({
          id: record.id,
          numero_nota: numNota,
          tipo,
          competencia: comp,
          cliente: item.cliente,
          valor_total: valTotal,
        })
      } catch (saveErr) {
        console.log('[drive-confirm] Erro ao gravar accounting_invoices:', saveErr)
        erros.push({
          item,
          motivo: saveErr && saveErr.message ? saveErr.message : String(saveErr),
        })
      }
    }

    return e.json(200, {
      ok: true,
      total_recebidos: items.length,
      total_criados: criados.length,
      total_ignorados: ignorados.length,
      total_erros: erros.length,
      criados,
      ignorados,
      erros,
    })
  },
  $apis.requireAuth(),
)
