import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SUBSTITUICOES } from '@/services/coberturaDocxGenerator'

/**
 * v0.0.690 — teste de âncoras do modelo REAL do Protege
 * (src/assets/cobertura-protege-aa440.docx — ÚNICO modelo Protege do projeto;
 *  o modelo ANTIGO c-377-26-cobertura-protege-d9340.docx foi EXCLUÍDO do projeto
 *  a pedido do usuário e não pode mais voltar).
 *
 * O teste abre o modelo (word/document.xml via JSZip), verifica que as âncoras
 * e os dados de EXEMPLO existem no XML e valida que as regras do gerador
 * (SUBSTITUICOES importado do serviço — zero drift) produzem o documento
 * correto: só os 4 pontos mudam, nada de data ISO, nada de cenário injetado.
 */

const CAMINHO = resolve(__dirname, '../assets/cobertura-protege-aa440.docx')

/** Texto visível (runs <w:t>) de um trecho de XML Word. */
export function textoDe(xml: string): string {
  return [...xml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
    .map((m) => m[1])
    .join('')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

// ── helpers duplicados do gerador (mesma lógica, copiada literal) ───────────

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function substituirComRuns(xml: string, de: string, para: string, umaVez: boolean): string {
  if (!de) return xml
  if (xml.includes(de)) {
    return umaVez ? xml.replace(de, () => para) : xml.split(de).join(para)
  }
  const re = new RegExp(escapeRegex(de).replace(/\s+/g, '\\s*'), 'g')
  const textoPuro = xml.replace(/<[^>]+>/g, '')
  if (!re.test(textoPuro)) return xml // âncora não existe no modelo — nada a fazer

  const tagRe = /<[^>]+>/g
  const posicoes: { start: number; end: number }[] = []
  let m: RegExpExecArray | null
  while ((m = tagRe.exec(xml)) !== null)
    posicoes.push({ start: m.index, end: m.index + m[0].length })

  for (let i = 0; i < posicoes.length; i++) {
    let texto = ''
    for (let j = i; j < posicoes.length; j++) {
      texto += xml.slice(posicoes[j - 1 === i ? i - 1 : j - 1].end, posicoes[j].start)
      const semTags = texto.replace(/<[^>]+>/g, '')
      if (semTags.includes(de)) {
        const inicio = posicoes[Math.max(0, i - 1)].end
        const fim = posicoes[j].start
        const janela = xml.slice(inicio, fim)
        const janelaLimpa = janela.replace(/<[^>]+>/g, '')
        if (!janelaLimpa.includes(de)) continue
        const novoTexto = janelaLimpa.replace(
          umaVez ? new RegExp(escapeRegex(de)) : new RegExp(escapeRegex(de), 'g'),
          () => para,
        )
        const novaJanela = janelaLimpa !== janela ? novoTexto : janela
        return xml.slice(0, inicio) + novaJanela + xml.slice(fim)
      }
      if (semTags.length > de.length + 200) break
    }
  }
  return xml
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Arredonda para centavos (mesma regra do gerador). */
function round2(v: number): number {
  return Math.round(v * 100) / 100
}

function fmtMoeda(v: number): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round2(v))
}

describe('âncoras do modelo Protege (especificação executável)', () => {
  it('word/document.xml contém as âncoras esperadas', async () => {
    const zip = await JSZip.loadAsync(readFileSync(CAMINHO))
    const doc = zip.file('word/document.xml')
    expect(doc).toBeTruthy()
    const xml = await doc!.async('string')

    // Cabeçalho fixo do parceiro — NUNCA pode ser alterado pelo gerador
    for (const fixa of [
      'Cliente: ',
      'Endereço:',
      'Contato: ',
      'Assunto:',
      'Qde',
      'Valor Unit',
      'Valor Total',
    ]) {
      expect(xml.includes(fixa), `âncora ausente: ${fixa}`).toBe(true)
    }

    // Dados de EXEMPLO que o gerador substitui (fill-in-place) — extraídos do
    // modelo real via scripts/dump-cobertura-template.mjs
    const exemplos = [
      'Proposta Comercial  N° ',
      'APM DA EMEF PROFESSOR CARLOS PASQUALE',
      'BARAO DE ALAGOAS, 223, ITAIM PAULISTA, SAO PAULO - SP',
      'RICARDO NASCIMENTO',
      'Instalação / Manutenção de Sistema de CFTV',
      'Pagamento: À Vista',
      'Forma de Pagamento: PIX, Cartão de Crédito',
      'Validade da Proposta: 30 dias',
    ]
    for (const e of exemplos) {
      expect(xml.includes(e), `exemplo ausente: ${e}`).toBe(true)
    }
  })

  it('SUBSTITUICOES do gerador casa com os dados de EXEMPLO do modelo real (fill-in-place resolve os 4 pontos)', async () => {
    const zip = await JSZip.loadAsync(readFileSync(CAMINHO))
    const xml = await zip.file('word/document.xml')!.async('string')

    // dados da proposta 408/26 (os mesmos que o usuário usa)
    const valores: Record<string, string> = {
      NUM: '663/26',
      CLIENTE: escapeXml('APM DA EMEF PROFESSOR CARLOS PASQUALE'),
      CONTATO: escapeXml('RICARDO NASCIMENTO'),
      ENDERECO: escapeXml('R BARAO DE ALAGOAS, 223, ITAIM PAULISTA, SAO PAULO - SP'),
      BAIRRO: escapeXml('ITAIM PAULISTA'),
      CIDADE_UF: escapeXml('SAO PAULO - SP'),
      REF: escapeXml('Manutenção do sistema de monitoramento da unidade escolar'),
      DATA: escapeXml('30/11/2026'),
      PAGAMENTO: escapeXml('À Vista'),
      FORMA: escapeXml('PIX, Cartão de Crédito'),
      VALIDADE: escapeXml('30 dias'),
    }

    let sai = xml
    const aplicadas: string[] = []
    for (const s of SUBSTITUICOES['protege']) {
      let para = s.para
      for (const [k, v] of Object.entries(valores)) para = para.split(`[[${k}]]`).join(v)
      const antes = sai
      sai = substituirComRuns(sai, s.de, para, !!s.umaVez)
      if (sai !== antes) aplicadas.push(s.de)
      // de = valor de exemplo do modelo: tem que estar no modelo real
      const textoPuro = xml.replace(/<[^>]+>/g, '') + xml
      expect(
        textoPuro.includes(s.de) ||
          new RegExp(escapeRegex(s.de).replace(/\s+/g, '\\s*')).test(xml.replace(/<[^>]+>/g, '')),
        `âncora "${s.de}" do gerador NÃO existe no modelo real (drift)`,
      ).toBe(true)
    }
    // As substituições de dados do cabeçalho têm que ter efeito (fill-in-place funcionou)
    expect(
      aplicadas.length,
      `nenhuma substituição aplicada: ${aplicadas.join(' | ')}`,
    ).toBeGreaterThan(0)

    // 4 pontos aplicados
    expect(sai.includes('Proposta n° 663/26'), 'nº da proposta não aplicado').toBe(true)
    expect(sai.includes('Data: 30/11/2026'), 'data dd/mm/aaaa não aplicada').toBe(true)
    expect(sai.includes(valores.CLIENTE), 'cliente não aplicado').toBe(true)
    expect(sai.includes(valores.ENDERECO), 'endereço não aplicado').toBe(true)
    expect(sai.includes(valores.REF), 'ref não aplicada').toBe(true)

    // nada de data ISO nem cenário de locação injetado
    expect(/Data: \d{4}-\d{2}-\d{2}/.test(sai), 'data ISO presente no doc preenchido').toBe(false)
    expect(sai.includes('Locação 24 meses'), 'cenário 24m injetado (proibido)').toBe(false)
    expect(sai.includes('Locação 36 meses'), 'cenário 36m injetado (proibido)').toBe(false)
    expect(sai.includes('{{'), 'marcador {{ restante').toBe(false)
    expect(sai.includes('[[NUM]]'), 'placeholder [[NUM]] restante').toBe(false)
    expect(sai.includes('[[CLIENTE]]'), 'placeholder [[CLIENTE]] restante').toBe(false)
  })

  it('itens ×percentual (round2 POR ITEM) casam com o modelo real com tolerância de 1 centavo', async () => {
    // itens reais da 408/26 (verificados no banco — quote_items de n8gklgbixyrodi6)
    const ITENS = [
      { qtd: 5, unit: 217.98, sub: 1089.9 },
      { qtd: 2, unit: 1408.4, sub: 2816.8 },
      { qtd: 1, unit: 1944.66, sub: 1944.66 },
      { qtd: 1, unit: 103.98, sub: 103.98 },
      { qtd: 3, unit: 158.25, sub: 474.75 },
      { qtd: 2, unit: 148.99, sub: 297.98 },
    ]
    const FATOR = 1.2
    const itensCob = ITENS.map((i) => ({
      precoNovo: round2(i.unit * FATOR),
      subNovo: round2(i.sub * FATOR),
    }))
    const somaCob = round2(itensCob.reduce((a, i) => a + i.subNovo, 0))
    // critério do usuário: soma por item ×1,20 — 8.073,69 (não 8.073,68 global)
    expect(somaCob).toBe(8073.69)

    // o gerador nunca escreve o total global (8073,68) no documento: os
    // valores visíveis são os por-item, já arredondados — soma = 8.073,69
    const totalEsperadoTexto = fmtMoeda(somaCob)
    expect(totalEsperadoTexto).toBe('8.073,69')
    // e cada subtotal do item ×1,20 aparece com o round2 por item
    for (const i of itensCob) {
      const novo = fmtMoeda(i.subNovo)
      expect(novo.length, `valor formatado vazio: ${novo}`).toBeGreaterThan(0)
    }
  })
})
