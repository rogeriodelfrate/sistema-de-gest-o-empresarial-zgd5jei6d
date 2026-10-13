import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { ShieldAlert, Loader2, Radio } from 'lucide-react'
import type { RodizioEntryAlert } from '@/hooks/use-rodizio-monitor'

/**
 * Pop-up "ENTRANDO EM ÁREA DE RODÍZIO" (ITEM 3).
 *
 * Modal de ciência OBRIGATÓRIA exibido quando o monitoramento periódico
 * (useRodizioMonitor) detecta a transição fora → dentro da área de rodízio
 * durante um apontamento de trajeto em curso. Ao confirmar, grava a ciência
 * no apontamento via registerRodizioCienciaOnLog com origem 'monitoramento'.
 *
 * O hook já garante um único disparo por evento de entrada (rearma via sessionKey
 * quando o veículo sai e entra novamente, ou em nova perna).
 */
export default function RodizioEntryAlertModal({
  alert,
  onConfirm,
  onClearAlert,
}: {
  alert: RodizioEntryAlert | null
  onConfirm: (logId: string) => Promise<void>
  onClearAlert: () => void
}) {
  const [ciente, setCiente] = useState(false)
  const [registrando, setRegistrando] = useState(false)

  const handleConfirm = async () => {
    if (!alert || !ciente || !alert.logId) return
    setRegistrando(true)
    try {
      await onConfirm(alert.logId)
      onClearAlert()
      setCiente(false)
    } catch {
      // Erro já sinalizado em FleetModule; o modal permanece aberto para nova tentativa
    } finally {
      setRegistrando(false)
    }
  }

  return (
    <Dialog open={Boolean(alert)} onOpenChange={(val) => !registrando && !val && onClearAlert()}>
      <DialogContent className="max-w-md p-0 overflow-hidden rounded-2xl">
        <div className="bg-gradient-to-r from-rose-900 to-red-950 text-white p-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-white/10 border border-white/20">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
                <Radio className="h-4 w-4 animate-pulse" /> ENTRANDO EM ÁREA DE RODÍZIO
              </DialogTitle>
              <p className="text-xs text-rose-200 mt-0.5">
                Monitoramento de rodízio SP (Centro Expandido) — apontamento em curso
              </p>
            </div>
          </div>
        </div>

        {alert && (
          <div className="p-4 space-y-3">
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-950 space-y-2">
              <p className="font-bold leading-snug">
                O GPS do apontamento em curso detectou que o veículo{' '}
                {alert.placa ? `(${alert.placa})` : ''} ACABOU DE ENTRAR na Área de Rodízio de São
                Paulo (Centro Expandido) {alert.dayOfWeekName}{' '}
                {alert.plateEndDigit ? `(final de placa ${alert.plateEndDigit})` : ''} durante o
                horário de restrição (7h–10h ou 17h–20h).
              </p>
              <p className="text-[11px] leading-relaxed text-rose-900">
                A circulação de veículo com placa restrita nesta área e horário{' '}
                <strong>poderá resultar em multa</strong> e pontos na CNH do condutor. Confirme sua
                ciência para registrar no apontamento.
              </p>
              <p className="text-[10px] italic text-rose-800 bg-white/70 p-2 rounded-lg">
                O monitoramento vale apenas com o app aberto em uso: o celular suspende a
                geolocalização em segundo plano. Mantenha o app aberto durante o trajeto para
                receber os alertas de entrada.
              </p>
            </div>

            {alert.registrationError && (
              <p className="text-[11px] text-rose-700 bg-rose-100 border border-rose-300 rounded-md p-2 font-medium">
                {alert.registrationError}
              </p>
            )}

            <div className="flex items-start gap-2 bg-white/80 border border-rose-200 p-2.5 rounded-lg">
              <Checkbox
                id="ciencia-rodizio-monitoramento"
                checked={ciente}
                onCheckedChange={(checked) => setCiente(Boolean(checked))}
                disabled={registrando}
                className="data-[state=checked]:bg-rose-600 border-rose-400 mt-0.5"
              />
              <Label
                htmlFor="ciencia-rodizio-monitoramento"
                className="text-xs font-bold text-rose-950 cursor-pointer leading-tight"
              >
                Estou ciente das regras de rodízio de SP e assumo a responsabilidade pela circulação
                neste horário e local.
              </Label>
            </div>
          </div>
        )}

        <DialogFooter className="p-4 pt-0 gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={registrando}
            onClick={onClearAlert}
            className="text-xs h-10"
          >
            Fechar
          </Button>
          <Button
            type="button"
            disabled={!ciente || registrando}
            onClick={handleConfirm}
            className="bg-rose-600 hover:bg-rose-700 text-white text-xs h-10 font-bold"
          >
            {registrando ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Registrando...
              </>
            ) : (
              'Confirmar Ciência'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
