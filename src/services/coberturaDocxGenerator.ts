/**
 * GERADOR FILL-IN-PLACE — Proposta de Cobertura (v0.0.689)
 *
 * O modelo Word do parceiro é preservado INTEIRO (fill-in-place):
 *  - NADA é reconstruído: sem recriar tabelas, sem injeção de linhas/cenários/
 *    condições, sem reformatação de datas (data sai SEMPRE dd/mm/aaaa).
 *  - Apenas os dados variáveis mudam, por SUBSTITUIÇÃO LITERAL dos dados de
 *    exemplo do modelo: (1) dados do cliente, (2) nº da proposta, (3) data de
 *    emissão, (4) valores dos itens (× fator, arredondados POR ITEM com round2).
 *    Âncoras extraídas do DUMP REAL do modelo (scripts/cobertura-dumps/), não
 *    de exemplos antigos — v0.0.714.
 *  - Substituição funciona mesmo com o texto fatiado em vários runs do Word
 *    (janela de XML entre tags, tags intermediárias removidas só no trecho).
 *  - O que não casa com o modelo fica como está — texto do usuário intacto.
 *
 * Estrutura modular: helpers de fill aqui; dados da proposta em
 * coberturaDadosProposta.ts; numeração em coberturaNumeracao.ts.
 */

import JSZip from 'jszip'
import { nomeArquivoCobertura, type CoberturaParceiroDef } from '@/services/coberturaParceiros'
import type { CoberturaDadosParceiro } from '@/services/coberturaParceiroDados'
import { embutirMidiasParceiro } from '@/services/coberturaMidiasParceiro'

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
  totalGeral: number
  condicoesPagamento: string
  condicoesForma?: string
  condicoesValidade: string
}

export interface CoberturaDocxResultado {
  blob: Blob
  nomeArquivo: string
}

/** Arredonda para centavos (mesma regra de coberturaDadosProposta). */
export function round2(v: number): number {
  return Math.round(v * 100) / 100
}

