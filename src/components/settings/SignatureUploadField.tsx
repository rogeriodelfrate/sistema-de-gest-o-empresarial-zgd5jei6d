/**
 * Campo de UPLOAD de assinatura para Configurações → Empresa.
 *
 * v0.0.706 — ACEITA QUALQUER IMAGEM (JPEG, WebP, screenshot do celular, HEIC do
 * iOS quando o navegador decodifica) além de PNG. Tudo é CONVERTIDO para PNG
 * via canvas antes de preencher o campo:
 *   • PNG com alpha real → transparência preservada (caminho antigo);
 *   • imagem OPACA (JPEG/screenshot/print com fundo branco) → o FUNDO BRANCO/
 *     próximo-de-branco vira ALPHA 0 (limiar BRANCO_LIMIAR), para a assinatura
 *     sair limpa sobre a linha no .docx da Carta de Isenção — o print do
 *     celular do contador (v0.0.705) era barrado pela validação IHDR e o
 *     carimbo não saía na carta; agora entra, limpo, sobre a linha.
 *
 * Histórico: os campos eram APENAS <Input> de TEXTO — a correção estrutural
 * (v0.0.703) trouxe o <input type="file"> com clique programático
 * (inputRef.current?.click()) e gravação como data URL em assinatura_url /
 * assinatura_contador_url, formato que RDDocumentLayout, a Carta de Isenção
 * (dataUrlParaBytes) e o PublicProposalApprovalPage já consomem.
 */
import React, { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Loader2, Upload } from 'lucide-react'

export const MIME_ACEITOS = 'image/png,image/jpeg,image/webp,image/*' as const

/** Limite do campo TEXT assinatura_url/assinatura_contador_url (migration 1784900000072). */
export const MAX_ASSINATURA_CHARS = 2000000

/** Largura máxima (px) usada na recompressão via canvas (alpha preservado). */
export const RECOMPRIMIR_MAX_LARGURA = 600

/**
 * Limiar de "branco" na remoção de fundo de imagens OPACAS (JPEG/screenshot):
 * canal de luminosidade >= LIMIAR (0-255) vira transparente. 242 deixa passar
 * sombras leves de digitalização (não come a assinatura) e corta o fundo
 * branco/cinza-claro de prints e fotos de papel.
 */
export const BRANCO_LIMIAR = 242

/** Mínimo de pixels não-brancos exigidos para o resultado não ser descartado. */
const MIN_PIXELS_TINTA = 12

export interface SignatureUploadFieldProps {
  /** Valor atual do campo (assinatura_url | assinatura_contador_url). */
  value: string
  /** Chamada com a data URL (data:image/png;base64,...) da imagem escolhida. */
  onChange: (dataUrl: string) => void
  /** Texto do botão (default: "Selecionar arquivo…"). */
  buttonLabel?: string
  /** Texto do botão quando a imagem JÁ está carregada (default: "Trocar assinatura"). */
  replaceLabel?: string
  /** Se true, mostra o botão "Limpar" (define o valor como 'none'). */
  allowClear?: boolean
  /** Texto do botão "Limpar" (default: "Limpar assinatura (oculta)"). */
  clearLabel?: string
  disabled?: boolean
}

/**
 * MIMES aceitos no campo (v0.0.706): qualquer imagem que o <img> do navegador
 * decodifique — PNG, JPEG, WebP, AVIF, HEIC (iOS 17+), screenshot do celular.
 * `image/*` no accept abre a galeria/câmera do celular direto em PNG/JPG.
 */
const MIMES_PADRAO = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/heic',
  'image/heif',
]

/** Valida se o File escolhido é uma imagem aceita (ou vem sem MIME — ex.: câmera). */
export function isArquivoImagemAceito(file: File): boolean {
  if (!file.type) return true // sem MIME (algumas câmeras/scan) → deixa o <img> julgar
  if (file.type.startsWith('image/')) return true
  // JPEG renomeado para .png chega com MIME vazio ou errado; o decodificador
  // (<img>) julga o CONTEÚDO, não a extensão.
  return /\.(png|jpe?g|webp|heic|heif|avif)$/i.test(file.name || '')
}

/** Valida se os bytes são de um PNG real (assinatura + IHDR), como antes. */
export function isPngBytes(bytes: Uint8Array): boolean {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  return bytes.length >= 24 && sig.every((b, i) => bytes[i] === b)
}

/**
 * Lê um File de imagem como data URL (Promise).
 * Exportado para reuso e para os testes (montagem em memória de um File).
 */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem.'))
    reader.readAsDataURL(file)
  })
}

