// ————————————————————————————————————————————————————————————————
// Leitor de QR Code de NFC-e (despesas + abastecimento — v0.0.923+).
// A foto do cupom é escaneada LOCALMENTE no navegador (html5-qrcode/zxing)
// em várias escalas da imagem, e o payload do QR é parseado nos dois
// leiautes oficiais do QR de NFC-e:
//   v1/URL:    https://...Consulta?p=chave44&vTPag=...&dEmi=...
//   v2/v3:     ...p=chave44|2|1|166.17|20261206113406|42728534000189|...
// A chave de acesso tem 44 dígitos e o MODELO 65 fica nas posições 21-22
// (índices 20-21) — as duas primeiras são o código da UF (ex.: 35 = SP).
// Correção v0.0.957: o parser antigo exigia chave começando com "65"
// (REGEX /^65\d{42}$/), o que rejeita TODA chave real de NFC-e.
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
  | {
      tipo: 'nenhum'
      /** Motivo real da falha, para a mensagem na tela:
       * 'sem-qr' = nenhum QR legível na foto; 'erro' = falha ao processar. */
      motivo?: 'sem-qr' | 'erro'
    }

/** Chave de NFC-e: 44 dígitos com o modelo 65 nas posições 21-22.
 * (UF nas posições 1-2, AAMM em 3-6, CNPJ em 7-20, modelo em 21-22.) */
function ehChaveNfce(chave: string): boolean {
  return /^\d{44}$/.test(chave) && chave.slice(20, 22) === '65'
}

/** Extrai a chave de 44 dígitos de um texto. NF-e modelo 55 fica FORA —
 * decisão do usuário: o QR da NF-e só tem a chave, sem valor/data. */
