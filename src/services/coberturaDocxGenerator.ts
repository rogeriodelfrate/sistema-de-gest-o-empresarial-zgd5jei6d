import JSZip from 'jszip'
import { nomeArquivoCobertura, type CoberturaParceiroDef } from '@/services/coberturaParceiros'

/**
 * Proposta de Cobertura — gerador .docx (v0.0.676)
 *
 * Os modelos Word do usuário são documentos REAIS (não têm marcadores [[CAMPO]]).
 * Pipeline de geração, por parceiro:
 *   1. Remove objetos embutidos antigos (<w:object> — a tabela de itens de exemplo).
 *   2. Mescla os runs de texto de cada parágrafo (o Word fatia o texto em runs,
 *      o que impediria qualquer substituição literal confiável).
 *   3. Troca os dados de exemplo do modelo por marcadores [[CAMPO]] (mapa por parceiro).
 *   4. Aplica os valores da proposta (cliente, endereço, contato, ref, nº, data,
 *      condições espelhadas).
 *   5. Injeta a tabela de itens (valores já × fator) + cenários de locação no ponto
 *      certo de cada modelo.
 * Cabeçalho, CNPJ, endereço, contato e assinatura da parceira NUNCA são alterados.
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
  'CONDICOES_FORMA',
  'CONDICOES_VALIDADE',
  'CENARIO_24',
  'CENARIO_36',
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
  condicoesForma?: string
  condicoesValidade: string
}

export interface CoberturaDocxResultado {
  blob: Blob
  nomeArquivo: string
}

interface ReemplazoModelo {
  de: string
  para: string
  umaVez?: boolean
}

interface ModeloCoberturaConfig {
  reemplazos: ReemplazoModelo[]
  ancoraItens: RegExp
}

/** Dados de exemplo fixos de cada modelo Word do usuário → marcadores. */
const MODELOS: Record<string, ModeloCoberturaConfig> = {
  ready: {
    ancoraItens: /constituem essa proposta/,
    reemplazos: [
      { de: 'EMEF COM VICENTE AMATO SOBRINHO', para: '[[CLIENTE]]' },
      { de: 'Rua Valdomiro Gonzaga Silva, 1.233 - Jd das Oliveiras SP', para: '[[ENDERECO]]' },
      { de: 'A/C: Sra Virgínia', para: '[[CONTATO]]' },
      {
        de: 'Manutenção do sistema de monitoramento da unidade escolar',
        para: '[[REF]]',
      },
      { de: 'PROPOSTA COMERCIAL 233/2026', para: 'PROPOSTA COMERCIAL [[PROPOSTA_NUM]]' },
      { de: 'Data: 17/06/26', para: 'Data: [[DATA_EMISSAO]]' },
      { de: 'Pagamento: À vista', para: 'Pagamento: [[CONDICOES_PAGAMENTO]]' },
      {
        de: 'Validade da Proposta: 20 dias',
        para: 'Validade da Proposta: [[CONDICOES_VALIDADE]]',
      },
    ],
  },
  protege: {
    ancoraItens: /Prezada/,
    reemplazos: [
      { de: 'Cliente: EMF Com Vicente Amato Sobrinho', para: 'Cliente: [[CLIENTE]]' },
      { de: 'Contato: Sra Virginia', para: 'Contato: [[CONTATO]]' },
      { de: 'Endereço: Rua Valdomiro Gonzaga Silva, 1,233', para: 'Endereço: [[ENDERECO]]' },
      { de: 'Jd das Oliveiras', para: '' },
      { de: 'São Paulo – SP', para: '' },
      { de: 'Ref: Manutenção de câmeras', para: 'Ref: [[REF]]' },
      { de: 'serviço de manutenção de câmeras no local', para: 'serviço de [[REF]] no local' },
      { de: 'Proposta n° 377/26', para: 'Proposta n° [[PROPOSTA_NUM]]' },
      { de: 'Data: 15/06/2026', para: 'Data: [[DATA_EMISSAO]]' },
      { de: 'Pagamento: à vista', para: 'Pagamento: [[CONDICOES_PAGAMENTO]]' },
      {
        de: 'Forma de Pagamento: Cartão de Crédito, Boleto, Pix',
        para: 'Forma de Pagamento: [[CONDICOES_FORMA]]',
      },
      {
        de: 'Validade da Proposta: 30 dias',
        para: 'Validade da Proposta: [[CONDICOES_VALIDADE]]',
      },
    ],
  },
  rsfti: {
    ancoraItens: /Escopo/,
    reemplazos: [
      { de: 'Proposta n° 229-26', para: 'Proposta n° [[PROPOSTA_NUM]]' },
      { de: 'Data:', para: 'Data: [[DATA_EMISSAO]]', umaVez: true },
      { de: 'Cliente:', para: 'Cliente: [[CLIENTE]]', umaVez: true },
      { de: 'Endereço:', para: 'Endereço: [[ENDERECO]]', umaVez: true },
      { de: 'Contato:', para: 'Contato: [[CONTATO]]', umaVez: true },
      { de: 'Validade: 30 dias', para: 'Validade: [[CONDICOES_VALIDADE]]' },
    ],
  },
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function fmtMoeda(value: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0)
}

