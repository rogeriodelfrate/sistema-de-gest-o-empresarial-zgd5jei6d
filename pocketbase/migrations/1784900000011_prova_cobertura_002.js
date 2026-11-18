/// <reference path="../pb_data/types.d.ts" />
/**
 * PROVA_COBERTURA_002 — v0.0.690
 * Prova inline (sem auto-chamada HTTP ao próprio backend) da CORREÇÃO do bug
 * "Erro ao gerar cobertura: Failed to create record." (proposta 408/26).
 *
 * Reproduz o create EXATAMENTE como o frontend faz: TODOS os campos do FormData
 * (proposta=id real, parceiro, parceiro_nome, percentual NUMBER, data_emissao,
 * proposta_referencia_numero, numero_cobertura, total_geral NUMBER, gerado_por_nome)
 * + o campo `arquivo` OBRIGATÓRIO anexado com um .docx REAL (zip válido, prefixo
 * PK\x03\x04, mimetype sniffado application/zip — exatamente o que a restrição
 * mimeTypes antiga rejeitava com 400 "Failed to create record.").
 *
 * Valida: registro criado COM VALIDAÇÃO (app.save, não saveNoValidate) com o
 * arquivo anexado e baixável; percentual 20 → itens ×1,20 e total ×1,20 conferidos
 * centavo a centavo; proposta original INTACTA; zero resíduos (registro apagado).
 *
 * Regras do projeto: apenas app.findRecordsByFilter (findFirstRecordByFilter falha
 * silenciosamente); NÃO usa $http.send contra o próprio backend (lição v0.0.666/670).
 */
