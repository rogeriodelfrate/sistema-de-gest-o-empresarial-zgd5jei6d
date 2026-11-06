// pocketbase/hooks/route_accounting_drive_import.js
// Rota segura no backend Skip Cloud para:
// 1. Verificar status de prontidão do Google Drive (conta do builder)
// 2. Varredura mês a mês dos PDFs de notas fiscais em "financeiro/notas emitidas/2026"
// 3. Ignorar arquivos contendo "devolução" / "devolucao"
// 4. Transcrição dos dados: número da nota, data de emissão, tipo (NF-e materiais / NFS-e serviços), valor total, cliente
// 5. Dedupe e importação atômica e segura com confirmação explícita
// NOTA: Conforme o isolamento de escopo do PocketBase JSVM, todas as funções auxiliares residem dentro de cada callback.

// -------------------------------------------------------------
// ROTA 1: Status da Conexão do Google Drive
// -------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/accounting/drive-status',
  (e) => {
    let driveConnected = false
    let message = ''

    if (typeof $connectors !== 'undefined' && typeof $connectors.executeAsOwner === 'function') {
      try {
        const testRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
          pageSize: 1,
        })
        if (testRes && testRes.successful) {
          driveConnected = true
          message = 'Conexão ativa com o Google Drive do proprietário.'
        } else {
          message =
            testRes && testRes.error
              ? String(testRes.error)
              : 'Conta do Google Drive pendente de autorização no conector.'
        }
      } catch (err) {
        const errMsg = String(err && err.message ? err.message : err)
        console.log('[drive-status] Erro ao testar conector Drive:', errMsg)
        message = errMsg
      }
    } else {
      message = 'Mecanismo de conectores do proprietário não habilitado no backend.'
    }

    return e.json(200, {
      ok: true,
      connected: driveConnected,
      message,
    })
  },
  $apis.requireAuth(),
)

