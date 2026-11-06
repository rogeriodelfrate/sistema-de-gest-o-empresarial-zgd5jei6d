// pocketbase/hooks/cron_tmp_diag_pdf.js
// TEMPORÁRIO — diagnóstico da leitura de PDF (download + $documents.toMarkdown).
// Loga no stream "hooks" o resultado real do pipeline para 1 NFS-e e 1 DANFE.
// REMOVER este arquivo antes do commit final.

cronAdd('tmp_pdf_diag', '* * * * *', () => {
  try {
    console.log('[diag] iniciando diagnóstico de PDF')
    if (typeof $connectors === 'undefined' || typeof $connectors.executeAsOwner !== 'function') {
      console.log('[diag] conector indisponível: executeAsOwner não definido')
      return
    }

    const listRes = $connectors.executeAsOwner('GOOGLEDRIVE_LIST_FILES', {
      q: "name contains '1438' and mimeType = 'application/pdf' and trashed = false",
      pageSize: 3,
      fields: 'files(id, name)',
    })
    const files =
      listRes && listRes.successful && listRes.data && Array.isArray(listRes.data.files)
        ? listRes.data.files
        : []
    console.log('[diag] arquivos "1438" encontrados:', files.length)
    if (files.length === 0) return

    const f = files[0]
    console.log('[diag] testando arquivo:', f.name, 'id:', f.id)

    const dl = $connectors.executeAsOwner('GOOGLEDRIVE_DOWNLOAD_FILE', { fileId: f.id })
    console.log('[diag] download successful=', !!(dl && dl.successful))
    const dlData = dl && dl.data ? dl.data : null
    console.log('[diag] chaves dl.data=', dlData ? Object.keys(dlData).join(',') : 'null')
    const dfc = dlData && dlData.downloaded_file_content ? dlData.downloaded_file_content : null
    const s3url = dfc && dfc.s3url ? dfc.s3url : ''
    console.log('[diag] s3url len=', s3url ? String(s3url).length : 0)
    if (!s3url) return

    const fr = $http.send({ url: s3url, method: 'GET', timeout: 20 })
    let rawLen = -1
    try {
      rawLen = fr && fr.raw ? fr.raw.length : -1
    } catch (lenErr) {
      rawLen = -2
    }
    console.log('[diag] fetch status=', fr && fr.statusCode, ' rawLen=', rawLen)
    if (!fr || fr.statusCode !== 200 || !fr.raw) return

    const fo = $filesystem.fileFromBytes(fr.raw, f.name || 'documento.pdf')
    const md = $documents.toMarkdown({ file: fo })
    const text = md && typeof md === 'object' ? md.markdown || '' : String(md || '')
    console.log('[diag] markdown len=', text.length)
    if (text.length === 0) {
      console.log(
        '[diag] toMarkdown retornou VAZIO. tipo=',
        typeof md,
        'obj=',
        md ? Object.keys(md).join(',') : 'null',
      )
      return
    }
    console.log('[diag] HEAD>>', text.substring(0, 400).replace(/\n/g, ' | '))
    console.log(
      '[diag] MID>>',
      text
        .substring(Math.floor(text.length / 2), Math.floor(text.length / 2) + 350)
        .replace(/\n/g, ' | '),
    )
    console.log(
      '[diag] TAIL>>',
      text.substring(Math.max(0, text.length - 350)).replace(/\n/g, ' | '),
    )
  } catch (err) {
    console.log('[diag] ERRO:', err && err.message ? err.message : String(err))
  }
})