export function extrairChave44(texto: string): string | null {
  const candidatas = texto.match(/\d{44}/g) ?? []
  for (const c of candidatas) {
    if (ehChaveNfce(c)) return c
  }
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

/** Converte campo dhEmi do leiaute posicional (ISO com T ou AAAAMMDD[HHMMSS])
 * em AAAA-MM-DD. Exige ano 20xx para não confundir com a chave (AAMM nela). */
function dataDeCampoPosicional(seg: string): string {
  if (/^20\d{2}-\d{2}-\d{2}/.test(seg)) return seg.slice(0, 10)
  const m = seg.match(/^(20\d{2})(\d{2})(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return ''
}

/** Valor numérico plausível de campo posicional ("166.17" → 166.17). */
function valorDeCampoPosicional(seg: string): number | null {
  if (!/^\d{1,9}([.,]\d{1,2})?$/.test(seg)) return null
  const v = Number(seg.replace(',', '.'))
  return isFinite(v) && v > 0 ? v : null
}

/** CNPJ do campo posicional — vem com OU sem máscara ("42.728.534/0001-89"
 * ou "42728534000189"). Devolve 14 dígitos ou '' (nunca inventa). */
function cnpjDeCampoPosicional(seg: string): string {
  const d = seg.replace(/\D/g, '')
  return d.length === 14 ? d : ''
}

/** Decodifica o parâmetro dhEmi do leiaute v100 da URL do QR (Manual de
 * Padrões Técnicos do DANFE NFC-e e QR Code): a data/hora de emissão vem em
 * HEXADECIMAL ASCII — ex. "323032362d31322d30365431…" = "2026-12-06T1…".
 * Devolve AAAA-MM-DD, ou '' se não for hex válido (nunca inventa). */
function dataDeHexDhEmi(seg: string): string {
  if (!/^[0-9a-fA-F]+$/.test(seg) || seg.length < 16 || seg.length % 2 !== 0) return ''
  let texto = ''
  for (let i = 0; i < seg.length; i += 2) {
    texto += String.fromCharCode(parseInt(seg.slice(i, i + 2), 16))
  }
  return normalizarDataQr(texto)
}

/** Diagnóstico do leiaute que o QR trouxe — vai no aviso de leitura parcial
 * para a usuária saber o QUE veio (nunca inventa valor/data):
 *   'completo'      → valor E data extraídos (leiaute suportado).
 *   'apenas-chave'  → só a chave de acesso (QR on-line sem valor/data).
 *   'sem-data'      → valor lido, mas data ausente no leiaute (QR v3 off-line
 *                     traz só o DIA; CPF do consumidor vem antes do CNPJ). */
export function tipoLeituraQr(dados: DadosNotaQr): 'completo' | 'apenas-chave' | 'sem-data' {
  if (dados.valorTotal !== null && dados.dataEmissao) return 'completo'
  if (dados.valorTotal === null && !dados.dataEmissao) return 'apenas-chave'
  return 'sem-data'
}

/** Leitura PARCIAL: o QR não trouxe valor nem data — preenchimento manual
 * necessário. As telas usam isto para exibir o aviso âmbar. */
export function leituraParcial(dados: DadosNotaQr): boolean {
  return tipoLeituraQr(dados) !== 'completo'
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
 * Leiautes tratados (Manual de Padrões Técnicos do DANFE NFC-e e QR Code +
 * NT 2025.001 — QR Code versão 3):
 *   v100 (URL nomeada):  …?chNFe=…&nVersao=100&tpAmb=…&cDest=…&
 *                        dhEmi=<data em HEX ASCII>&vNF=…&vICMS=…&digVal=…
 *   v2/v3 posicional:    chave|versão|ambiente|vTotal|dhEmi|CNPJ|CPF|…
 *   v3 (NT 2025.001):    on-line  chave|3|tpAmb
 *                        off-line chave|3|tpAmb|dia|vNF|tp_idDest|cDest|assinatura
 * Correção v0.0.958 (bug "só puxou o CNPJ"): o payload REAL do SEFAZ-SP traz
 * a versão com DOIS dígitos ("|02|") e o CNPJ PONTUADO ("42.728.534/0001-89");
 * o parser antigo exigia versão de 1 dígito e CNPJ sem máscara — descartava
 * valor/data/cnpj posicionais e sobrava só o CNPJ da chave.
 * Correção v0.0.959 (bug "leitura traz somente o CNPJ"): o QR de consulta
 * pela chave do SEFAZ-SP usa o leiaute v100 com parâmetros nomeados — o
 * dhEmi vem em HEXADECIMAL ASCII e o cDest nem sempre coincide com o CNPJ
 * do emitente; o parser não decodificava o hex nem lia o vNF nomeado. */
export function parseQrNfce(texto: string): LeituraQrResultado {
  if (!texto || !texto.trim()) return { tipo: 'nenhum' }
  const t = texto.trim()

  const chave = extrairChave44(t)
  if (!chave) return { tipo: 'outro', texto: t }

  // — Pares nomeados (leiaute v1/URL): separadores variam (| & ; ?). —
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

  // — Leiaute posicional v2/v3: campos na posição fixa após a chave. —
  const partes = t.split('|').map((p) => p.trim())
  const idxChave = partes.findIndex((p) => p.includes(chave))
  let valorPos: number | null = null
  let dataPos = ''
  let cnpjPos = ''
  if (idxChave >= 0) {
    const seg = (i: number) => partes[idxChave + i] ?? ''
    // Versão "3" (NT 2025.001) com campos extras: off-line é
    // chave|3|tpAmb|dia|vNF|tp_idDest|cDest|assinatura (8 partes) — o dia
    // vem antes do valor. On-line (3 partes) não tem valor/data: vazio.
    if (/^3$/.test(seg(1)) && /^[12]$/.test(seg(2))) {
      // [3] dia da emissão (01-31, 2 dígitos), [4] vNF, [5] tp_idDest (1|2|3
      // ou vazio quando não identificado), [6] cDest (CNPJ/CPF do consumidor).
      const dia = seg(3)
      if (/^(0[1-9]|[12]\d|3[01])$/.test(dia)) {
        valorPos = valorDeCampoPosicional(seg(4))
        cnpjPos = cnpjDeCampoPosicional(seg(6))
      }
      // dia + vNF SEM a posição de tipo de documento (cDest direto em [5],
      // formato antigo de contingência SP) também é aceito.
      else if (valorDeCampoPosicional(seg(4)) !== null) {
        valorPos = valorDeCampoPosicional(seg(4))
        cnpjPos = cnpjDeCampoPosicional(seg(5))
      }
    }
    // Confirma o leiaute: [1] versão (1 OU 2 dígitos — o SEFAZ-SP real traz
    // "02"), [2] ambiente (1|2).
    else if (/^\d{1,2}$/.test(seg(1)) && /^[12]$/.test(seg(2))) {
      valorPos = valorDeCampoPosicional(seg(3))
      dataPos = dataDeCampoPosicional(seg(4))
      cnpjPos = cnpjDeCampoPosicional(seg(5))
      // seg(5) com 11 dígitos seria o CPF do consumidor — ignorado.
    }
  }

  // CNPJ: par nomeado (cDest/cnpj do leiaute v100), campo posicional OU
  // posições 7..20 da chave (CNPJ do emitente — a última opção).
  let cnpj = ler('cnpj', 'cnpjemi', 'cnpjemit', 'cdest')
  if (!/^\d{14}$/.test(cnpj)) cnpj = cnpjPos
  if (!/^\d{14}$/.test(cnpj)) cnpj = chave.slice(6, 20)

  // Data: dhEmi do leiaute v100 (em HEX ASCII — dataDeHexDhEmi decodifica);
  // nomes de data legados (ISO/dd-mm); campo posicional; fallback no texto.
  const dhEmiBruto = ler('dhemi')
  let dataEmissao = dataDeHexDhEmi(dhEmiBruto)
  if (!dataEmissao) dataEmissao = normalizarDataQr(dhEmiBruto)
  if (!dataEmissao)
    dataEmissao = normalizarDataQr(
      ler('dhemiss', 'dhdemiss', 'dhemis', 'dhdemi', 'demi', 'ddemi', 'dataemissao', 'data'),
    )
  if (!dataEmissao) dataEmissao = dataPos
  if (!dataEmissao) {
    const isoNoTexto = t.match(/(\d{4}-\d{2}-\d{2})/)
    if (isoNoTexto) dataEmissao = isoNoTexto[1]
  }
  if (!dataEmissao) {
    const brNoTexto = t.match(/(\d{2}\/\d{2}\/\d{4})/)
    if (brNoTexto) dataEmissao = normalizarDataQr(brNoTexto[1])
  }
  if (!dataEmissao) {
    // Fallback AAAAMMDD compacto, só em segmentos que NÃO são a chave
    // (a chave contém AAMM nas posições 3-6 — não pode virar data).
    for (const p of partes) {
      if (!p.includes(chave)) {
        const d = dataDeCampoPosicional(p)
        if (d) {
          dataEmissao = d
          break
        }
      }
    }
  }

  // Valor: vTPag (total pago) ou vNF (total da nota) ou campo posicional.
  // nDen/nNF é NUMERO da nota, nunca valor — não entra.
  let valorTotal = numeroPositivo(ler('vtpag', 'vtpagto', 'vnf'))
  if (valorTotal === null) valorTotal = valorPos
  if (valorTotal === null) {
    const m = t.match(/v(?:tpag|pagto|nf)=(\d+(?:[.,]\d{1,2})?)/i)
    if (m) valorTotal = numeroPositivo(m[1])
  }

  return { tipo: 'nfce', dados: { chave, cnpj, dataEmissao, valorTotal } }
}

// ————————————————————————————————————————————————————————————————
// Decodificação da imagem — multi-escala. A foto do cupom (1600px) muitas
// vezes não decodifica de primeira: QR pequeno no cupom inteiro OU QR
// gigante na foto de perto OU baixo contraste do papel térmico. Tentamos
// a original e variantes redimensionadas/binarizadas no mesmo motor.
// ————————————————————————————————————————————————————————————————

function carregarImagem(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('imagem ilegivel'))
    img.src = url
  })
}

function canvasParaBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('falha ao serializar canvas'))),
      'image/jpeg',
      0.92,
    )
  })
}

