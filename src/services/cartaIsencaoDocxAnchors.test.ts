import { describe, expect, it } from 'vitest'
import {
  SUBSTITUICOES,
  escapeRegex,
  substituirComRuns,
  formatDataDdMmAaaa,
} from '@/services/cartaIsencaoDocxGenerator'
import {
  montarZipModeloCarta,
  PARAGRAFOS_MODELO,
  BLOCO_ASSINATURAS,
  PLACEHOLDER_RAZAO,
  PLACEHOLDER_DATA,
} from '@/services/cartaIsencaoTemplateDocx'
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
 */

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

async function abrirModelo(): Promise<{ xml: string; textoPuro: string }> {
  const zip = await montarZipModeloCarta()
  const doc = zip.file('word/document.xml')
  expect(doc).toBeTruthy()
  const xml = await doc!.async('string')
  return { xml, textoPuro: textoDe(xml) }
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
    expect(BLOCO_ASSINATURAS.join('\n')).toContain('R.D.E DE ALMEIDA ENGENHARIA & SEGURANÇA')
    expect(BLOCO_ASSINATURAS.join('\n')).toContain('34.324.237/0001-40')
    expect(BLOCO_ASSINATURAS.join('\n')).toContain('NOBRIL ASSESSORIA CONTÁBIL')
    expect(BLOCO_ASSINATURAS.join('\n')).toContain('ALCEMIR LUIZ CONTESINI')
    expect(BLOCO_ASSINATURAS.join('\n')).toContain('CRC: 1SP019327-0-05')
    // e o parágrafo final do modelo é "São Paulo, “data de emissão”"
    expect(PARAGRAFOS_MODELO[PARAGRAFOS_MODELO.length - 1]).toBe('São Paulo, ' + PLACEHOLDER_DATA)
  })

  it('formatDataDdMmAaaa emite dd/mm/aaaa no fuso de São Paulo', () => {
    expect(formatDataDdMmAaaa('2026-06-19')).toBe('19/06/2026')
    expect(formatDataDdMmAaaa('2026-11-30T12:00:00.000Z')).toMatch(/^\d{2}\/\d{2}\/\d{4}$/)
  })
})
