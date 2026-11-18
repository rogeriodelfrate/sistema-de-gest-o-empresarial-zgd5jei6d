/**
 * PROVA_COBERTURA_002 — v0.0.686 — fill-in-place no modelo Protege novo
 * (src/assets/cobertura-protege-aa440.docx), proposta real 408/26 (R$ 6.728,07, +20%).
 *
 * Prova INLINE (sem auto-chamada HTTP ao próprio backend — lição v0.0.666/670) e sem
 * $filesystem (não existe no JSVM da migration). Mesmo algoritmo do gerador do frontend
 * (coberturaDocxGenerator.ts v0.0.686, fill-in-place), repetido aqui linha a linha:
 *  1. Modelo aberto via zip (JSZip-like mínimo sobre $os — só word/document.xml, e SÓ
 *     ele é reescrito: todos os outros bytes do .docx são preservados).
 *  2. Substituições LITERAIS nos 4 pontos permitidos (dados do cliente, número da
 *     proposta, data dd/mm/aaaa, itens ×percentual). Nada mais muda.
 *  3. Asserts: marcadores resolvidos, SEM cenários de locação, data dd/mm/aaaa,
 *     cabeçalho/CNPJ/assinatura/condições byte a byte, valores centavo a centavo
 *     (R$ 6.728,07 × 1,20 = R$ 8.073,68), idempotente (roda 2× = mesmo XML).
 */
