// pocketbase/hooks/route_accounting_drive_import.js
// Varredura e importação de notas fiscais do Google Drive para a Contabilidade
// Regra: SOMENTE LEITURA na varredura; gravação exclusivamente sob confirmação explícita do usuário.
// Conector: modo owner (conta do builder) via $connectors.executeAsOwner('TOOL', {...}) — 2 argumentos.
// ATENÇÃO: Conforme arquitetura JSVM do PocketBase, todas as funções utilitárias devem ser declaradas
// inline dentro de cada callback de routerAdd para evitar ReferenceError por scoping de VM pool.
//
// Correções aplicadas (rodada de calibração real):
//  - Detecção de tipo: NFS-e/serviço tem PRIORIDADE sobre DANFE/NF-e (texto de NFS-e citava
//    "nota fiscal eletrônica" e era classificado como produto).
//  - Extração de valor/data/cliente tolerante a quebras de linha do PDF convertido (texto "achatado").
//  - Valor sem extração => status pendente_revisao (nunca grava 0,00).
//  - Dedupe por IGUALDADE DE DÍGITOS do número (tipo checado em seguida, só para informação).
//  - Gravação usa origem_lancamento (campo real de accounting_invoices).
//
// Correções desta rodada:
//  - Removido o spread de objeto no log de resumo (virava __spreadValues indefinido no
//    bundle pb.js e derrubava a rota /drive-scan com status 0) — resumo agora é montado
//    por concatenação manual de string.
//  - Número da nota: reconhece o formato real da NFS-e Paulistana
//    "Número da Nota # PREFEITURA ... ## 00001428 ##" (tags <u> removidas antes de casar)
//    e normaliza zeros à esquerda (PDF 00001415 == banco 1415).
//  - Observação: discriminação dos serviços extraída do texto cru E do achatado (500 chars);
//    NF-e de produto continua em branco.
//  - Logs [SCAN-DEBUG] removidos (regra: nada de debug disponível em produção).