export function fmtDataEmissao(iso: string): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}/${m}/${y}`
}

function runXml(texto: string, bold = false): string {
  const rpr = bold ? '<w:rPr><w:b/><w:sz w:val="20"/></w:rPr>' : '<w:rPr><w:sz w:val="20"/></w:rPr>'
  return `<w:r>${rpr}<w:t xml:space="preserve">${escapeXml(texto)}</w:t></w:r>`
}

function paragrafoXml(texto: string, bold = false): string {
  return `<w:p><w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr>${runXml(texto, bold)}</w:p>`
}

function celulaXml(largura: number, texto: string, bold = false, alignRight = false): string {
  const jc = alignRight ? '<w:jc w:val="right"/>' : ''
  return (
    `<w:tc><w:tcPr><w:tcW w:w="${largura}" w:type="dxa"/></w:tcPr>` +
    `<w:p><w:pPr>${jc}<w:spacing w:before="40" w:after="40"/></w:pPr>${runXml(texto, bold)}</w:p></w:tc>`
  )
}

function itemRowXml(item: CoberturaItemEntrada): string {
  const desc = item.descricao || 'Item'
  const un = item.unidade || 'un'
  return (
    '<w:tr>' +
    celulaXml(5300, desc) +
    celulaXml(900, `${item.quantidade} ${un}`) +
    celulaXml(1500, fmtMoeda(item.preco_unitario)) +
    celulaXml(1800, fmtMoeda(item.subtotal)) +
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
    celulaXml(1800, fmtMoeda(totalGeral), true) +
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

/** Remove objetos embutidos (tabela de itens antiga, EMF) do modelo. */
function removerObjetosEmf(xml: string): string {
  return xml.replace(/<w:object[\s\S]*?<\/w:object>/g, '')
}

/**
 * Mescla os <w:t> de cada parágrafo em um único run (mantém o formato do 1º run).
 * Parágrafos com hyperlink/drawing/pict/object são preservados intactos.
 */
function mesclarRunsPorParagrafo(xml: string): string {
  return xml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (par) => {
    if (/<w:(hyperlink|drawing|pict|object)\b/.test(par)) return par
    const wts = par.match(/<w:t\b[^>]*>[\s\S]*?<\/w:t>/g) || []
    if (wts.length < 2) return par
    const texto = wts.map((t) => t.replace(/^<w:t\b[^>]*>/, '').replace(/<\/w:t>$/, '')).join('')
    const runs = par.match(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g) || []
    const primeiroComTexto = runs.find((r) => /<w:t\b/.test(r))
    if (!primeiroComTexto) return par
    const rpr = (primeiroComTexto.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0]
    const runNovo = `<w:r>${rpr}<w:t xml:space="preserve">${texto}</w:t></w:r>`
    let primeiroSubstituido = false
    return par.replace(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g, (r) => {
      if (!/<w:t\b/.test(r)) return r
      if (!primeiroSubstituido) {
        primeiroSubstituido = true
        return runNovo
      }
      return ''
    })
  })
}

function aplicarReemplazos(xml: string, reemplazos: ReemplazoModelo[]): string {
  let resultado = xml
  for (const r of reemplazos) {
    if (r.umaVez) {
      const idx = resultado.indexOf(r.de)
      if (idx >= 0) {
        resultado = resultado.slice(0, idx) + r.para + resultado.slice(idx + r.de.length)
      }
    } else {
      resultado = resultado.split(r.de).join(r.para)
    }
  }
  return resultado
}

/** Escapa metacaracteres de regex em texto literal (usado dentro de new RegExp). */
function escapeRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Junta <w:t> fragmentados ao redor de um marcador para casar mesmo particionado. */
function recomporMarcadores(xml: string, marcador: string): string {
  if (xml.includes(marcador)) return xml
  const prefixo = marcador.slice(0, 6)
  const regex = new RegExp(`${escapeRegex(prefixo)}(?:(?!]])[\\s\\S])*?\\]\\]`, 'g')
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

function injetarBloco(xml: string, ancora: RegExp, bloco: string): string {
  const m = ancora.exec(xml)
  if (m) {
    const fimParagrafo = xml.indexOf('</w:p>', m.index)
    const ponto = fimParagrafo >= 0 ? fimParagrafo + '</w:p>'.length : m.index + m[0].length
    return xml.slice(0, ponto) + bloco + xml.slice(ponto)
  }
  const fimBody = xml.lastIndexOf('</w:body>')
  const ponto = fimBody >= 0 ? fimBody : xml.length
  return xml.slice(0, ponto) + bloco + xml.slice(ponto)
}

export async function gerarCoberturaDocx(
  parceiro: CoberturaParceiroDef,
  numeroProposta: string,
  dados: CoberturaDadosEntrada,
): Promise<CoberturaDocxResultado> {
  const resposta = await fetch(parceiro.templateUrl)
  if (!resposta.ok) {
    throw new Error(`Falha ao carregar o modelo do parceiro (${resposta.status}).`)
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
    TOTAL_GERAL: fmtMoeda(dados.totalGeral),
    CONDICOES_PAGAMENTO: dados.condicoesPagamento,
    CONDICOES_FORMA: dados.condicoesForma || '',
    CONDICOES_VALIDADE: dados.condicoesValidade,
    CENARIO_24: dados.cenario24 || '',
    CENARIO_36: dados.cenario36 || '',
  }

  let xml = await docFile.async('string')
  xml = removerObjetosEmf(xml)
  xml = mesclarRunsPorParagrafo(xml)
  xml = aplicarReemplazos(xml, MODELOS[parceiro.id]?.reemplazos || [])
  xml = substituirMarcadores(xml, valores)

  const blocos: string[] = []
  if (dados.itens.length > 0) blocos.push(tabelaItensXml(dados.itens, dados.totalGeral))
  if (dados.cenario24) blocos.push(paragrafoXml(dados.cenario24, true))
  if (dados.cenario36) blocos.push(paragrafoXml(dados.cenario36, true))
  if (blocos.length > 0) {
    const ancora = MODELOS[parceiro.id]?.ancoraItens || /Escopo/
    xml = injetarBloco(xml, ancora, blocos.join(''))
  }

  zip.file(docPath, xml)
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })

  return { blob, nomeArquivo: nomeArquivoCobertura(parceiro, numeroProposta) }
}
