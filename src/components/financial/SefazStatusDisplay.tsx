import React from 'react'
import { AlertCircle, AlertTriangle, Info } from 'lucide-react'

export interface ParsedSefazItem {
  codigo?: string
  mensagem: string
  correcao?: string
  tipo: 'aviso' | 'rejeicao'
}

/**
 * Analisa a mensagem ou array de erros retornado pela SEFAZ / Prefeitura / Focus NFe.
 * Separa em avisos informativos (não impeditivos, ex: código 1651, "Atenção!", "Alerta")
 * e rejeições impeditivas (ex: 313, 107, etc.).
 */
export function parseSefazMessages(raw: any): {
  avisos: ParsedSefazItem[]
  rejeicoes: ParsedSefazItem[]
  hasItems: boolean
  rawTextFallback?: string
} {
  const avisos: ParsedSefazItem[] = []
  const rejeicoes: ParsedSefazItem[] = []

  if (!raw) {
    return { avisos, rejeicoes, hasItems: false }
  }

  // Se já for um array ou objeto JSON serializado em string
  let parsed: any = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (
      (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
      (trimmed.startsWith('{') && trimmed.endsWith('}'))
    ) {
      try {
        parsed = JSON.parse(trimmed)
      } catch (_) {
        parsed = raw
      }
    }
  }

  function classifyItem(
    codigo: string | undefined,
    mensagem: string,
    correcao?: string,
  ): ParsedSefazItem {
    const codStr = String(codigo || '').trim()
    const msgStr = String(mensagem || '').trim()
    const msgLower = msgStr.toLowerCase()

    // Códigos de aviso conhecidos da Focus / SEFAZ / Prefeitura de SP / NFS-e Nacional
    // 1651: aviso informativo de IBS/CBS / Reforma Tributária (não bloqueante)
    const isAvisoCode =
      codStr === '1651' ||
      codStr === '1652' ||
      codStr === '1650' ||
      msgStr.includes('1651') ||
      msgLower.includes('ibs') ||
      msgLower.includes('cbs')
    const isAvisoText =
      msgLower.startsWith('atenção!') ||
      msgLower.startsWith('atencao!') ||
      msgLower.startsWith('alerta:') ||
      msgLower.startsWith('aviso:') ||
      msgLower.startsWith('informativo:') ||
      msgLower.includes('não bloqueia') ||
      msgLower.includes('nao bloqueia') ||
      msgLower.includes('informativo')

    const tipo: 'aviso' | 'rejeicao' = isAvisoCode || isAvisoText ? 'aviso' : 'rejeicao'
    return { codigo: codStr || undefined, mensagem: msgStr, correcao, tipo }
  }

  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (typeof item === 'string') {
        const classified = classifyItem(undefined, item)
        if (classified.tipo === 'aviso') avisos.push(classified)
        else rejeicoes.push(classified)
      } else if (item && typeof item === 'object') {
        const cod = item.codigo || item.codigo_sefaz || item.code
        const msg =
          item.mensagem || item.descricao || item.message || item.msg || JSON.stringify(item)
        const corr = item.correcao || item.sugestao
        const classified = classifyItem(cod, msg, corr)
        if (classified.tipo === 'aviso') avisos.push(classified)
        else rejeicoes.push(classified)
      }
    }
  } else if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.erros)) {
      return parseSefazMessages(parsed.erros)
    }
    const cod = parsed.codigo || parsed.codigo_sefaz || parsed.codigo_status
    const msg = parsed.mensagem_sefaz || parsed.mensagem || parsed.error || ''
    const corr = parsed.correcao
    if (msg || cod) {
      const classified = classifyItem(cod, msg, corr)
      if (classified.tipo === 'aviso') avisos.push(classified)
      else rejeicoes.push(classified)
    }
  } else if (typeof raw === 'string') {
    const text = raw.trim()
    // Pode conter códigos no formato "[Código SEFAZ 313] mensagem..." ou separar por ponto e vírgula
    const classified = classifyItem(undefined, text)
    if (classified.tipo === 'aviso') {
      avisos.push(classified)
    } else {
      rejeicoes.push(classified)
    }
  }

  const hasItems = avisos.length > 0 || rejeicoes.length > 0
  return {
    avisos,
    rejeicoes,
    hasItems,
    rawTextFallback: !hasItems && typeof raw === 'string' ? raw : undefined,
  }
}