/** Data URL (PNG ou não) → bytes brutos. null se não decodificar. */
export function dataUrlQualquerParaBytes(dataUrl: string): Uint8Array | null {
  const m = /^data:[^;,]*;base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim())
  if (!m) return null
  try {
    const bin = atob(m[1].replace(/\s+/g, ''))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return bytes
  } catch (_) {
    return null
  }
}

function carregarImagem(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('Falha ao decodificar a imagem (formato não suportado).'))
    el.src = src
  })
}

/**
 * Detecta se o PNG tem canal alpha REAL (algum pixel com alpha < 255) via
 * canvas — só PNG-24 RGBA costuma ter. `hasAlphaTag` é a leitura rápida do
 * byte de color-type do IHDR (6 = RGBA); a varredura de pixels é o critério
 * final para NÃO "clarificar" um PNG que já é transparente.
 */
async function pngTemAlphaReal(dataUrl: string): Promise<boolean> {
  try {
    const img = await carregarImagem(dataUrl)
    const c = document.createElement('canvas')
    const passo = Math.max(1, Math.round(Math.max(img.naturalWidth, img.naturalHeight) / 120))
    c.width = Math.max(1, Math.floor(img.naturalWidth / passo))
    c.height = Math.max(1, Math.floor(img.naturalHeight / passo))
    const ctx = c.getContext('2d')
    if (!ctx) return false
    ctx.drawImage(img, 0, 0, c.width, c.height)
    const d = ctx.getImageData(0, 0, c.width, c.height).data
    for (let i = 3; i < d.length; i += 4 * 7) {
      if (d[i] < 255) return true
    }
    return false
  } catch (_) {
    return false
  }
}

/**
 * Redimensiona/recomprime a imagem via canvas para no máximo `maxLargura` px,
 * reencodando como PNG — o canal alpha é PRESERVADO (fundo transparente
 * permanece transparente; requisto: a assinatura é impressa sobre a linha).
 * Exportado para testes/instrução de uso programático.
 */
export async function recomprimirImagemPreservandoAlpha(
  file: File,
  maxLargura: number = RECOMPRIMIR_MAX_LARGURA,
): Promise<string> {
  const dataUrl = await fileToDataUrl(file)
  const img = await carregarImagem(dataUrl)
  const escala = Math.min(1, maxLargura / Math.max(1, img.naturalWidth))
  const largura = Math.max(1, Math.round(img.naturalWidth * escala))
  const altura = Math.max(1, Math.round(img.naturalHeight * escala))
  const canvas = document.createElement('canvas')
  canvas.width = largura
  canvas.height = altura
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D indisponível neste dispositivo.')
  // SEM drawImage de fundo: o alpha original da assinatura é mantido
  ctx.drawImage(img, 0, 0, largura, altura)
  return canvas.toDataURL('image/png')
}

/**
 * Converte QUALQUER imagem (File) para data URL PNG de assinatura:
 *   1. PNG com alpha real → só recomprime (largura máx. 600 px, alpha mantido);
 *   2. imagem opaca (JPEG/WebP/print/screenshot de celular com fundo branco) →
 *      FUNDO BRANCO/PRÓXIMO-DE-BRANCO vira TRANSPARENTE (alpha 0), com
 *      anti-serrilhado nas bordas (alpha proporcional à distância do limiar);
 *   3. resultado sem tinta nenhuma (imagem toda branca) → erro claro.
 * A recompressão é SEMPRE aplicada (cap 600 px) — o campo TEXT aguenta, e o
 * tamanho da data URL fica previsível para o limite de 2.000.000 chars.
 */
