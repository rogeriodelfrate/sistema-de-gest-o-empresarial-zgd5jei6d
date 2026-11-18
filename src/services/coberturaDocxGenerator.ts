import JSZip from 'jszip'
import { nomeArquivoCobertura, type CoberturaParceiroDef } from '@/services/coberturaParceiros'

/**
 * Proposta de Cobertura — gerador .docx (v0.0.675)
 *
 * Estratégia: cada modelo Word do parceiro (.docx = ZIP com word/document.xml) tem o
 * cabeçalho/assinatura da parceira JÁ FIXOS no layout. O gerador baixa o modelo,
 * substitui SOMENTE os campos variáveis (marcadores [[CAMPO]]) e devolve o .docx
 * final no mesmo layout. Nada do documento é redesenhado.
 *
 * Marcadores (os mesmos nomes nos 3 modelos):
 *   [[CLIENTE]] [[ENDERECO]] [[CONTATO]] [[REF]] [[PROPOSTA_NUM]] [[DATA_EMISSAO]]
 *   [[ITENS_TABELA]] [[TOTAL_GERAL]] [[CONDICOES_PAGAMENTO]] [[CONDICOES_VALIDADE]]
 *   [[CENARIO_24]] [[CENARIO_36]] (opcionais — locação)
 * Marcadores ausentes no modelo são ignorados (idempotente).
 */

const MARCADOR_KEYS = [
  'CLIENTE',
  'ENDERECO',
  'CONTATO',
  'REF',
  'PROPOSTA_NUM',
  'DATA_EMISSAO',
  'TOTAL_GERAL',
  'CONDICOES_PAGAMENTO',
  'CONDICOES_VALIDADE',
  'CENARIO_24',
  'CENARIO_36',
  'ITENS_TABELA',
] as const

export interface CoberturaItemEntrada {
  descricao: string
  unidade?: string
  quantidade: number
  preco_unitario: number
  subtotal: number
}

export interface CoberturaDadosEntrada {
  clienteNome: string
  clienteEndereco: string
  clienteContato: string
  propostaRef: string
  numeroProposta: string
  dataEmissao: string
  itens: CoberturaItemEntrada[]
  cenario24?: string
  cenario36?: string
  totalGeral: number
  condicoesPagamento: string
  condicoesValidade: string
}

export interface CoberturaDocxResultado {
  blob: Blob
  nomeArquivo: string
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function fmtMoney(value: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0)
}

