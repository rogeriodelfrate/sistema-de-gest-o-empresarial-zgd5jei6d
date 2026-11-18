import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  SUBSTITUICOES,
  escapeRegex,
  substituirComRuns,
  formatDataDdMmAaaa,
} from '@/services/cartaIsencaoDocxGenerator'
import { textoDe } from '@/services/coberturaModeloAnchors.test'

/**
 * v0.0.692 — teste de âncoras do modelo REAL da Carta de Isenção
 * (src/assets/carta-de-isencao-escolas-4ac6f.docx — ÚNICO modelo da carta).
 *
 * Fonte da verdade das âncoras: texto literal do modelo colado pelo usuário.
 * Valida que o mapa SUBSTITUICOES do gerador (importado — zero drift) resolve
 * os 3 pontos do modelo e que TODO o resto — inclusive o BLOCO FINAL DE
 * ASSINATURAS — permanece byte a byte o do modelo.
 */

const CAMINHO = resolve(__dirname, '../assets/carta-de-isencao-escolas-4ac6f.docx')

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
  'NOBRIL ASSESSORIA CONTÁBIL',
  'ALCEMIR LUIZ CONTESINI',
  'CRC: 1SP019327-0-05',
]

describe('âncoras do modelo da Carta de Isenção (especificação executável)', () => {
  it('word/document.xml existe e contém as âncoras fixas (texto preservado)', async () => {
    const zip = await JSZip.loadAsync(readFileSync(CAMINHO))
    const doc = zip.file('word/document.xml')
    expect(doc).toBeTruthy()
    const xml = await doc!.async('string')
    const textoPuro = textoDe(xml)

    for (const fixa of ANCORAS_FIXAS) {
      expect(textoPuro.includes(fixa), `âncora fixa ausente no modelo: ${fixa}`).toBe(true)
    }

    // dados de EXEMPLO que o gerador substitui (fill-in-place)
    expect(textoPuro.includes('“Razão Social da Escola”'), 'exemplo razão social ausente').toBe(
      true,
    )
    expect(textoPuro.includes('“data de emissão”'), 'exemplo data ausente').toBe(true)
  })

  it('SUBSTITUICOES do gerador casa com os dados de EXEMPLO do modelo real (fill-in-place resolve os 3 pontos)', async () => {
    const zip = await JSZip.loadAsync(readFileSync(CAMINHO))
    const xml = await zip.file('word/document.xml')!.async('string')

    const valores: Record<string, string> = {
      CLIENTE: 'ESCOLA ESTADUAL TESTE A. B.',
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
      // de = valor de exemplo do modelo: tem que existir no modelo real
      const textoPuro = textoDe(xml)
      expect(
        textoPuro.includes(s.de) ||
          new RegExp(escapeRegex(s.de).replace(/\s+/g, '\\s*')).test(textoPuro),
        `âncora "${s.de}" do gerador NÃO existe no modelo real (drift)`,
      ).toBe(true)
    }
    expect(aplicadas.length, `nenhuma substituição aplicada: ${aplicadas.join(' | ')}`).toBe(
      SUBSTITUICOES.length,
    )

    const textoSai = textoDe(sai)
    // as 2 ocorrências da razão social foram preenchidas
    expect(
      (textoSai.match(/ESCOLA ESTADUAL TESTE A\. B\./g) || []).length,
      'razão social não aparece 2 vezes',
    ).toBe(2)
    // data dd/mm/aaaa aplicada (e a palavra "data de emissão" fora do modelo)
    expect(textoSai.includes('São Paulo, 19/06/2026'), 'data dd/mm/aaaa não aplicada').toBe(true)
    // nada de data por extenso (formato antigo do PDF) ter sido injetado
    expect(textoSai.includes('de Janeiro'), 'formato de data errado (por extenso)').toBe(false)
    expect(textoSai.includes('de Junho'), 'formato de data errado (por extenso)').toBe(false)
    // nenhum placeholder sobra
    expect(textoSai.includes('Razão Social da Escola'), 'placeholder razão social sobrando').toBe(
      false,
    )
    expect(textoSai.includes('data de emissão'), 'placeholder data sobrando').toBe(false)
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
    // bloco de assinaturas permanece intacto
    for (const fixa of [
      'NOBRIL ASSESSORIA CONTÁBIL',
      'ALCEMIR LUIZ CONTESINI',
      'CRC: 1SP019327-0-05',
    ]) {
      expect(textoSai.includes(fixa), `assinatura perdida: ${fixa}`).toBe(true)
    }
  })

  it('bloco final de assinaturas sai BYTE A BYTE o do modelo', async () => {
    const zip = await JSZip.loadAsync(readFileSync(CAMINHO))
    const xmlOriginal = await zip.file('word/document.xml')!.async('string')

    let sai = xmlOriginal
    for (const s of SUBSTITUICOES) {
      let para = s.para
      for (const [k, v] of Object.entries({
        CLIENTE: 'ESCOLA ESTADUAL TESTE A. B.',
        DATA_DDMMAAAA: '19/06/2026',
      }))
        para = para.split(`[[${k}]]`).join(v)
      sai = substituirComRuns(sai, s.de, para, !!s.umaVez)
    }

    // Índice do fim da 2ª ocorrência substituída ("DECLARA à “X” , para fins"):
    // tudo DEPOIS disso — data + BLOCO DE ASSINATURAS — tem que ser byte a byte
    // o do modelo (o generator não toca em nada além das âncoras).
    const FIM_2A = 'ESCOLA ESTADUAL TESTE A. B. , para fins'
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

  it('formatDataDdMmAaaa emite dd/mm/aaaa no fuso de São Paulo', () => {
    expect(formatDataDdMmAaaa('2026-06-19')).toBe('19/06/2026')
    expect(formatDataDdMmAaaa('2026-11-30T12:00:00.000Z')).toMatch(/^\d{2}\/\d{2}\/\d{4}$/)
  })
})
