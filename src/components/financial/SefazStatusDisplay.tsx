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

    // Códigos de aviso conhecidos da Focus / SEFAZ / Prefeitura de SP
    // 1651: código comum de alerta / informativo em prefeituras
    const isAvisoCode = codStr === '1651' || codStr === '1652' || codStr === '1650'
    const isAvisoText =
      msgLower.startsWith('atenção!') ||
      msgLower.startsWith('atencao!') ||
      msgLower.startsWith('alerta:') ||
      msgLower.startsWith('aviso:') ||
      msgLower.startsWith('informativo:') ||
      msgLower.includes('não bloqueia') ||
      msgLower.includes('nao bloqueia')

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
  className?: string
  showTitle?: boolean
}

/**
 * Componente compartilhado para exibição de retorno da SEFAZ/Prefeitura/Focus NFe
 * separando avisos informativos (azul/âmbar suave) de rejeições impeditivas (vermelho).
 */
export const SefazStatusDisplay: React.FC<SefazStatusDisplayProps> = ({
  mensagemSefaz,
  className = '',
  showTitle = true,
}) => {
  if (!mensagemSefaz) return null

  const parsed = parseSefazMessages(mensagemSefaz)

  if (!parsed.hasItems && parsed.rawTextFallback) {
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
        <p className="text-xs text-rose-800 leading-relaxed">{parsed.rawTextFallback}</p>
      </div>
    )
  }

  return (
    <div className={`space-y-2 text-xs ${className}`}>
      {/* 1. Bloco de AVISO INFORMATIVO (não bloqueia) — Azul / Âmbar suave */}
      {parsed.avisos.map((aviso, idx) => (
        <div
          key={`aviso-${idx}`}
          className="p-3 bg-sky-50/80 border border-sky-200/90 rounded-lg text-sky-950 space-y-1 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-sky-900 text-xs">
              <Info className="h-4 w-4 text-sky-600 shrink-0" />
              {showTitle ? 'Aviso da SEFAZ / Prefeitura' : 'Aviso'}
            </span>
            <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-sky-100 text-sky-800 border border-sky-300 rounded-full">
              Aviso Informativo (não bloqueia)
            </span>
          </div>
          <div className="text-slate-700 leading-relaxed pl-5">
            {aviso.codigo && (
              <span className="font-mono font-bold text-sky-800 mr-1.5">[{aviso.codigo}]</span>
            )}
            <span>{aviso.mensagem}</span>
            {aviso.correcao && (
              <p className="text-[11px] text-sky-700 mt-1 italic">Sugestão: {aviso.correcao}</p>
            )}
          </div>
        </div>
      ))}

      {/* 2. Bloco de REJEIÇÃO SEFAZ (impeditivo) — Vermelho */}
      {parsed.rejeicoes.map((rej, idx) => (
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
            <span>{rej.mensagem}</span>
            {rej.correcao && (
              <p className="text-[11px] text-rose-700 mt-1">
                <strong>Correção sugerida:</strong> {rej.correcao}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
