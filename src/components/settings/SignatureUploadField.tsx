/**
 * Campo de UPLOAD de assinatura (PNG/JPG) para Configurações → Empresa.
 *
 * CAUSA DO BUG corrigido aqui: os campos "Assinatura Manuscrita Oficial" e
 * "Assinatura do Contador" eram APENAS <Input> de TEXTO — não existia
 * <input type="file"> em lugar nenhum, então o seletor de arquivos do sistema
 * nunca abria (nem para o emissor/Rogério, nem para o contador).
 *
 * Correção estrutural (vale para os 2 campos, mesmo mecanismo):
 *   1. ref para um <input type="file" accept="image/png,image/jpeg" hidden>;
 *   2. clicar no botão chama inputRef.current?.click() → o seletor abre;
 *   3. ao escolher o arquivo, lê como data URL (FileReader) e chama
 *      onChange(dataUrl) — o campo correspondente (assinatura_url /
 *      assinatura_contador_url de company_settings) é preenchido com a data
 *      URL, que é o MESMO formato que o RDDocumentLayout/ServiceOrderDocument
 *      Layout, a Carta de Isenção (.docx — fetch de data URL funciona) e o
 *      PublicProposalApprovalPage já sabem exibir/embutir (data: → src direto).
 *
 * v0.0.703 — VALIDAÇÃO DE TAMANHO ANTES DO SALVAR: os campos TEXT tinham max
 * 5000 (ampliado para 2.000.000 na migration 1784900000072). Antes de preencher
 * o campo, a data URL é conferida contra MAX_ASSINATURA_CHARS:
 *   • cabe → usada direto (sem recompressão: zero risco de perda);
 *   • PNG que não cabe → recomprimida via canvas (largura máx.
 *     RECOMPRIMIR_MAX_LARGURA px) PRESERVANDO TRANSPARÊNCIA (alpha do PNG é
 *     mantido — a assinatura sai sobre a linha no documento; fundo NUNCA vira
 *     branco) e validada de novo;
 *   • ainda assim maior que o limite → o campo NÃO é preenchido e aparece a
 *     mensagem "Arquivo muito grande — use um PNG de até X kb" SOBRE o botão,
 *     antes de qualquer save.
 */
import React, { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Loader2, Upload } from 'lucide-react'

export const MIME_ACEITOS = 'image/png,image/jpeg' as const

/** Limite do campo TEXT assinatura_url/assinatura_contador_url (migration 1784900000072). */
export const MAX_ASSINATURA_CHARS = 2000000

/** Largura máxima (px) usada na recompressão de PNGs grandes via canvas. */
export const RECOMPRIMIR_MAX_LARGURA = 600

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

const MIMES_PADRAO = ['image/png', 'image/jpeg']

/** Valida se o File escolhido é PNG/JPG (aceito no campo). */
export function isArquivoImagemAceito(file: File): boolean {
  return MIMES_PADRAO.includes(file.type)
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
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('Falha ao decodificar a imagem.'))
    el.src = dataUrl
  })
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
      setErro('Formato não aceito — use um PNG (preferível) ou JPG.')
      return
    }
    setLoading(true)
    try {
      const original = await fileToDataUrl(file)
      let dataUrl = original
      if (original.length > MAX_ASSINATURA_CHARS && file.type === 'image/png') {
        // PNG grande: recomprime (max 600px, alpha preservado) e valida de novo
        try {
          dataUrl = await recomprimirImagemPreservandoAlpha(file)
        } catch {
          dataUrl = original
        }
      }
      if (dataUrl.length > MAX_ASSINATURA_CHARS) {
        const kbOriginal = Math.round((file.size || original.length * 0.75) / 1024)
        setErro(
          `Arquivo muito grande (${kbOriginal} kb) — use um PNG de assinatura de até ` +
            `${Math.round((MAX_ASSINATURA_CHARS * 3) / 4 / 1024)} kb ` +
            `(aprox. 600 px de largura). O campo NÃO foi preenchido.`,
        )
        return
      }
      onChange(dataUrl)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Falha ao ler o arquivo de imagem.')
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
