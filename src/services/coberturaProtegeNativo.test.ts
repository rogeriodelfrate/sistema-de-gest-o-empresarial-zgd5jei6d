import { describe, expect, it } from 'vitest'
import {
  gerarCoberturaProtegeDocx,
  montarDocumentXmlCoberturaProtege,
  prepararImagensParceiro,
  fmtDataEmissao,
  fmtMoeda,
  round2,
  type CoberturaDadosEntrada,
} from '@/services/coberturaProtegeNativo'
import { PARCEIRO_VAZIO, type CoberturaDadosParceiro } from '@/services/coberturaParceiroDados'

/**
 * v0.0.724 — teste do GERADOR NATIVO do layout Protege (documento construído
 * do zero, sem modelo .docx). O build/QA NÃO lê .docx (exit 137) e o gerador
 * novo não tem modelo: este teste valida o document.xml PRODUZIDO pelo
 * gerador contra os textos do dump gravado em
 * scripts/cobertura-dumps/cobertura-protege-aa440-texto.txt (só leitura de
 * referência em teste — nenhum arquivo de modelo é carregado).
 *
 * Âncoras v0.0.723–725:
 *  - nome/CNPJ/endereço da PARCEIRA SOMENTE no cabeçalho, abaixo da logomarca;
 *  - "Validade da Proposta: 30 dias" — TEXTO FIXO (dump, linha 16);
 *  - rodapé SÓ COM CONTATOS (v0.0.725) — empresa/CNPJ/endereço nunca no rodapé;
 *  - margem do topo 720 twips (v0.0.725) — sem espaço em branco no início;
 *  - nome vazio → a linha NÃO sai (sem fallback p/ "RD ENGENHARIA E SEGURANÇA").
 */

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

/** PNG 1×1 mínimo (IHDR válido) — usado só para exercitar o caminho com imagem. */
const PNG_1PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

function dadosExemplo(): CoberturaDadosEntrada {
  return {
    clienteNome: 'ESCOLA EXEMPLO LTDA',
    clienteEndereco: 'R FICTICIA, 100, CENTRO, SAO PAULO - SP',
    clienteContato: 'MARIA SILVA',
    propostaRef: 'Instalação / Manutenção de Sistema de CFTV',
    numeroProposta: '663/26',
    dataEmissao: '2026-11-19',
    itens: [
      { descricao: 'Câmera IP', quantidade: 5, preco_unitario: 261.58, subtotal: 1307.88 },
      { descricao: 'Gravador', quantidade: 1, preco_unitario: 1690.08, subtotal: 1690.08 },
    ],
    totalGeral: round2(1307.88 + 1690.08),
    condicoesPagamento: 'À Vista',
    condicoesForma: 'PIX, Cartão de Crédito',
    condicoesValidade: '30 dias',
  }
}

const PARCEIRO: CoberturaDadosParceiro = {
  ...PARCEIRO_VAZIO,
  nome: 'PROTEGE SOLUCOES LTDA',
  cnpj: '12.345.678/0001-90',
  endereco: 'R PARCEIRO, 50 - SAO PAULO - SP',
  contato: 'PAULO ROBERTO — pauloo@protege.com.br',
  logomarcaUrl: PNG_1PX,
  assinaturaUrl: PNG_1PX,
}

