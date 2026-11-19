/**
 * GERADOR FILL-IN-PLACE — Carta de Isenção (v0.0.696)
 *
 * O modelo é o TEXTO LITERAL do usuário (fonte da verdade), montado em memória
 * por cartaIsencaoTemplateDocx.ts — o arquivo antigo
 * (src/assets/carta-de-isencao-escolas-4ac6f.docx) era uma CARTA PRONTA DE
 * EXEMPLO de outra escola e foi EXCLUÍDO do projeto (regra permanente: modelo
 * substituído = arquivo antigo excluído, nunca deixado ao lado).
 *
 * Somente TRÊS pontos mudam, por SUBSTITUIÇÃO LITERAL (aspas curvas do
 * placeholder são REMOVIDAS junto com ele — o resultado sai SEM aspas):
 *   1. “Razão Social da Escola” (1ª ocorrência, sob o "Ilmo,") → razão social;
 *   2. “Razão Social da Escola” (2ª ocorrência, após "DECLARA à ") → razão social;
 *   3. “data de emissão” → data de emissão no formato dd/mm/aaaa.
 * TODO O RESTO — inclusive o BLOCO FINAL DE ASSINATURAS (linhas de assinatura,
 *  dados da empresa R.D.E DE ALMEIDA ENGENHARIA & SEGURANÇA CNPJ
 *  34.324.237/0001-40 e do contabilista NOBILIS ASSESSORIA CONTÁBIL /
 *  ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5) e o texto do modelo
 *  (inclusive "Lei nº 11.933 de 1008" preservado como está) — é byte a byte o
 *  do modelo, pois nenhuma substituição toca nessas âncoras.
 *
 * ASSINATURA DO EMISSOR (v0.0.697): MESMA FONTE e MESMO MÉTODO das propostas/OS
 * — resolverAssinaturaEmissor (company.assinatura_url, "none" oculta, fallback
 * /assinatura-rd.png, PNG com fundo transparente) posicionada SOBRE a linha do
 * emissor em caixa 200×75 px, como no RDDocumentLayout. O carimbo digitalizado
 * (carimbo.pdf-68567.jpg) NÃO entra mais no .docx. A assinatura do CONTADOR
 * (NOBILIS — Alexandre) fica separada, sobre a PRÓPRIA linha (2ª linha do
 * bloco): assinatura_contador_url, e com o campo vazio o ASSET PADRÃO
 * /assinatura-contador.png (v0.0.704) — 'none' oculta; nunca o carimbo.
 *
 * Sem hardcode de nome/CNPJ/CRC de assinante fora do módulo do modelo: o que
 * não casa com o modelo fica como está. Teste: cartaIsencaoDocxAnchors.test.ts.
 */

import JSZip from 'jszip'
import { montarZipModeloCarta } from '@/services/cartaIsencaoTemplateDocx'
import type { CustomerModel, CompanySettingsModel, InvoiceModel } from '@/types/erp'
// (CompanySettingsModel mantido na entrada pública por compatibilidade de call sites)