routerAdd(
  'GET',
  '/backend/v1/accounting/drive-status',
  (e) => {
    let driveConnected = false
    let statusMsg = ''
    try {
      if (typeof $connectors !== 'undefined' && typeof $connectors.executeAsOwner === 'function') {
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
    function fnAsciiLower(s) {
      return String(s || '')
        .toLowerCase()
        .replace(/[ç]/g, 'c')
        .replace(/[áàâãä]/g, 'a')
        .replace(/[éèêë]/g, 'e')
        .replace(/[íìîï]/g, 'i')
        .replace(/[óòôõö]/g, 'o')
        .replace(/[úùûü]/g, 'u')
    }

    function fnIsDevolucao(name, text) {
      return fnAsciiLower((name || '') + ' ' + (text || '')).includes('devoluc')
    }

    function fnParseFilename(filename) {
      const clean = String(filename || '')
        .replace(/\.pdf$/i, '')
        .trim()
      const lower = clean.toLowerCase()

      // PRIORIDADE: NFS-e / serviço antes de DANFE/NF-e
      let tipo = ''
      if (
        lower.includes('nfs-e') ||
        lower.includes('nfse') ||
        lower.includes('nota fiscal de serviço') ||
        lower.includes('nota fiscal de servico') ||
        lower.includes('servico') ||
        lower.includes('serviço')
      ) {
        tipo = 'servico'
      } else if (
        lower.includes('danfe') ||
        lower.includes('nf-e') ||
        lower.includes('nfe') ||
        lower.includes('nf e') ||
        lower.includes('nota fiscal eletronica') ||
        lower.includes('produto') ||
        lower.includes('material')
      ) {
        tipo = 'produto'
      }

      let numero = ''
      const numMatch = clean.match(
        /(?:nfs-?e|nf-?e|danfe|nota|n[ºo°]|nf)\s*[:._\-º°]?\s*(\d{3,7})\b/i,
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
        tipo = Number(numero) >= 20000 ? 'produto' : 'servico'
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
          cliente = parts.slice(2).join(' ').trim()
        } else if (parts.length === 2 && isNaN(Number(parts[1]))) {
          cliente = parts[1].trim()
        }
      }

      let valor = 0
      const valorMatch = clean.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})\b/)
      if (valorMatch && valorMatch[1]) {
        const rawVal = valorMatch[1].replace(/\./g, '').replace(',', '.')
        valor = Number(rawVal) || 0
      }

      return { tipo, numero, cliente, valor }
    }

    function fnCheckExistingInDatabase(numero) {
      const cleanNum = String(numero || '').replace(/\D/g, '')
      if (!cleanNum) return { exists: false }
      try {
        const records = $app.findRecordsByFilter(
          'accounting_invoices',
          'numero_nota ~ "' + cleanNum + '"',
          '-created',
          10,
          0,
        )
        for (let i = 0; i < records.length; i++) {
          const rec = records[i]
          const recNum = String(rec.getString('numero_nota') || '').replace(/\D/g, '')
          if (recNum === cleanNum) {
            return {
              exists: true,
              origem: 'accounting_invoices',
              id: rec.id,
              tipo: rec.getString('tipo'),
              competencia: rec.getString('competencia'),
              cliente: rec.getString('cliente'),
              valor: rec.getFloat ? rec.getFloat('valor_total') : rec.getInt('valor_total'),
              data_emissao: rec.getString('data_emissao'),
            }
          }
        }

        const invRecords = $app.findRecordsByFilter(
          'invoices',
          'status != "Rascunho" && (numero ~ "' +
            cleanNum +
            '" || numero_nfe_oficial ~ "' +
            cleanNum +
            '" || numero_rps ~ "' +
            cleanNum +
            '")',
          '-created',
          10,
          0,
        )
        for (let j = 0; j < invRecords.length; j++) {
          const inv = invRecords[j]
          const ofNum = String(
            inv.getString('numero_nfe_oficial') || inv.getString('numero') || '',
          ).replace(/\D/g, '')
          if (ofNum === cleanNum) {
            return {
              exists: true,
              origem: 'invoices',
              id: inv.id,
              tipo: inv.getString('tipo_fatura') || 'servico',
              competencia: '',
              cliente: inv.getString('cliente'),
              valor: inv.getFloat ? inv.getFloat('valor') : inv.getInt('valor'),
              data_emissao: inv.getString('data_emissao'),
            }
          }
        }
      } catch (err) {
        console.log('[drive-dedupe] Erro ao checar dedupe no banco:', err)
      }
      return { exists: false }
    }

    function fnResolveMonthFolderId(targetMonthObj) {
      if (!targetMonthObj) return ''
      try {
        let finId = ''
        const finRes = $connectors.executeAsOwner('GOOGLEDRIVE_LIST_FILES', {
          q: "mimeType = 'application/vnd.google-apps.folder' and name contains 'Financeiro' and trashed = false",
          pageSize: 10,
          fields: 'files(id, name, parents)',
        })
        const finFiles =
          finRes && finRes.data && Array.isArray(finRes.data.files) ? finRes.data.files : []
        if (finFiles.length > 0) {
          const match =
            finFiles.find((f) => fnAsciiLower(f.name).includes('001 - financeiro')) || finFiles[0]
          finId = match.id
        }

        let neId = ''
        if (finId) {
          const neRes = $connectors.executeAsOwner('GOOGLEDRIVE_LIST_FILES', {
            q:
              "mimeType = 'application/vnd.google-apps.folder' and name contains 'Notas Emitidas' and '" +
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
            q: "mimeType = 'application/vnd.google-apps.folder' and name contains 'Notas Emitidas' and trashed = false",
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
              "mimeType = 'application/vnd.google-apps.folder' and name contains '" +
              targetMonthObj.mesNum +
              "' and '" +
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

    function fnDownloadPdfMarkdown(fileId, fileName) {
      if (!fileId) return ''
      try {
        if (
          typeof $connectors === 'undefined' ||
          typeof $connectors.executeAsOwner !== 'function'
        ) {
          return ''
        }
        const dlRes = $connectors.executeAsOwner('GOOGLEDRIVE_DOWNLOAD_FILE', { fileId: fileId })
        if (!dlRes || !dlRes.successful || !dlRes.data) return ''

        const dlData = dlRes.data
        const s3url =
          dlData.downloaded_file_content && dlData.downloaded_file_content.s3url
            ? dlData.downloaded_file_content.s3url
            : ''
        if (!s3url) return ''

        const fetchRes = $http.send({ url: s3url, method: 'GET', timeout: 30 })
        if (!fetchRes || fetchRes.statusCode !== 200 || !fetchRes.raw) return ''

        const fileObj = $filesystem.fileFromBytes(fetchRes.raw, fileName || 'documento.pdf')
        if (typeof $documents !== 'undefined' && typeof $documents.toMarkdown === 'function') {
          const docRes = $documents.toMarkdown({ file: fileObj })
          if (docRes && typeof docRes === 'object') return docRes.markdown || ''
          if (typeof docRes === 'string') return docRes
        }
        return ''
      } catch (err) {
        console.log(
          '[drive-download] Erro ao baixar/converter PDF ' + fileName + ':',
          err && err.message ? err.message : err,
        )
        return ''
      }
    }

    function fnParseValorBR(raw) {
      if (!raw) return 0
      let s = String(raw).replace(/[^\d.,]/g, '')
      if (!s) return 0
      if (s.indexOf(',') >= 0) {
        s = s.replace(/\./g, '').replace(',', '.')
      } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
        s = s.replace(/\./g, '')
      } else {
        s = s.replace(/\.(?=.*\.)/g, '')
        if ((s.match(/\./g) || []).length === 1 && !/\.\d{3}$/.test(s)) s = s.replace('.', '.')
      }
      const n = Number(s)
      return isNaN(n) ? 0 : n
    }

    function fnSanitizeCliente(raw) {
      let c = String(raw || '')
        .replace(/[*_#`]/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/^[\s:.\-–|]+/, '')
        .trim()
      // Corta lixo de tabela: cnpj, datas, rótulos repetidos
      const cutIdx = c.search(/(c\.?n\.?p\.?j|c\.?p\.?f|\d{2}\/\d{2}\/\d{4}|inscri[çc]|\bendere)/i)
      if (cutIdx > 3) c = c.substring(0, cutIdx).trim()
      if (!c || c.length < 3) return ''
      const low = c.toLowerCase()
      if (low.includes('cnpj') || low.includes('cpf') || low.includes('razão social')) return ''
      const digitRatio = (c.match(/\d/g) || []).length / c.length
      if (digitRatio > 0.4) return ''
      return c.substring(0, 120)
    }

    function fnExtractPdfData(markdown, fileName) {
      if (!markdown || markdown.trim().length < 10) return null

      // Texto "achatado" para os campos estruturais: quebras de linha viram espaço,
      // eliminando o problema de rótulo e valor em linhas separadas da conversão.
      // Markdown cru mantém <u>...</u> em volta do número da nota; removemos as tags
      // preservando o número para casar com o formato real ("## <u>00001428</u> ##").
      const rawText = String(markdown).replace(/<\/?u>/g, '')
      const flat = rawText.replace(/\s+/g, ' ')
      const flatLower = fnAsciiLower(flat)

      // 1. Tipo — SERVIÇO TEM PRIORIDADE sobre DANFE/NF-e
      let tipo = ''
      const serviceHints = [
        'nfs-e',
        'nfse',
        'nota fiscal de serviço',
        'nota fiscal de servico',
        'nota fiscal de serviços eletrônica',
        'prestador de serviços',
        'prestador de servicos',
        'tomador de serviços',
        'tomador de servicos',
        'discriminação dos serviços',
        'discriminacao dos servicos',
        'valor total dos serviços',
        'valor dos serviços',
        'código de tributação municipal',
        'codigo de tributacao municipal',
        'issqn',
        'valor total dos serviços',
      ]
      for (let s = 0; s < serviceHints.length; s++) {
        if (flatLower.includes(serviceHints[s])) {
          tipo = 'servico'
          break
        }
      }
      if (!tipo) {
        const productHints = [
          'danfe',
          'danfe simplificado',
          'documento auxiliar da nota fiscal eletrônica',
          'documento auxiliar da nota fiscal eletronica',
          'nota fiscal eletrônica',
          'nota fiscal eletronica',
          'nf-e',
          'icms',
          'chave de acesso',
        ]
        for (let p = 0; p < productHints.length; p++) {
          if (flatLower.includes(productHints[p])) {
            tipo = 'produto'
            break
          }
        }
      }

      // 2. Número da nota (sequência após NFS-e / NF-e / Nº no texto)
      let numero = ''
      const numPatterns = [
        // Formato real da NFS-e Paulistana: "Número da Nota # PREFEITURA ... ## 00001428 ##"
        /n[uú]mero\s*d[oa]?\s*(?:nf-?s?e?)?[^0-9#]{0,40}(?:#[^0-9]{0,120}##)?\s*0*(\d{3,8})\b/i,
        // Rede de segurança: número isolado entre marcadores ## ... ## do mesmo layout
        /##\s*0*(\d{3,8})\s*##/,
        /n[uú]mero\s*d[oa]\s*nfs?-?e[^0-9]{0,15}(\d{3,7})\b/i,
        /nfs?-?e\s*n?[ºo°]?\.?\s*[:\-]?\s*(\d{3,7})\b/i,
        /n[uú]mero\s*d[oa]\s*nf-?e[^0-9]{0,15}(\d{3,7})\b/i,
        /nf-?e\s*n?[ºo°]?\.?\s*[:\-]?\s*(\d{3,7})\b/i,
        /danfe[^\d]{0,20}(\d{3,7})\b/i,
        /n[uú]mero\s*d[oa]\s*nota[^0-9]{0,15}(\d{3,7})\b/i,
        /n[ºo°]\.?\s*[:\-]?\s*(\d{3,7})\b/,
      ]
      for (let np = 0; np < numPatterns.length; np++) {
        const nm = flat.match(numPatterns[np])
        if (nm && nm[1]) {
          // Normaliza zeros à esquerda (PDF traz "00001428"; banco tem "1428")
          numero = nm[1].replace(/^0+(?=\d)/, '')
          break
        }
      }

      // 3. Valor total (robusto a quebras de linha; formatos 1.839,00 / R$ 1.184,00)
      let valor = 0
      const valPatterns = [
        /(?:valor\s*total\s*d[oa]\s*nota|valor\s*total\s*d[oa]\s*nfs?-?e|valor\s*total\s*d[oa]\s*nf-?e|valor\s*total\s*dos?\s*servi[cç]os|valor\s*l[ií]quido(?:\s*d[oa]\s*nfs?-?e)?|total\s*d[oa]\s*nota|total\s*d[oa]\s*nfs?-?e|total\s*geral|valor\s*total)[^0-9R$]{0,30}(?:r?\$\s*)?((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})\b/i,
        /r?\$\s*((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})\b/,
      ]
      for (let vp = 0; vp < valPatterns.length; vp++) {
        const vm = flat.match(valPatterns[vp])
        if (vm && vm[1]) {
          const n = fnParseValorBR(vm[1])
          if (n > 0) {
            valor = n
            break
          }
        }
      }

      // 4. Data de emissão (dd/mm/aaaa) — rótulo primeiro, depois qualquer data válida
      let dataEmissao = ''
      const datePatterns = [
        /(?:data\s*e\s*hora\s*d[oa]\s*emiss[ãa]o|data\s*d[oa]\s*emiss[ãa]o|data\s*de\s*emiss[ãa]o|data\s*emiss[ãa]o|dt\s*emiss[ãa]o)[^0-9]{0,20}(\d{2}\/\d{2}\/\d{4})/i,
        /(\d{2}\/\d{2}\/\d{4})/,
      ]
      for (let dp = 0; dp < datePatterns.length; dp++) {
        const dm = flat.match(datePatterns[dp])
        if (dm && dm[1]) {
          const parts = dm[1].split('/')
          const d = Number(parts[0])
          const m = Number(parts[1])
          const y = Number(parts[2])
          if (y >= 2020 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
            dataEmissao = parts[2] + '-' + parts[1] + '-' + parts[0]
            break
          }
        }
      }

      // 5. Destinatário / Tomador
      let cliente = ''
      const cliPatterns = [
        /(?:tomador\s*de\s*servi[cç]os?|destinat[áa]rio\s*\/?\s*remetente|destinat[áa]rio)[\s\S]{0,400}?(?:nome\s*\/\s*raz[ãa]o\s*social|raz[ãa]o\s*social|nome\s*empresarial|nome\s*do\s*tomador|nome\s*\/\s*raz[ãa]o|nome)[\s:\/|]*([A-Za-z0-9À-ÿ&][^\n|]{2,120})/i,
        /(?:raz[ãa]o\s*social\s*do\s*tomador|nome\s*do\s*tomador)[\s:\/|]*([A-Za-z0-9À-ÿ&][^\n|]{2,120})/i,
      ]
      for (let cp = 0; cp < cliPatterns.length; cp++) {
        const cm = flat.match(cliPatterns[cp])
        if (cm && cm[1]) {
          const sanitized = fnSanitizeCliente(cm[1])
          if (sanitized) {
            cliente = sanitized
            break
          }
        }
      }

      // 6. Observação: NFS-e leva a discriminação dos serviços; NF-e fica em branco
      let observacao = ''
      const effectiveTipo = tipo || 'servico'
      if (effectiveTipo === 'servico') {
        const discPatterns = [
          // Rótulo da seção ("Discriminação de Serviços" / "Discriminação dos Serviços")
          // seguido do texto no mesmo fluxo — tolerante a markdown cru (##, quebras) ou achatado
          /discrimina[çc][ãa]o\s*d[oe]s?\s*servi[çc]os[^\n:]{0,20}[:\s\n]+([\s\S]{10,800}?)(?=(?:c[óo]digo\s*d[oa]\s*tributa|valor\s*total|valor\s*dos?\s*servi[çc]|reten[çc][õo]es|dados\s*banc|tributos\s|valor\s*l[ií]quido|c[óo]d\.?\s*de\s*tribut|$))/i,
        ]
        // Busca no texto cru (mantém quebras e ## da conversão do PDF) e, se falhar,
        // no texto achatado — os dois com o mesmo padrão para não divergirem.
        const sources = [rawText, flat]
        for (let src = 0; src < sources.length && !observacao; src++) {
          for (let dip = 0; dip < discPatterns.length; dip++) {
            const discM = sources[src].match(discPatterns[dip])
            if (discM && discM[1]) {
              const cleanDisc = discM[1]
                .replace(/[*_#`>]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
              if (cleanDisc.length > 5) {
                observacao = cleanDisc.substring(0, 500)
                break
              }
            }
          }
        }
      }

      return {
        tipo: tipo,
        numero: numero,
        valor: valor,
        dataEmissao: dataEmissao,
        cliente: cliente,
        observacao: observacao,
        rawLength: String(markdown).length,
        hasDevolucaoWord: fnIsDevolucao('', markdown),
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
    const resumo = {
      downloads: 0,
      servico: 0,
      produto: 0,
      jaRegistrados: 0,
      pendentes: 0,
      ignorados: 0,
    }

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
                const comp = monthObj.competencia
                const fileDate = file.createdTime || file.modifiedTime || ''

                // 1. Devolução (qualquer grafia) é ignorada direto, sem abrir o PDF
                if (fnIsDevolucao(name, '')) {
                  resumo.ignorados++
                  resultados.push({
                    drive_file_id: file.id,
                    drive_file_name: name,
                    tamanho: file.size || 0,
                    data_arquivo: fileDate,
                    competencia: comp,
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

                const parsedName = fnParseFilename(name)

                // 2. Caminho rápido: se o nome já traz o número e ele JÁ EXISTE no banco,
                //    marca como Já Registrado usando os dados do lançamento (sem baixar o PDF).
                if (parsedName.numero) {
                  const preDedupe = fnCheckExistingInDatabase(parsedName.numero)
                  if (preDedupe.exists) {
                    resumo.jaRegistrados++
                    if (preDedupe.tipo === 'servico') resumo.servico++
                    else if (preDedupe.tipo === 'produto') resumo.produto++
                    resultados.push({
                      drive_file_id: file.id,
                      drive_file_name: name,
                      tamanho: file.size || 0,
                      data_arquivo: fileDate,
                      competencia: preDedupe.competencia || comp,
                      status: 'ja_registrado',
                      status_motivo:
                        'Já consta registrado na base contábil (' + preDedupe.origem + ')',
                      numero_nota: parsedName.numero,
                      tipo: preDedupe.tipo || parsedName.tipo || 'servico',
                      valor_total: preDedupe.valor || parsedName.valor || 0,
                      cliente: preDedupe.cliente || parsedName.cliente || '',
                      data_emissao: (preDedupe.data_emissao || comp + '-01').split(' ')[0],
                      observacao: '',
                      transcrito: false,
                      origem_dados: 'registro_existente',
                    })
                    continue
                  }
                }

                // 3. Abertura do PDF e extração do conteúdo real
                const markdown = fnDownloadPdfMarkdown(file.id, name)
                const pdfData = markdown ? fnExtractPdfData(markdown, name) : null
                if (markdown) resumo.downloads++

                if (pdfData && pdfData.hasDevolucaoWord) {
                  resumo.ignorados++
                  resultados.push({
                    drive_file_id: file.id,
                    drive_file_name: name,
                    tamanho: file.size || 0,
                    data_arquivo: fileDate,
                    competencia: comp,
                    status: 'ignorado_devolucao',
                    status_motivo: 'Conteúdo do documento identificado como devolução',
                    numero_nota: pdfData.numero || parsedName.numero,
                    tipo: pdfData.tipo || parsedName.tipo || 'servico',
                    valor_total: pdfData.valor || parsedName.valor || 0,
                    cliente: pdfData.cliente || parsedName.cliente || '',
                    observacao: '',
                  })
                  continue
                }

                const numeroFinal = (pdfData && pdfData.numero) || parsedName.numero || ''
                let tipoFinal = (pdfData && pdfData.tipo) || parsedName.tipo || ''
                if (!tipoFinal) tipoFinal = Number(numeroFinal) >= 20000 ? 'produto' : 'servico'
                const valorFinal =
                  pdfData && pdfData.valor > 0 ? pdfData.valor : parsedName.valor || 0
                const clienteFinal = (pdfData && pdfData.cliente) || parsedName.cliente || ''
                const dataEmissaoFinal =
                  pdfData && pdfData.dataEmissao
                    ? pdfData.dataEmissao
                    : fileDate
                      ? fileDate.split('T')[0]
                      : comp + '-01'
                const observacaoFinal = pdfData && pdfData.observacao ? pdfData.observacao : ''

                // Dedupe final (conteúdo pode ter revelado outro número)
                const dedupe = numeroFinal
                  ? fnCheckExistingInDatabase(numeroFinal)
                  : { exists: false }

                let itemStatus = 'pronto'
                let motivo = ''

                if (dedupe.exists) {
                  itemStatus = 'ja_registrado'
                  resumo.jaRegistrados++
                  motivo = 'Já consta registrado na base contábil (' + dedupe.origem + ')'
                  if (dedupe.tipo && dedupe.tipo !== tipoFinal) {
                    motivo += ' — tipo no registro: ' + dedupe.tipo
                  }
                } else if (!numeroFinal || valorFinal <= 0) {
                  itemStatus = 'pendente_revisao'
                  resumo.pendentes++
                  if (!numeroFinal && valorFinal <= 0) {
                    motivo = 'Número e valor não detectados no PDF/nome — requer revisão'
                  } else if (!numeroFinal) {
                    motivo = 'Número da nota não detectado — requer conferência manual'
                  } else {
                    motivo = 'Valor total não identificado no PDF — pendente de revisão'
                  }
                } else {
                  if (tipoFinal === 'servico') resumo.servico++
                  else resumo.produto++
                  if (!pdfData) {
                    motivo =
                      'Dados obtidos pelo nome do arquivo (PDF ilegível ou sem texto selecionável)'
                  } else {
                    motivo = 'Conteúdo validado com sucesso via PDF'
                  }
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
                  transcrito: !!(pdfData && (pdfData.valor > 0 || pdfData.numero)),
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

    var scanSummaryStr = '{"arquivos":' + resultados.length
    var resumoKeys = ['downloads', 'servico', 'produto', 'jaRegistrados', 'pendentes', 'ignorados']
    for (var rk = 0; rk < resumoKeys.length; rk++) {
      scanSummaryStr += ',"' + resumoKeys[rk] + '":' + resumo[resumoKeys[rk]]
    }
    scanSummaryStr += '}'
    console.log('[drive-scan] Resumo: ' + scanSummaryStr)

    return e.json(200, {
      ok: true,
      drive_connected: driveConnected,
      drive_error: driveError,
      pasta_resolvida: pastaResolvida,
      total_encontrados: resultados.length,
      resumo: resumo,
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
    function fnAsciiLower(s) {
      return String(s || '')
        .toLowerCase()
        .replace(/[ç]/g, 'c')
        .replace(/[áàâãä]/g, 'a')
        .replace(/[éèêë]/g, 'e')
        .replace(/[íìîï]/g, 'i')
        .replace(/[óòôõö]/g, 'o')
        .replace(/[úùûü]/g, 'u')
    }

    function fnIsDevolucao(name, text) {
      return fnAsciiLower((name || '') + ' ' + (text || '')).includes('devoluc')
    }

    function fnParseFilename(filename) {
      const clean = String(filename || '')
        .replace(/\.pdf$/i, '')
        .trim()
      const lower = clean.toLowerCase()

      let tipo = ''
      if (
        lower.includes('nfs-e') ||
        lower.includes('nfse') ||
        lower.includes('nota fiscal de serviço') ||
        lower.includes('nota fiscal de servico') ||
        lower.includes('servico') ||
        lower.includes('serviço')
      ) {
        tipo = 'servico'
      } else if (
        lower.includes('danfe') ||
        lower.includes('nf-e') ||
        lower.includes('nfe') ||
        lower.includes('nf e') ||
        lower.includes('nota fiscal eletronica') ||
        lower.includes('produto') ||
        lower.includes('material')
      ) {
        tipo = 'produto'
      }

      let numero = ''
      const numMatch = clean.match(
        /(?:nfs-?e|nf-?e|danfe|nota|n[ºo°]|nf)\s*[:._\-º°]?\s*(\d{3,7})\b/i,
      )
      if (numMatch && numMatch[1]) {
        numero = numMatch[1]
      } else {
        const anyNum = clean.match(/\b\d{3,7}\b/)
        if (anyNum) numero = anyNum[0]
      }

      if (numero && !tipo) {
        tipo = Number(numero) >= 20000 ? 'produto' : 'servico'
      }

      let cliente = ''
      if (clean.includes(' - ')) {
        const parts = clean.split(' - ')
        if (parts.length >= 2) cliente = parts.slice(1).join(' - ').trim()
      } else if (clean.includes('_')) {
        const parts = clean.split('_')
        if (parts.length >= 3) cliente = parts.slice(2).join(' ').trim()
        else if (parts.length === 2 && isNaN(Number(parts[1]))) cliente = parts[1].trim()
      }

      let valor = 0
      const valorMatch = clean.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})\b/)
      if (valorMatch && valorMatch[1]) {
        valor = Number(valorMatch[1].replace(/\./g, '').replace(',', '.')) || 0
      }

      return { tipo, numero, cliente, valor }
    }

    function fnCheckExistingInDatabase(numero) {
      const cleanNum = String(numero || '').replace(/\D/g, '')
      if (!cleanNum) return { exists: false }
      try {
        const records = $app.findRecordsByFilter(
          'accounting_invoices',
          'numero_nota ~ "' + cleanNum + '"',
          '-created',
          10,
          0,
        )
        for (let i = 0; i < records.length; i++) {
          const rec = records[i]
          const recNum = String(rec.getString('numero_nota') || '').replace(/\D/g, '')
          if (recNum === cleanNum) {
            return {
              exists: true,
              origem: 'accounting_invoices',
              id: rec.id,
              tipo: rec.getString('tipo'),
              competencia: rec.getString('competencia'),
            }
          }
        }

        const invRecords = $app.findRecordsByFilter(
          'invoices',
          'status != "Rascunho" && (numero ~ "' +
            cleanNum +
            '" || numero_nfe_oficial ~ "' +
            cleanNum +
            '" || numero_rps ~ "' +
            cleanNum +
            '")',
          '-created',
          10,
          0,
        )
        for (let j = 0; j < invRecords.length; j++) {
          const inv = invRecords[j]
          const ofNum = String(
            inv.getString('numero_nfe_oficial') || inv.getString('numero') || '',
          ).replace(/\D/g, '')
          if (ofNum === cleanNum) {
            return { exists: true, origem: 'invoices', id: inv.id, tipo: '', competencia: '' }
          }
        }
      } catch (err) {
        console.log('[drive-dedupe] Erro ao checar dedupe no banco:', err)
      }
      return { exists: false }
    }

    function fnParseValorBR(raw) {
      if (!raw) return 0
      let s = String(raw).replace(/[^\d.,]/g, '')
      if (!s) return 0
      if (s.indexOf(',') >= 0) {
        s = s.replace(/\./g, '').replace(',', '.')
      } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
        s = s.replace(/\./g, '')
      }
      const n = Number(s)
      return isNaN(n) ? 0 : n
    }

    function fnSanitizeCliente(raw) {
      let c = String(raw || '')
        .replace(/[*_#`]/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/^[\s:.\-–|]+/, '')
        .trim()
      const cutIdx = c.search(/(c\.?n\.?p\.?j|c\.?p\.?f|\d{2}\/\d{2}\/\d{4}|inscri[çc]|\bendere)/i)
      if (cutIdx > 3) c = c.substring(0, cutIdx).trim()
      if (!c || c.length < 3) return ''
      const low = c.toLowerCase()
      if (low.includes('cnpj') || low.includes('cpf') || low.includes('razão social')) return ''
      const digitRatio = (c.match(/\d/g) || []).length / c.length
      if (digitRatio > 0.4) return ''
      return c.substring(0, 120)
    }

    function fnExtractPdfData(markdown, fileName) {
      if (!markdown || markdown.trim().length < 10) return null
      // Remove tags <u> do markdown cru antes dos padrões (número vem como <u>00001428</u>)
      const rawText = String(markdown).replace(/<\/?u>/g, '')
      const flat = rawText.replace(/\s+/g, ' ')
      const flatLower = fnAsciiLower(flat)

      let tipo = ''
      const serviceHints = [
        'nfs-e',
        'nfse',
        'nota fiscal de serviço',
        'nota fiscal de servico',
        'prestador de serviços',
        'prestador de servicos',
        'tomador de serviços',
        'tomador de servicos',
        'discriminação dos serviços',
        'discriminacao dos servicos',
        'valor total dos serviços',
        'código de tributação municipal',
        'codigo de tributacao municipal',
        'issqn',
      ]
      for (let s = 0; s < serviceHints.length; s++) {
        if (flatLower.includes(serviceHints[s])) {
          tipo = 'servico'
          break
        }
      }
      if (!tipo) {
        const productHints = [
          'danfe',
          'documento auxiliar da nota fiscal eletrônica',
          'documento auxiliar da nota fiscal eletronica',
          'nota fiscal eletrônica',
          'nota fiscal eletronica',
          'nf-e',
          'icms',
          'chave de acesso',
        ]
        for (let p = 0; p < productHints.length; p++) {
          if (flatLower.includes(productHints[p])) {
            tipo = 'produto'
            break
          }
        }
      }

      let numero = ''
      const numPatterns = [
        // Formato real da NFS-e Paulistana: "Número da Nota # PREFEITURA ... ## 00001428 ##"
        /n[uú]mero\s*d[oa]?\s*(?:nf-?s?e?)?[^0-9#]{0,40}(?:#[^0-9]{0,120}##)?\s*0*(\d{3,8})\b/i,
        // Rede de segurança: número isolado entre marcadores ## ... ## do mesmo layout
        /##\s*0*(\d{3,8})\s*##/,
        /n[uú]mero\s*d[oa]\s*nfs?-?e[^0-9]{0,15}(\d{3,7})\b/i,
        /nfs?-?e\s*n?[ºo°]?\.?\s*[:\-]?\s*(\d{3,7})\b/i,
        /n[uú]mero\s*d[oa]\s*nf-?e[^0-9]{0,15}(\d{3,7})\b/i,
        /nf-?e\s*n?[ºo°]?\.?\s*[:\-]?\s*(\d{3,7})\b/i,
        /danfe[^\d]{0,20}(\d{3,7})\b/i,
        /n[uú]mero\s*d[oa]\s*nota[^0-9]{0,15}(\d{3,7})\b/i,
        /n[ºo°]\.?\s*[:\-]?\s*(\d{3,7})\b/,
      ]
      for (let np = 0; np < numPatterns.length; np++) {
        const nm = flat.match(numPatterns[np])
        if (nm && nm[1]) {
          // Normaliza zeros à esquerda (PDF traz "00001428"; banco tem "1428")
          numero = nm[1].replace(/^0+(?=\d)/, '')
          break
        }
      }

      let valor = 0
      const valPatterns = [
        /(?:valor\s*total\s*d[oa]\s*nota|valor\s*total\s*d[oa]\s*nfs?-?e|valor\s*total\s*d[oa]\s*nf-?e|valor\s*total\s*dos?\s*servi[cç]os|valor\s*l[ií]quido(?:\s*d[oa]\s*nfs?-?e)?|total\s*d[oa]\s*nota|total\s*d[oa]\s*nfs?-?e|total\s*geral|valor\s*total)[^0-9R$]{0,30}(?:r?\$\s*)?((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})\b/i,
        /r?\$\s*((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})\b/,
      ]
      for (let vp = 0; vp < valPatterns.length; vp++) {
        const vm = flat.match(valPatterns[vp])
        if (vm && vm[1]) {
          const n = fnParseValorBR(vm[1])
          if (n > 0) {
            valor = n
            break
          }
        }
      }

      let dataEmissao = ''
      const datePatterns = [
        /(?:data\s*e\s*hora\s*d[oa]\s*emiss[ãa]o|data\s*d[oa]\s*emiss[ãa]o|data\s*de\s*emiss[ãa]o|data\s*emiss[ãa]o|dt\s*emiss[ãa]o)[^0-9]{0,20}(\d{2}\/\d{2}\/\d{4})/i,
        /(\d{2}\/\d{2}\/\d{4})/,
      ]
      for (let dp = 0; dp < datePatterns.length; dp++) {
        const dm = flat.match(datePatterns[dp])
        if (dm && dm[1]) {
          const parts = dm[1].split('/')
          const d = Number(parts[0])
          const m = Number(parts[1])
          const y = Number(parts[2])
          if (y >= 2020 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
            dataEmissao = parts[2] + '-' + parts[1] + '-' + parts[0]
            break
          }
        }
      }

      let cliente = ''
      const cliPatterns = [
        /(?:tomador\s*de\s*servi[cç]os?|destinat[áa]rio\s*\/?\s*remetente|destinat[áa]rio)[\s\S]{0,400}?(?:nome\s*\/\s*raz[ãa]o\s*social|raz[ãa]o\s*social|nome\s*empresarial|nome\s*do\s*tomador|nome\s*\/\s*raz[ãa]o|nome)[\s:\/|]*([A-Za-z0-9À-ÿ&][^\n|]{2,120})/i,
        /(?:raz[ãa]o\s*social\s*do\s*tomador|nome\s*do\s*tomador)[\s:\/|]*([A-Za-z0-9À-ÿ&][^\n|]{2,120})/i,
      ]
      for (let cp = 0; cp < cliPatterns.length; cp++) {
        const cm = flat.match(cliPatterns[cp])
        if (cm && cm[1]) {
          const sanitized = fnSanitizeCliente(cm[1])
          if (sanitized) {
            cliente = sanitized
            break
          }
        }
      }

      let observacao = ''
      const effectiveTipo = tipo || 'servico'
      if (effectiveTipo === 'servico') {
        const discPattern =
          /discrimina[çc][ãa]o\s*d[oe]s?\s*servi[çc]os[^\n:]{0,20}[:\s\n]+([\s\S]{10,800}?)(?=(?:c[óo]digo\s*d[oa]\s*tributa|valor\s*total|valor\s*dos?\s*servi[çc]|reten[çc][õo]es|dados\s*banc|tributos\s|valor\s*l[ií]quido|c[óo]d\.?\s*de\s*tribut|$))/i
        const sources = [rawText, flat]
        for (let src = 0; src < sources.length && !observacao; src++) {
          const discM = sources[src].match(discPattern)
          if (discM && discM[1]) {
            const cleanDisc = discM[1]
              .replace(/[*_#`>]/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
            if (cleanDisc.length > 5) observacao = cleanDisc.substring(0, 500)
          }
        }
      }

      return {
        tipo: tipo,
        numero: numero,
        valor: valor,
        dataEmissao: dataEmissao,
        cliente: cliente,
        observacao: observacao,
        rawLength: String(markdown).length,
      }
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

    if (fileId) {
      // Download local (fnDownloadPdfMarkdown vive no escopo da rota de scan)
      let pdfMarkdown = ''
      try {
        if (
          fileId &&
          typeof $connectors !== 'undefined' &&
          typeof $connectors.executeAsOwner === 'function'
        ) {
          const dlRes = $connectors.executeAsOwner('GOOGLEDRIVE_DOWNLOAD_FILE', { fileId: fileId })
          if (dlRes && dlRes.successful && dlRes.data) {
            const s3url =
              dlRes.data.downloaded_file_content && dlRes.data.downloaded_file_content.s3url
                ? dlRes.data.downloaded_file_content.s3url
                : ''
            if (s3url) {
              const fetchRes = $http.send({ url: s3url, method: 'GET', timeout: 30 })
              if (fetchRes && fetchRes.statusCode === 200 && fetchRes.raw) {
                const fileObj = $filesystem.fileFromBytes(fetchRes.raw, fileName || 'documento.pdf')
                if (
                  typeof $documents !== 'undefined' &&
                  typeof $documents.toMarkdown === 'function'
                ) {
                  const docRes = $documents.toMarkdown({ file: fileObj })
                  if (docRes && typeof docRes === 'object') pdfMarkdown = docRes.markdown || ''
                  else if (typeof docRes === 'string') pdfMarkdown = docRes
                }
              }
            }
          }
        }
      } catch (dlErr) {
        console.log(
          '[drive-transcribe] Erro no download do PDF:',
          dlErr && dlErr.message ? dlErr.message : dlErr,
        )
      }
      if (pdfMarkdown && pdfMarkdown.length > 10) {
        transcritoComSucesso = true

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

        const extracted = fnExtractPdfData(pdfMarkdown, fileName)
        if (extracted) {
          if (extracted.tipo) tipo = extracted.tipo
          if (extracted.numero) numero = extracted.numero
          if (extracted.valor > 0) valorTotal = extracted.valor
          if (extracted.dataEmissao) dataEmissao = extracted.dataEmissao
          if (extracted.cliente) cliente = extracted.cliente
          if (tipo === 'servico') observacao = extracted.observacao
          else observacao = ''
        }
      }
    }

    if (!tipo) tipo = 'servico'

    const dedupe = fnCheckExistingInDatabase(numero)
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
    function fnAsciiLower(s) {
      return String(s || '')
        .toLowerCase()
        .replace(/[ç]/g, 'c')
        .replace(/[áàâãä]/g, 'a')
        .replace(/[éèêë]/g, 'e')
        .replace(/[íìîï]/g, 'i')
        .replace(/[óòôõö]/g, 'o')
        .replace(/[úùûü]/g, 'u')
    }

    function fnIsDevolucao(name, text) {
      return fnAsciiLower((name || '') + ' ' + (text || '')).includes('devoluc')
    }

    function fnCheckExistingInDatabase(numero) {
      const cleanNum = String(numero || '').replace(/\D/g, '')
      if (!cleanNum) return { exists: false }
      try {
        const records = $app.findRecordsByFilter(
          'accounting_invoices',
          'numero_nota ~ "' + cleanNum + '"',
          '-created',
          10,
          0,
        )
        for (let i = 0; i < records.length; i++) {
          const rec = records[i]
          const recNum = String(rec.getString('numero_nota') || '').replace(/\D/g, '')
          if (recNum === cleanNum) {
            return { exists: true, origem: 'accounting_invoices', id: rec.id }
          }
        }

        const invRecords = $app.findRecordsByFilter(
          'invoices',
          'status != "Rascunho" && (numero ~ "' +
            cleanNum +
            '" || numero_nfe_oficial ~ "' +
            cleanNum +
            '" || numero_rps ~ "' +
            cleanNum +
            '")',
          '-created',
          10,
          0,
        )
        for (let j = 0; j < invRecords.length; j++) {
          const inv = invRecords[j]
          const ofNum = String(
            inv.getString('numero_nfe_oficial') || inv.getString('numero') || '',
          ).replace(/\D/g, '')
          if (ofNum === cleanNum) {
            return { exists: true, origem: 'invoices', id: inv.id }
          }
        }
      } catch (err) {
        console.log('[drive-dedupe] Erro ao checar dedupe no banco (confirm):', err)
      }
      return { exists: false }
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
      const numNota = String(item.numero_nota || '').replace(/\D/g, '')
      const tipo = item.tipo === 'produto' ? 'produto' : 'servico'
      const comp = String(item.competencia || '').trim()
      const fileName = String(item.drive_file_name || '').trim()

      if (fnIsDevolucao(fileName, item.observacao || '')) {
        ignorados.push({ item, motivo: 'Arquivo de devolução não pode ser importado.' })
        continue
      }

      if (!numNota) {
        erros.push({ item, motivo: 'Número da nota ausente. Requer conferência manual.' })
        continue
      }

      const dedupe = fnCheckExistingInDatabase(numNota)
      if (dedupe.exists) {
        ignorados.push({
          item,
          motivo: 'Duplicidade evitada: ' + dedupe.origem + ' (ID ' + dedupe.id + ')',
        })
        continue
      }

      const valTotal = Number(item.valor_total) || 0
      if (valTotal <= 0) {
        erros.push({ item, motivo: 'Valor total zerado ou inválido.' })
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
        // Campo REAL da coleção: origem_lancamento (select: manual | drive_import | sistema)
        record.set('origem_lancamento', 'drive_import')
        record.set('status_lancamento', 'ativo')
        record.set('drive_file_id', String(item.drive_file_id || ''))
        record.set('drive_file_name', fileName)

        // Nas NFS-e, observação com texto dos serviços; nas NF-e, em branco.
        const customObs = String(item.observacao || '').trim()
        if (tipo === 'servico' && customObs) {
          record.set('observacao', customObs)
        } else if (tipo === 'servico') {
          record.set('observacao', 'Importado do Google Drive (' + (fileName || 'NFS-e') + ')')
        } else {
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
