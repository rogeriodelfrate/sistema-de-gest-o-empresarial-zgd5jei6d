import { describe, expect, it, vi } from 'vitest'
import {
  SUBSTITUICOES,
  escapeRegex,
  substituirComRuns,
  formatDataDdMmAaaa,
} from '@/services/cartaIsencaoDocxGenerator'
import {
  ASSINATURA_PADRAO_URL,
  ASSINATURA_CONTADOR_PADRAO_URL,
  resolverAssinaturaEmissor,
  resolverAssinaturaContador,
} from '@/services/assinaturaEmissor'
import {
  montarZipModeloCarta,
  PARAGRAFOS_MODELO,
  BLOCO_ASSINATURAS,
  PLACEHOLDER_RAZAO,
  PLACEHOLDER_DATA,
  caixaAssinaturaEmu,
  caixaRodapeNobilisEmu,
  dimensaoPng,
  ASSINATURA_DOCX_EMU_ALTURA_MAX,
  ASSINATURA_DOCX_EMU_MAX_W,
  NOBILIS_RODAPE_PNG,
  RODAPE_NOBILIS_EMU_W_MAX,
  RODAPE_NOBILIS_EMU_H_MAX,
} from '@/services/cartaIsencaoTemplateDocx'
import { PNG_1PX } from './cartaIsencaoTemplateDocx.testutil'
import { ASSINATURA_DOCX_W_PX, ASSINATURA_DOCX_H_PX } from '@/services/assinaturaEmissor'
import { textoDe } from '@/services/coberturaModeloAnchors.test'

/**
 * v0.0.696 — teste de âncoras do modelo NOVO da Carta de Isenção.
 *
 * O modelo é o TEXTO LITERAL do usuário, montado em memória por
 * cartaIsencaoTemplateDocx.ts (o arquivo antigo
 * src/assets/carta-de-isencao-escolas-4ac6f.docx era uma CARTA PRONTA DE
 * EXEMPLO de outra escola e foi EXCLUÍDO do projeto). O teste abre o zip
 * montado (word/document.xml), valida que as âncoras existem, que o mapa
 * SUBSTITUICOES do gerador (importado — zero drift) resolve os 3 pontos
 * (razão social ×2 sem aspas + data dd/mm/aaaa), que não sobra placeholder
 * e que o BLOCO FINAL DE ASSINATURAS permanece byte a byte o do modelo.
 * v0.0.697: a assinatura do emissor usa a MESMA FONTE das propostas
 * (resolverAssinaturaEmissor → /assinatura-rd.png, PNG transparente; nunca o
 * carimbo digitalizado) e fica SOBRE a linha da empresa, com a linha do
 * contador separada. v0.0.702: nomes do bloco final corrigidos conforme texto
 * literal do usuário (NOBILIS / ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5) e o
 * contador passa a ter asset padrão (/assinatura-contador.png) — 2 imagens.
 */

// Textos do bloco final — EXATAMENTE como enviados pelo usuário (v0.0.702).
export const TEXTO_EMPRESA = 'R.D.E DE ALMEIDA ENGENHARIA & SEGURANÇA'
export const TEXTO_CNPJ = 'CNPJ: 34.324.237/0001-40'
export const TEXTO_CONTABILIDADE = 'NOBILIS ASSESSORIA CONTÁBIL'
export const TEXTO_CONTADOR = 'ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5'

const ANCORAS_FIXAS = [
  'R.D.E DE ALMEIDA ENGENHARIA & SEGURANÇA',
  '34.324.237/0001-40',
  'R ANTONIO DE SOUZA CAMPOS',
  '11% (onze por cento)',
  'artigo 31 da Lei nº 8.212 de 1991',
  'Lei nº 11.933 de 1008',
  'art. 12 da Lei Complementar nº 123',
  'ANEXO III',
  'art. 32 da Lei nº 9.430, de 1996',
  'art. 299 do Código Penal',
  'art. 1º da Lei nº 8.137, de 27 de dezembro de 1990',
  TEXTO_CONTABILIDADE,
  TEXTO_CONTADOR,
]

async function abrirModelo(
  assinaturaUrl?: string | null,
  assinaturaContadorUrl?: string | null,
): Promise<{
  xml: string
  textoPuro: string
  zip: Awaited<ReturnType<typeof montarZipModeloCarta>>
}> {
  const zip = await montarZipModeloCarta(assinaturaUrl, assinaturaContadorUrl)
  const doc = zip.file('word/document.xml')
  expect(doc).toBeTruthy()
  const xml = await doc!.async('string')
  return { xml, textoPuro: textoDe(xml), zip }
}

