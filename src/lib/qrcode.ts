// ————————————————————————————————————————————————————————————————
// Leitor de QR Code de NFC-e (Rodada 1 de 3 — Núcleo + Despesas).
// Substitui a leitura por IA de fotos: a foto do cupom é escaneada
// LOCALMENTE no navegador/PWA (html5-qrcode, mesmo motor do
// BarcodeScannerModal — sem serviço de IA, sem custo) e o payload do QR
// é parseado para extrair chave, CNPJ, data e valor.
// Módulo reutilizável: a Rodada 2 (abastecimento) usa este mesmo arquivo.
// ————————————————————————————————————————————————————————————————

import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'

export interface DadosNotaQr {
  /** Chave de acesso de 44 dígitos (NFC-e, modelo 65). */
  chave: string
  /** CNPJ do emitente, 14 dígitos. */
  cnpj: string
  /** Data de emissão em AAAA-MM-DD, se o QR trouxer (senão ''). */
  dataEmissao: string
  /** Valor total da nota, se o QR trouxer (senão null). */
  valorTotal: number | null
}

export type LeituraQrResultado =
  | { tipo: 'nfce'; dados: DadosNotaQr }
  | { tipo: 'outro'; texto: string }
  | { tipo: 'nenhum' }

/** Chave de acesso de NFC-e: 44 dígitos começando com "65" (modelo 65).
 * Posições 2..15 da chave são o CNPJ do emitente. */
const REGEX_CHAVE_NFCE = /^65\d{42}$/

/** Extrai a chave de 44 dígitos de um texto. NF-e modelo 55 fica FORA —
 * decisão do usuário: o QR da NF-e só tem a chave, sem valor/data. */
export function extrairChave44(texto: string): string | null {
  const m = texto.match(/\d{44}/)
  if (!m) return null
  if (REGEX_CHAVE_NFCE.test(m[0])) return m[0]
  return null
}

/** Converte AAAA-MM-DD…, dhEmi ISO ou dd/mm/aaaa em AAAA-MM-DD ('' se nada). */
export function normalizarDataQr(raw: string): string {
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (br) return `${br[3]}-${br[2]}-${br[1]}`
  return ''
}

/** Formata CNPJ de 14 dígitos em 00.000.000/0000-00 (para exibição). */
export function formatarCnpj(cnpj: string): string {
  const d = cnpj.replace(/\D/g, '')
  if (d.length !== 14) return cnpj
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
}

function numeroPositivo(valor: string): number | null {
  if (!valor) return null
  const v = Number(valor.replace(',', '.'))
  if (!isFinite(v) || v <= 0) return null
  return v
}

/** Parse do payload do QR da NFC-e: extrai o que o QR trouxer. Campos
 * ausentes ficam '' / null para digitação manual (nunca inventar valor).
 * O QR de NFC-e típico é:
 *   https://dfe-portal.svrs.rs.gov.br/NFCe/Consulta?p=chave44|vTPag=12.50|dEmi=2026-12-04|cnpj=... */
export function parseQrNfce(texto: string): LeituraQrResultado {
  if (!texto || !texto.trim()) return { tipo: 'nenhum' }
  const t = texto.trim()

  const chave = extrairChave44(t)
  if (!chave) return { tipo: 'outro', texto: t }

  // Separadores variam por emissor (| & ; ?). Coleta os pares k=v onde houver.
  const pares = new Map<string, string>()
  for (const pedaco of t.split(/[|&;?]/)) {
    const eq = pedaco.indexOf('=')
    if (eq <= 0) continue
    const k = pedaco.slice(0, eq).trim().toLowerCase()
    const v = pedaco.slice(eq + 1).trim()
    if (k && v && !pares.has(k)) pares.set(k, v)
  }
  const ler = (...nomes: string[]): string => {
    for (const n of nomes) {
      const v = pares.get(n.toLowerCase())
      if (v) return v
    }
    return ''
  }

  // CNPJ: par nomeado OU posições 2..15 da chave (sempre presentes nela).
  let cnpj = ler('cnpj', 'cnpjemi', 'cnpjemit')
  if (!/^\d{14}$/.test(cnpj)) cnpj = chave.slice(2, 16)

  // Data: dhEmi/dEmi (ISO) ou dd/mm/aaaa; fallback: ISO embutido no texto.
  let dataEmissao = normalizarDataQr(
    ler('dhemiss', 'dhdemiss', 'dhemis', 'dhdemi', 'demi', 'ddemi', 'dataemissao', 'data'),
  )
  if (!dataEmissao) {
    const isoNoTexto = t.match(/(\d{4}-\d{2}-\d{2})/)
    if (isoNoTexto) dataEmissao = isoNoTexto[1]
  }
  if (!dataEmissao) {
    const brNoTexto = t.match(/(\d{2}\/\d{2}\/\d{4})/)
    if (brNoTexto) dataEmissao = normalizarDataQr(brNoTexto[1])
  }

  // Valor: vTPag (total pago) ou vNF (total da nota). nDen/nNF é NUMERO da
  // nota, nunca valor — não entra. Fallback: regex direto no texto.
  let valorTotal = numeroPositivo(ler('vtpag', 'vtpagto', 'vnf'))
  if (valorTotal === null) {
    const m = t.match(/v(?:tpag|pagto|nf)=(\d+(?:[.,]\d{1,2})?)/i)
    if (m) valorTotal = numeroPositivo(m[1])
  }

  return { tipo: 'nfce', dados: { chave, cnpj, dataEmissao, valorTotal } }
}

/** Decodifica o primeiro QR de uma imagem local (File/Blob/data URL),
 * 100% no navegador via html5-qrcode (zxing) — sem serviço externo.
 * Devolve '' quando nenhum QR é encontrado na imagem. */
export async function lerQrDeImagem(src: File | Blob | string): Promise<string> {
  const arquivo = typeof src === 'string' ? await (await fetch(src)).blob() : src
  const el = document.createElement('div')
  el.id = 'leitor-qr-imagem-container'
  el.style.display = 'none'
  document.body.appendChild(el)
  try {
    const scanner = new Html5Qrcode(el.id, {
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      verbose: false,
    })
    try {
      const arquivoFile = new File([arquivo], 'cupom.jpg', { type: arquivo.type || 'image/jpeg' })
      const resultado = await scanner.scanFileV2(arquivoFile, false)
      const texto = typeof resultado === 'string' ? resultado : (resultado?.decodedText ?? '')
      return texto.trim()
    } finally {
      try {
        scanner.clear()
      } catch {
        // nada a limpar — elemento nunca exibido
      }
    }
  } catch {
    // QR não encontrado / imagem ilegível — não é erro: fluxo segue manual.
    return ''
  } finally {
    el.remove()
  }
}

/** Fluxo completo p/ foto de cupom: decodifica o QR e parseia como NFC-e.
 * - 'nfce'  → dados extraídos (o que o QR trouxer; resto fica para digitar)
 * - 'outro' → achou QR mas não é NFC-e (ex.: NF-e modelo 55, link qualquer)
 * - 'nenhum' → nenhum QR encontrado na foto */
export async function lerDadosNfceDeImagem(src: File | Blob | string): Promise<LeituraQrResultado> {
  const texto = await lerQrDeImagem(src)
  if (!texto) return { tipo: 'nenhum' }
  return parseQrNfce(texto)
}