export interface CartaIsencaoDocxEntrada {
  invoice?: (Pick<InvoiceModel, 'numero' | 'numero_provedor'> & { cliente_nome?: string }) | null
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
export function escapeRegex(s: string): string {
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
export function substituirComRuns(xml: string, de: string, para: string, umaVez: boolean): string {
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

interface Subst {
  de: string
  para: string
  /** true = substituir só a primeira ocorrência */
  umaVez?: boolean
}

/**
 * Mapa de substituições fill-in-place do modelo da Carta de Isenção.
 * Âncoras = placeholders LITERAIS do modelo novo (fonte da verdade: texto
 * literal colado pelo usuário, com as aspas CURVAS “ ” fazendo PARTE do
 * placeholder). A substituição remove as aspas JUNTO com o placeholder —
 * o resultado final sai SEM aspas. A 1ª âncora cobre as 2 ocorrências da
 * razão social (split/join global). Validado pelo teste
 * cartaIsencaoDocxAnchors.test.ts contra o modelo montado em memória.
 * Nada mais muda — todo o resto (inclusive "Lei nº 11.933 de 1008" preservado
 * como está, e o BLOCO FINAL DE ASSINATURAS) sai byte a byte do modelo.
 */
export const SUBSTITUICOES: Subst[] = [
  // razão social ×2 (cabeçalho sob "Ilmo," e corpo após "DECLARA à ")
  {
    de: '“Razão Social da Escola”',
    para: '[[CLIENTE]]',
  },
  // data: "São Paulo, “data de emissão”" → dd/mm/aaaa
  {
    de: '“data de emissão”',
    para: '[[DATA_DDMMAAAA]]',
  },
]

/** Data → "dd/mm/aaaa" (formato do modelo: "São Paulo, 19/06/2026"). */
export function formatDataDdMmAaaa(dateVal?: string | Date | null): string {
  let d = new Date()
  if (dateVal instanceof Date && !isNaN(dateVal.getTime())) d = dateVal
  else if (typeof dateVal === 'string' && dateVal.trim()) {
    const parsed = new Date(dateVal.trim())
    if (!isNaN(parsed.getTime())) d = parsed
  }
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d)
}

/**
 * Monta o mapa de substituições com os valores reais da fatura/cliente.
 * As âncoras (`de`) são os placeholders LITERAIS do modelo novo (aspas curvas
 * fazem parte deles) — validados pelo teste cartaIsencaoDocxAnchors.test.ts
 * contra o modelo montado em memória.
 */
function montarSubstituicoes(nomeTomador: string, dataDdMmAaaa: string): Subst[] {
  const vals: Record<string, string> = {
    CLIENTE: escapeXml(nomeTomador),
    DATA_DDMMAAAA: escapeXml(dataDdMmAaaa),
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
  // Modelo novo: TEXTO LITERAL do usuário, montado em memória (JSZip) — o
  // arquivo antigo de exemplo foi EXCLUÍDO do projeto e não pode voltar.
  // Assinatura do emissor = mesma fonte/método das propostas (assinatura_url
  // da empresa, fallback no PNG transparente oficial) — nunca o carimbo foto.
  // Assinatura do contador = assinatura_contador_url; vazio → asset padrão
  // (assinatura do Alexandre) — 'none' oculta; nunca o carimbo foto da empresa.
  // CARIMBO DA CONTABILIDADE (v0.0.707) = carimbo_contabilidade_url (data URL
  // PNG gravada em Configurações → Empresa), embutido sobre a linha do contador.
  const zip = await montarZipModeloCarta(
    options.company?.assinatura_url,
    options.company?.assinatura_contador_url,
    options.company?.carimbo_contabilidade_url,
  )
  const docPath = 'word/document.xml'
  const docFile = zip.file(docPath)
  if (!docFile) throw new Error('Modelo .docx inválido (sem word/document.xml).')

  const nomeTomador =
    options.nomeCliente?.trim() ||
    options.client?.nome_razao?.trim() ||
    options.invoice?.cliente_nome?.trim() ||
    ''
  let xml = await docFile.async('string')

  // Só os pontos permitidos mudam (razão social ×2 + data dd/mm/aaaa); TODO o
  // resto — inclusive o bloco final de assinaturas com empresa/contabilista/CRC
  // e o texto do modelo ("Lei nº 11.933 de 1008") — permanece byte a byte.
  for (const s of montarSubstituicoes(nomeTomador, formatDataDdMmAaaa(options.dataEmissao))) {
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

/**
 * Gera o .docx fill-in-place e dispara o download no navegador.
 * Substitui o antigo downloadCartaIsencaoPdf (PDF) nos call sites da UI,
 * com a mesma UX (mesmo botão, mesmo diálogo) — só o formato muda.
 */
export async function downloadCartaIsencaoDocx(options: CartaIsencaoDocxEntrada): Promise<void> {
  const { blob, nomeArquivo } = await gerarCartaIsencaoDocx(options)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