interface SefazStatusDisplayProps {
  mensagemSefaz?: string | any
  codigo?: string | number
  mensagem?: string
  className?: string
  showTitle?: boolean
  /**
   * Quando a nota/fatura já está confirmada como autorizada no banco ou na SEFAZ,
   * este flag suprime qualquer falso alerta vermelho de rejeição SEFAZ.
   */
  isAutorizada?: boolean
}

/**
 * Sanitiza textos que contenham resíduos em inglês ou mensagens genéricas de fallback.
 */
function sanitizarMensagemFiscal(rawText: string): string {
  if (!rawText) return ''
  return rawText
    .replace(/\(Something went wrong\.?\)/gi, '')
    .replace(/Something went wrong\.?/gi, '')
    .trim()
}

/**
 * Componente compartilhado para exibição de retorno da SEFAZ/Prefeitura/Focus NFe
 * separando avisos informativos (azul/âmbar suave) de rejeições impeditivas (vermelho).
 * REGRA FISCAL: Se a nota está autorizada (isAutorizada=true), o componente NUNCA exibe
 * banner de rejeição vermelha — qualquer resíduo histórico é tratado no máximo como informativo neutro.
 */
export const SefazStatusDisplay: React.FC<SefazStatusDisplayProps> = ({
  mensagemSefaz,
  codigo,
  mensagem,
  className = '',
  showTitle = true,
  isAutorizada = false,
}) => {
  const contentToParse =
    mensagemSefaz ||
    (codigo || mensagem
      ? {
          codigo: codigo ? String(codigo) : undefined,
          mensagem: mensagem || '',
        }
      : null)

  if (!contentToParse) return null

  // Se a nota está canonicamente autorizada, nenhuma rejeição pode ser exibida
  if (isAutorizada) {
    return null
  }

  const parsed = parseSefazMessages(contentToParse)

  if (!parsed.hasItems && parsed.rawTextFallback) {
    const textoLimpo = sanitizarMensagemFiscal(parsed.rawTextFallback)
    if (!textoLimpo) return null

    return (
      <div
        className={`p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-900 ${className}`}
      >
        {showTitle && (
          <div className="flex items-center gap-1.5 font-bold mb-1 text-rose-950 text-xs">
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>Rejeição SEFAZ</span>
          </div>
        )}
        <p className="text-xs text-rose-800 leading-relaxed">{textoLimpo}</p>
      </div>
    )
  }

  return (
    <div className={`space-y-2 text-xs ${className}`}>
      {/* 1. Bloco de AVISO INFORMATIVO (não bloqueia) — Amarelo / Âmbar (ex: aviso 1651 IBS/CBS) */}
      {parsed.avisos.map((aviso, idx) => {
        const msgAviso = sanitizarMensagemFiscal(aviso.mensagem)
        if (!msgAviso) return null
        return (
          <div
            key={`aviso-${idx}`}
            className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-amber-950 space-y-1 shadow-2xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-amber-900 text-xs">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                {showTitle ? 'Aviso SEFAZ / NFS-e Nacional' : 'Aviso'}
              </span>
              <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-300 rounded-full">
                Informativo (não bloqueia)
              </span>
            </div>
            <div className="text-amber-900 leading-relaxed pl-5">
              {aviso.codigo && (
                <span className="font-mono font-bold text-amber-800 mr-1.5">[{aviso.codigo}]</span>
              )}
              <span>{msgAviso}</span>
              {aviso.correcao && (
                <p className="text-[11px] text-amber-800 mt-1 italic">Sugestão: {aviso.correcao}</p>
              )}
            </div>
          </div>
        )
      })}

      {/* 2. Bloco de REJEIÇÃO SEFAZ (impeditivo) — Vermelho */}
      {parsed.rejeicoes.map((rej, idx) => {
        const msgRej = sanitizarMensagemFiscal(rej.mensagem)
        if (!msgRej) return null
        return (
          <div
            key={`rej-${idx}`}
            className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-950 space-y-1 shadow-2xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-rose-900 text-xs">
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                {showTitle ? 'Rejeição SEFAZ / Prefeitura' : 'Rejeição'}
              </span>
              <span className="inline-block px-2 py-0.5 text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 rounded-full">
                Rejeição SEFAZ
              </span>
            </div>
            <div className="text-slate-800 leading-relaxed pl-5">
              {rej.codigo && (
                <span className="font-mono font-bold text-rose-700 mr-1.5">[{rej.codigo}]</span>
              )}
              <span>{msgRej}</span>
              {rej.correcao && (
                <p className="text-[11px] text-rose-700 mt-1">
                  <strong>Correção sugerida:</strong> {rej.correcao}
                </p>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
