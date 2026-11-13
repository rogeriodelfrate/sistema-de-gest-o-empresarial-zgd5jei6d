import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { useToast } from '@/hooks/use-toast'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Loader2, Mail, Save, Settings } from 'lucide-react'

/**
 * Diálogo "Configurações" da Frota (ITEM 3 — alerta de rodízio por e-mail).
 *
 * Persiste em fleet_settings (singleton_key='fleet'):
 *  - email_rodizio_ativo    → switch "Alerta de rodízio por e-mail"
 *  - email_rodizio_destino  → campo "E-mail destinatário" (aceita vários, separados por vírgula)
 *
 * Convenção do projeto: sem registro em fleet_settings = e-mail DESLIGADO (nunca criar
 * default silenciosamente — o registro só é criado aqui, por ação explícita do usuário).
 */

export type FleetSettingsModel = {
  id: string
  singleton_key: string
  email_rodizio_ativo: boolean
  email_rodizio_destino: string
}

export async function loadFleetSettings(): Promise<FleetSettingsModel | null> {
  try {
    const rec = await pb.collection('fleet_settings').getFirstListItem('singleton_key="fleet"')
    return rec as unknown as FleetSettingsModel
  } catch {
    return null
  }
}

export async function saveFleetSettings(values: {
  email_rodizio_ativo: boolean
  email_rodizio_destino: string
}): Promise<FleetSettingsModel> {
  const existing = await loadFleetSettings()
  if (existing) {
    const rec = await pb.collection('fleet_settings').update(existing.id, values)
    return rec as unknown as FleetSettingsModel
  }
  const rec = await pb.collection('fleet_settings').create({ singleton_key: 'fleet', ...values })
  return rec as unknown as FleetSettingsModel
}

export default function FleetSettingsDialog({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: () => void
}) {
  const { toast } = useToast()
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [emailAtivo, setEmailAtivo] = useState(false)
  const [emailDestino, setEmailDestino] = useState('')

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    loadFleetSettings()
      .then((fs) => {
        if (cancelled || !fs) return
        setEmailAtivo(Boolean(fs.email_rodizio_ativo))
        setEmailDestino(fs.email_rodizio_destino || '')
      })
      .catch(() => {})
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [open])

  const handleSave = async () => {
    const destino = emailDestino.trim()
    if (emailAtivo && (!destino || !destino.includes('@'))) {
      toast({
        title: 'Atenção',
        description: 'Informe um e-mail destinatário válido para ativar o alerta de rodízio.',
        variant: 'destructive',
      })
      return
    }
    setSaving(true)
    try {
      await saveFleetSettings({ email_rodizio_ativo: emailAtivo, email_rodizio_destino: destino })
      toast({
        title: 'Configurações salvas!',
        description: emailAtivo
          ? 'Alerta de rodízio por e-mail ativado.'
          : 'Alerta de rodízio por e-mail desativado.',
      })
      onSaved?.()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Falha ao persistir as configurações da frota.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="max-w-lg rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <Settings className="h-5 w-5 text-slate-700" /> Configurações da Frota
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-10 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 mr-2 animate-spin" /> Carregando configurações...
          </div>
        ) : (
          <div className="space-y-5 py-1">
            {/* Cadastro / ajuste de veículos */}
            <div className="space-y-1.5">
              <Label className="text-sm font-bold text-slate-700">Veículos</Label>
              <p className="text-xs text-slate-500">
                Cadastre novos veículos ou ajuste os existentes da frota.
              </p>
              <Button
                type="button"
                variant="outline"
                className="w-full h-11 text-sm font-semibold"
                onClick={() => {
                  // Reaproveita o cadastro de veículos do próprio módulo: o FleetModule
                  // intercepta este evento para abrir o diálogo de Novo Veículo.
                  onOpenChange(false)
                  window.dispatchEvent(new CustomEvent('fleet:open-vehicle-dialog'))
                }}
              >
                Abrir cadastro de veículos
              </Button>
            </div>

            {/* Alerta de rodízio por e-mail */}
            <div className="space-y-3 rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Mail className="h-4.5 w-4.5 text-rose-600 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <Label
                      htmlFor="fleet-email-rodizio-ativo"
                      className="text-sm font-bold text-slate-700 cursor-pointer"
                    >
                      Alerta de rodízio por e-mail
                    </Label>
                    <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                      Envia aviso diário quando um veículo da frota tiver destino na área de rodízio
                      de SP no dia/horário restrito da placa. Veículos categoria Particular são
                      isentos.
                    </p>
                  </div>
                </div>
                <Switch
                  id="fleet-email-rodizio-ativo"
                  checked={emailAtivo}
                  onCheckedChange={setEmailAtivo}
                  disabled={saving}
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="fleet-email-rodizio-destino"
                  className="text-sm font-bold text-slate-700"
                >
                  E-mail destinatário
                </Label>
                <Input
                  id="fleet-email-rodizio-destino"
                  type="email"
                  value={emailDestino}
                  onChange={(e) => setEmailDestino(e.target.value)}
                  placeholder="ex.: frota@rdengenharia.com.br"
                  className="h-11 text-sm"
                  disabled={saving || !emailAtivo}
                />
                <p className="text-[11px] text-slate-400">
                  Para vários destinatários, separe por vírgula.
                </p>
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className="h-11 text-sm"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving || loading}
            className="bg-slate-900 hover:bg-slate-950 text-white h-11 text-sm font-semibold"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Salvando...
              </>
            ) : (
              <>
                <Save className="h-4 w-4 mr-2" /> Salvar
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