/** Binarização suave por luminância (cupom térmico com sombra/brilho). */
function binarizar(dados: Uint8ClampedArray): void {
  for (let i = 0; i < dados.length; i += 4) {
    const l = 0.299 * dados[i] + 0.587 * dados[i + 1] + 0.114 * dados[i + 2]
    const v = l < 110 ? 0 : l > 170 ? 255 : Math.round(((l - 110) * 255) / 60)
    dados[i] = dados[i + 1] = dados[i + 2] = v
  }
}

async function prepararTentativas(src: File | Blob | string): Promise<Blob[]> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src)
  let img: HTMLImageElement
  try {
    img = await carregarImagem(url)
  } finally {
    if (typeof src !== 'string') URL.revokeObjectURL(url)
  }

  const w0 = img.naturalWidth
  const h0 = img.naturalHeight
  const tentativas: Blob[] = []
  if (!w0 || !h0) return tentativas

  const desenhar = (w: number, h: number, filtro?: (d: Uint8ClampedArray) => void) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, w, h)
    if (filtro) {
      const dados = ctx.getImageData(0, 0, w, h)
      filtro(dados.data)
      ctx.putImageData(dados, 0, 0)
    }
    return canvas
  }
  const addBlob = async (c: HTMLCanvasElement | null) => {
    if (c) {
      try {
        tentativas.push(await canvasParaBlob(c))
      } catch {
        // canvas indisponível — segue com as tentativas anteriores
      }
    }
  }

  // 1) original (redesenhada: normaliza orientação/formato)
  await addBlob(desenhar(w0, h0))
  // 2) ~1000px — QR grande (foto de perto) lê melhor menor
  const alvoMedio = 1000
  if (w0 > alvoMedio * 1.3) {
    await addBlob(desenhar(alvoMedio, Math.round((h0 * alvoMedio) / w0)))
  }
  // 3) ~600px — cupom inteiro com QR pequeno
  const alvoPequeno = 600
  if (w0 > alvoPequeno * 1.3) {
    await addBlob(desenhar(alvoPequeno, Math.round((h0 * alvoPequeno) / w0)))
  }
  // 4) binarizada — papel térmico com pouco contraste
  const wBin = Math.min(w0, 1200)
  await addBlob(desenhar(wBin, Math.round((h0 * wBin) / w0), binarizar))

  return tentativas
}