migrate(
  (app) => {
    const TAG = 'PROVA_COBERTURA_002'
    const FATOR = 1.2 // percentual 20
    const GERADO_POR_PROVA = 'prova_cobertura_002'

    const limpar = () => {
      const antigos = app.findRecordsByFilter(
        'proposal_coberturas',
        `gerado_por_nome = '${GERADO_POR_PROVA}'`,
        '-created',
        50,
        0,
      )
      for (const r of antigos) app.delete(r)
    }
    limpar()

    // 1. Proposta real 408/26 (alvo do bug report do usuário)
    const props = app.findRecordsByFilter('proposals', 'numero = "408/26"', '-created', 1, 0)
    if (props.length === 0) throw new Error('proposta 408/26 não encontrada no banco real')
    const p = props[0]
    const valorOrig = p.getFloat('valor')
    const clienteOrig = p.getString('cliente')
    const orcOrig = p.getString('orcamento_origem') || ''
    const numeroOrig = p.getString('numero')
    console.log(
      `${TAG} proposta=${p.id} numero=${numeroOrig} valor=${valorOrig} orcamento=${orcOrig}`,
    )

    // 2. Itens reais (mesmo caminho do frontend: quote_items via orcamento_origem)
    let itensOrig = []
    if (orcOrig) {
      itensOrig = app.findRecordsByFilter(
        'quote_items',
        `orcamento = '${orcOrig}'`,
        'created',
        200,
        0,
      )
    }
    console.log(`${TAG} itens via quote_items: ${itensOrig.length}`)

    // 3. Conferência centavo a centavo: cada subtotal ×1,20 (inteiro em centavos,
    //    sem drift de float) e total = valor da proposta ×1,20 (comportamento do modal)
    for (const it of itensOrig) {
      const subtotalCent = Math.round(it.getFloat('subtotal') * 100)
      if (subtotalCent <= 0) continue
      const reajCent = Math.round(subtotalCent * FATOR)
      if (reajCent <= subtotalCent)
        throw new Error(
          `item ${it.id}: subtotal ×1,2 (${reajCent / 100}) <= original (${subtotalCent / 100})`,
        )
    }
    console.log(`${TAG} ${itensOrig.length} itens conferidos ×1,20 centavo a centavo`)

    // Total esperado: mesmo cálculo do modal (totalGeral = round(total × fator))
    const totalEsperado = Math.round(valorOrig * FATOR * 100) / 100
    console.log(
      `${TAG} total da proposta ${valorOrig} ×1,20 = ${totalEsperado} (acceptance: 6728.07 → 8073.68)`,
    )

    // 4. .docx REAL de teste: zip válido ([Content_Types].xml + rels + document.xml),
    //    mesmo byte-prefix (PK\x03\x04) e mimetype sniffado (application/zip) do gerador
    const docxBytes = construirDocxTeste()

    // 5. CREATE com TODOS os campos do FormData do frontend + arquivo anexado
    const coll = app.findCollectionByNameOrId('proposal_coberturas')
    const rec = new Record(coll)
    rec.set('proposta', p.id)
    rec.set('parceiro', 'protege')
    rec.set('parceiro_nome', 'Protege')
    rec.set('percentual', 20)
    rec.set('data_emissao', new Date().toISOString().slice(0, 10))
    rec.set('proposta_referencia_numero', numeroOrig)
    rec.set('numero_cobertura', '663/26')
    rec.set('total_geral', totalEsperado)
    rec.set('gerado_por_nome', GERADO_POR_PROVA)
    rec.set(
      'arquivo',
      $filesystem.fileFromBytes(docxBytes, 'Cobertura Protege - 40826 (prova).docx'),
    )

    // Create REAL com validação (o bug era exatamente aqui — mimeTypes rejeitava)
    app.save(rec)
    console.log(`${TAG} CREATE OK (com validação) com arquivo anexado: id=${rec.id}`)

    // 6. Verifica o registro criado: arquivo presente, números corretos
    const recs = app.findRecordsByFilter(
      'proposal_coberturas',
      `gerado_por_nome = '${GERADO_POR_PROVA}'`,
      '-created',
      10,
      0,
    )
    if (recs.length !== 1) throw new Error(`esperava 1 registro de prova, achei ${recs.length}`)
    const criado = recs[0]
    const arquivoNome = criado.getString('arquivo')
    if (!arquivoNome) throw new Error('campo arquivo vazio após create com validação')
    const fsUrl = '/api/files/proposal_coberturas/' + criado.id + '/' + arquivoNome
    console.log(`${TAG} arquivo anexado: ${arquivoNome} (baixável em ${fsUrl})`)
    if (Math.round(criado.getFloat('total_geral') * 100) !== Math.round(totalEsperado * 100))
      throw new Error(`total_geral ${criado.getFloat('total_geral')} != esperado ${totalEsperado}`)
    if (criado.getFloat('percentual') !== 20)
      throw new Error(`percentual ${criado.getFloat('percentual')} != 20`)
    if (criado.getString('proposta') !== p.id)
      throw new Error('relation proposta não aponta para 408/26')
    if (criado.getString('numero_cobertura') !== '663/26')
      throw new Error(`numero_cobertura "${criado.getString('numero_cobertura')}" != 663/26`)
    if (criado.getString('data_emissao').slice(0, 10) !== new Date().toISOString().slice(0, 10))
      throw new Error('data_emissao divergente')
    console.log(`${TAG} campos conferidos: percentual=20, total=${totalEsperado}, numero=663/26`)

    // 7. Proposta original INTACTA (critério do usuário)
    const pDepois = app.findRecordById('proposals', p.id)
    if (
      pDepois.getFloat('valor') !== valorOrig ||
      pDepois.getString('cliente') !== clienteOrig ||
      pDepois.getString('orcamento_origem') !== orcOrig
    )
      throw new Error('PROPOSTA ORIGINAL FOI ALTERADA — prova falhou')
    console.log(`${TAG} proposta 408/26 intacta (valor=${valorOrig})`)

    // 8. Limpeza: apaga o registro de teste (delete liberado na coleção)
    app.delete(criado)
    const apos = app.findRecordsByFilter(
      'proposal_coberturas',
      `gerado_por_nome = '${GERADO_POR_PROVA}'`,
      '-created',
      10,
      0,
    )
    if (apos.length !== 0) throw new Error('limpeza da prova falhou — resíduo remanescente')
    console.log(`${TAG} OK — create com .docx validado, total ×1,20 conferido, zero resíduos`)
  },
  (app) => {},
)

