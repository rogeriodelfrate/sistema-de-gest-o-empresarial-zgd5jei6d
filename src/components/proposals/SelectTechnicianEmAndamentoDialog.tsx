import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { ProposalModel, StockLocationModel } from '@/types/erp'
import { handleProposalMovedToEmAndamento } from '@/services/stockLocationService'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { Wrench, Truck, AlertTriangle, Loader2, CheckCircle2 } from 'lucide-react'

interface TechnicianOption {
  userId: string
  userName: string
  userEmail: string
  locationId: string
  locationName: string
  placa?: string
}

interface SelectTechnicianEmAndamentoDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposal: ProposalModel | null
  onSuccess: (result: { message: string; warnings?: string[] }) => void
}

export const SelectTechnicianEmAndamentoDialog: React.FC<
  SelectTechnicianEmAndamentoDialogProps
> = ({ open, onOpenChange, proposal, onSuccess }) => {
  const { user } = useAuth()
  const { toast } = useToast()

  const [loadingTechnicians, setLoadingTechnicians] = useState(false)
  const [technicians, setTechnicians] = useState<TechnicianOption[]>([])
  const [selectedTechnicianId, setSelectedTechnicianId] = useState<string>('')
  const [submitting, setSubmitting] = useState(false)
  const [warnings, setWarnings] = useState<string[]>([])

  useEffect(() => {
    if (!open) {
      setSelectedTechnicianId('')
      setWarnings([])
      return
    }

    const loadTechnicians = async () => {
      setLoadingTechnicians(true)
      try {
        // 1. Buscar localizações de estoque veiculares ou com técnico ativo
        const locations = await pb.collection('stock_locations').getFullList<StockLocationModel>({
          filter: 'ativo = true',
          expand: 'responsavel_tecnico',
          sort: 'nome',
        })

        // 2. Buscar também usuários que sejam técnicos ou com perfis operacionais
        const allUsers = await pb.collection('users').getFullList({
          sort: 'name',
        })

        const optionsMap = new Map<string, TechnicianOption>()

        // Adiciona a partir das localizações veiculares existentes
        locations.forEach((loc) => {
          if (loc.responsavel_tecnico && loc.expand?.responsavel_tecnico) {
            const tec = loc.expand.responsavel_tecnico
            optionsMap.set(loc.responsavel_tecnico, {
              userId: loc.responsavel_tecnico,
              userName: tec.name || tec.email,
              userEmail: tec.email,
              locationId: loc.id,
              locationName: loc.nome,
              placa: loc.veiculo_placa,
            })
          }
        })

        // Adiciona os demais usuários que possam ser selecionados (caso não tenham localização ainda)
        allUsers.forEach((u) => {
          if (!optionsMap.has(u.id)) {
            optionsMap.set(u.id, {
              userId: u.id,
              userName: u.name || u.email,
              userEmail: u.email,
              locationId: '',
              locationName: `Estoque veicular a criar (${u.name || u.email})`,
            })
          }
        })

        const options = Array.from(optionsMap.values())
        setTechnicians(options)

        // Pré-selecionar: vendedor da proposta (se for técnico), ou o primeiro técnico com carro cadastrado
        if (proposal?.vendedor && optionsMap.has(proposal.vendedor)) {
          setSelectedTechnicianId(proposal.vendedor)
        } else if (options.length > 0) {
          // Prefere um que já tenha locationId configurado
          const withLoc = options.find((o) => o.locationId !== '')
          setSelectedTechnicianId(withLoc ? withLoc.userId : options[0].userId)
        }
      } catch (err: any) {
        console.error('Erro ao buscar técnicos:', err)
        toast({
          title: 'Erro ao carregar técnicos',
          description: err?.message,
          variant: 'destructive',
        })
      } finally {
        setLoadingTechnicians(false)
      }
    }

    loadTechnicians()
  }, [open, proposal, toast])

  const handleConfirm = async () => {
    if (!proposal) return
    if (!selectedTechnicianId) {
      toast({
        title: 'Selecione o técnico responsável',
        description: 'É necessário indicar o técnico para transferir os materiais e gerar a OS.',
        variant: 'destructive',
      })
      return
    }

    setSubmitting(true)
    try {
      // 1. Atualizar o status da proposta para "Em Andamento" no banco se ainda não estiver
      if (proposal.status !== 'Em Andamento') {
        await pb.collection('proposals').update(proposal.id, {
          status: 'Em Andamento',
        })
      }

      // 2. Executar o fluxo: gerar OS vinculada + transferência automática para o técnico indicado + Entrega pendente de termo
      const result = await handleProposalMovedToEmAndamento(
        proposal,
        user ? { id: user.id, name: user.name } : undefined,
        selectedTechnicianId,
      )

      if (result.saldoAvisos && result.saldoAvisos.length > 0) {
        setWarnings(result.saldoAvisos)
      }

      toast({
        title: 'Obra iniciada com sucesso!',
        description: result.message,
      })

      onSuccess({
        message: result.message,
        warnings: result.saldoAvisos,
      })
      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao colocar obra em andamento:', err)
      toast({
        title: 'Erro no fluxo de início de obra',
        description: err?.message || 'Falha ao transferir materiais e gerar OS.',
        variant: 'destructive',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const selectedTec = technicians.find((t) => t.userId === selectedTechnicianId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <Wrench className="h-5 w-5 text-teal-700" />
            Iniciar Obra: Indicar Técnico Responsável
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Ao mudar para <strong>"Em Andamento"</strong>, indique o técnico que executará a
            instalação da Proposta{' '}
            <span className="font-mono font-bold text-slate-800">{proposal?.numero}</span>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Caixa de Regra Explicativa */}
          <div className="bg-teal-50 border border-teal-200 rounded-lg p-3 text-xs text-teal-900 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-teal-950">
              <Truck className="h-4 w-4 text-teal-700" />
              Transferência Automática de Materiais
            </div>
            <p className="text-[11px] leading-relaxed">
              Os produtos físicos desta proposta serão <strong>
                transferidos automaticamente
              </strong>{' '}
              do <strong>Estoque Central</strong> para o <strong>estoque (carro)</strong> do técnico
              indicado. Uma Entrega de Materiais será aberta para que o técnico confirme item a item
              no <strong>Termo de Recebimento</strong>.
            </p>
          </div>

          {/* Seleção do Técnico */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Técnico Responsável pela Instalação *
            </Label>
            {loadingTechnicians ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
                Carregando técnicos e veículos...
              </div>
            ) : (
              <Select value={selectedTechnicianId} onValueChange={setSelectedTechnicianId}>
                <SelectTrigger className="h-10 text-xs bg-white border-slate-300">
                  <SelectValue placeholder="Selecione o técnico responsável..." />
                </SelectTrigger>
                <SelectContent>
                  {technicians.map((t) => (
                    <SelectItem key={t.userId} value={t.userId}>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold">{t.userName}</span>
                        <span className="text-[11px] text-slate-400">({t.locationName})</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Detalhes do Local de Destino */}
          {selectedTec && (
            <div className="bg-slate-50 border border-slate-200 rounded-md p-2.5 text-xs text-slate-700 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Estoque de Destino (Carro):</span>
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] bg-white border-teal-300 text-teal-900"
                >
                  {selectedTec.locationName}
                </Badge>
              </div>
              {selectedTec.placa && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Placa do Veículo:</span>
                  <span className="font-mono font-semibold">{selectedTec.placa}</span>
                </div>
              )}
            </div>
          )}

          {/* Avisos de saldo se houver */}
          {warnings.length > 0 && (
            <Alert variant="destructive" className="py-2 text-xs">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle className="text-xs font-bold">Aviso de Saldo no Central</AlertTitle>
              <AlertDescription className="text-[11px] mt-1 space-y-1">
                {warnings.map((w, idx) => (
                  <p key={idx}>• {w}</p>
                ))}
              </AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
            className="text-xs"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleConfirm}
            disabled={submitting || !selectedTechnicianId}
            className="text-xs bg-teal-700 hover:bg-teal-800 text-white font-medium shadow-xs"
          >
            {submitting ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                Transferindo e Gerando OS...
              </>
            ) : (
              <>
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                Confirmar Indicação e Transferir
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