/** Decodifica o primeiro QR de uma imagem local (File/Blob/data URL),
 * 100% no navegador via html5-qrcode (zxing), em várias escalas — sem
 * serviço externo. Devolve '' quando nenhum QR é encontrado na imagem. */
export async function lerQrDeImagem(src: File | Blob | string): Promise<string> {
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
      const tentativas = await prepararTentativas(src)
      for (const blob of tentativas) {
        try {
          const arquivoFile = new File([blob], 'cupom.jpg', { type: blob.type || 'image/jpeg' })
          const resultado = await scanner.scanFileV2(arquivoFile, false)
          const texto = typeof resultado === 'string' ? resultado : (resultado?.decodedText ?? '')
          if (texto.trim()) return texto.trim()
        } catch {
          // Esta tentativa não encontrou QR — prova a próxima escala.
        }
      }
      return ''
    } finally {
      try {
        scanner.clear()
      } catch {
        // nada a limpar — elemento nunca exibido
      }
    }
  } catch {
    // Erro no pipeline (imagem ilegível / canvas indisponível) — não é erro
    // fatal: o fluxo segue com digitação manual e a foto permanece anexada.
    return ''
  } finally {
    el.remove()
  }
}

/** Fluxo completo p/ foto de cupom: decodifica o QR e parseia como NFC-e.
 * - 'nfce'  → dados extraídos (o que o QR trouxer; resto fica para digitar)
 * - 'outro' → achou QR mas não é NFC-e (ex.: NF-e modelo 55, link qualquer)
 * - 'nenhum' → nenhum QR encontrado na foto (motivo: 'sem-qr' | 'erro') */
export async function lerDadosNfceDeImagem(src: File | Blob | string): Promise<LeituraQrResultado> {
  let texto = ''
  try {
    texto = await lerQrDeImagem(src)
  } catch {
    texto = ''
  }
  if (!texto) return { tipo: 'nenhum', motivo: 'sem-qr' }
  return parseQrNfce(texto)
}