/** Data ISO (aaaa-mm-dd) → dd/mm/aaaa; já em dd/mm/aaaa passa direto. */
export function fmtDataEmissao(iso: string): string {
  if (!iso) return ''
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(iso)) return iso
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}/${m}/${y}`
}

/** Monetário pt-BR sem prefixo (ex.: 1.089,90); usado nos valores do documento. */
export function fmtMoeda(v: number): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round2(v))
}

/** Quantidade pt-BR (inteiro sem decimais; se tiver, mostra com vírgula). */
function fmtQtd(qtd: number): string {
  const r = round2(qtd)
  return Number.isInteger(r) ? String(r) : String(r).replace('.', ',')
}

interface Subst {
  de: string
  para: string
  /** true = substituir só a primeira ocorrência (dados fixos como nº do modelo) */
  umaVez?: boolean
}

/** Escapa metacaracteres regex (usado ao casar texto literal). */
function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Faz a substituição MESMO quando o Word fatia o texto em vários runs
 * (<w:r><w:t>par</w:t></w:r><w:r><w:t>te</w:t></w:r>). Estratégia:
 *  1. tenta casar o texto literal direto no XML;
 *  2. se não achar, procura a MENOR janela XML (entre tags, nunca antes do
 *     primeiro texto) que contenha o texto sem tags, remove as tags
 *     intermediárias só dentro dela e substitui — a janela nunca engole
 *     o conteúdo entre parágrafos.
 */
export function substituirComRuns(xml: string, de: string, para: string, umaVez: boolean): string {
  if (!de) return xml
  if (xml.includes(de)) {
    return umaVez ? xml.replace(de, () => para) : xml.split(de).join(para)
  }
  // texto fatiado entre runs: casar "de" no texto puro, dentro de um bloco XML
  const re = new RegExp(escapeRegex(de).replace(/\s+/g, '\\s*'), 'g')
  const textoPuro = xml.replace(/<[^>]+>/g, '')
  if (!re.test(textoPuro)) return xml // âncora não existe no modelo — nada a fazer

  // procura a menor janela de XML cujo texto sem tags contenha "de"
  const tagRe = /<[^>]+>/g
  const posicoes: { start: number; end: number }[] = []
  let m: RegExpExecArray | null
  while ((m = tagRe.exec(xml)) !== null)
    posicoes.push({ start: m.index, end: m.index + m[0].length })

  // candidatos: intervalo entre início de tag i e fim de tag j que cobre o texto
  for (let i = 0; i < posicoes.length; i++) {
    let texto = ''
    for (let j = i; j < posicoes.length; j++) {
      texto += xml.slice(posicoes[j - 1 === i ? i - 1 : j - 1].end, posicoes[j].start)
      const semTags = texto.replace(/<[^>]+>/g, '')
      if (semTags.includes(de)) {
        // janela XML encontrada — remover tags intermediárias e substituir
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

/** Config de cada modelo Word (por parceiro) — dados de exemplo → dados da proposta.
 *  (as âncoras `de` são os dados de exemplo REAIS do modelo, validados pelo
 *  teste coberturaModeloAnchors.test.ts contra o dump
 *  scripts/cobertura-dumps/cobertura-protege-aa440-document.xml — v0.0.714:
 *  dump novo, sem nº/data no título e com endereço em 3 runs). */
export const SUBSTITUICOES: Record<string, Subst[]> = {
  protege: [
    // Título: "Proposta Comercial  N° " sem número — o nº entra anexado.
    {
      de: 'Proposta Comercial  N° ',
      para: 'Proposta Comercial N° [[NUM]]',
      umaVez: true,
    },
    {
      de: 'Cliente: APM DA EMEF PROFESSOR CARLOS PASQUALE',
      para: 'Cliente: [[CLIENTE]]',
      umaVez: true,
    },
    // Endereço do dump em 3 runs: "Endereço:" + " R " + logradouro.
    { de: 'Endereço: R ', para: 'Endereço: ', umaVez: true },
    {
      de: 'BARAO DE ALAGOAS, 223, ITAIM PAULISTA, SAO PAULO - SP',
      para: '[[ENDERECO]]',
      umaVez: true,
    },
    { de: 'Contato: RICARDO NASCIMENTO', para: 'Contato: [[CONTATO]]', umaVez: true },
    {
      de: 'Assunto: Instalação / Manutenção de Sistema de CFTV',
      para: 'Assunto: [[REF]]',
      umaVez: true,
    },
    { de: 'Pagamento: À Vista', para: 'Pagamento: [[PAGAMENTO]]', umaVez: true },
    {
      de: 'Forma de Pagamento: PIX, Cartão de Crédito',
      para: 'Forma de Pagamento: [[FORMA]]',
      umaVez: true,
    },
    {
      de: 'Validade da Proposta: 30 dias',
      para: 'Validade da Proposta: [[VALIDADE]]',
      umaVez: true,
    },
  ],
  ready: [
    { de: 'PROPOSTA COMERCIAL 233/2026', para: 'PROPOSTA COMERCIAL [[NUM]]', umaVez: true },
    { de: 'EMEF COM VICENTE AMATO SOBRINHO', para: '[[CLIENTE]]', umaVez: true },
    { de: 'A/C: Sra Virgínia', para: 'A/C: [[CONTATO]]', umaVez: true },
    {
      de: 'Rua Valdomiro Gonzaga Silva, 1.233 - Jd das Oliveiras SP',
      para: '[[ENDERECO]]',
      umaVez: true,
    },
    {
      de: 'Manutenção do sistema de monitoramento da unidade escolar',
      para: '[[REF]]',
      umaVez: true,
    },
    { de: 'Data: 17/06/26', para: 'Data: [[DATA]]', umaVez: true },
    { de: 'Pagamento: À vista', para: 'Pagamento: [[PAGAMENTO]]', umaVez: true },
    {
      de: 'Validade da Proposta: 20 dias',
      para: 'Validade da Proposta: [[VALIDADE]]',
      umaVez: true,
    },
  ],
  rsfti: [
    { de: 'Proposta n° 229-26', para: 'Proposta n° [[NUM]]', umaVez: true },
    { de: 'Data:', para: 'Data: [[DATA]]', umaVez: true },
    { de: 'Cliente:', para: 'Cliente: [[CLIENTE]]', umaVez: true },
    { de: 'Endereço:', para: 'Endereço: [[ENDERECO]]', umaVez: true },
    { de: 'Contato:', para: 'Contato: [[CONTATO]]', umaVez: true },
    { de: 'Validade: 30 dias', para: 'Validade: [[VALIDADE]]', umaVez: true },
  ],
}

/** Resolve os placeholders [[X]] de uma substituição com os valores da proposta. */
function resolverPlaceholders(para: string, valores: Record<string, string>): string {
  let saida = para
  for (const [k, v] of Object.entries(valores)) saida = saida.split(`[[${k}]]`).join(v)
  return saida
}

export interface CoberturaGeracaoExtras {
  /** Dados da EMPRESA PARCEIRA (Configurações → Empresa, relembrados no clique). */
  parceiro?: CoberturaDadosParceiro
}

export async function gerarCoberturaDocx(
  parceiro: CoberturaParceiroDef,
  numeroProposta: string,
  dados: CoberturaDadosEntrada,
  extras?: CoberturaGeracaoExtras,
): Promise<CoberturaDocxResultado> {
  const resposta = await fetch(parceiro.templateUrl)
  if (!resposta.ok) throw new Error(`Falha ao carregar o modelo do parceiro (${resposta.status}).`)

  const zip = await JSZip.loadAsync(await resposta.arrayBuffer())
  const docPath = 'word/document.xml'
  const docFile = zip.file(docPath)
  if (!docFile) throw new Error('Modelo .docx inválido (sem word/document.xml).')

  const data = fmtDataEmissao(dados.dataEmissao)
  const cliente = dados.clienteNome || '—'
  const contato = dados.clienteContato || '—'
  const endereco = dados.clienteEndereco || '—'
  const ref = dados.propostaRef || '—'
  const pagamento = dados.condicoesPagamento || '—'
  const forma = dados.condicoesForma || '—'
  const validade = dados.condicoesValidade || '—'
  const cidadeUf = (() => {
    // endereço composto "logradouro, bairro, cidade - UF": extrai cidade-UF
    const m = endereco.match(/,\s*([^,]+)\s*-\s*([A-Za-z]{2})\s*$/)
    return m ? `${m[1]} - ${m[2]}` : ''
  })()
  const bairro = (() => {
    const m = endereco.match(/,\s*([^,]+),[^,]+\s*-\s*[A-Za-z]{2}\s*/)
    return m ? m[1] : ''
  })()

  const valores: Record<string, string> = {
    NUM: numeroProposta,
    CLIENTE: escapeXml(cliente),
    CONTATO: escapeXml(contato),
    ENDERECO: escapeXml(endereco),
    BAIRRO: escapeXml(bairro || '—'),
    CIDADE_UF: escapeXml(cidadeUf || '—'),
    REF: escapeXml(ref),
    DATA: escapeXml(data),
    PAGAMENTO: escapeXml(pagamento),
    FORMA: escapeXml(forma),
    VALIDADE: escapeXml(validade),
  }

  let xml = await docFile.async('string')

  // 1) Substituições de dados do modelo (cliente, nº, data, condições…)
  for (const s of SUBSTITUICOES[parceiro.id] || []) {
    xml = substituirComRuns(xml, s.de, resolverPlaceholders(s.para, valores), !!s.umaVez)
  }

  // 2) Itens: substituições POR PARTES (todas as ocorrências) — preço × fator
  //    (round2 POR ITEM), qtd × preço e subtotal × fator, todos arredondados
  //    item a item (critério do usuário: soma por item ×fator, |Δ| ≤ 0,01).
  for (const item of dados.itens) {
    const precoNovo = fmtMoeda(item.preco_unitario)
    const subNovo = fmtMoeda(item.subtotal)
    const fator =
      item.preco_unitario > 0 ? item.subtotal / (item.preco_unitario * item.quantidade) : 1
    const precoOrig = round2(item.preco_unitario / fator)
    const subOrig = round2(item.subtotal / fator)
    const precoOrigStr = fmtMoeda(precoOrig)
    const subOrigStr = fmtMoeda(subOrig)

    if (precoOrigStr !== precoNovo) {
      xml = substituirComRuns(xml, precoOrigStr, precoNovo, false)
    }
    if (subOrigStr !== subNovo) {
      xml = substituirComRuns(xml, subOrigStr, subNovo, false)
    }
    // formas "N × preco" e "Nx preco" (qtd × unit) e variantes sem espaço
    const qtd = fmtQtd(item.quantidade)
    for (const sep of [' × ', 'x ', 'x', ' ×', ' X ', 'X ']) {
      const de = `${qtd}${sep}${precoOrigStr}`
      const para = `${qtd}${sep}${precoNovo}`
      if (de !== para) xml = substituirComRuns(xml, de, para, false)
    }
    // (subNovo já usado acima via subOrigStr !== subNovo — nenhum leftover)
  }

  // 3) Dados do PARCEIRO (Configurações → Empresa): rodapé fill-in-place +
  //    logomarca/assinatura embutidas via atob (método da Carta de Isenção).
  if (extras?.parceiro) {
    xml = aplicarDadosParceiro(xml, parceiro.id, extras.parceiro)
  }
  // UMA ÚNICA gravação do document.xml (zip.file duplicado corrompe o zip).
  await embutirMidiasParceiro(zip, xml, extras?.parceiro)
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })

  return { blob, nomeArquivo: nomeArquivoCobertura(parceiro, numeroProposta) }
}

/**
 * Substituições dos dados do PARCEIRO no cabeçalho de cada layout (v0.0.713):
 * endereço/CNPJ/contato vêm do formulário parceiro_* em Configurações →
 * Empresa. As âncoras são os dados de exemplo dos modelos reais (dumps) — os
 * pontos que não casam ficam byte a byte (fill-in-place).
 */
export function aplicarDadosParceiro(
  xml: string,
  layoutId: string,
  parc: CoberturaDadosParceiro,
): string {
  const subsParceiro: Record<string, Subst[]> = {
    protege: [
      // layout Protege (dump v0.0.714): rodapé do PARCEIRO — nome do
      // responsável ("Paulo Roberto") + "Depto Comercial" vêm do formulário
      // parceiro_* em Configurações → Empresa. O bloco de assinatura
      // (rId11 → image2.jpeg) é o lugar correto da assinatura do parceiro.
      { de: 'Paulo Roberto', para: '[[P_CONTATO]]', umaVez: true },
      { de: 'Depto Comercial', para: '[[P_CARGO]]', umaVez: true },
    ],
    ready: [],
    rsfti: [],
  }
  const valores: Record<string, string> = {
    P_NOME: escapeXml(parc.nome || '—'),
    P_ENDERECO: escapeXml(parc.endereco || '—'),
    P_CNPJ: escapeXml(parc.cnpj || '—'),
    P_CONTATO: escapeXml(parc.contato || '—'),
    P_CARGO: escapeXml(parc.cargo || 'Depto Comercial'),
  }
  let sai = xml
  for (const s of subsParceiro[layoutId] || []) {
    sai = substituirComRuns(sai, s.de, resolverPlaceholders(s.para, valores), !!s.umaVez)
  }
  return sai
}