export function fmtDataEmissao(iso: string): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}/${m}/${y}`
}

function runXml(text: string, bold = false): string {
  const rpr = bold ? '<w:rPr><w:b/><w:sz w:val="20"/></w:rPr>' : '<w:rPr><w:sz w:val="20"/></w:rPr>'
  return `<w:r>${rpr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`
}

function celulaXml(largura: number, texto: string, bold = false, alignRight = false): string {
  const jc = alignRight ? '<w:jc w:val="right"/>' : ''
  return (
    `<w:tc><w:tcPr><w:tcW w:w="${largura}" w:type="dxa"/></w:tcPr>` +
    `<w:p><w:pPr>${jc}<w:spacing w:before="40" w:after="40"/></w:pPr>${runXml(text, bold)}</w:p></w:tc>`
  )
}

function itemRowXml(item: CoberturaItemEntrada): string {
  const desc = item.descricao || 'Item'
  const un = item.unidade || 'un'
  return (
    '<w:tr>' +
    celulaXml(5300, desc) +
    celulaXml(900, `${item.quantidade} ${un}`) +
    celulaXml(1500, fmtMoney(item.preco_unitario)) +
    celulaXml(1800, fmtMoney(item.subtotal)) +
    '</w:tr>'
  )
}

/** Bloco <w:tbl> completo com os itens + linha de total. */
function tabelaItensXml(itens: CoberturaItemEntrada[], totalGeral: number): string {
  const th = (largura: number, texto: string) =>
    `<w:tc><w:tcPr><w:tcW w:w="${largura}" w:type="dxa"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="60" w:after="60"/></w:pPr>${runXml(texto, true)}</w:p></w:tc>`

  const header =
    '<w:tr><w:trPr><w:tblHeader/></w:trPr>' +
    th(5300, 'Descrição') +
    th(900, 'Qtd.') +
    th(1500, 'Valor Unit.') +
    th(1800, 'Subtotal') +
    '</w:tr>'

  const rows = itens.map(itemRowXml).join('')
  const totalRow =
    '<w:tr>' +
    `<w:tc><w:tcPr><w:tcW w:w="7700" w:type="dxa"/><w:gridSpan w:val="3"/></w:tcPr>` +
    `<w:p><w:pPr><w:jc w:val="right"/><w:spacing w:before="60" w:after="60"/></w:pPr>${runXml('TOTAL GERAL', true)}</w:p></w:tc>` +
    celulaXml(1800, fmtMoney(totalGeral), true) +
    '</w:tr>'

  return (
    '<w:tbl><w:tblPr><w:tblW w:w="9500" w:type="dxa"/><w:tblBorders>' +
    '<w:top w:val="single" w:sz="4" w:color="999999"/>' +
    '<w:left w:val="single" w:sz="4" w:color="999999"/>' +
    '<w:bottom w:val="single" w:sz="4" w:color="999999"/>' +
    '<w:right w:val="single" w:sz="4" w:color="999999"/>' +
    '<w:insideH w:val="single" w:sz="4" w:color="999999"/>' +
    '<w:insideV w:val="single" w:sz="4" w:color="999999"/>' +
    '</w:tblBorders></w:tblPr>' +
    header +
    rows +
    totalRow +
    '</w:tbl>'
  )
}

/** Junta <w:t> fragmentados ao redor de um marcador para casar mesmo particionado. */
function recomporMarcadores(xml: string, marcador: string): string {
  if (xml.includes(marcador)) return xml
  const prefixo = marcador.slice(0, 6)
  const sufixo = ']]'
  const regex = new RegExp(
    `${escapeRegex(prefixo)}(?:(?!${escapeRegex(sufixo)})[\\s\\S])*?${escapeRegex(sufixo)}`,
    'g',
  )
  return xml.replace(regex, (match) => match.replace(/<[^>]+>/g, ''))
}

function substituirMarcadores(xml: string, valores: Record<string, string>): string {
  let resultado = xml
  for (const key of MARCADOR_KEYS) {
    const marcador = `[[${key}]]`
    const recompactado = recomporMarcadores(resultado, marcador)
    if (recompactado === resultado && !resultado.includes(marcador)) continue
    const valor = valores[key] ?? ''
    resultado = recompactado.split(marcador).join(escapeXml(valor))
  }
  return resultado
}

export async function gerarCoberturaDocx(
  parceiro: CoberturaParceiroDef,
  numeroProposta: string,
  dados: CoberturaDadosEntrada,
): Promise<CoberturaDocxResultado> {
  const resposta = await fetch(parceiro.templateUrl)
  if (!resposta.ok) {
    throw new Error(`Falha ao baixar o modelo do parceiro (${resposta.status}).`)
  }
  const zip = await JSZip.loadAsync(await resposta.arrayBuffer())
  const docPath = 'word/document.xml'
  const docFile = zip.file(docPath)
  if (!docFile) throw new Error('Modelo .docx inválido (sem word/document.xml).')

  const valores: Record<string, string> = {
    CLIENTE: dados.clienteNome,
    ENDERECO: dados.clienteEndereco,
    CONTATO: dados.clienteContato,
    REF: dados.propostaRef,
    PROPOSTA_NUM: dados.numeroProposta,
    DATA_EMISSAO: fmtDataEmissao(dados.dataEmissao),
    TOTAL_GERAL: fmtMoney(dados.totalGeral),
    CONDICOES_PAGAMENTO: dados.condicoesPagamento,
    CONDICOES_VALIDADE: dados.condicoesValidade,
    CENARIO_24: dados.cenario24 || '',
    CENARIO_36: dados.cenario36 || '',
    ITENS_TABELA: '',
  }

  let xml = await docFile.async('string')
  xml = substituirMarcadores(xml, valores)

  // Itens: injeta a tabela no marcador, ou logo antes de [[TOTAL_GERAL]]/após escopo.
  const tabelaXml = tabelaItensXml(dados.itens, dados.totalGeral)
  if (xml.includes('[[ITENS_TABELA]]')) {
    xml = xml.split('[[ITENS_TABELA]]').join(tabelaXml)
  } else if (dados.itens.length > 0) {
    const ancora = xml.search(/(escopo|descri|item)/i)
    const ponto = ancora >= 0 ? ancora : 0
    xml = xml.slice(0, ponto) + tabelaXml + xml.slice(ponto)
  }

  zip.file(docPath, xml)
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })

  return { blob, nomeArquivo: nomeArquivoCobertura(parceiro, numeroProposta) }
}
