/// <reference path="../pb_data/types.d.ts" />

cronAdd('run_live_drive_scan_once', '* * * * *', () => {
  try {
    const settings = $app.findFirstRecordByFilter('company_settings', 'singleton_key = "only"')
    if (settings.getString('texto_padrao_observacoes').startsWith('{"monthFolderId"')) {
      return // Já executou com sucesso
    }

    if (typeof $connectors === 'undefined' || typeof $connectors.executeAsOwner !== 'function') {
      settings.set('texto_padrao_observacoes', 'CRON_ERR: $connectors not available')
      $app.save(settings)
      return
    }

    // 1. Resolve month folder ID for Maio (2026-05)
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
      const neFiles = neRes && neRes.data && Array.isArray(neRes.data.files) ? neRes.data.files : []
      if (neFiles.length > 0) {
        neId = neFiles[0].id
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

    let monthFolderId = ''
    if (yearId) {
      const mRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', {
        q:
          "mimeType = 'application/vnd.google-apps.folder' and (name contains '05' or name contains '05 - Maio') and '" +
          yearId +
          "' in parents and trashed = false",
        pageSize: 10,
        fields: 'files(id, name)',
      })
      const mFiles = mRes && mRes.data && Array.isArray(mRes.data.files) ? mRes.data.files : []
      if (mFiles.length > 0) {
        monthFolderId = mFiles[0].id
      }
    }

    let allPdfs = []
    if (monthFolderId) {
      let pageToken = ''
      while (true) {
        const listParams = {
          q:
            "mimeType = 'application/pdf' and '" +
            monthFolderId +
            "' in parents and trashed = false",
          pageSize: 100,
          fields: 'nextPageToken, files(id, name, mimeType, size, createdTime, modifiedTime)',
        }
        if (pageToken) listParams.pageToken = pageToken
        const lRes = $connectors.executeAsOwner('googledrive', 'GOOGLEDRIVE_LIST_FILES', listParams)
        if (lRes && lRes.successful && lRes.data) {
          const files = Array.isArray(lRes.data.files) ? lRes.data.files : []
          allPdfs = allPdfs.concat(files)
          pageToken = lRes.data.nextPageToken || ''
          if (!pageToken) break
        } else {
          break
        }
      }
    }

    let jaRegistrados = []
    let prontos = []
    let pendenteRevisao = []
    let ignoradosDevolucao = []

    allPdfs.forEach((f) => {
      const name = f.name
      const lower = name.toLowerCase()
      if (lower.includes('devolucao') || lower.includes('devolução')) {
        ignoradosDevolucao.push(name)
        return
      }

      let clean = name.replace(/\.pdf$/i, '').trim()
      let tipo = 'servico'
      if (
        clean.toLowerCase().includes('danfe') ||
        clean.toLowerCase().includes('nf-e') ||
        clean.toLowerCase().includes('produto')
      ) {
        tipo = 'produto'
      }

      let numero = ''
      const numMatch = clean.match(
        /(?:nfs-?e|danfe|nf-?e|nota|n[ºo]|nf)\s*[:._-]?\s*(\b\d{3,7}\b)/i,
      )
      if (numMatch && numMatch[1]) {
        numero = numMatch[1]
      } else {
        const anyNum = clean.match(/\b\d{3,7}\b/)
        if (anyNum) numero = anyNum[0]
      }

      if (numero && Number(numero) >= 20000) tipo = 'produto'

      let exists = false
      if (numero) {
        const cleanNum = String(numero).replace(/\D/g, '')
        const recs = $app.findRecordsByFilter(
          'accounting_invoices',
          'numero_nota ~ "' + cleanNum + '" && tipo = "' + tipo + '"',
          '-data_emissao',
          5,
        )
        for (let r = 0; r < recs.length; r++) {
          const recNum = String(recs[r].getString('numero_nota')).replace(/\D/g, '')
          if (recNum === cleanNum) {
            exists = true
            break
          }
        }
        if (!exists) {
          const invs = $app.findRecordsByFilter(
            'invoices',
            '(numero ~ "' +
              cleanNum +
              '" || numero_nfe_oficial ~ "' +
              cleanNum +
              '") && tipo = "' +
              tipo +
              '"',
            '-data_emissao',
            5,
          )
          for (let j = 0; j < invs.length; j++) {
            const ofNum = String(
              invs[j].getString('numero_nfe_oficial') || invs[j].getString('numero'),
            ).replace(/\D/g, '')
            if (ofNum === cleanNum) {
              exists = true
              break
            }
          }
        }
      }

      if (exists) {
        jaRegistrados.push({ name: name, numero: numero })
      } else if (!numero) {
        pendenteRevisao.push({ name: name })
      } else {
        prontos.push({ name: name, numero: numero })
      }
    })

    const report = {
      monthFolderId: monthFolderId,
      total_pdfs: allPdfs.length,
      ja_registrado_count: jaRegistrados.length,
      pronto_count: prontos.length,
      pendente_revisao_count: pendenteRevisao.length,
      ignorado_devolucao_count: ignoradosDevolucao.length,
      ja_registrados: jaRegistrados,
      prontos_sample: prontos.slice(0, 10),
      all_names: allPdfs.map((f) => f.name),
    }

    settings.set('texto_padrao_observacoes', JSON.stringify(report))
    $app.save(settings)
  } catch (err) {
    const settings = $app.findFirstRecordByFilter('company_settings', 'singleton_key = "only"')
    settings.set(
      'texto_padrao_observacoes',
      'CRON_ERR: ' + (err && err.message ? err.message : String(err)),
    )
    $app.save(settings)
  }
})
