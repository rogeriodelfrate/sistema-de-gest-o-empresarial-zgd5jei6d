import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  gerarCoberturaReadyDocx,
  montarDocumentXmlCoberturaReady,
  READY_COR_FAIXA,
  READY_TEXTO_CONDICOES,
  READY_TEXTO_DATA,
  READY_TEXTO_ITENS,
  READY_TEXTO_OBJETIVO,
  READY_TEXTO_PAGAMENTO,
  READY_TEXTO_RAZAO_SOCIAL,
  READY_TEXTO_TITULO,
  READY_TEXTO_VALIDADE,
} from '@/services/coberturaReadyNativo'
import { prepararImagensParceiro } from '@/services/coberturaProtegeNativo'
import { PARCEIRO_VAZIO, type CoberturaDadosParceiro } from '@/services/coberturaParceiroDados'
import type { CoberturaDadosEntrada } from '@/services/coberturaProtegeNativo'

/**
 * Teste de âncoras do layout READY ALARMES — valida o document.xml PRODUZIDO
 * pelo gerador nativo contra o dump gravado do modelo real
 * (scripts/cobertura-dumps/p-233-26-cobertura-ready-94a1b-*). NENHUM .docx é
 * lido (fonte = dump gravado; regra v0.0.710 — build/QA nunca lê modelo).
 */

const DUMP_TEXTO = 'scripts/cobertura-dumps/p-233-26-cobertura-ready-94a1b-texto.txt'
const DUMP_XML = 'scripts/cobertura-dumps/p-233-26-cobertura-ready-94a1b-document.xml'

/** PNG 1×1 mínimo (IHDR válido) — exercita o caminho com imagem. */
const PNG_1PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

function dadosExemplo(): CoberturaDadosEntrada {
  return {
    clienteNome: 'EMEF EXEMPLO DA SILVA',
    clienteEndereco: 'R FICTICIA, 100, JD OLIVEIRAS, SAO PAULO - SP',
    clienteContato: 'SRA MARIA',
    propostaRef: 'Manutenção do sistema de monitoramento da unidade escolar',
    numeroProposta: '233/2026',
    dataEmissao: '2026-06-17',
    itens: [
      { descricao: 'Câmera IP', quantidade: 5, preco_unitario: 261.58, subtotal: 1307.88 },
      { descricao: 'Gravador', quantidade: 1, preco_unitario: 1690.08, subtotal: 1690.08 },
    ],
    totalGeral: 2997.96,
    condicoesPagamento: 'À vista',
    condicoesForma: 'PIX',
    condicoesValidade: '20 dias',
  }
}

const PARCEIRO: CoberturaDadosParceiro = {
  ...PARCEIRO_VAZIO,
  nome: 'READY ALARMES',
  cnpj: '13.960.586/0001-88',
  endereco: 'Avenida Antônio Augusto de Lima, 127b São Paulo SP',
  contato: 'ADM READY — adm@readyalarmes.com · 11 96857-5051',
  logomarcaUrl: PNG_1PX,
  assinaturaUrl: PNG_1PX,
}