export async function processarImagemAssinatura(
  file: File,
  maxLargura: number = RECOMPRIMIR_MAX_LARGURA,
): Promise<string> {
  const original = await fileToDataUrl(file)
  const img = await carregarImagem(original)

  const ePng = isPngBytes(dataUrlQualquerParaBytes(original) || new Uint8Array(0))
  if (ePng && (await pngTemAlphaReal(original))) {
    // PNG já transparente: caminho antigo — recomprime preservando alpha
    return recomprimirDataUrlPreservandoAlpha(original, img, maxLargura)
  }

  // JPEG/WebP/screenshot/print (ou PNG opaco): fundo branco → transparente
  const escala = Math.min(1, maxLargura / Math.max(1, img.naturalWidth))
  const largura = Math.max(1, Math.round(img.naturalWidth * escala))
  const altura = Math.max(1, Math.round(img.naturalHeight * escala))
  const canvas = document.createElement('canvas')
  canvas.width = largura
  canvas.height = altura
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas 2D indisponível neste dispositivo.')
  ctx.drawImage(img, 0, 0, largura, altura)
  const imgData = ctx.getImageData(0, 0, largura, altura)
  const d = imgData.data
  let tinta = 0
  const L = BRANCO_LIMIAR
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue // alpha já 0 (PNG com alpha parcialmente vazio)
    const r = d[i]
    const g = d[i + 1]
    const b = d[i + 2]
    const minCanal = Math.min(r, g, b)
    if (minCanal >= L) {
      d[i + 3] = 0 // branco/ quase-branco → transparente
    } else if (minCanal >= L - 14) {
      // borda anti-serrilhada: alpha proporcional à distância do limiar
      d[i + 3] = Math.round(d[i + 3] * ((L - minCanal) / 14))
      tinta++
    } else {
      tinta++
    }
  }
  if (tinta < MIN_PIXELS_TINTA) {
    throw new Error(
      'A imagem parece estar toda branca/sem conteúdo — não dá para extrair a assinatura. Tente uma foto/print mais nítido.',
    )
  }
  ctx.putImageData(imgData, 0, 0)
  return canvas.toDataURL('image/png')
}

/** Recompressão do PNG transparente a partir de uma data URL + <img> já carregada. */
async function recomprimirDataUrlPreservandoAlpha(
  dataUrl: string,
  img: HTMLImageElement,
  maxLargura: number,
): Promise<string> {
  const escala = Math.min(1, maxLargura / Math.max(1, img.naturalWidth))
  if (escala >= 1) return dataUrl // já pequena: usa como está (zero perda)
  const largura = Math.max(1, Math.round(img.naturalWidth * escala))
  const altura = Math.max(1, Math.round(img.naturalHeight * escala))
  const canvas = document.createElement('canvas')
  canvas.width = largura
  canvas.height = altura
  const ctx = canvas.getContext('2d')
  if (!ctx) return dataUrl
  ctx.drawImage(img, 0, 0, largura, altura)
  return canvas.toDataURL('image/png')
}

export const SignatureUploadField: React.FC<SignatureUploadFieldProps> = ({
  value,
  onChange,
  buttonLabel = 'Selecionar arquivo…',
  replaceLabel = 'Trocar assinatura',
  allowClear = false,
  clearLabel = 'Limpar assinatura (oculta)',
  disabled = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [loading, setLoading] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  /** ABRE O SELETOR DE ARQUIVOS DO SISTEMA (o coração da correção do bug). */
  const abrirSeletor = () => {
    if (disabled || loading) return
    inputRef.current?.click()
  }

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // permite re-selecionar o MESMO arquivo depois (reset do value)
    e.target.value = ''
    if (!file) return
    setErro(null)
    if (!isArquivoImagemAceito(file)) {
      setErro('Formato não aceito — envie uma imagem (PNG, JPG, WebP ou print/foto da assinatura).')
      return
    }
    setLoading(true)
    try {
      // v0.0.706: TODO formato é convertido para PNG (fundo branco de
      // JPEG/screenshot vira transparente; PNG com alpha só é recomprimido)
      const dataUrl = await processarImagemAssinatura(file)
      if (dataUrl.length > MAX_ASSINATURA_CHARS) {
        const kbOriginal = Math.round((file.size || dataUrl.length * 0.75) / 1024)
        setErro(
          `Arquivo muito grande (${kbOriginal} kb) — mesmo após a conversão a assinatura passou de ` +
            `${Math.round((MAX_ASSINATURA_CHARS * 3) / 4 / 1024)} kb. Tente uma imagem menor ou menos ` +
            `ampliada (o campo NÃO foi preenchido).`,
        )
        return
      }
      onChange(dataUrl)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Falha ao processar a imagem.')
    } finally {
      setLoading(false)
    }
  }

  const temImagem = !!value && value !== 'none'

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {/* input file ESCONDIDO — o seletor abre via programmatic click */}
        <input
          ref={inputRef}
          type="file"
          accept={MIME_ACEITOS}
          className="hidden"
          data-testid="signature-file-input"
          onChange={handleFile}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || loading}
          onClick={abrirSeletor}
          data-testid="signature-upload-button"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {temImagem && !loading ? replaceLabel : buttonLabel}
        </Button>
        {allowClear && temImagem && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || loading}
            onClick={() => onChange('none')}
          >
            {clearLabel}
          </Button>
        )}
      </div>
      {erro && (
        <p className="text-xs text-destructive" data-testid="signature-upload-error">
          {erro}
        </p>
      )}
    </div>
  )
}

export default SignatureUploadField