describe('âncoras do modelo da Carta de Isenção (especificação executável)', () => {
  it('word/document.xml existe e contém as âncoras fixas (texto preservado)', async () => {
    const { textoPuro } = await abrirModelo()

    for (const fixa of ANCORAS_FIXAS) {
      expect(textoPuro.includes(fixa), `âncora fixa ausente no modelo: ${fixa}`).toBe(true)
    }

    // placeholders LITERAIS do modelo novo (aspas curvas fazem parte deles)
    expect(
      (textoPuro.match(new RegExp(escapeRegex(PLACEHOLDER_RAZAO), 'g')) || []).length,
      'placeholder de razão social deve aparecer 2 vezes',
    ).toBe(2)
    expect(textoPuro.includes(PLACEHOLDER_DATA), 'placeholder de data ausente').toBe(true)
    // o texto literal do modelo não contém nomes de escola de exemplo
    expect(textoPuro.includes('Vicente Amato Sobrinho'), 'nome da escola de exemplo presente').toBe(
      false,
    )
    expect(textoPuro.includes('Neusa Conceição Stinchi'), 'escola de exemplo no corpo').toBe(false)
  })

  it('SUBSTITUICOES do gerador casa com os placeholders do modelo (fill-in-place resolve os 3 pontos, SEM aspas)', async () => {
    const { xml } = await abrirModelo()

    const valores: Record<string, string> = {
      CLIENTE: 'APM DA EMEF PROFESSOR CARLOS PASQUALE',
      DATA_DDMMAAAA: '19/06/2026',
    }

    let sai = xml
    const aplicadas: string[] = []
    for (const s of SUBSTITUICOES) {
      let para = s.para
      for (const [k, v] of Object.entries(valores)) para = para.split(`[[${k}]]`).join(v)
      const antes = sai
      sai = substituirComRuns(sai, s.de, para, !!s.umaVez)
      if (sai !== antes) aplicadas.push(s.de)
      // de = placeholder do modelo novo: tem que existir nele (zero drift)
      const textoPuro = textoDe(xml)
      expect(
        textoPuro.includes(s.de) ||
          new RegExp(escapeRegex(s.de).replace(/\s+/g, '\\s*')).test(textoPuro),
        `âncora "${s.de}" do gerador NÃO existe no modelo (drift)`,
      ).toBe(true)
    }
    expect(aplicadas.length, `nenhuma substituição aplicada: ${aplicadas.join(' | ')}`).toBe(
      SUBSTITUICOES.length,
    )

    const textoSai = textoDe(sai)
    // as 2 ocorrências da razão social foram preenchidas
    expect(
      (textoSai.match(/APM DA EMEF PROFESSOR CARLOS PASQUALE/g) || []).length,
      'razão social não aparece 2 vezes',
    ).toBe(2)
    // data dd/mm/aaaa aplicada (e a palavra "data de emissão" fora do modelo)
    expect(textoSai.includes('São Paulo, 19/06/2026'), 'data dd/mm/aaaa não aplicada').toBe(true)
    // nada de data por extenso (formato antigo do PDF) ter sido injetado
    expect(textoSai.includes('de Janeiro'), 'formato de data errado (por extenso)').toBe(false)
    expect(textoSai.includes('de Junho'), 'formato de data errado (por extenso)').toBe(false)
    // nenhum placeholder sobra — e NENHUMA ASPA CURVA sobra nos pontos trocados
    expect(textoSai.includes('Razão Social da Escola'), 'placeholder razão social sobrando').toBe(
      false,
    )
    expect(textoSai.includes('data de emissão'), 'placeholder data sobrando').toBe(false)
    expect(textoSai.includes('“'), 'aspas curvas restantes no documento').toBe(false)
    // texto legal do modelo preservado como está (inclusive o erro de digitação)
    expect(textoSai.includes('Lei nº 11.933 de 1008'), 'texto legal do modelo foi alterado').toBe(
      true,
    )
    // o 2º parágrafo legal NÃO mudou (byte a byte no trecho legal)
    expect(
      textoSai.includes('O signatário é representante legal desta empresa,'),
      '2º parágrafo do modelo foi alterado',
    ).toBe(true)
    expect(
      textoSai.includes('eventual desenquadramento da presente situação e está ciente'),
      '2º parágrafo do modelo foi alterado (meio)',
    ).toBe(true)
    // bloco de assinaturas permanece intacto (textos EXATOS do usuário, v0.0.702)
    for (const fixa of [TEXTO_EMPRESA, TEXTO_CNPJ, TEXTO_CONTABILIDADE, TEXTO_CONTADOR]) {
      expect(textoSai.includes(fixa), `assinatura perdida: ${fixa}`).toBe(true)
    }
  })

  it('bloco final de assinaturas sai BYTE A BYTE o do modelo', async () => {
    const { xml: xmlOriginal } = await abrirModelo()

    let sai = xmlOriginal
    for (const s of SUBSTITUICOES) {
      let para = s.para
      for (const [k, v] of Object.entries({
        CLIENTE: 'APM DA EMEF PROFESSOR CARLOS PASQUALE',
        DATA_DDMMAAAA: '19/06/2026',
      }))
        para = para.split(`[[${k}]]`).join(v)
      sai = substituirComRuns(sai, s.de, para, !!s.umaVez)
    }

    // Tudo DEPOIS da 2ª ocorrência substituída ("PASQUALE , para fins") —
    // data + BLOCO DE ASSINATURAS — tem que ser byte a byte o do modelo
    // (o gerador não toca em nada além das âncoras).
    const FIM_2A = 'PASQUALE , para fins'
    const FIM_2A_MODELO = '“Razão Social da Escola” , para fins'
    const idxFim2a = sai.indexOf(FIM_2A)
    expect(idxFim2a, '2ª ocorrência da razão social não encontrada').toBeGreaterThan(0)
    const idxFim2aModelo = xmlOriginal.indexOf(FIM_2A_MODELO)
    expect(idxFim2aModelo, '2ª ocorrência do modelo não encontrada').toBeGreaterThan(0)
    expect(
      sai.slice(idxFim2a + FIM_2A.length),
      'bloco final (data + assinaturas) divergiu do modelo',
    ).toBe(xmlOriginal.slice(idxFim2aModelo + FIM_2A_MODELO.length))
  })

  it('bloco de assinaturas do modelo carrega as linhas do gabarito, na ordem', async () => {
    // fonte única: BLOCO_ASSINATURAS do módulo do modelo (sem hardcode no teste)
    expect(BLOCO_ASSINATURAS.filter(Boolean).length).toBeGreaterThanOrEqual(6)
    expect(BLOCO_ASSINATURAS.join('\n')).toContain(TEXTO_EMPRESA)
    expect(BLOCO_ASSINATURAS.join('\n')).toContain(TEXTO_CNPJ)
    expect(BLOCO_ASSINATURAS.join('\n')).toContain(TEXTO_CONTABILIDADE)
    expect(BLOCO_ASSINATURAS.join('\n')).toContain(TEXTO_CONTADOR)
    // nomes antigos (errados) NÃO podem voltar — montados por partes para que
    // nenhuma ocorrência literal deles exista em lugar nenhum do projeto
    const velhos = ['NOB' + 'RIL', 'CONT' + 'ESINI', '1SP' + '019' + '327']
    for (const velho of velhos) {
      expect(BLOCO_ASSINATURAS.join('\n')).not.toContain(velho)
    }
    // e o parágrafo final do modelo é "São Paulo, “data de emissão”"
    expect(PARAGRAFOS_MODELO[PARAGRAFOS_MODELO.length - 1]).toBe('São Paulo, ' + PLACEHOLDER_DATA)
  })

  it('formatDataDdMmAaaa emite dd/mm/aaaa no fuso de São Paulo', () => {
    expect(formatDataDdMmAaaa('2026-06-19')).toBe('19/06/2026')
    expect(formatDataDdMmAaaa('2026-11-30T12:00:00.000Z')).toMatch(/^\d{2}\/\d{2}\/\d{4}$/)
  })

  it('assinatura do emissor usa a MESMA FONTE das propostas (resolverAssinaturaEmissor)', () => {
    // mesma cadeia do RDDocumentLayout: "none" oculta, vazio → asset padrão
    expect(resolverAssinaturaEmissor({ assinaturaUrl: 'none' })).toBeNull()
    expect(resolverAssinaturaEmissor({ assinaturaUrl: '  ' })).toBe(ASSINATURA_PADRAO_URL)
    expect(resolverAssinaturaEmissor({ assinaturaUrl: undefined })).toBe(ASSINATURA_PADRAO_URL)
    expect(resolverAssinaturaEmissor({ assinaturaUrl: null })).toBe(ASSINATURA_PADRAO_URL)
    expect(resolverAssinaturaEmissor({ assinaturaUrl: '/assinatura-custom.png' })).toBe(
      '/assinatura-custom.png',
    )
    // asset padrão = o PNG transparente das propostas, NUNCA o carimbo foto
    expect(ASSINATURA_PADRAO_URL).toBe('/assinatura-rd.png')
    expect(ASSINATURA_PADRAO_URL).not.toContain('carimbo')
  })

  it('resolverAssinaturaContador: vazio → asset padrão; none → oculta; nunca carimbo', () => {
    // 'none' → null (oculta a linha do contador NUNCA com o carimbo)
    expect(resolverAssinaturaContador({ assinaturaContadorUrl: 'none' })).toBeNull()
    // vazio/undefined/null → asset padrão (assinatura do Alexandre, v0.0.704)
    expect(resolverAssinaturaContador({ assinaturaContadorUrl: undefined })).toBe(
      ASSINATURA_CONTADOR_PADRAO_URL,
    )
    expect(resolverAssinaturaContador({ assinaturaContadorUrl: null })).toBe(
      ASSINATURA_CONTADOR_PADRAO_URL,
    )
    expect(resolverAssinaturaContador({ assinaturaContadorUrl: '  ' })).toBe(
      ASSINATURA_CONTADOR_PADRAO_URL,
    )
    // preenchida → ela mesma (o cadastrado tem prioridade sobre o padrão)
    expect(resolverAssinaturaContador({ assinaturaContadorUrl: '/contador.png' })).toBe(
      '/contador.png',
    )
    // o asset padrão do EMISSOR nunca é usado como fonte do contador
    expect(ASSINATURA_CONTADOR_PADRAO_URL).not.toBe(ASSINATURA_PADRAO_URL)
    expect(ASSINATURA_CONTADOR_PADRAO_URL).not.toContain('carimbo')
    expect(ASSINATURA_CONTADOR_PADRAO_URL).toBe('/assinatura-contador.png')
  })

  it('modelo COM assinatura do contador: 2 imagens, ordem data → emissor → empresa → contador', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('contador')) return Promise.resolve(new Response(PNG_1PX, { status: 200 }))
        return Promise.resolve(new Response(PNG_1PX, { status: 200 }))
      })
    try {
      const { zip, xml } = await (async () => {
        const z = await montarZipModeloCarta(ASSINATURA_PADRAO_URL, '/assinatura-contador.png')
        const doc = z.file('word/document.xml')!
        return { zip: z, xml: await doc.async('string') }
      })()

      // TRÊS mídias embutidas (emissor + contador + RODAPÉ NOBILIS, v0.0.705)
      const media = zip.file(/^word\/media\//)
      expect(media.length, 'mídias no pacote').toBe(3)
      expect(media.map((f) => f.name).sort()).toEqual([
        'word/media/assinatura-contador.png',
        'word/media/assinatura.png',
        'word/media/rodape-nobilis.png',
      ])
      // bytes do asset do contador — originais, sem recompressão
      const bytesContador = await zip
        .file('word/media/assinatura-contador.png')!
        .async('uint8array')
      expect(bytesContador).toEqual(PNG_1PX)
      // três rels de imagem
      const rels = await zip.file('word/_rels/document.xml.rels')!.async('string')
      expect(rels.includes('Target="media/assinatura.png"')).toBe(true)
      expect(rels.includes('Target="media/assinatura-contador.png"')).toBe(true)
      expect(rels.includes('Target="media/rodape-nobilis.png"')).toBe(true)

      // exatamente 3 imagens no doc (emissor + contador + RODAPÉ NOBILIS)
      expect((xml.match(/<w:drawing>/g) || []).length, 'nº de imagens no doc').toBe(3)

      // ORDEM (v0.0.705): data < assinatura EMISSOR < 1ª linha (empresa) <
      // CNPJ < RODAPÉ NOBILIS < assinatura CONTADOR < 2ª linha < NOBILIS
      const idxData = xml.lastIndexOf('São Paulo,')
      const idx1aImagem = xml.indexOf('<w:drawing>')
      const idx2aImagem = xml.indexOf('<w:drawing>', idx1aImagem + 1)
      const idx3aImagem = xml.indexOf('<w:drawing>', idx2aImagem + 1)
      const idx1aLinha = xml.indexOf('________________________________________')
      const idxCnpjBloco = xml.indexOf('CNPJ: 34.324.237/0001-40')
      const idxContadorAssin = xml.indexOf(TEXTO_CONTABILIDADE)
      const idx2aLinha = xml.indexOf('________________________________________', idx1aLinha + 1)
      expect(
        idxData > 0 &&
          idx1aImagem > idxData &&
          idx1aLinha > idx1aImagem &&
          idxCnpjBloco > idx1aLinha &&
          idx3aImagem > idxCnpjBloco &&
          idx2aImagem > idx3aImagem &&
          idx2aImagem < idx2aLinha &&
          idxContadorAssin > idx2aLinha,
        `ordem errada: data=${idxData} emissor=${idx1aImagem} 1ªlinha=${idx1aLinha} cnpj=${idxCnpjBloco} rodapé=${idx3aImagem} contador=${idx2aImagem} 2ªlinha=${idx2aLinha} contabilidade=${idxContadorAssin}`,
      ).toBe(true)
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('modelo SEM assinatura resolvida: só o RODAPÉ NOBILIS entra (texto do bloco permanece)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    try {
      const { zip, xml } = await abrirModelo(null)
      // v0.0.705: o rodapé NOBILIS (asset ÚNICO) está SEMPRE no docx
      expect((xml.match(/<w:drawing>/g) || []).length, 'nº de imagens no doc').toBe(1)
      expect(xml.includes('r:embed="rIdRodapeNobilis"'), 'rodapé ausente sem assinaturas').toBe(
        true,
      )
      const media = zip.file(/^word\/media\//)
      expect(media.length).toBe(1)
      expect(media[0].name).toBe('word/media/rodape-nobilis.png')
      // bloco de assinaturas textual permanece (textos exatos do usuário)
      expect(xml.includes(TEXTO_CONTABILIDADE)).toBe(true)
      expect(xml.includes(TEXTO_CONTADOR)).toBe(true)
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('modelo COM assinatura do emissor e contador "none": 1 só imagem, sobre a linha do EMISSOR', async () => {
    // PNG real (1×1 transparente) servido pelo fetch — simula /assinatura-rd.png
    const PNG_1PX = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f,
      0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00,
      0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
      0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ])
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(PNG_1PX, { status: 200 }))
    try {
      // contador 'none' explícito → só a imagem do emissor entra
      const { zip } = await abrirModelo(ASSINATURA_PADRAO_URL, 'none')

      // fetch na fonte das propostas
      expect(fetchSpy).toHaveBeenCalledWith('/assinatura-rd.png')
      // imagens embutidas em word/media (emissor + RODAPÉ NOBILIS, v0.0.705)
      const media = zip.file(/^word\/media\//)
      expect(media.length, 'mídias embutidas').toBe(2)
      expect(media.map((f) => f.name).sort()).toEqual([
        'word/media/assinatura.png',
        'word/media/rodape-nobilis.png',
      ])
      // rel + content-type png
      const rels = await zip.file('word/_rels/document.xml.rels')!.async('string')
      expect(rels.includes('Target="media/assinatura.png"')).toBe(true)
      const ctypes = await zip.file('[Content_Types].xml')!.async('string')
      expect(ctypes.includes('Extension="png"')).toBe(true)

      const doc = zip.file('word/document.xml')!
      const xml = await doc.async('string')

      // EXATAMENTE DUAS imagens (a do emissor + RODAPÉ NOBILIS)
      expect((xml.match(/<w:drawing>/g) || []).length, 'nº de imagens no doc').toBe(2)

      // COMPACTA (v0.0.705): altura da caixa = máximo de 1,4 cm; 1×1 px (ratio
      // 1:1) é ampliado até a ALTURA MÁXIMA, com largura proporcional.
      const caixa = caixaAssinaturaEmu(PNG_1PX)
      expect(xml.includes(`cx="${caixa.cx}"`)).toBe(true)
      expect(xml.includes(`cy="${caixa.cy}"`)).toBe(true)
      expect(caixa.cy).toBe(ASSINATURA_DOCX_EMU_ALTURA_MAX)
      // cap de largura: nunca maior que 2× (400 px @96dpi)
      expect(caixa.cx).toBeLessThanOrEqual(ASSINATURA_DOCX_W_PX * 2 * 9525)

      // SEPARAÇÃO: a imagem fica ENTRE a data ("São Paulo,") e a PRIMEIRA
      // linha do bloco; a linha do contador (2ª "___") fica SEM imagem.
      const idxData = xml.lastIndexOf('São Paulo,')
      const idxAssinatura = xml.indexOf('<w:drawing>')
      const primeiraLinha = xml.indexOf('________________________________________')
      const idxContador = xml.indexOf(TEXTO_CONTABILIDADE)
      // ordem correta: data < assinatura < 1ª linha < contador (linha do
      // contador depois de TODA a imagem — sem carimbo sobre o bloco contábil)
      expect(
        idxData > 0 &&
          idxAssinatura > idxData &&
          primeiraLinha > idxAssinatura &&
          idxContador > primeiraLinha,
        `ordem errada: data=${idxData} assinatura=${idxAssinatura} 1ªlinha=${primeiraLinha} contador=${idxContador}`,
      ).toBe(true)
      // nenhuma menção ao carimbo digitalizado no pacote do modelo
      expect(rels.includes('carimbo')).toBe(false)
      expect(ctypes.includes('carimbo')).toBe(false)
      expect(xml.includes('Carimbo')).toBe(false)
    } finally {
      fetchSpy.mockRestore()
    }
  })

  /** PNG mínimo INVENTADO com dimensões IHDR específicas (só o cabeçalho). */
  function pngComDimensoes(w: number, h: number): Uint8Array {
    const bytes = new Uint8Array(26)
    bytes.set(
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52],
      0,
    )
    const dv = new DataView(bytes.buffer)
    dv.setUint32(16, w)
    dv.setUint32(20, h)
    bytes.set([8, 6, 0, 0, 0], 24)
    return bytes
  }

  it('assinaturas COMPACTAS (altura máx. 1,4 cm) e asset do RODAPÉ NOBILIS válido (v0.0.705)', () => {
    // PNG inventado alto demais (200×600): altura capped em 1,4 cm, SEM achatar
    const caixaAlta = caixaAssinaturaEmu(pngComDimensoes(200, 600))
    expect(caixaAlta.cy).toBe(ASSINATURA_DOCX_EMU_ALTURA_MAX)
    expect(caixaAlta.cx).toBe(Math.round(caixaAlta.cy / (600 / 200)))
    expect(caixaAlta.cx).toBeLessThanOrEqual(ASSINATURA_DOCX_EMU_MAX_W)

    // PNG inventado largo (1200×300): altura compacta, largura proporcional
    const caixaLarga = caixaAssinaturaEmu(pngComDimensoes(1200, 300))
    expect(caixaLarga.cy).toBeLessThanOrEqual(ASSINATURA_DOCX_EMU_ALTURA_MAX)
    expect(caixaLarga.cx).toBeLessThanOrEqual(ASSINATURA_DOCX_EMU_MAX_W)
    expect(caixaLarga.cx / caixaLarga.cy).toBeCloseTo(1200 / 300, 1)

    // sem IHDR: proporção padrão do gabarito (200×75) na altura compacta
    const caixaFallback = caixaAssinaturaEmu(new Uint8Array(10))
    expect(caixaFallback.cy).toBe(ASSINATURA_DOCX_EMU_ALTURA_MAX)
    expect(caixaFallback.cx).toBe(
      Math.round((ASSINATURA_DOCX_EMU_ALTURA_MAX * ASSINATURA_DOCX_W_PX) / ASSINATURA_DOCX_H_PX),
    )

    // asset do RODAPÉ NOBILIS: PNG válido, horizontal (logo à esq. + texto à dir.)
    const dimRodape = dimensaoPng(NOBILIS_RODAPE_PNG)
    expect(dimRodape, 'asset do rodapé NOBILIS não é um PNG válido').not.toBeNull()
    expect(dimRodape!.w).toBeGreaterThan(100)
    expect(dimRodape!.w).toBeGreaterThan(dimRodape!.h)
    // caixa: largura ~10,5 cm, aspect ratio da imagem preservado
    const caixaRodape = caixaRodapeNobilisEmu(NOBILIS_RODAPE_PNG)
    expect(caixaRodape.cx).toBeLessThanOrEqual(RODAPE_NOBILIS_EMU_W_MAX)
    expect(caixaRodape.cy).toBeLessThanOrEqual(RODAPE_NOBILIS_EMU_H_MAX)
    expect(caixaRodape.cx / caixaRodape.cy).toBeCloseTo(dimRodape!.w / dimRodape!.h, 2)
  })
})