function textoDe(xml: string): string {
  return [...xml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
    .map((m) => m[1])
    .join('')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

describe('gerador nativo do layout Ready Alarmes (documento do zero)', () => {
  it('textos fixos do gerador existem BYTE A BYTE no dump gravado do modelo', () => {
    const dump = readFileSync(DUMP_TEXTO, 'utf-8')
    for (const fixa of [
      READY_TEXTO_RAZAO_SOCIAL,
      READY_TEXTO_TITULO,
      READY_TEXTO_OBJETIVO,
      READY_TEXTO_ITENS,
      READY_TEXTO_CONDICOES,
      'Pagamento: À vista',
      'Validade da Proposta: 20 dias',
      'Data: 17/06/26',
    ]) {
      expect(dump.includes(fixa), `âncora ausente no dump: ${fixa}`).toBe(true)
    }
  })

  it('faixa vermelha E00041 existe no dump e é reproduzida pelo gerador', () => {
    const dump = readFileSync(DUMP_XML, 'utf-8')
    expect(dump.includes('w:fill="E00041"')).toBe(true)
    const xml = montarDocumentXmlCoberturaReady('233/2026', dadosExemplo(), [], PARCEIRO)
    expect(xml).toContain(`w:fill="${READY_COR_FAIXA}"`)
    expect(READY_COR_FAIXA).toBe('E00041')
  })

  it('document.xml contém as âncoras do layout Ready na ordem do modelo', () => {
    const texto = textoDe(montarDocumentXmlCoberturaReady('233/2026', dadosExemplo(), [], PARCEIRO))
    const ordem = [
      READY_TEXTO_RAZAO_SOCIAL,
      READY_TEXTO_TITULO,
      READY_TEXTO_OBJETIVO,
      READY_TEXTO_ITENS,
      READY_TEXTO_CONDICOES,
      READY_TEXTO_PAGAMENTO,
      READY_TEXTO_VALIDADE,
      READY_TEXTO_DATA,
    ]
    let pos = -1
    for (const fixa of ordem) {
      const i = texto.indexOf(fixa, pos + 1)
      expect(i, `âncora fora de ordem/ausente: ${fixa}`).toBeGreaterThan(pos)
      pos = i
    }
  })

  it('dados variáveis (cliente, itens, condições, data) entram no documento', () => {
    const dados = dadosExemplo()
    const texto = textoDe(montarDocumentXmlCoberturaReady('233/2026', dados, [], PARCEIRO))
    expect(texto).toContain('PROPOSTA COMERCIAL  233/2026')
    expect(texto).toContain('EMEF EXEMPLO DA SILVA')
    expect(texto).toContain('A/C: SRA MARIA')
    expect(texto).toContain('Manutenção do sistema de monitoramento da unidade escolar')
    expect(texto).toContain('Câmera IP')
    expect(texto).toContain('1.307,88')
    expect(texto).toContain('2.997,96')
    expect(texto).toContain('Pagamento: À vista')
    expect(texto).toContain('Validade da Proposta: 20 dias')
    expect(texto).toContain('Data: 17/06/2026')
  })

  it('dados do PARCEIRO (Configurações → Empresa) entram no cabeçalho e rodapé', () => {
    const texto = textoDe(montarDocumentXmlCoberturaReady('233/2026', dadosExemplo(), [], PARCEIRO))
    expect(texto).toContain('READY ALARMES')
    expect(texto).toContain('CNPJ 13.960.586/0001-88')
    expect(texto).toContain('Avenida Antônio Augusto de Lima, 127b São Paulo SP')
    expect(texto).toContain('ADM READY')
  })

  it('logomarca e assinatura embutidas via atob — blip r:embed no XML', () => {
    const imagens = prepararImagensParceiro(PARCEIRO).map((im, idx) => ({
      ...im,
      rid: idx === 0 ? 'rIdReadyLogo' : 'rIdReadyAss',
    }))
    expect(imagens.length).toBe(2)
    const xml = montarDocumentXmlCoberturaReady('233/2026', dadosExemplo(), imagens, PARCEIRO)
    expect(xml).toContain('r:embed="rIdReadyLogo"')
    expect(xml).toContain('r:embed="rIdReadyAss"')
  })

  it('imagem faltando: documento sai só com texto, sem blip e sem arquivo quebrado', () => {
    const imagens = prepararImagensParceiro({ ...PARCEIRO_VAZIO })
    expect(imagens.length).toBe(0)
    const xml = montarDocumentXmlCoberturaReady('233/2026', dadosExemplo(), imagens, {
      ...PARCEIRO_VAZIO,
      nome: 'READY SEM IMAGEM',
    })
    expect(xml).not.toContain('r:embed')
    expect(textoDe(xml)).toContain('READY SEM IMAGEM')
  })

  it('gerarCoberturaReadyDocx devolve blob .docx com nome do parceiro Ready', async () => {
    const res = await gerarCoberturaReadyDocx('233/2026', dadosExemplo(), PARCEIRO)
    expect(res.blob.size).toBeGreaterThan(0)
    expect(res.nomeArquivo).toContain('Ready Alarmes')
    expect(res.nomeArquivo.endsWith('.docx')).toBe(true)
  })
})
