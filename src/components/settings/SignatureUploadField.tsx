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
 * Sem migração: assinatura_url / assinatura_contador_url já existem como
 * campos TEXT em company_settings e aceitam a data URL.
 */
import React, { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Loader2, Upload } from 'lucide-react'

export const MIME_ACEITOS = 'image/png,image/jpeg' as const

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
    if (!isArquivoImagemAceito(file)) return
    setLoading(true)
    try {
      onChange(await fileToDataUrl(file))
    } finally {
      setLoading(false)
    }
  }

  const temImagem = !!value && value !== 'none'

  return (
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
  )
}

export default SignatureUploadField
