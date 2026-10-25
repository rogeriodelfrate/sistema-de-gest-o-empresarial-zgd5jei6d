import React from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { ArrowLeft, Clock, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface EmBrevePageProps {
  title?: string
  description?: string
  backPath?: string
}

export default function EmBrevePage({
  title = 'Módulo em Configuração',
  description = 'Este módulo será configurado nas próximas etapas de evolução do sistema.',
  backPath = '/inicio',
}: EmBrevePageProps) {
  const navigate = useNavigate()
  const location = useLocation()

  // Determina título amigável conforme rota caso não venha nas props
  const resolvedTitle = (() => {
    if (title && title !== 'Módulo em Configuração') return title
    if (location.pathname.includes('projetos-obras')) return 'Projetos & Obras'
    if (location.pathname.includes('instaladores') || location.pathname.includes('instalacoes'))
      return 'Instaladores Parceiros'
    if (location.pathname.includes('controle-obras')) return 'Controle de Obras'
    if (location.pathname.includes('projetos')) return 'Projetos'
    return title
  })()

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col p-4">
      <header className="flex items-center gap-3 py-3 border-b border-slate-800">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => navigate(backPath)}
          className="text-slate-300 hover:text-white hover:bg-slate-800 gap-1.5 h-10 px-3"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="text-xs font-semibold">Voltar</span>
        </Button>
        <span className="text-xs font-bold text-teal-400 uppercase tracking-wider">RD Gestão</span>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center max-w-md mx-auto text-center px-4 py-12">
        <div className="h-16 w-16 rounded-2xl bg-teal-500/10 border border-teal-500/30 text-teal-400 flex items-center justify-center mb-5 shadow-lg">
          <Wrench className="h-8 w-8 animate-pulse" />
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-950/80 border border-teal-500/40 text-teal-300 text-xs font-mono font-semibold mb-3">
          <Clock className="h-3.5 w-3.5" />
          <span>Em breve</span>
        </div>

        <h1 className="text-2xl font-black text-white tracking-tight mb-2">{resolvedTitle}</h1>

        <p className="text-sm text-slate-400 leading-relaxed max-w-xs mb-8">
          {description} Nenhuma funcionalidade fictícia foi inserida. A tela entrará em operação
          assim que os parâmetros forem definidos.
        </p>

        <Button
          type="button"
          onClick={() => navigate(backPath)}
          className="w-full min-h-[50px] bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl text-sm"
        >
          Voltar ao Menu
        </Button>
      </main>
    </div>
  )
}