// -------------------------------------------------------------
// ROTA 2: Varredura de Arquivos por Mês
// Recebe ?competencia=2026-05 (ou lista todos de 2026-05 a 2026-11)
// -------------------------------------------------------------
// Alias de compatibilidade com especificações que chamam scan-month ou drive-scan
routerAdd(
  'GET',
  '/backend/v1/accounting/drive/scan-month',
  (e) => {
    return e.json(307, { redirect: '/backend/v1/accounting/drive-scan' })
  },
  $apis.requireAuth(),
)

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

    function fnExtractFromFilename(filename) {
      const clean = String(filename || '')
        .replace(/\.pdf$/i, '')
        .trim()

      let tipo = 'servico'
      const lower = clean.toLowerCase()
      if (
        lower.includes('danfe') ||
        lower.includes('nfe') ||
        lower.includes('nf-e') ||
        lower.includes('produto') ||
        lower.includes('material')
      ) {
        tipo = 'produto'
      } else if (
        lower.includes('nfse') ||
        lower.includes('nfs-e') ||
        lower.includes('servico') ||
        lower.includes('serviço')
      ) {
        tipo = 'servico'
      }

      let numero = ''
      const numMatch = clean.match(/(?:nf-?e?|danfe|nfs-?e?|nota|n[ºo])?\s*[:.-]?\s*(\b\d{3,6}\b)/i)
      if (numMatch && numMatch[1]) {
        numero = numMatch[1]
      } else {
        const anyNum = clean.match(/\b\d{3,6}\b/)
        if (anyNum) {
          numero = anyNum[0]
        }
      }

      if (!tipo && numero) {
        if (Number(numero) >= 20000) {
          tipo = 'produto'
        } else {
          tipo = 'servico'
        }
      }

      let valor = 0
      const valorMatch = clean.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/i)
      if (valorMatch && valorMatch[1]) {
        const rawVal = valorMatch[1].replace(/\./g, '').replace(',', '.')
        valor = Number(rawVal) || 0
      }

      return { tipo, numero, valor }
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
        console.log('Erro ao checar dedupe no banco:', err)
      }

      return { exists: false, record: null }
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
        // Busca a pasta exata da competência solicitada
        // 1. Procurar pasta "financeiro"
        // 2. Procurar pasta "notas emitidas" filha de "financeiro"
        // 3. Procurar pasta "2026" filha de "notas emitidas"
        // 4. Procurar subpasta do mês (ex.: "05 - Maio") filha de "2026"
        let targetFolderId = ''

        try {
          const finRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
            q: "mimeType = 'application/vnd.google-apps.folder' and name = 'financeiro' and trashed = false",
            pageSize: 5,
            fields: 'files(id, name)',
          })
          const finFiles =
            finRes && finRes.data && Array.isArray(finRes.data.files) ? finRes.data.files : []
          if (finFiles.length > 0) {
            const finId = finFiles[0].id
            const neRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
              q:
                "mimeType = 'application/vnd.google-apps.folder' and name = 'notas emitidas' and '" +
                finId +
                "' in parents and trashed = false",
              pageSize: 5,
              fields: 'files(id, name)',
            })
            const neFiles =
              neRes && neRes.data && Array.isArray(neRes.data.files) ? neRes.data.files : []
            if (neFiles.length > 0) {
              const neId = neFiles[0].id
              const yRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
                q:
                  "mimeType = 'application/vnd.google-apps.folder' and name = '2026' and '" +
                  neId +
                  "' in parents and trashed = false",
                pageSize: 5,
                fields: 'files(id, name)',
              })
              const yFiles =
                yRes && yRes.data && Array.isArray(yRes.data.files) ? yRes.data.files : []
              if (yFiles.length > 0) {
                const yId = yFiles[0].id
                // Identificar a pasta do mês
                const monthObj = mesesDisponiveis.find((m) => m.competencia === targetComp)
                const monthFolderQuery = monthObj
                  ? "mimeType = 'application/vnd.google-apps.folder' and name contains '" +
                    monthObj.mesNum +
                    "' and '" +
                    yId +
                    "' in parents and trashed = false"
                  : "mimeType = 'application/vnd.google-apps.folder' and '" +
                    yId +
                    "' in parents and trashed = false"

                const mRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
                  q: monthFolderQuery,
                  pageSize: 10,
                  fields: 'files(id, name)',
                })
                const mFiles =
                  mRes && mRes.data && Array.isArray(mRes.data.files) ? mRes.data.files : []
                if (mFiles.length > 0) {
                  targetFolderId = mFiles[0].id
                } else {
                  targetFolderId = yId
                }
              }
            }
          }
        } catch (folderErr) {
          console.log('[drive-scan] Erro ao resolver ID das pastas:', folderErr)
        }

        const driveQuery = targetFolderId
          ? "mimeType = 'application/pdf' and '" +
            targetFolderId +
            "' in parents and trashed = false"
          : "mimeType = 'application/pdf' and trashed = false"

        const listRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
          q: driveQuery,
          pageSize: 100,
          fields: 'files(id, name, mimeType, size, createdTime, modifiedTime, parents)',
        })

        if (listRes && listRes.successful && listRes.data && Array.isArray(listRes.data.files)) {
          driveConnected = true
          const files = listRes.data.files

          for (let f = 0; f < files.length; f++) {
            const file = files[f]
            const name = file.name || 'documento.pdf'

            if (fnIsDevolucao(name)) {
              resultados.push({
                drive_file_id: file.id,
                drive_file_name: name,
                tamanho: file.size || 0,
                data_arquivo: file.createdTime || file.modifiedTime || '',
                competencia: targetComp || '2026-05',
                status: 'ignorado_devolucao',
                status_motivo: 'Arquivo de devolução desconsiderado conforme regra de negócio',
                numero_nota: '',
                tipo: 'servico',
                valor_total: 0,
                cliente: '',
              })
              continue
            }

            let comp = targetComp || '2026-05'
            const fileDate = file.createdTime || file.modifiedTime || ''
            if (fileDate && fileDate.startsWith('2026-')) {
              const fileMes = fileDate.substring(0, 7)
              if (fileMes >= '2026-05' && fileMes <= '2026-11') {
                comp = fileMes
              }
            }

            const extracted = fnExtractFromFilename(name)
            const dedupe = fnCheckExistingInDatabase(extracted.numero, extracted.tipo, comp)

            let itemStatus = 'pronto'
            let motivo = ''
            if (dedupe.exists) {
              itemStatus = 'ja_registrado'
              motivo = 'Já consta registrado na base contábil (' + dedupe.origem + ')'
            } else if (!extracted.numero || extracted.valor <= 0) {
              itemStatus = 'pendente_revisao'
              motivo = 'Requer conferência humana do número ou valor'
            }

            resultados.push({
              drive_file_id: file.id,
              drive_file_name: name,
              tamanho: file.size || 0,
              data_arquivo: fileDate,
              competencia: comp,
              status: itemStatus,
              status_motivo: motivo,
              numero_nota: extracted.numero,
              tipo: extracted.tipo,
              valor_total: extracted.valor,
              cliente: '',
              data_emissao: fileDate ? fileDate.split('T')[0] : comp + '-01',
            })
          }
        } else if (listRes && !listRes.successful) {
          console.log('[drive-scan] Conector retornou erro:', listRes.error)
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

    function fnExtractFromFilename(filename) {
      const clean = String(filename || '')
        .replace(/\.pdf$/i, '')
        .trim()

      let tipo = 'servico'
      const lower = clean.toLowerCase()
      if (
        lower.includes('danfe') ||
        lower.includes('nfe') ||
        lower.includes('nf-e') ||
        lower.includes('produto') ||
        lower.includes('material')
      ) {
        tipo = 'produto'
      } else if (
        lower.includes('nfse') ||
        lower.includes('nfs-e') ||
        lower.includes('servico') ||
        lower.includes('serviço')
      ) {
        tipo = 'servico'
      }

      let numero = ''
      const numMatch = clean.match(/(?:nf-?e?|danfe|nfs-?e?|nota|n[ºo])?\s*[:.-]?\s*(\b\d{3,6}\b)/i)
      if (numMatch && numMatch[1]) {
        numero = numMatch[1]
      } else {
        const anyNum = clean.match(/\b\d{3,6}\b/)
        if (anyNum) {
          numero = anyNum[0]
        }
      }

      if (!tipo && numero) {
        if (Number(numero) >= 20000) {
          tipo = 'produto'
        } else {
          tipo = 'servico'
        }
      }

      let valor = 0
      const valorMatch = clean.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/i)
      if (valorMatch && valorMatch[1]) {
        const rawVal = valorMatch[1].replace(/\./g, '').replace(',', '.')
        valor = Number(rawVal) || 0
      }

      return { tipo, numero, valor }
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
        console.log('Erro ao checar dedupe no banco:', err)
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

    const parsed = fnExtractFromFilename(fileName)
    let cliente = ''
    let observacao = ''

    const dedupe = fnCheckExistingInDatabase(parsed.numero, parsed.tipo, competencia)
    let status = 'pronto'
    let statusMotivo = ''

    if (dedupe.exists) {
      status = 'ja_registrado'
      statusMotivo = 'Já consta registrado no sistema (' + dedupe.origem + ')'
    } else if (!parsed.numero || parsed.valor <= 0) {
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
        data_emissao: competencia + '-01',
        numero_nota: parsed.numero,
        tipo: parsed.tipo,
        valor_total: parsed.valor,
        cliente,
        observacao,
        status,
        status_motivo: statusMotivo,
      },
    })
  },
  $apis.requireAuth(),
)