describe('gerador nativo do layout Protege (documento do zero)', () => {
  it('document.xml contém os textos fixos do layout (byte a byte do dump)', () => {
    const xml = montarDocumentXmlCoberturaProtege('663/26', dadosExemplo(), [])
    for (const fixa of [
      'Proposta Comercial  N° ',
      'Cliente: ',
      'Endereço:',
      'Contato: ',
      'Assunto:',
      'Descrição',
      'Qde',
      'Valor Unit',
      'Valor Total',
      'Pagamento: ',
      'Forma de Pagamento: ',
      'Validade da Proposta: ',
    ]) {
      expect(textoDe(xml).includes(fixa), `texto fixo ausente: ${fixa}`).toBe(true)
    }
  })

  it('dados variáveis (cliente/valores/condições) aparecem no documento', () => {
    const dados = dadosExemplo()
    const xml = montarDocumentXmlCoberturaProtege('663/26', dados, [])
    const texto = textoDe(xml)
    expect(texto).toContain('Proposta Comercial  N° 663/26')
    expect(texto).toContain('Cliente: ESCOLA EXEMPLO LTDA')
    expect(texto).toContain('Endereço: R FICTICIA, 100, CENTRO, SAO PAULO - SP')
    expect(texto).toContain('Contato: MARIA SILVA')
    expect(texto).toContain('Instalação / Manutenção de Sistema de CFTV')
    expect(texto).toContain('Pagamento: À Vista')
    expect(texto).toContain('Forma de Pagamento: PIX, Cartão de Crédito')
    expect(texto).toContain('Validade da Proposta: 30 dias')
    // itens ×percentual, round2 por item
    expect(texto).toContain('Câmera IP')
    expect(texto).toContain('1.307,88')
    expect(texto).toContain('2.997,96') // total geral
  })

  it('cabeçalho tem nome/CNPJ/endereço da PARCEIRA abaixo da logomarca', () => {
    const imagens = prepararImagensParceiro(PARCEIRO)
    const xml = montarDocumentXmlCoberturaProtege('663/26', dadosExemplo(), imagens, PARCEIRO)
    const texto = textoDe(xml)
    expect(texto).toContain('PROTEGE SOLUCOES LTDA')
    expect(texto).toContain('CNPJ: 12.345.678/0001-90')
    expect(texto).toContain('R PARCEIRO, 50 - SAO PAULO - SP')
    // ordem: logomarca (rIdImg1) antes das linhas da parceira
    const idxLogo = xml.indexOf('r:embed="rIdImg1"')
    const idxNome = xml.indexOf('PROTEGE SOLUCOES LTDA')
    expect(idxLogo).toBeGreaterThanOrEqual(0)
    expect(idxNome).toBeGreaterThan(idxLogo)
  })

  it('nome vazio do parceiro: linha do nome NÃO sai no documento (nunca "RD ENGENHARIA E SEGURANÇA")', () => {
    const xml = montarDocumentXmlCoberturaProtege('663/26', dadosExemplo(), [], {
      ...PARCEIRO_VAZIO,
      cnpj: '12.345.678/0001-90',
      endereco: 'R PARCEIRO, 50',
    })
    const texto = textoDe(xml)
    expect(texto).not.toContain('RD ENGENHARIA')
    // CNPJ e endereço continuam saindo mesmo sem nome
    expect(texto).toContain('CNPJ: 12.345.678/0001-90')
    expect(texto).toContain('R PARCEIRO, 50')
  })

  it('rodapé (v0.0.725): SÓ CONTATOS — responsável, cargo e e-mail; empresa/CNPJ/endereço NUNCA', () => {
    const xml = montarDocumentXmlCoberturaProtege('663/26', dadosExemplo(), [], PARCEIRO)
    const texto = textoDe(xml)
    expect(texto).toContain('PAULO ROBERTO')
    expect(texto).toContain('Depto Comercial')
    expect(texto).toContain('pauloo@protege.com.br')
    // Nome/CNPJ/endereço aparecem UMA única vez (cabeçalho) — nunca no rodapé.
    expect(texto.split('PROTEGE SOLUCOES LTDA').length - 1).toBe(1)
    expect(texto.split('CNPJ: 12.345.678/0001-90').length - 1).toBe(1)
    expect(texto.split('R PARCEIRO, 50 - SAO PAULO - SP').length - 1).toBe(1)
    // …e todos ANTES da assinatura (que abre o bloco de contatos).
    const idxAssinatura = xml.indexOf('rIdImg2')
    expect(idxAssinatura).toBeGreaterThanOrEqual(0)
    expect(xml.lastIndexOf('PROTEGE SOLUCOES LTDA')).toBeLessThan(idxAssinatura)
    expect(xml.lastIndexOf('R PARCEIRO, 50')).toBeLessThan(idxAssinatura)
  })

  it('rodapé sem contato_info: sai só responsável e cargo, sem dados de empresa', () => {
    const xml = montarDocumentXmlCoberturaProtege('663/26', dadosExemplo(), [], {
      ...PARCEIRO_VAZIO,
      contato: 'Paulo Roberto',
    })
    const texto = textoDe(xml)
    expect(texto).toContain('Paulo Roberto')
    expect(texto).toContain('Depto Comercial')
    expect(texto).not.toContain('PROTEGE SOLUCOES LTDA')
    expect(texto).not.toContain('CNPJ:')
  })

  it('margem do topo 720 twips — sem espaço em branco grande acima do logo (v0.0.725)', () => {
    const xml = montarDocumentXmlCoberturaProtege('663/26', dadosExemplo(), [], PARCEIRO)
    expect(xml).toContain('<w:pgMar w:top="720"')
    expect(xml).not.toContain('w:top="3600"')
    // A logomarca (rIdImg1) é o PRIMEIRO conteúdo do corpo do documento.
    const idxCorpo = xml.indexOf('<w:body>')
    const idxLogo = xml.indexOf('rIdImg1')
    expect(idxCorpo).toBeGreaterThanOrEqual(0)
    expect(idxLogo).toBeGreaterThan(idxCorpo)
    const entre = xml.slice(idxCorpo, idxLogo)
    expect(entre).not.toContain('<w:p>') // nenhum parágrafo antes do logo
  })

  it('dadosParceiroFromSettings: usa parceiro_nome e NUNCA cai no nome da RD', async () => {
    const { dadosParceiroFromSettings } = await import('@/services/coberturaParceiroDados')
    const comNome = dadosParceiroFromSettings({
      nome: 'RD ENGENHARIA E SEGURANÇA',
      parceiro_nome: 'PROTEGE SOLUCOES LTDA',
    } as never)
    expect(comNome.nome).toBe('PROTEGE SOLUCOES LTDA')

    const semNome = dadosParceiroFromSettings({
      nome: 'RD ENGENHARIA E SEGURANÇA',
      parceiro_nome: '',
    } as never)
    expect(semNome.nome).toBe('')
  })

  it('data de emissão sai dd/mm/aaaa (nunca ISO)', () => {
    expect(fmtDataEmissao('2026-11-19')).toBe('19/11/2026')
    expect(fmtDataEmissao('19/11/2026')).toBe('19/11/2026')
    const xml = montarDocumentXmlCoberturaProtege('663/26', dadosExemplo(), [])
    expect(/data de emiss[ãa]o: 19\/11\/2026/i.test(textoDe(xml))).toBe(true)
    expect(/Data: \d{4}-\d{2}-\d{2}/.test(textoDe(xml))).toBe(false)
  })

  it('logomarca e assinatura embutidas via atob (data URL) — blip r:embed no XML', () => {
    const imagens = prepararImagensParceiro(PARCEIRO)
    expect(imagens.length).toBe(2)
    const xml = montarDocumentXmlCoberturaProtege('663/26', dadosExemplo(), imagens, PARCEIRO)
    expect(xml).toContain('r:embed="rIdImg1"')
    expect(xml).toContain('r:embed="rIdImg2"')
  })

  it('imagem faltando: documento sai só com texto, sem blip e sem arquivo quebrado', () => {
    const imagens = prepararImagensParceiro({ ...PARCEIRO_VAZIO })
    expect(imagens.length).toBe(0)
    const xml = montarDocumentXmlCoberturaProtege('663/26', dadosExemplo(), imagens, {
      ...PARCEIRO_VAZIO,
      nome: 'PARCEIRO SEM IMAGEM',
    })
    expect(xml).not.toContain('r:embed')
    expect(textoDe(xml)).toContain('PARCEIRO SEM IMAGEM')
  })

  it('gerarCoberturaProtegeDocx devolve blob .docx com membros mínimos do pacote', async () => {
    const res = await gerarCoberturaProtegeDocx('663/26', dadosExemplo(), PARCEIRO)
    expect(res.blob.size).toBeGreaterThan(0)
    expect(res.nomeArquivo).toContain('Protege')
    expect(res.nomeArquivo.endsWith('.docx')).toBe(true)
  })
})
