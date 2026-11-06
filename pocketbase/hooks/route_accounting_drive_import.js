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
    let statusMsg = ''
    try {
      if (typeof $connectors !== 'undefined' && typeof $connectors.executeAsOwner === 'function') {
        // Assinatura correta: executeAsOwner(tool, args) — toolkit implícito na conta owner.
        const testRes = $connectors.executeAsOwner('GOOGLEDRIVE_LIST_FILES', {
          pageSize: 1,
          fields: 'files(id, name)',
        })
        if (testRes && testRes.successful) {
          driveConnected = true
        } else {
          console.log('[drive-status] Conector retornou erro:', testRes && testRes.error)
          statusMsg = 'Google Drive respondeu com erro na verificação de conexão (modo owner).'
        }
      } else {
        statusMsg = 'Conector do Google Drive não está habilitado neste app.'
      }
    } catch (err) {
      statusMsg =
        'Falha ao acessar o Google Drive via conector: ' +
        (err && err.message ? err.message : String(err))
      console.log('[drive-status] Erro ao testar conector:', err && err.message ? err.message : err)
    }

    if (!statusMsg) {
      statusMsg = driveConnected
        ? 'Google Drive conectado (modo owner).'
        : 'Google Drive não conectado.'
    }

    return e.json(200, {
      ok: true,
      connected: driveConnected,
      drive_connected: driveConnected,
      message: statusMsg,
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
// ROTA 2: Varredura de Notas do Google Drive com Leitura de PDF
// -------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/accounting/drive-scan',
  (e) => {
    function fnIsDevolucao(name, text) {
      const target = ((name || '') + ' ' + (text || '')).toLowerCase()
      return (
        target.includes('devolucao') ||
        target.includes('devolução') ||
        target.includes('devolucoes') ||
        target.includes('devoluções')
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
        const finRes = $connectors.executeAsOwner('GOOGLEDRIVE_LIST_FILES', {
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
          const neRes = $connectors.executeAsOwner('GOOGLEDRIVE_LIST_FILES', {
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
          const neFallback = $connectors.executeAsOwner('GOOGLEDRIVE_LIST_FILES', {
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
          const yRes = $connectors.executeAsOwner('GOOGLEDRIVE_LIST_FILES', {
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
          const mRes = $connectors.executeAsOwner('GOOGLEDRIVE_LIST_FILES', {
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

    function fnExtractPdfData(fileId, fileName) {
      if (!fileId) return null
      try {
        if (
          typeof $connectors === 'undefined' ||
          typeof $connectors.executeAsOwner !== 'function'
        ) {
          return null
        }

        const dlRes = $connectors.executeAsOwner('GOOGLEDRIVE_DOWNLOAD_FILE', {
          fileId: fileId,
        })

        if (!dlRes || !dlRes.successful || !dlRes.data) {
          return null
        }

        let markdown = ''
        const dlData = dlRes.data

        if (dlData.downloaded_file_content && typeof dlData.downloaded_file_content === 'object') {
          const dfc = dlData.downloaded_file_content
          if (dfc.s3url) {
            const fetchRes = $http.send({
              url: dfc.s3url,
              method: 'GET',
              timeout: 20,
            })
            if (fetchRes && fetchRes.statusCode === 200 && fetchRes.raw) {
              const fileObj = $filesystem.fileFromBytes(fetchRes.raw, fileName || 'documento.pdf')
              if (
                typeof $documents !== 'undefined' &&
                typeof $documents.toMarkdown === 'function'
              ) {
                const docRes = $documents.toMarkdown({ file: fileObj })
                if (docRes && typeof docRes === 'object') {
                  markdown = docRes.markdown || ''
                } else if (typeof docRes === 'string') {
                  markdown = docRes
                }
              }
            }
          }
        }

        if (!markdown || markdown.trim().length < 10) {
          return null
        }

        const text = markdown
        const textLower = text.toLowerCase()

        // 1. Identificação do Tipo (NFS-e = serviço; DANFE/NF-e = produto)
        let tipoDetected = ''
        if (
          textLower.includes('danfe') ||
          textLower.includes('documento auxiliar da nota fiscal eletrônica') ||
          textLower.includes('nota fiscal eletrônica') ||
          textLower.includes('danfe simplificado')
        ) {
          tipoDetected = 'produto'
        } else if (
          textLower.includes('nfs-e') ||
          textLower.includes('nota fiscal de serviços') ||
          textLower.includes('nota fiscal de servicos') ||
          textLower.includes('tomador de serviços') ||
          textLower.includes('prestador de serviços') ||
          textLower.includes('discriminação dos serviços') ||
          textLower.includes('discriminacao dos servicos')
        ) {
          tipoDetected = 'servico'
        }

        // 2. Extração de Número da Nota
        let numeroDetected = ''
        const numPatterns = [
          /(?:n[úu]mero\s+da\s+nota|n[ºo]\s+da\s+nota|n[úu]mero\s+da\s+nfs-?e|n[ºo]\s+da\s+nfs-?e|n[úu]mero\s+da\s+nf-?e|n[ºo]\s+da\s+nf-?e|n[ºo]\s*[:.]?)\s*(\b\d{3,7}\b)/i,
          /(?:nfs-?e|nf-?e|danfe|nota\s+fiscal)\s*(?:n[ºo]|n[ºo]\.|n\.|número|numero)?\s*[:.]?\s*(\b\d{3,7}\b)/i,
          /\bNº\s*(\d{3,7})\b/,
          /\bN[ºo]\s*(\d{3,7})\b/,
        ]
        for (let np = 0; np < numPatterns.length; np++) {
          const nm = text.match(numPatterns[np])
          if (nm && nm[1]) {
            numeroDetected = nm[1].trim()
            break
          }
        }

        // 3. Extração de Valor Total
        let valorDetected = 0
        const valPatterns = [
          /(?:valor\s+total\s+da\s+nota|valor\s+total\s+da\s+nf-?e|valor\s+total\s+dos\s+servi[çc]os|valor\s+l[íi]quido\s+da\s+nfs-?e|valor\s+l[íi]quido|total\s+da\s+nota|total\s+da\s+nfs-?e|total\s+geral)[\s:=]*r?\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*,\d{2})/i,
          /(?:valor\s+dos\s+servi[çc]os|total\s+dos\s+servi[çc]os)[\s:=]*r?\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*,\d{2})/i,
          /(?:valor\s+total|total)[\s:=]*r?\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*,\d{2})/i,
        ]
        for (let vp = 0; vp < valPatterns.length; vp++) {
          const vm = text.match(valPatterns[vp])
          if (vm && vm[1]) {
            const raw = vm[1].replace(/\./g, '').replace(',', '.')
            const valNum = Number(raw)
            if (valNum > 0) {
              valorDetected = valNum
              break
            }
          }
        }

        // 4. Extração de Data de Emissão (YYYY-MM-DD)
        let dataEmissaoDetected = ''
        const datePatterns = [
          /(?:data\s+e\s+hora\s+da\s+emiss[ãa]o|data\s+de\s+emiss[ãa]o|data\s+emiss[ãa]o|emiss[ãa]o)[\s:=]*(\d{2}\/\d{2}\/\d{4})/i,
          /(?:data\s+sa[íi]da\/entrada|data\s+da\s+emiss[ãa]o)[\s:=]*(\d{2}\/\d{2}\/\d{4})/i,
          /\b(\d{2}\/\d{2}\/\d{4})\b/,
        ]
        for (let dp = 0; dp < datePatterns.length; dp++) {
          const dm = text.match(datePatterns[dp])
          if (dm && dm[1]) {
            const [d, m, y] = dm[1].split('/')
            if (
              Number(y) >= 2020 &&
              Number(m) >= 1 &&
              Number(m) <= 12 &&
              Number(d) >= 1 &&
              Number(d) <= 31
            ) {
              dataEmissaoDetected = `${y}-${m}-${d}`
              break
            }
          }
        }

        // 5. Extração de Destinatário / Tomador
        let clienteDetected = ''
        const tomadorPatterns = [
          /(?:tomador\s+de\s+servi[çc]os?|tomador|destinat[áa]rio\s*\/\s*remetente|destinat[áa]rio)[\s\S]*?(?:raz[ãa]o\s+social|nome(?:\s*\/|\s+empresarial)?|nome)[\s:=]*([^\n\r|]{3,100})/i,
          /(?:destinat[áa]rio\s*\/\s*remetente|tomador)[\s\S]*?(?:nome\s*\/\s*raz[ãa]o\s+social)[\s:=]*([^\n\r|]{3,100})/i,
          /(?:cliente|sacado)[\s:=]*([^\n\r|]{3,100})/i,
        ]
        for (let tp = 0; tp < tomadorPatterns.length; tp++) {
          const tm = text.match(tomadorPatterns[tp])
          if (tm && tm[1]) {
            const rawCli = tm[1]
              .replace(/[*_#]/g, '')
              .replace(/^[:\s-]+/, '')
              .trim()
            if (rawCli && rawCli.length >= 3 && !rawCli.toLowerCase().includes('cnpj')) {
              clienteDetected = rawCli
              break
            }
          }
        }

        // 6. Extração de Observação:
        // "O campo de observação pode trazer o texto da descrição nas notas NFS-e. Nas notas NF-e, deixar em branco."
        let observacaoDetected = ''
        const effectiveTipo = tipoDetected || 'servico'
        if (effectiveTipo === 'servico') {
          const discPatterns = [
            /(?:discrimina[çc][ãa]o\s+dos\s+servi[çc]os|descri[çc][ãa]o\s+dos\s+servi[çc]os|servi[çc]os\s+prestados)[\s:=]*([\s\S]*?)(?:c[óo]digo\s+de\s+tributa[çc][ãa]o|valor\s+total|reten[çc][õo]es|impostos|dados\s+banc[áa]rios|$)/i,
            /(?:discrimina[çc][ãa]o)[\s:=]*([\s\S]*?)(?:valor\s+total|c[óo]digo|$)/i,
          ]
          for (let dip = 0; dip < discPatterns.length; dip++) {
            const discM = text.match(discPatterns[dip])
            if (discM && discM[1]) {
              const cleanDisc = discM[1].replace(/[*_#]/g, ' ').replace(/\s+/g, ' ').trim()
              if (cleanDisc && cleanDisc.length > 5) {
                observacaoDetected = cleanDisc.substring(0, 400)
                break
              }
            }
          }
        } else {
          // Nas notas NF-e, deixar em branco conforme solicitado
          observacaoDetected = ''
        }

        return {
          tipo: tipoDetected,
          numero: numeroDetected,
          valor: valorDetected,
          dataEmissao: dataEmissaoDetected,
          cliente: clienteDetected,
          observacao: observacaoDetected,
          rawLength: markdown.length,
          hasDevolucaoWord: fnIsDevolucao('', text),
        }
      } catch (err) {
        console.log(
          '[drive-extract-pdf] Erro ao extrair texto do PDF ' + fileName + ':',
          err && err.message ? err.message : err,
        )
        return null
      }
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
    let driveError = ''
    let pastaResolvida = ''

    if (typeof $connectors === 'undefined' || typeof $connectors.executeAsOwner !== 'function') {
      driveError = 'Conector do Google Drive não está habilitado neste app (modo owner).'
      console.log('[drive-scan] Conector indisponível: executeAsOwner não definido')
    } else {
      try {
        for (let mIdx = 0; mIdx < mesesToScan.length; mIdx++) {
          const monthObj = mesesToScan[mIdx]
          const targetFolderId = fnResolveMonthFolderId(monthObj)

          if (!targetFolderId) {
            console.log('[drive-scan] Pasta não encontrada para competência:', monthObj.competencia)
            driveError =
              'Não foi possível localizar a pasta do mês no Google Drive (' +
              monthObj.pasta +
              ') sob 001 - Financeiro / 001 - Notas Emitidas / 2026.'
            continue
          }
          pastaResolvida = monthObj.pasta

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

            const listRes = $connectors.executeAsOwner('GOOGLEDRIVE_LIST_FILES', listParams)

            if (listRes && listRes.successful && listRes.data) {
              driveConnected = true
              const files = Array.isArray(listRes.data.files) ? listRes.data.files : []

              for (let i = 0; i < files.length; i++) {
                const file = files[i]
                const name = file.name || 'documento.pdf'

                // 1. Checagem inicial de devolução pelo nome
                if (fnIsDevolucao(name, '')) {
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
                    observacao: '',
                  })
                  continue
                }

                // Fallback pelo nome do arquivo
                const parsedName = fnParseFilename(name)
                const comp = monthObj.competencia
                const fileDate = file.createdTime || file.modifiedTime || ''

                // 2. Abertura do PDF e extração do conteúdo real
                const pdfData = fnExtractPdfData(file.id, name)

                // Se o conteúdo do PDF contiver termo de devolução, ignora
                if (pdfData && pdfData.hasDevolucaoWord) {
                  resultados.push({
                    drive_file_id: file.id,
                    drive_file_name: name,
                    tamanho: file.size || 0,
                    data_arquivo: fileDate,
                    competencia: comp,
                    status: 'ignorado_devolucao',
                    status_motivo: 'Conteúdo do documento identificado como devolução',
                    numero_nota: pdfData.numero || parsedName.numero,
                    tipo: pdfData.tipo || parsedName.tipo,
                    valor_total: pdfData.valor || parsedName.valor,
                    cliente: pdfData.cliente || parsedName.cliente,
                    observacao: '',
                  })
                  continue
                }

                // Prioriza dados do PDF; usa nome do arquivo como fallback
                const numeroFinal = pdfData && pdfData.numero ? pdfData.numero : parsedName.numero
                const tipoFinal = pdfData && pdfData.tipo ? pdfData.tipo : parsedName.tipo
                const valorFinal = pdfData && pdfData.valor > 0 ? pdfData.valor : parsedName.valor
                const clienteFinal =
                  pdfData && pdfData.cliente ? pdfData.cliente : parsedName.cliente
                const dataEmissaoFinal =
                  pdfData && pdfData.dataEmissao
                    ? pdfData.dataEmissao
                    : fileDate
                      ? fileDate.split('T')[0]
                      : comp + '-01'
                const observacaoFinal = pdfData && pdfData.observacao ? pdfData.observacao : ''

                // Dedupe estrito contra banco de dados
                const dedupe = fnCheckExistingInDatabase(numeroFinal, tipoFinal, comp)

                let itemStatus = 'pronto'
                let motivo = ''

                if (dedupe.exists) {
                  itemStatus = 'ja_registrado'
                  motivo = 'Já consta registrado na base contábil (' + dedupe.origem + ')'
                } else if (!numeroFinal || valorFinal <= 0) {
                  itemStatus = 'pendente_revisao'
                  if (!numeroFinal && valorFinal <= 0) {
                    motivo = 'Número e valor não detectados no PDF/nome — requer revisão'
                  } else if (!numeroFinal) {
                    motivo = 'Número da nota não detectado — requer conferência manual'
                  } else {
                    motivo = 'Valor total zerado ou ilegível no PDF — requer conferência'
                  }
                } else if (!pdfData) {
                  // PDF não pôde ser aberto/lido, mas nome tinha dados suficientes
                  motivo =
                    'Dados obtidos pelo nome do arquivo (PDF ilegível ou sem texto selecionável)'
                } else {
                  motivo = 'Conteúdo validado com sucesso via PDF'
                }

                resultados.push({
                  drive_file_id: file.id,
                  drive_file_name: name,
                  tamanho: file.size || 0,
                  data_arquivo: fileDate,
                  competencia: comp,
                  status: itemStatus,
                  status_motivo: motivo,
                  numero_nota: numeroFinal,
                  tipo: tipoFinal,
                  valor_total: valorFinal,
                  cliente: clienteFinal,
                  data_emissao: dataEmissaoFinal,
                  observacao: observacaoFinal,
                  transcrito: !!(pdfData && pdfData.valor > 0),
                  origem_dados: pdfData ? 'pdf_conteudo' : 'nome_arquivo',
                })
              }

              pageToken = listRes.data.nextPageToken || ''
              if (!pageToken) {
                break
              }
            } else {
              if (listRes && !listRes.successful) {
                const errMsg =
                  (listRes.error &&
                    (listRes.error.message ||
                      listRes.error.description ||
                      String(listRes.error))) ||
                  'erro desconhecido do conector'
                console.log('[drive-scan] Conector retornou erro:', errMsg)
                driveError = 'O Google Drive respondeu com erro: ' + errMsg
              }
              break
            }
          }
        }
      } catch (err) {
        driveError =
          'Exceção ao consultar o Google Drive: ' + (err && err.message ? err.message : String(err))
        console.log('[drive-scan] Exceção ao consultar Drive via conector:', err)
      }
    }

    if (driveConnected && !driveError) {
      driveError = ''
    }

    return e.json(200, {
      ok: true,
      drive_connected: driveConnected,
      drive_error: driveError,
      pasta_resolvida: pastaResolvida,
      total_encontrados: resultados.length,
      meses: mesesToScan,
      arquivos: resultados,
    })
  },
  $apis.requireAuth(),
)

// -------------------------------------------------------------
// ROTA 3: Transcrição Sob Demanda de PDF Específico
// -------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/accounting/drive-transcribe',
  (e) => {
    function fnIsDevolucao(name, text) {
      const target = ((name || '') + ' ' + (text || '')).toLowerCase()
      return (
        target.includes('devolucao') ||
        target.includes('devolução') ||
        target.includes('devolucoes') ||
        target.includes('devoluções')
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

      let cliente = ''
      if (clean.includes(' - ')) {
        const parts = clean.split(' - ')
        if (parts.length >= 2) {
          cliente = parts.slice(1).join(' - ').trim()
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

    if (fnIsDevolucao(fileName, '')) {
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
        const dlRes = $connectors.executeAsOwner('GOOGLEDRIVE_DOWNLOAD_FILE', {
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

            if (fetchRes && fetchRes.statusCode === 200 && fetchRes.raw) {
              const fileObj = $filesystem.fileFromBytes(fetchRes.raw, fileName || 'documento.pdf')
              if (
                typeof $documents !== 'undefined' &&
                typeof $documents.toMarkdown === 'function'
              ) {
                const docRes = $documents.toMarkdown({ file: fileObj })
                if (docRes && typeof docRes === 'object') {
                  pdfMarkdown = docRes.markdown || ''
                } else if (typeof docRes === 'string') {
                  pdfMarkdown = docRes
                }
              }
            }
          }
        }

        if (pdfMarkdown && pdfMarkdown.length > 10) {
          transcritoComSucesso = true
          const textLower = pdfMarkdown.toLowerCase()

          if (fnIsDevolucao('', pdfMarkdown)) {
            return e.json(200, {
              ok: true,
              ignorado: true,
              motivo: 'Conteúdo do documento identificado como devolução.',
              item: {
                drive_file_id: fileId,
                drive_file_name: fileName,
                status: 'ignorado_devolucao',
              },
            })
          }

          if (
            textLower.includes('danfe') ||
            textLower.includes('documento auxiliar da nota fiscal eletrônica') ||
            textLower.includes('nota fiscal eletrônica')
          ) {
            tipo = 'produto'
          } else if (
            textLower.includes('nfs-e') ||
            textLower.includes('nota fiscal de serviços') ||
            textLower.includes('discriminação dos serviços')
          ) {
            tipo = 'servico'
          }

          const valPatterns = [
            /(?:valor\s+total\s+da\s+nota|valor\s+total\s+da\s+nf-?e|valor\s+total\s+dos\s+servi[çc]os|valor\s+l[íi]quido|total\s+da\s+nota|total\s+da\s+nfs-?e)[\s:=]*r?\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*,\d{2})/i,
            /(?:valor\s+dos\s+servi[çc]os|total\s+dos\s+servi[çc]os)[\s:=]*r?\$?\s*([0-9]{1,3}(?:\.[0-9]{3})*,\d{2})/i,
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

          const tomadorMatch = pdfMarkdown.match(
            /(?:tomador\s+de\s+servi[çc]os?|tomador|destinat[áa]rio\s*\/\s*remetente|destinat[áa]rio)[\s\S]*?(?:raz[ãa]o\s+social|nome(?:\s*\/|\s+empresarial)?|nome)[\s:=]*([^\n\r|]{3,100})/i,
          )
          if (tomadorMatch && tomadorMatch[1]) {
            const rawCli = tomadorMatch[1].replace(/[*_#]/g, '').trim()
            if (rawCli && rawCli.length >= 3 && !rawCli.toLowerCase().includes('cnpj')) {
              cliente = rawCli
            }
          }

          const numPdfMatch = pdfMarkdown.match(
            /(?:n[úu]mero\s+da\s+nota|n[ºo]\s+da\s+nota|n[úu]mero\s+da\s+nfs-?e|n[ºo]\s+da\s+nfs-?e|nf-?e\s+n[ºo]?|nfs-?e\s+n[ºo]?)[\s:=]*(\b\d{3,7}\b)/i,
          )
          if (numPdfMatch && numPdfMatch[1]) {
            numero = numPdfMatch[1].trim()
          }

          const dateMatch = pdfMarkdown.match(
            /(?:data\s+e\s+hora\s+da\s+emiss[ãa]o|data\s+de\s+emiss[ãa]o|data\s+emiss[ãa]o|emiss[ãa]o)[\s:=]*(\d{2}\/\d{2}\/\d{4})/i,
          )
          if (dateMatch && dateMatch[1]) {
            const [d, m, y] = dateMatch[1].split('/')
            if (Number(y) >= 2020) {
              dataEmissao = `${y}-${m}-${d}`
            }
          }

          if (tipo === 'servico') {
            const discMatch = pdfMarkdown.match(
              /(?:discrimina[çc][ãa]o\s+dos\s+servi[çc]os|descri[çc][ãa]o\s+dos\s+servi[çc]os)[\s:=]*([\s\S]*?)(?:c[óo]digo\s+de\s+tributa[çc][ãa]o|valor\s+total|reten[çc][õo]es|$)/i,
            )
            if (discMatch && discMatch[1]) {
              observacao = discMatch[1]
                .replace(/[*_#]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
                .substring(0, 400)
            }
          } else {
            observacao = ''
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

        // Nas NFS-e, observação com texto dos serviços; nas NF-e, em branco.
        const customObs = String(item.observacao || '').trim()
        if (tipo === 'servico' && customObs) {
          record.set('observacao', customObs)
        } else if (tipo === 'servico') {
          record.set('observacao', 'Importado do Google Drive (' + (fileName || 'NFS-e') + ')')
        } else {
          // NF-e: deixar em branco
          record.set('observacao', '')
        }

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
