/**
 * INSPEÇÃO do modelo da Carta de Isenção (src/assets/carta-de-isencao-escolas-4ac6f.docx) —
 * extrai o TEXTO VISÍVEL (runs <w:t>) de todas as partes word/*.xml e grava em uma
 * collection temporária para leitura via consulta ao banco. Padrão da migration
 * 1784900000012 (insp_modelo_cobertura): sem $os.readFile, leitura por via de
 * fallback; não falha o apply (try/catch), só diagnostica.
 */
migrate(
  (app) => {
    const TAG = 'INSP_CARTA'
    try {
      // 1) collection temporária (idempotente: remove se existir da rodada anterior)
      try {
        app.delete(app.findCollectionByNameOrId('diag_modelo_carta'))
      } catch (_) {}
      const coll = new Collection({
        name: 'diag_modelo_carta',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'parte', type: 'text' },
          { name: 'chunk', type: 'text' },
        ],
      })
      app.save(coll)

      // 2) ler o .docx do repo
      const CAMINHO = 'src/assets/carta-de-isencao-escolas-4ac6f.docx'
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

      // 3) localizar partes XML no zip (central directory + local header)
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

      const PARTES = []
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
        if (!/^word\/[a-zA-Z0-9_]+\.xml$/.test(name)) continue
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
        console.log(`${TAG} ${name}: ${xml.length} bytes, method=${methodU}`)

        // texto visível: parágrafo a parágrafo (w:p), juntando os runs <w:t>
        const inicioBody = xml.indexOf('<w:body>')
        const body = inicioBody >= 0 ? xml.slice(inicioBody) : xml
        const textos = []
        for (const p of body.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)) {
          let t = ''
          for (const wt of p[0].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)) t += wt[1]
          t = t
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
          if (t.trim()) textos.push(t)
        }
        // tabelas: linhas de célula por w:tr (o match de w:p já cobre o texto das células)
        PARTES.push({ name: name, texto: textos.join('\n') })
      }
      if (PARTES.length === 0) {
        console.log(`${TAG}: nenhuma parte word/*.xml encontrada`)
        return
      }

      let total = 0
      for (const parte of PARTES) {
        const texto = parte.texto || '(sem texto visível)'
        for (let i = 0; i < texto.length; i += 55000) {
          const rec = new Record(coll)
          rec.set('parte', parte.name)
          rec.set('chunk', texto.slice(i, i + 55000))
          app.save(rec)
          total += Math.min(55000, texto.length - i)
        }
        console.log(`${TAG} ${parte.name}: ${texto.length} chars de texto visível`)
      }
      console.log(`${TAG} OK: ${total} chars gravados em diag_modelo_carta`)
    } catch (err) {
      console.log(`${TAG} FALHA (não bloqueia deploy): ${String(err).slice(0, 300)}`)
    }
  },
  (app) => {},
)
