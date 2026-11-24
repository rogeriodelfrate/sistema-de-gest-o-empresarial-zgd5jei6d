import React, { useCallback, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  MENSAGEM_VINCULO_INDISPONIVEL,
  type DespesaCriacaoResultado,
} from '@/services/despesasCampoService'

// ————————————————————————————————————————————————————————————————
// Quadro de vínculo indisponível — regra do usuário (v0.0.795):
// mensagem EXATA em quadro/modal com botão OK; ao confirmar OK o
// procedimento é encerrado SEM finalizar (a despesa fica salva como
// pendente de vínculo — dados e foto preservados).
// ————————————————————————————————————————————————————————————————

/** Quadro (modal) com a mensagem exata e o botão OK. */
export const QuadroVinculoIndisponivel: React.FC<{
  open: boolean
  onOk: () => void
}> = ({ open, onOk }) => (
  <AlertDialog open={open}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle className="flex items-center gap-2 text-[15px]">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
          Vínculo a projeto indisponível
        </AlertDialogTitle>
        <AlertDialogDescription className="text-[13px] leading-relaxed">
          {MENSAGEM_VINCULO_INDISPONIVEL}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogAction onClick={onOk}>OK</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
)

/** Estado e fluxo do quadro: guarda o resultado da gravação via guard
 * (pendente de vínculo) e executa onOk (encerrar sem finalizar). */
export function useQuadroVinculo(onOk: (resultado: DespesaCriacaoResultado) => void): {
  quadro: DespesaCriacaoResultado | null
  mostrarQuadro: (r: DespesaCriacaoResultado) => void
  fecharQuadro: () => void
} {
  const [quadro, setQuadro] = useState<DespesaCriacaoResultado | null>(null)
  const mostrarQuadro = useCallback((r: DespesaCriacaoResultado) => setQuadro(r), [])
  const fecharQuadro = useCallback(() => setQuadro(null), [])
  return { quadro, mostrarQuadro, fecharQuadro }
}
