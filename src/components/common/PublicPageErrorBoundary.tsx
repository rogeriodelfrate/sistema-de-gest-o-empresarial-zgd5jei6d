// src/components/common/PublicPageErrorBoundary.tsx
// ErrorBoundary estrutural para PÁGINAS PÚBLICAS (termo LGPD, aprovação de proposta, canal LGPD).
//
// Problema corrigido: qualquer exceção de render em página pública derrubava a árvore React
// inteira e o cliente (sem login, celular) via TELA BRANCA, sem qualquer mensagem.
// Este boundary garante que o destinatário SEMPRE vê uma mensagem clara + botão de retry,
// mesmo se um campo indefinido quebrar a renderização do conteúdo do termo.

import React from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface Props {
  children: React.ReactNode
  /** Rótulo exibido no cabeçalho da mensagem de erro (ex.: "Termo de Responsabilidade LGPD") */
  label?: string
}

interface State {
  hasError: boolean
}

export class PublicPageErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: unknown) {
    // Log no console para diagnóstico remoto (visível em adb logcat / Sentry futuro)
    console.error('[PublicPageErrorBoundary] Erro de render em página pública:', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-red-200 rounded-xl shadow-lg p-6 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-full bg-red-50 border border-red-200 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6 text-red-500" />
            </div>
            <h1 className="text-lg font-bold text-slate-800">
              Não foi possível exibir {this.props.label || 'esta página'}
            </h1>
            <p className="text-sm text-slate-600">
              Ocorreu um erro inesperado ao abrir o conteúdo. Isso pode ter sido causado por uma
              instabilidade momentânea — tente recarregar a página.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 active:scale-[0.98] transition-transform"
            >
              <RotateCcw className="w-4 h-4" />
              Recarregar página
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export default PublicPageErrorBoundary