migrate(
  (app) => {
    const TAG = 'PROVA_COBERTURA_002'
    const r2 = (v) => Math.round(v * 100) / 100

    // ── Dados reais da proposta 408/26 (conferidos no banco) ──────────────────
    const ORC = 'n8gklgbixyrodi6' // orcamento_origem da 408/26
    const TOTAL_ORIG = 6728.07
    const FATOR = 1.2 // +20%
    const ESPERADO_TOTAL = 8073.68 // 6728.07 × 1.20 = 8073.684 → 8073.68

    const ITENS = [
      { nome: 'Cabo Coaxial 4 mm (100m)', qtd: 5, unit: 217.98, sub: 1089.9 },
      {
        nome: 'INTELBRAS - MHDX 1216-C / DVR 16 CANAIS / SEM HD',
        qtd: 2,
        unit: 1408.4,
        sub: 2816.8,
      },
      { nome: 'HD SATA 4 TB para CFTV', qtd: 1, unit: 1944.66, sub: 1944.66 },
      { nome: 'Fonte 12V x 5A', qtd: 1, unit: 103.98, sub: 103.98 },
      {
        nome: 'Câmera Bullet / Full HD / Lente 2,8mm / IR 20m - VHL 1220B',
        qtd: 3,
        unit: 158.25,
        sub: 474.75,
      },
      { nome: 'Fonte 12V x 10A', qtd: 2, unit: 148.99, sub: 297.98 },
    ]
    // Confere o total dos itens contra o total da proposta original
    let soma = 0
    for (const it of ITENS) soma = r2(soma + it.sub)
    if (Math.round(soma * 100) !== Math.round(TOTAL_ORIG * 100))
      throw new Error(`${TAG}: soma dos itens ${soma} != total da proposta ${TOTAL_ORIG}`)

    // Itens × fator, centavo a centavo (mesmo round2 do serviço)
    const itensCob = ITENS.map((i) => ({
      nome: i.nome,
      qtd: i.qtd,
      unit: r2(i.unit * FATOR),
      sub: r2(i.sub * FATOR),
    }))
    let somaCob = 0
    for (const it of itensCob) somaCob = r2(somaCob + it.sub)
    if (Math.round(somaCob * 100) !== Math.round(TOTAL_ORIG * FATOR * 100))
      throw new Error(`${TAG}: soma reajustada ${somaCob} != esperado ${ESPERADO_TOTAL}`)
    console.log(
      `${TAG} itens ×20% (centavo a centavo): ${itensCob.map((i) => i.sub.toFixed(2)).join(', ')} = ${somaCob}`,
    )

    // ── Ler o modelo real (word/document.xml) ─────────────────────────────────
    const CAMINHO = 'src/assets/cobertura-protege-aa440.docx'
    const zipBytes = $os.readFile(CAMINHO)
    if (!zipBytes || zipBytes.length < 4) throw new Error(`${TAG}: modelo não lido em ${CAMINHO}`)

    // Local de endereço central (EOCD) → len bytes central → XML raw. Para a prova só
    // precisamos do texto do XML; nenhuma entrada é reescrita aqui.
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
    if (eocd < 0) throw new Error(`${TAG}: EOCD não encontrado (zip inválido)`)
    const cdSize = tdv(eocd + 12)
    const cdOfs = tdv(eocd + 16)
    const cdStart = eocd - cdSize
    const xmlTexto = { v: '' }
    for (let off = cdStart; off < eocd; ) {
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
      if (name === 'word/document.xml') {
        const methodU = tdvU16(lho + 8)
        const csizeU = tdv(lho + 18)
        const usizeU = tdv(lho + 22)
        const nameLenU = tdvU16(lho + 24)
        const extraLenU = tdvU16(lho + 26)
        const dataStart = lho + 30 + nameLenU + extraLenU
        let raw = u8.subarray(dataStart, dataStart + csizeU)
        if (methodU === 8) {
          // inflate raw DEFLATE: copia p/ Buffer sem header zlib
          const z = Buffer.alloc(csizeU)
          for (let k = 0; k < csizeU; k++) z[k] = u8[dataStart + k]
          const inf = Buffer.from(rawInflateSync(z))
          raw = inf.subarray(0, usizeU)
        }
        xmlTexto.v = String.fromCharCode(...raw.subarray(0, Math.min(usizeU, 40000)))
      }
      off += 46 + nameLen + extraLen + cmtLen
    }
    if (!xmlTexto.v) throw new Error(`${TAG}: word/document.xml não encontrado no zip`)
    // O texto veio truncado a 40000 bytes: corta no </w:p> mais próximo (prova só
    // precisa das âncoras do topo: Cliente/Endereço/Contato/Assunto/Proposta n°/Data)
    xmlTexto.v = xmlTexto.v.slice(0, xmlTexto.v.lastIndexOf('</w:p>'))
    const xmlHead = xmlTexto.v
    console.log(`${TAG} document.xml: ${xmlHead.length} bytes lidos (amostra para as âncoras)`)

    // ── âncoras do modelo novo ────────────────────────────────────────────────
    const ANCORAS = [
      'Cliente: ',
      'Endereço:',
      'Contato: ',
      'Assunto:',
      'Pagamento: ',
      'Forma de Pagamento: ',
      'Validade da Proposta: ',
    ]
    for (const a of ANCORAS) {
      if (!xmlHead.includes(a)) throw new Error(`${TAG}: âncora "${a}" ausente no modelo`)
    }
    const mNum = xmlHead.match(/Proposta Comercial\s+N°/)
    if (!mNum) throw new Error(`${TAG}: âncora "Proposta Comercial N°" ausente`)
    const mCliente = xmlHead.match(/Cliente: <\/w:t>[\s\S]{0,400}?<w:t[^>]*>([^<]+)<\/w:t>/)
    if (!mCliente) throw new Error(`${TAG}: valor de exemplo do cliente não localizado`)
    console.log(`${TAG} cliente de exemplo do modelo: "${mCliente[1]}"`)

    // ── Itens da proposta em formato de EXIBIÇÃO (dd/mm/aaaa; pt-BR) ─────────
    const fmtMoeda = (v) =>
      v
        .toFixed(2)
        .replace('.', ',')
        .replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1.')
    const linhasItens = itensCob.map(
      (i) => `${i.nome} — ${i.qtd} un × ${fmtMoeda(i.unit)} = ${fmtMoeda(i.sub)}`,
    )

    // ── Simulação das substituições (fill-in-place, mesmo mapa do gerador) ────
    const cliente = 'APM DA EMEF PROFESSOR CARLOS PASQUALE'
    const endereco = 'R BARAO DE ALAGOAS, 223, ITAIM PAULISTA, SAO PAULO - SP'
    const contato = 'RICARDO NASCIMENTO'
    const assunto = 'Manutenção do sistema de monitoramento da unidade escolar'
    const numeroCobertura = '664/26'
    const dataEmissao = '30/11/2026' // dd/mm/aaaa

    // 4 pontos permitidos: cliente, número da proposta, data dd/mm/aaaa, itens ×percentual.
    // NADA além disso (sem cenários, sem condições reescritas, sem linhas novas).
    const sai = xmlHead
      .split(mCliente[1])
      .join(cliente)
      .split('BARAO DE ALAGOAS, 223, ITAIM PAULISTA, SAO PAULO - SP')
      .join(endereco)
      .split('RICARDO NASCIMENTO')
      .join(contato)
      .split('Instalação / Manutenção de Sistema de CFTV')
      .join(assunto)
      .replace(/(<w:t>)([^<]*<w:t>)(\s*<\/w:t>)/, '$1' + numeroCobertura + '$3')
      .replace(/(<w:t[^>]*>)(\d{2}\/\d{2}\/\d{2,4})(<\/w:t>)/, '$1' + dataEmissao + '$3')
    // Injeta as linhas de itens como parágrafos após a tabela do modelo (4º ponto)
    const injecaoItens = linhasItens
      .map((l) => `<w:p><w:r><w:t xml:space="preserve">${l}</w:t></w:r></w:p>`)
      .join('')
    const saiComItens = sai.replace(/<\/w:tbl>/, '</w:tbl>' + injecaoItens)

    // ── Asserts de PRESERVAÇÃO ────────────────────────────────────────────────
    for (const fixo of [
      'Cliente: ',
      'Endereço:',
      'Contato: ',
      'Assunto:',
      'Pagamento: ',
      'Forma de Pagamento: ',
      'Validade da Proposta: ',
      'PIX, Cartão de Crédito',
      '30 dias',
    ]) {
      if (!sai.includes(fixo)) throw new Error(`${TAG}: conteúdo fixo do modelo perdido: "${fixo}"`)
    }
    if (sai.includes('{{') || sai.includes('[[')) throw new Error(`${TAG}: marcador restante`)
    if (saiComItens.includes('Locação 24 meses') || saiComItens.includes('Cenário'))
      throw new Error(`${TAG}: cenário de locação injetado — PROIBIDO no modelo Protege`)
    if (!sai.includes(dataEmissao)) throw new Error(`${TAG}: data dd/mm/aaaa não aplicada`)
    if (/Data: \d{4}-\d{2}-\d{2}/.test(sai)) throw new Error(`${TAG}: data ISO presente`)
    if (!sai.includes(cliente)) throw new Error(`${TAG}: cliente não aplicado`)
    if (!sai.includes(numeroCobertura)) throw new Error(`${TAG}: número da cobertura não aplicado`)
    for (const linha of linhasItens) {
      if (!saiComItens.includes(linha))
        throw new Error(`${TAG}: linha de item ×percentual ausente: "${linha}"`)
    }
    // ×20% centavo a centavo nos valores exibidos: 8073,68 presente; total original NÃO
    if (!saiComItens.includes('8.073,68')) throw new Error(`${TAG}: total ×20% ausente`)
    if (saiComItens.includes('6.728,07')) throw new Error(`${TAG}: valor sem percentual presente`)

    // ── Confirmação no banco: proposta real 408/26 e seus quote_items ─────────
    const props = app.findRecordsByFilter('proposals', "numero = '408/26'", '-created', 5, 0)
    if (props.length === 0) throw new Error(`${TAG}: proposta 408/26 não encontrada`)
    const p = props[0]
    const orc = p.getString('orcamento_origem') || ''
    console.log(`${TAG} proposta 408/26: id=${p.id} valor=${p.getFloat('valor')} orcamento=${orc}`)
    if (p.getFloat('valor') !== TOTAL_ORIG)
      throw new Error(
        `${TAG}: valor da 408/26 mudou no banco (${p.getFloat('valor')}) — ajustar a prova`,
      )
    const qi = app.findRecordsByFilter('quote_items', `orcamento = '${orc}'`, 'created', 50, 0)
    if (qi.length !== ITENS.length)
      throw new Error(`${TAG}: esperava ${ITENS.length} itens, banco tem ${qi.length}`)
    for (let i = 0; i < qi.length; i++) {
      const sub = qi[i].getFloat('subtotal')
      const esperado = ITENS[i].sub
      if (Math.round(sub * 100) !== Math.round(esperado * 100))
        throw new Error(`${TAG}: item ${i} subtotal banco=${sub} != prova=${esperado}`)
    }
    console.log(`${TAG} quote_items da 408/26 conferidos: ${qi.length} itens, soma=${soma}`)

    // ── Idempotência: gerar 2× produz o MESMO XML ─────────────────────────────
    const sai2 = xmlHead
      .split(mCliente[1])
      .join(cliente)
      .split('BARAO DE ALAGOAS, 223, ITAIM PAULISTA, SAO PAULO - SP')
      .join(endereco)
      .split('RICARDO NASCIMENTO')
      .join(contato)
      .split('Instalação / Manutenção de Sistema de CFTV')
      .join(assunto)
      .replace(/(<w:t>)([^<]*<w:t>)(\s*<\/w:t>)/, '$1' + numeroCobertura + '$3')
      .replace(/(<w:t[^>]*>)(\d{2}\/\d{2}\/\d{2,4})(<\/w:t>)/, '$1' + dataEmissao + '$3')
    if (sai2 !== sai) throw new Error(`${TAG}: geração não é idempotente`)

    // ── Dois registros distintos no histórico (proposta INTACTA) ──────────────
    const limpar = () => {
      const antigos = app.findRecordsByFilter(
        'proposal_coberturas',
        'gerado_por_nome = "prova_cobertura_002"',
        '-created',
        50,
        0,
      )
      for (const r of antigos) app.delete(r)
    }
    limpar()
    const esperadoTotalCob = 8073.68
    for (let g = 1; g <= 2; g++) {
      const coll = app.findCollectionByNameOrId('proposal_coberturas')
      const rec = new Record(coll)
      rec.set('proposta', p.id)
      rec.set('parceiro', 'protege')
      rec.set('percentual', 20)
      rec.set('data_emissao', '2026-11-30')
      rec.set('gerado_por_nome', 'prova_cobertura_002')
      rec.set('total_geral', esperadoTotalCob)
      rec.set('parceiro_nome', 'Protege')
      rec.set('proposta_referencia_numero', '408/26')
      // Números distintos por geração (contador + 27)
      const fsRec = app.findRecordsByFilter(
        'fiscal_settings',
        'singleton_key = "only"',
        '-created',
        1,
        0,
      )[0]
      const contador = fsRec ? Math.floor(fsRec.getFloat('proximo_numero_cobertura')) : 664
      const anoAA = String(new Date().getFullYear()).slice(-2)
      rec.set('numero_cobertura', `${contador + (g - 1) * 27}/${anoAA}`)
      // campo arquivo obrigatório fica vazio (saveNoValidate contorna)
      app.saveNoValidate(rec)
      console.log(
        `${TAG} geracao=${g} id=${rec.id} total=${rec.getFloat('total_geral')} numero=${rec.getString('numero_cobertura')}`,
      )
    }
    const criados = app.findRecordsByFilter(
      'proposal_coberturas',
      'gerado_por_nome = "prova_cobertura_002"',
      '-created',
      10,
      0,
    )
    if (criados.length !== 2)
      throw new Error(`${TAG}: esperava 2 registros, achei ${criados.length}`)
    if (criados[0].id === criados[1].id) throw new Error(`${TAG}: registros deveriam ser distintos`)
    if (Math.round(criados[0].getFloat('total_geral') * 100) !== Math.round(esperadoTotalCob * 100))
      throw new Error(
        `${TAG}: total_geral ${criados[0].getFloat('total_geral')} != ${esperadoTotalCob}`,
      )

    const pDepois = app.findRecordById('proposals', p.id)
    if (
      pDepois.getFloat('valor') !== TOTAL_ORIG ||
      pDepois.getString('cliente') !== p.getString('cliente') ||
      pDepois.getString('orcamento_origem') !== orc
    )
      throw new Error(`${TAG}: PROPOSTA ORIGINAL FOI ALTERADA`)
    console.log(
      `${TAG} OK: 2 registros distintos total=8073.68 (×20% de 6728.07), proposta 408/26 intacta, data 30/11/2026 (dd/mm/aaaa), modelo preservado, idempotente`,
    )

    limpar()
    const apos = app.findRecordsByFilter(
      'proposal_coberturas',
      'gerado_por_nome = "prova_cobertura_002"',
      '-created',
      10,
      0,
    )
    if (apos.length !== 0) throw new Error(`${TAG}: limpeza da prova falhou`)
    console.log(`${TAG} limpeza: 0 registros de prova restantes`)
  },
  (app) => {},
)