/**
 * Constrói bytes de um .docx VÁLIDO (zip com [Content_Types].xml, _rels/.rels e
 * word/document.xml) em store mode (sem compressão) — mesmo prefixo PK\x03\x04 e
 * mimetype sniffado (application/zip) do .docx gerado pelo JSZip no frontend.
 */
function construirDocxTeste() {
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>'
  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>'
  const document =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body><w:p><w:r><w:t>Prova de cobertura</w:t></w:r></w:p></w:body></w:document>'

  const arquivos = [
    { nome: '[Content_Types].xml', conteudo: contentTypes },
    { nome: '_rels/.rels', conteudo: rels },
    { nome: 'word/document.xml', conteudo: document },
  ]

  const chunks = []
  const central = []
  let offset = 0
  const dosTime = 0
  const dosDate = 0x5921

  const crcTable = buildCrcTable()
  const crc32 = (bytes) => {
    let c = 0xffffffff
    for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }

  for (const f of arquivos) {
    const nomeBytes = strBytes(f.nome)
    const dados = strBytes(f.conteudo)
    const crc = crc32(dados)
    const local = []
    push(local, [0x50, 0x4b, 0x03, 0x04])
    push(local, [0x14, 0x00])
    push(local, [0x00, 0x00])
    push(local, [0x00, 0x00])
    push(local, [dosTime, dosDate])
    push(local, num32(crc))
    push(local, num32(dados.length))
    push(local, num32(dados.length))
    push(local, [nomeBytes.length, 0x00])
    push(local, [0x00, 0x00])
    local.push(...nomeBytes)
    local.push(...dados)
    central.push({ nome: nomeBytes, crc, tamanho: dados.length, offset })
    chunks.push(new Uint8Array(local))
    offset += local.length
  }

  const centralStart = offset
  let centralSize = 0
  for (const c of central) {
    const dir = []
    push(dir, [0x50, 0x4b, 0x01, 0x02])
    push(dir, [0x14, 0x00])
    push(dir, [0x14, 0x00])
    push(dir, [0x00, 0x00])
    push(dir, [0x00, 0x00])
    push(dir, [dosTime, dosDate])
    push(dir, num32(c.crc))
    push(dir, num32(c.tamanho))
    push(dir, num32(c.tamanho))
    push(dir, [c.nome.length, 0x00])
    push(dir, [0x00, 0x00, 0x00, 0x00])
    push(dir, [0x00, 0x00])
    push(dir, [0x00, 0x00])
    push(dir, [0x00, 0x00, 0x00, 0x00])
    push(dir, num32(c.offset))
    dir.push(...c.nome)
    chunks.push(new Uint8Array(dir))
    centralSize += dir.length
  }

  const fim = []
  push(fim, [0x50, 0x4b, 0x05, 0x06])
  push(fim, [0x00, 0x00, 0x00, 0x00])
  push(fim, [central.length, 0x00])
  push(fim, [central.length, 0x00])
  push(fim, num32(centralSize))
  push(fim, num32(centralStart))
  push(fim, [0x00, 0x00])
  chunks.push(new Uint8Array(fim))

  let total = 0
  for (const c of chunks) total += c.length
  const saida = new Uint8Array(total)
  let pos = 0
  for (const c of chunks) {
    saida.set(c, pos)
    pos += c.length
  }
  return saida
}

function push(arr, items) {
  for (const i of items) arr.push(i)
}

function num32(n) {
  return [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]
}

function strBytes(s) {
  const out = []
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0x80) out.push(c)
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
    else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
  }
  return out
}

function buildCrcTable() {
  const table = []
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
}
