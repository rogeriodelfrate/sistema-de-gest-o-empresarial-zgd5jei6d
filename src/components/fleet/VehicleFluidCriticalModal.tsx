import { useEffect, useRef } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { AlertTriangle } from 'lucide-react'
import { MOBILE_TOUCH_TARGET } from '@/components/mobile/MobileErgonomics'

/**
 * v0.0.865 — Pop vermelho de nível CRÍTICO de fluidos: texto exato
 * "Completar os níveis imediatamente" + botão "Concluído". O salvamento do
 * abastecimento só é liberado depois de clicar em "Concluído". Sem fecha-
 * mento por overlay/Escape para não burlar a marcação de resolvido.
 */
interface VehicleFluidCriticalModalProps {
  open: boolean
  onConcluido: () => void
}

export default function VehicleFluidCriticalModal({
  open,
  onConcluido,
}: VehicleFluidCriticalModalProps) {
  const botaoRef = useRef<HTMLButtonElement | null>(null)

  // Sem onOpenChange: o pop só sai da tela pelo botão "Concluído".
  // Foco entra no botão ao abrir (acessibilidade).
  useEffect(() => {
    if (open) botaoRef.current?.focus()
  }, [open])

  return (
    <Dialog open={open}>
      <DialogContent
        className="w-full sm:max-w-sm p-0 overflow-hidden rounded-t-2xl sm:rounded-2xl border-red-700 [&>button]:hidden"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <div className="bg-red-600 text-white p-5 text-center">
          <div className="flex flex-col items-center gap-2.5">
            <div className="p-3 rounded-full bg-white/15">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <DialogTitle className="text-lg font-black uppercase tracking-wide">
              Completar os níveis imediatamente
            </DialogTitle>
            <DialogDescription className="text-sm text-red-100">
              Nível crítico identificado no abastecimento.
            </DialogDescription>
          </div>
        </div>
        <div className="p-4 bg-white dark:bg-slate-950">
          <Button
            ref={botaoRef}
            type="button"
            onClick={onConcluido}
            className="w-full bg-red-600 hover:bg-red-700 text-white font-bold"
            style={{ minHeight: MOBILE_TOUCH_TARGET }}
          >
            Concluído
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
