/**
 * GERADOR FILL-IN-PLACE — Carta de Isenção (v0.0.691)
 *
 * O modelo Word (src/assets/carta-de-isencao-escolas-4ac6f.docx) é preservado
 * INTEIRO: nenhuma parte é reconstruída, transcrita ou reformatada. Somente
 * QUATRO pontos mudam, por SUBSTITUIÇÃO LITERAL dos dados de exemplo do
 * próprio modelo:
 *   1. cliente/tomador (nome, CNPJ/CPF, endereço — do cadastro);
 *   2. número da fatura NFS-e (referência);
 *   3. data de emissão ("São Paulo, dia de mês de ano");
 *   4. texto variável dos parágrafos (nome do tomador dentro do texto).
 * TODO O RESTO — inclusive o BLOCO FINAL DE ASSINATURAS (linha "São Paulo,
 *  dia ___ de ____ de 20___", linhas de assinatura sobre a linha, dados da
 *  empresa e do contabilista com CNPJ/CRC) — é byte a byte o do modelo, pois
 *  nenhuma substituição toca nessas âncoras.
 *
 * Sem hardcode de nome/CNPJ/CRC de assinante: o que não casa com o modelo
 * fica como está. Teste de âncoras: cartaIsencaoDocxAnchors.test.ts.
 */

import JSZip from 'jszip'
import templateCarta from '@/assets/carta-de-isencao-escolas-4ac6f.docx?url'
import type { CustomerModel, CompanySettingsModel, InvoiceModel } from '@/types/erp'

export interface CartaIsencaoDocxEntrada {
  invoice?: Pick<InvoiceModel, 'numero' | 'numero_provedor' | 'cliente_nome'> | null
  client?: Partial<CustomerModel> | null
  company?: Partial<CompanySettingsModel> | null
  nomeCliente?: string
  dataEmissao?: string | Date | null
}

export interface CartaIsencaoDocxResultado {
  blob: Blob
  nomeArquivo: string
}

/** Escapa metacaracteres regex (usado ao casar texto literal). */
function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function escapeXml(s: string): string {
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
 *  2. se não achar, procura um trecho XML delimitado por tags que contenha o
 *     texto sem tags, e remove as tags intermediárias só dentro desse trecho,
 *     preservando TODO o restante do documento (incl. bloco de assinaturas).
 */
function substituirComRuns(xml: string, de: string, para: string, umaVez: boolean): string {
  if (!de) return xml
  if (xml.includes(de)) {
    return umaVez ? xml.replace(de, () => para) : xml.split(de).join(para)
  }
  // texto fatiado entre runs: casar "de" no texto puro, dentro de um bloco XML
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

/** Endereço completo do tomador a partir do cadastro (mesma regra do PDF). */
export function enderecoTomadorDocx(client?: Partial<CustomerModel> | null): string {
  if (!client) return ''
  const partes: string[] = []
  const logradouro = [client.logradouro?.trim(), client.numero?.trim()].filter(Boolean).join(', ')
  if (logradouro) partes.push(logradouro)
  if (client.complemento?.trim()) partes.push(client.complemento.trim())
  if (client.bairro?.trim()) partes.push(client.bairro.trim())
  const cidadeUf = [client.cidade?.trim(), client.uf?.trim()].filter(Boolean).join('/')
  if (cidadeUf) partes.push(cidadeUf)
  if (client.cep?.trim()) partes.push(`CEP: ${client.cep.trim()}`)
  return partes.join(' - ')
}

/** Data → "São Paulo, DD de Mês de AAAA" (mesma regra do PDF, fonte no serviço). */
export async function dataExtensoCartaDocx(dataEmissao?: string | Date | null): Promise<string> {
  const { formatDataExtensoSaoPaulo } = await import('./cartaIsencaoService')
  return formatDataExtensoSaoPaulo(dataEmissao)
}

interface Subst {
  de: string
  para: string
  /** true = substituir só a primeira ocorrência */
  umaVez?: boolean
}

/** Dados de EXEMPLO do modelo → placeholders. Valores EXATOS do gabarito "Escolas". */
const SUBSTITUICOES: Subst[] = [{ de: 'À\nEMPRESA [[CLIENTE]]', para: 'À\nEMPRESA [[CLIENTE]]' }]

/**
 * Monta o mapa de substituições com os valores reais da fatura/cliente.
 * As âncoras (`de`) são os textos de EXEMPLO do modelo Word — validados pelo
 * teste cartaIsencaoDocxAnchors.test.ts contra o .docx em src/assets/.
 */
function montarSubstituicoes(
  nomeTomador: string,
  documentoTomador: string,
  enderecoTomador: string,
  numeroFatura: string,
  dataExtenso: string,
): Subst[] {
  const vals: Record<string, string> = {
    CLIENTE: escapeXml(nomeTomador),
    DOC: escapeXml(documentoTomador),
    ENDERECO: escapeXml(enderecoTomador),
    NUM: escapeXml(numeroFatura),
    DATA: escapeXml(dataExtenso),
  }
  return SUBSTITUICOES.map((s) => ({
    de: resolverPlaceholders(s.de, vals),
    para: resolverPlaceholders(s.para, vals),
    umaVez: s.umaVez,
  })).filter((s) => s.de && s.para && s.de !== s.para)
}

function resolverPlaceholders(para: string, valores: Record<string, string>): string {
  let saida = para
  for (const [k, v] of Object.entries(valores)) saida = saida.split(`[[${k}]]`).join(v)
  return saida
}

export async function gerarCartaIsencaoDocx(
  options: CartaIsencaoDocxEntrada,
): Promise<CartaIsencaoDocxResultado> {
  const resposta = await fetch(templateCarta)
  if (!resposta.ok) throw new Error(`Falha ao carregar o modelo da carta (${resposta.status}).`)

  const zip = await JSZip.loadAsync(await resposta.arrayBuffer())
  const docPath = 'word/document.xml'
  const docFile = zip.file(docPath)
  if (!docFile) throw new Error('Modelo .docx inválido (sem word/document.xml).')

  const nomeTomador =
    options.nomeCliente?.trim() ||
    options.client?.nome_razao?.trim() ||
    options.invoice?.cliente_nome?.trim() ||
    ''
  const docLimpo = (options.client?.documento || '').trim()
  const documentoTomador = docLimpo
    ? docLimpo.replace(/\D/g, '').length === 11
      ? `CPF: ${docLimpo}`
      : `CNPJ: ${docLimpo}`
    : ''
  const endereco = enderecoTomadorDocx(options.client)
  const numeroFatura = String(options.invoice?.numero_provedor || options.invoice?.numero || '')
  const dataExtenso = await dataExtensoCartaDocx(options.dataEmissao)

  let xml = await docFile.async('string')

  // Só os 4 pontos permitidos mudam; TODO o resto (incl. bloco final de
  // assinaturas com empresa/contabilista/CRC) permanece byte a byte do modelo.
  for (const s of montarSubstituicoes(
    nomeTomador,
    documentoTomador,
    endereco,
    numeroFatura,
    dataExtenso,
  )) {
    xml = substituirComRuns(xml, s.de, s.para, !!s.umaVez)
  }

  zip.file(docPath, xml)
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })

  const nomeArquivo = `Carta de Isenção - ${nomeTomador || 'Tomador'}.docx`.replace(
    /[\\/:*?"<>|]/g,
    '_',
  )
  return { blob, nomeArquivo }
}