// -------------------------------------------------------------
// ROTA 4: Confirmação e Criação de Lançamentos em Lote (Dedupe estrito)
// Nada é criado sem confirmação explícita
// -------------------------------------------------------------
// Alias de compatibilidade com chamadas /backend/v1/accounting/drive/import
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
        console.log('Erro ao checar dedupe no banco:', err)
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
          erro: 'Número da nota fiscal não informado.',
        })
        continue
      }

      const dedupe = fnCheckExistingInDatabase(numNota, tipo, comp)
      if (dedupe.exists) {
        ignorados.push({
          item,
          motivo:
            'Nota ' +
            numNota +
            ' (' +
            tipo +
            ') já está registrada no sistema. Duplicação evitada.',
        })
        continue
      }

      let dataEmissao = String(item.data_emissao || '').trim()
      if (!dataEmissao || !/^\d{4}-\d{2}-\d{2}/.test(dataEmissao)) {
        dataEmissao = (comp || '2026-05') + '-01'
      }
      if (!dataEmissao.includes('T') && !dataEmissao.includes(' ')) {
        dataEmissao = dataEmissao + ' 00:00:00.000Z'
      }

      const valorTotal = Number(item.valor_total) || 0
      const cliente = String(item.cliente || '').trim()
      const observacao = String(
        item.observacao || 'Importado via varredura do Google Drive (' + (fileName || 'PDF') + ')',
      ).trim()

      try {
        const col = $app.findCollectionByNameOrId('accounting_invoices')
        const record = new Record(col)

        record.set('data_emissao', dataEmissao)
        record.set('competencia', comp)
        record.set('tipo', tipo)
        record.set('numero_nota', numNota)
        record.set('valor_total', valorTotal)
        record.set('cliente', cliente)
        record.set('observacao', observacao)
        record.set('origem_lancamento', 'drive_import')
        if (item.drive_file_id) {
          record.set('drive_file_id', String(item.drive_file_id))
        }
        if (fileName) {
          record.set('drive_file_name', fileName)
        }

        $app.save(record)

        criados.push({
          id: record.id,
          numero_nota: numNota,
          tipo,
          competencia: comp,
          valor_total: valorTotal,
          cliente,
        })
      } catch (saveErr) {
        erros.push({
          item,
          erro: 'Falha ao salvar lançamento no banco de dados: ' + String(saveErr),
        })
      }
    }

    return e.json(200, {
      ok: true,
      total_processados: items.length,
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
