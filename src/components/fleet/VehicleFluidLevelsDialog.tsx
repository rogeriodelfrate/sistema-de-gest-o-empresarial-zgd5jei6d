import { useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Droplets, Gauge, AlertTriangle, CheckCircle2, Wrench } from 'lucide-react'
import { MOBILE_TOUCH_TARGET, MOBILE_INPUT_CLASS } from '@/components/mobile/MobileErgonomics'

/**
 * v0.0.865 — Peça 1: verificação de níveis de óleo e líquido do radiador no
 * abastecimento. Um único modal com os DOIS campos de seleção, exibido após
 * quantidade/valor + foto do comprovante:
 *   - ambos "Nível ok" → nenhuma ação extra (salva e fecha normalmente)
 *   - qualquer "Necessita completar" → alerta operacional estilo avaria
 *   - qualquer "Crítico" → pop vermelho "Completar os níveis imediatamente"
 *     com botão "Concluído"; o salvamento só é liberado após o clique.
 */

export type NivelFluido = 'ok' | 'necessita_completar' | 'critico'

export const NIVEL_FLUIDO_OPTIONS: Array<{ value: NivelFluido; label: string }> = [
  { value: 'ok', label: 'Nível ok' },
  { value: 'necessita_completar', label: 'Necessita completar' },
  { value: 'critico', label: 'Crítico' },
]

export const nivelTemPendencia = (n: NivelFluido | undefined) =>
  n === 'necessita_completar' || n === 'critico'

export const nivelCritico = (n: NivelFluido | undefined) => n === 'critico'

interface VehicleFluidLevelsDialogProps {
  open: boolean
  /** Rótulo do veículo para contextualizar (placa/modelo) */
  veiculoLabel?: string
  nivelOleo: NivelFluido
  nivelRadiador: NivelFluido
  onNivelOleoChange: (n: NivelFluido) => void
  onNivelRadiadorChange: (n: NivelFluido) => void
  /** Confirmado com "Concluído" (ou ambos ok) — libera o fluxo */
  onConfirm: () => void
  /** Usuário pediu para voltar (X / fechar) — segue no abastecimento sem salvar */
  onCancel: () => void
}

export default function VehicleFluidLevelsDialog({
  open,
  veiculoLabel,
  nivelOleo,
  nivelRadiador,
  onNivelOleoChange,
  onNivelRadiadorChange,
  onConfirm,
  onCancel,
}: VehicleFluidLevelsDialogProps) {
  const pendente = nivelTemPendencia(nivelOleo) || nivelTemPendencia(nivelRadiador)
  const critico = nivelCritico(nivelOleo) || nivelCritico(nivelRadiador)
  const itensAlerta = [
    nivelTemPendencia(nivelOleo) ? 'óleo do motor' : null,
    nivelTemPendencia(nivelRadiador) ? 'líquido do radiador' : null,
  ].filter(Boolean) as string[]

  return (
    <Dialog
      open={open}
      onOpenChange={(val) => {
        if (!val) onCancel()
      }}
    >
      <DialogContent className="w-full sm:max-w-md p-0 overflow-hidden rounded-t-2xl sm:rounded-2xl">
        <DialogHeader className="bg-gradient-to-r from-sky-600 to-sky-800 text-white p-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-white/10 text-white">
              <Droplets className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-white">
                Verificação de Níveis
              </DialogTitle>
              <DialogDescription className="text-xs text-sky-100 mt-0.5">
                Óleo do motor e líquido do radiador
                {veiculoLabel ? ` — ${veiculoLabel}` : ''}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="p-4 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="nivel-oleo" className="text-sm font-semibold flex items-center gap-1.5">
              <Gauge className="h-4 w-4 text-slate-600" /> Nível do óleo do motor
            </Label>
            <Select value={nivelOleo} onValueChange={(v) => onNivelOleoChange(v as NivelFluido)}>
              <SelectTrigger
                id="nivel-oleo"
                className={`${MOBILE_INPUT_CLASS} w-full`}
                style={{ minHeight: MOBILE_TOUCH_TARGET }}
              >
                <SelectValue placeholder="Selecione o nível do óleo" />
              </SelectTrigger>
              <SelectContent>
                {NIVEL_FLUIDO_OPTIONS.map((op) => (
                  <SelectItem key={op.value} value={op.value}>
                    {op.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="nivel-radiador"
              className="text-sm font-semibold flex items-center gap-1.5"
            >
              <Droplets className="h-4 w-4 text-slate-600" /> Nível do líquido do radiador
            </Label>
            <Select
              value={nivelRadiador}
              onValueChange={(v) => onNivelRadiadorChange(v as NivelFluido)}
            >
              <SelectTrigger
                id="nivel-radiador"
                className={`${MOBILE_INPUT_CLASS} w-full`}
                style={{ minHeight: MOBILE_TOUCH_TARGET }}
              >
                <SelectValue placeholder="Selecione o nível do líquido do radiador" />
              </SelectTrigger>
              <SelectContent>
                {NIVEL_FLUIDO_OPTIONS.map((op) => (
                  <SelectItem key={op.value} value={op.value}>
                    {op.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {pendente && (
            <div className="p-3 rounded-xl border border-amber-300 bg-amber-500/10 flex items-start gap-2">
              <Wrench className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-900">
                Ao salvar, um alerta será enviado ao gestor na área operacional para organizar a
                troca ou completar {itensAlerta.join(' e ')}.
              </p>
            </div>
          )}
          {critico && (
            <div className="p-3 rounded-xl border border-red-300 bg-red-500/10 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
              <p className="text-xs text-red-900">
                Nível crítico: ao confirmar, você deverá completar os níveis e tocar em
                &ldquo;Concluído&rdquo; antes de salvar o abastecimento.
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="p-4 pt-0 gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            className="flex-1 sm:flex-1"
            style={{ minHeight: MOBILE_TOUCH_TARGET }}
          >
            Verificar depois
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            className="flex-1 bg-sky-700 hover:bg-sky-800 text-white"
            style={{ minHeight: MOBILE_TOUCH_TARGET }}
          >
            <CheckCircle2 className="h-4 w-4 mr-1.5" />
            {critico ? 'Confirmar' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
