/**
 * INSPEÇÃO do modelo Protege novo (src/assets/cobertura-protege-aa440.docx) —
 * grava o texto de word/document.xml em uma collection temporária para leitura
 * via consulta ao banco. Não falha o apply (try/catch), só diagnostica.
 */
migrate(
  (app) => {
    const TAG = 'INSP_COBERTURA'
    try {
      // 1) collection temporária (idempotente: remove se existir da rodada anterior)
      try {
        app.delete(app.findCollectionByNameOrId('diag_modelo_cobertura'))
      } catch (_) {}
      const coll = new Collection({
        name: 'diag_modelo_cobertura',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [{ name: 'chunk', type: 'text' }],
      })
      app.save(coll)

      // 2) ler o .docx do repo
      const CAMINHO = 'src/assets/cobertura-protege-aa440.docx'
      let zipBytes = null
      const candidatos = [
        ['$os.readFile', () => $os.readFile(CAMINHO)],
        ['$filesystem.readFile', () => $filesystem.readFile(CAMINHO)],
        ['___hook_fs', () => ___hook_fs.readFile(CAMINHO)],
        ['require_fs', () => require('fs').readFileSync(CAMINHO)],
      ]
      let via = ''
      for (const [nome, fn] of candidatos) {
        try {
          zipBytes = fn()
          if (zipBytes && zipBytes.length > 4) {
            via = nome
            break
          }
          console.log(`${TAG} ${nome}: vazio`)
        } catch (err) {
          console.log(`${TAG} ${nome}: ${String(err).slice(0, 120)}`)
        }
      }
      if (!zipBytes || zipBytes.length < 4) {
        console.log(`${TAG}: nenhuma via de leitura funcionou — ver logs`)
        return
      }
      console.log(`${TAG} leitura OK via ${via}: ${zipBytes.length} bytes`)

      // 3) localizar word/document.xml no zip (central directory + local header)
      const u8 = zipBytes
      const tdv = (o) => u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16) | (u8[o + 3] << 24)
      const tdvU16 = (o) => u8[o] | (u8[o + 1] << 8)
      let eocd = -1
      for (let i = u8.length - 22; i >= 0; i--) {
        if (tdv(i) === 0x06054b50) {
          eocd = i
          break
        }
      }
      if (eocd < 0) {
        console.log(`${TAG}: EOCD não encontrado`)
        return
      }
      const cdSize = tdv(eocd + 12)
      const cdOfs = tdv(eocd + 16)
      const cdStart = cdOfs

      const CHUNKS = []
      for (let off = cdStart; off < cdStart + cdSize; ) {
        const sig = tdv(off)
        if (sig !== 0x02014b50) break
        const method = tdvU16(off + 10)
        const csize = tdv(off + 20)
        const usize = tdv(off + 24)
        const nameLen = tdvU16(off + 28)
        const extraLen = tdvU16(off + 30)
        const cmtLen = tdvU16(off + 32)
        const lho = tdv(off + 42)
        const name = String.fromCharCode(...u8.subarray(off + 46, off + 46 + nameLen))
        off += 46 + nameLen + extraLen + cmtLen
        if (name !== 'word/document.xml') continue
        const methodU = tdvU16(lho + 8)
        const csizeU = tdv(lho + 18)
        const usizeU = tdv(lho + 22)
        const nameLenU = tdvU16(lho + 24)
        const extraLenU = tdvU16(lho + 26)
        const dataStart = lho + 30 + nameLenU + extraLenU
        let raw = u8.subarray(dataStart, dataStart + csizeU)
        if (methodU === 8) {
          const z = Buffer.alloc(csizeU)
          for (let k = 0; k < csizeU; k++) z[k] = u8[dataStart + k]
          raw = Buffer.from(rawInflateSync(z)).subarray(0, usizeU)
        }
        const xml = String.fromCharCode(...raw)
        console.log(`${TAG} document.xml: ${xml.length} bytes, method=${methodU}`)
        for (let i = 0; i < xml.length; i += 60000) {
          CHUNKS.push(xml.slice(i, i + 60000))
        }
        if (CHUNKS.length === 0) CHUNKS.push('(vazio)')
      }
      if (CHUNKS.length === 0) {
        console.log(`${TAG}: word/document.xml não está no zip`)
        return
      }
      for (let k = 0; k < CHUNKS.length; k++) {
        const rec = new Record(coll)
        rec.set('chunk', PKG_CHUNKS && PKG_CHUNKS[k] ? PKG_CHUNKS[k] : CHUNKS[k])
        app.save(rec)
        console.log(`${TAG} chunk ${k} salvo (${CHUNKS[k].length} chars)`)
      }
      console.log(`${TAG} OK: ${CHUNKS.length} chunks gravados em diag_modelo_cobertura`)
    } catch (err) {
      console.log(`${TAG} FALHA (não bloqueia deploy): ${String(err).slice(0, 300)}`)
    }
  },
  (app) => {},
)
