import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { StockDeliveryModel, StockDeliveryItem } from '@/types/erp'
import {
  confirmDeliveryItem,
  confirmAllDeliveryItems,
  denyDeliveryItem,
  denyAllDeliveryItems,
} from '@/services/stockDeliveryService'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { formatDate } from '@/lib/formatters'
import {
  CheckCircle2,
  AlertTriangle,
  Loader2,
  PackageCheck,
  FileCheck2,
  Printer,
  Boxes,
  XCircle,
  Ban,
} from 'lucide-react'

interface TechnicianDeliveryConfirmationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  delivery: StockDeliveryModel | null
  onSuccess: () => void
  onOpenReceipt: (delivery: StockDeliveryModel) => void
}

export const TechnicianDeliveryConfirmationDialog: React.FC<
  TechnicianDeliveryConfirmationDialogProps
> = ({ open, onOpenChange, delivery, onSuccess, onOpenReceipt }) => {
  const { user } = useAuth()
  const { toast } = useToast()

  const [confirmingItemId, setConfirmingItemId] = useState<string | null>(null)
  const [confirmingAll, setConfirmingAll] = useState(false)
  const [divergenceModeItemId, setDivergenceModeItemId] = useState<string | null>(null)
  const [divergenceQty, setDivergenceQty] = useState<number>(0)
  const [divergenceMotivo, setDivergenceMotivo] = useState<string>('')

  // Estados para ação de Negar por item ou a entrega toda
  const [denyModeItemId, setDenyModeItemId] = useState<string | null>(null)
  const [denyItemMotivo, setDenyItemMotivo] = useState<string>('')
  const [denyAllDialogOpen, setDenyAllDialogOpen] = useState(false)
  const [denyAllMotivo, setDenyAllMotivo] = useState<string>('')
  const [denyingAll, setDenyingAll] = useState(false)

  if (!delivery) return null

  const items = delivery.itens || []
  const allProcessed = items.every((i) => i.confirmado || i.negado)
  const allConfirmed = items.every((i) => i.confirmado)
  const isTechnicianRecipient = user?.id === delivery.tecnico
  const canConfirm = isTechnicianRecipient || user?.email === 'rogeriodelfrate@gmail.com'

  const handleConfirmSingleItem = async (
    item: StockDeliveryItem,
    customQty?: number,
    motivo?: string,
  ) => {
    if (!user) return
    setConfirmingItemId(item.id)
    try {
      const qtd = customQty !== undefined ? customQty : item.quantidade_enviada
      const res = await confirmDeliveryItem({
        deliveryId: delivery.id,
        itemId: item.id,
        quantidadeRecebida: qtd,
        divergenciaMotivo: motivo,
        tecnicoUsuario: { id: user.id, name: user.name, email: user.email },
      })

      toast({
        title: 'Item confirmado!',
        description: `Recebimento de ${qtd} un de "${item.nome}" confirmado no seu estoque.`,
      })

      setDivergenceModeItemId(null)
      onSuccess()

      if (res.completed) {
        toast({
          title: 'Termo de Recebimento Concluído!',
          description:
            'Todos os itens desta entrega foram confirmados. O Termo está disponível para impressão.',
        })
        onOpenReceipt(res.delivery)
      }
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao confirmar item',
        description: err?.message || 'Falha ao confirmar item da entrega.',
        variant: 'destructive',
      })
    } finally {
      setConfirmingItemId(null)
    }
  }

  const handleDenySingleItem = async (item: StockDeliveryItem) => {
    if (!user) return
    if (!denyItemMotivo.trim()) {
      toast({
        title: 'Motivo obrigatório',
        description: 'Informe o motivo da recusa/negação deste item.',
        variant: 'destructive',
      })
      return
    }

    setConfirmingItemId(item.id)
    try {
      const res = await denyDeliveryItem({
        deliveryId: delivery.id,
        itemId: item.id,
        motivoNegacao: denyItemMotivo.trim(),
        tecnicoUsuario: { id: user.id, name: user.name, email: user.email },
      })

      toast({
        title: 'Item negado',
        description: `O item "${item.nome}" foi recusado e o estorno registrado para o estoque de origem.`,
      })

      setDenyModeItemId(null)
      setDenyItemMotivo('')
      onSuccess()

      if (res.completed) {
        toast({
          title: 'Conferência Concluída',
          description: 'Todos os itens desta entrega foram processados.',
        })
        onOpenReceipt(res.delivery)
      }
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao negar item',
        description: err?.message || 'Falha ao negar item da entrega.',
        variant: 'destructive',
      })
    } finally {
      setConfirmingItemId(null)
    }
  }

  const handleDenyAll = async () => {
    if (!user) return
    if (!denyAllMotivo.trim()) {
      toast({
        title: 'Motivo obrigatório',
        description: 'Informe o motivo da recusa desta entrega.',
        variant: 'destructive',
      })
      return
    }

    setDenyingAll(true)
    try {
      const updated = await denyAllDeliveryItems({
        deliveryId: delivery.id,
        motivoNegacao: denyAllMotivo.trim(),
        tecnicoUsuario: { id: user.id, name: user.name, email: user.email },
      })

      toast({
        title: 'Entrega negada!',
        description:
          'Todos os itens foram negados e estornados ao estoque de origem. A entrega foi marcada como negada.',
      })

      setDenyAllDialogOpen(false)
      setDenyAllMotivo('')
      onSuccess()
      onOpenReceipt(updated)
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao negar entrega',
        description: err?.message || 'Falha ao negar entrega.',
        variant: 'destructive',
      })
    } finally {
      setDenyingAll(false)
    }
  }

  const handleConfirmAll = async () => {
    if (!user) return
    setConfirmingAll(true)
    try {
      const updated = await confirmAllDeliveryItems({
        deliveryId: delivery.id,
        tecnicoUsuario: { id: user.id, name: user.name, email: user.email },
      })

      toast({
        title: 'Todos os itens confirmados!',
        description: 'Entrega confirmada integralmente com sucesso e creditada no seu estoque.',
      })

      onSuccess()
      onOpenReceipt(updated)
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao confirmar todos',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setConfirmingAll(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <PackageCheck className="h-5 w-5 text-teal-700" />
              Conferência e Recebimento de Entrega
            </DialogTitle>
            <Badge
              className={`text-xs ${
                delivery.status === 'confirmado_total'
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  : delivery.status === 'confirmado_parcial'
                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                    : delivery.status === 'negado'
                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                      : delivery.status === 'cancelado'
                        ? 'bg-slate-200 text-slate-700 border-slate-300'
                        : 'bg-blue-100 text-blue-800 border-blue-300'
              }`}
            >
              {delivery.status === 'confirmado_total'
                ? 'Concluído'
                : delivery.status === 'confirmado_parcial'
                  ? 'Concluído c/ Divergência'
                  : delivery.status === 'negado'
                    ? 'Negado pelo Técnico'
                    : delivery.status === 'cancelado'
                      ? 'Cancelado'
                      : 'Pendente'}
            </Badge>
          </div>
          <DialogDescription className="text-xs text-slate-500">
            Entrega{' '}
            <span className="font-mono font-bold text-slate-800">
              {delivery.numero || delivery.id}
            </span>
            {delivery.expand?.ordem_servico ? ` • OS ${delivery.expand.ordem_servico.numero}` : ''}
            {delivery.expand?.proposta ? ` • Proposta ${delivery.expand.proposta.numero}` : ''}
          </DialogDescription>
        </DialogHeader>

        {/* Informações da Entrega */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between text-slate-600">
            <span>
              Origem:{' '}
              <strong className="text-slate-800">
                {delivery.expand?.localizacao_origem?.nome || 'Estoque Central'}
              </strong>
            </span>
            <span>
              Destino:{' '}
              <strong className="text-teal-800">
                {delivery.expand?.localizacao_destino?.nome || 'Carro do Técnico'}
              </strong>
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-500 text-[11px]">
            <span>
              Técnico Responsável:{' '}
              <strong className="text-slate-700">
                {delivery.expand?.tecnico?.name || delivery.expand?.tecnico?.email}
              </strong>
            </span>
            <span>Enviado em: {formatDate(delivery.data_envio || delivery.created)}</span>
          </div>
          {delivery.observacoes && (
            <div className="text-[11px] text-slate-500 italic pt-1 border-t border-slate-200">
              Obs: {delivery.observacoes}
            </div>
          )}
        </div>

        {/* Regra do Termo */}
        <div className="bg-teal-50 border border-teal-200 rounded p-2.5 text-xs text-teal-900 leading-relaxed space-y-1">
          <div>
            <strong>Regra de Conferência Item a Item:</strong> O saldo de cada item aceito é
            creditado no seu estoque automaticamente.
          </div>
          <div className="text-[11px] text-teal-800">
            • <strong>Receber:</strong> aceita a quantidade informada.
            <br />• <strong>Divergência:</strong> caso receba menos unidades, a diferença é
            estornada à origem.
            <br />• <strong>Negar:</strong> caso o material NÃO tenha sido entregue, recuse o item
            (ou a entrega toda) com justificativa obrigatória para devolução total ao estoque de
            origem.
          </div>
        </div>

        {/* Lista de Itens para Conferência */}
        <div className="space-y-2.5 py-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Itens da Entrega ({items.length})
            </span>
            {canConfirm && !allProcessed && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDenyAllDialogOpen(true)}
                  disabled={confirmingAll || denyingAll || confirmingItemId !== null}
                  className="h-7 text-xs border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                  title="Recusar a transferência inteira"
                >
                  <Ban className="h-3 w-3 mr-1 text-rose-600" />
                  Negar Entrega Inteira
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleConfirmAll}
                  disabled={confirmingAll || denyingAll || confirmingItemId !== null}
                  className="h-7 text-xs border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                >
                  {confirmingAll ? (
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3 mr-1 text-emerald-600" />
                  )}
                  Confirmar Todos os Itens
                </Button>
              </div>
            )}
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden bg-white">
            {items.map((item) => {
              const isConfirming = confirmingItemId === item.id
              const isDivergenceOpen = divergenceModeItemId === item.id
              const isDenyOpen = denyModeItemId === item.id
              const isItemProcessed = item.confirmado || item.negado

              return (
                <div key={item.id} className="p-3 text-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{item.nome}</span>
                        <Badge
                          variant="outline"
                          className="text-[9.5px] px-1.5 py-0 font-medium bg-slate-100"
                        >
                          {item.categoria || 'Material'}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Enviado:{' '}
                        <strong>
                          {item.quantidade_enviada} {item.unidade || 'UN'}
                        </strong>
                        {item.codigo ? ` • Cód: ${item.codigo}` : ''}
                      </div>
                    </div>

                    {/* Status de Confirmação do Item */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.negado ? (
                        <div className="text-right">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                            <XCircle className="h-3.5 w-3.5 text-rose-600" />
                            Item Negado / Recusado
                          </span>
                        </div>
                      ) : item.confirmado ? (
                        <div className="text-right">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            Recebido: {item.quantidade_recebida} {item.unidade || 'UN'}
                          </span>
                          {item.divergencia && (
                            <span className="block text-[10px] text-amber-600 font-medium">
                              ⚠️ Divergência registrada
                            </span>
                          )}
                        </div>
                      ) : canConfirm ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleConfirmSingleItem(item)}
                            disabled={isConfirming}
                            className="h-7 text-xs bg-emerald-700 hover:bg-emerald-800 text-white shadow-2xs font-medium"
                          >
                            {isConfirming ? (
                              <Loader2 className="h-3 w-3 animate-spin mr-1" />
                            ) : (
                              <CheckCircle2 className="h-3 w-3 mr-1" />
                            )}
                            Recebi ({item.quantidade_enviada})
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setDenyModeItemId(null)
                              if (isDivergenceOpen) {
                                setDivergenceModeItemId(null)
                              } else {
                                setDivergenceModeItemId(item.id)
                                setDivergenceQty(item.quantidade_enviada)
                                setDivergenceMotivo('')
                              }
                            }}
                            className="h-7 text-xs border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100"
                            title="Apontar quantidade menor ou avaria"
                          >
                            Divergência
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setDivergenceModeItemId(null)
                              if (isDenyOpen) {
                                setDenyModeItemId(null)
                              } else {
                                setDenyModeItemId(item.id)
                                setDenyItemMotivo('')
                              }
                            }}
                            className="h-7 text-xs border-rose-300 text-rose-800 bg-rose-50 hover:bg-rose-100"
                            title="Negar / Recusar este item"
                          >
                            Negar
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
                          Aguardando técnico
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Detalhes de recusa/negação já registrada */}
                  {item.negado && item.motivo_negacao && (
                    <div className="bg-rose-50 border border-rose-200 rounded p-2 text-[11px] text-rose-900">
                      <strong>Motivo da negação:</strong> {item.motivo_negacao}
                    </div>
                  )}

                  {/* Detalhes de divergência já registrada */}
                  {item.confirmado && item.divergencia && item.divergencia_motivo && (
                    <div className="bg-amber-50 border border-amber-200 rounded p-2 text-[11px] text-amber-900">
                      <strong>Motivo apontado:</strong> {item.divergencia_motivo}
                    </div>
                  )}

                  {/* Mini-Form de Apontamento de Divergência */}
                  {isDivergenceOpen && !isItemProcessed && (
                    <div className="bg-amber-50/70 border border-amber-300 rounded-md p-3 space-y-2 mt-2">
                      <div className="font-semibold text-amber-900 text-[11px] flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        Apontar Quantidade Realmente Recebida
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-[10px] text-slate-600">
                            Qtd Recebida (máx {item.quantidade_enviada}):
                          </Label>
                          <Input
                            type="number"
                            min="0"
                            max={item.quantidade_enviada}
                            value={divergenceQty}
                            onChange={(e) => setDivergenceQty(Number(e.target.value))}
                            className="h-8 text-xs bg-white font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px] text-slate-600">Motivo / Observação:</Label>
                          <Input
                            placeholder="Ex: Faltou 1 peça na embalagem / danificado"
                            value={divergenceMotivo}
                            onChange={(e) => setDivergenceMotivo(e.target.value)}
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setDivergenceModeItemId(null)}
                          className="h-7 text-xs text-slate-600"
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            handleConfirmSingleItem(item, divergenceQty, divergenceMotivo)
                          }
                          disabled={isConfirming}
                          className="h-7 text-xs bg-amber-700 hover:bg-amber-800 text-white font-medium"
                        >
                          {isConfirming ? (
                            <Loader2 className="h-3 w-3 animate-spin mr-1" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                          )}
                          Confirmar Recebimento com Divergência
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Mini-Form de Negação do Item */}
                  {isDenyOpen && !isItemProcessed && (
                    <div className="bg-rose-50/70 border border-rose-300 rounded-md p-3 space-y-2 mt-2">
                      <div className="font-semibold text-rose-900 text-[11px] flex items-center gap-1.5">
                        <Ban className="h-3.5 w-3.5 text-rose-600" />
                        Negar Recebimento deste Item
                      </div>
                      <p className="text-[11px] text-rose-700">
                        Ao negar, este item não entrará no seu estoque e as{' '}
                        {item.quantidade_enviada} {item.unidade || 'UN'} retornarão
                        contabilisticamente para o estoque de origem.
                      </p>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-slate-700 font-semibold">
                          Motivo da Negação * (obrigatório):
                        </Label>
                        <Input
                          placeholder="Ex: Material não recebido / não estava no veículo / item incorreto"
                          value={denyItemMotivo}
                          onChange={(e) => setDenyItemMotivo(e.target.value)}
                          className="h-8 text-xs bg-white"
                          required
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setDenyModeItemId(null)
                            setDenyItemMotivo('')
                          }}
                          className="h-7 text-xs text-slate-600"
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleDenySingleItem(item)}
                          disabled={isConfirming || !denyItemMotivo.trim()}
                          className="h-7 text-xs bg-rose-700 hover:bg-rose-800 text-white font-medium"
                        >
                          {isConfirming ? (
                            <Loader2 className="h-3 w-3 animate-spin mr-1" />
                          ) : (
                            <XCircle className="h-3 w-3 mr-1" />
                          )}
                          Confirmar Negação do Item
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Diálogo de Confirmação: Negar Entrega Inteira */}
        {denyAllDialogOpen && (
          <div className="bg-rose-50 border-2 border-rose-300 rounded-lg p-3.5 space-y-2.5 my-2">
            <div className="flex items-center gap-2 text-rose-900 font-bold text-xs">
              <Ban className="h-4 w-4 text-rose-600 shrink-0" />
              Negar Transferência / Entrega Inteira
            </div>
            <p className="text-xs text-rose-700 leading-relaxed">
              Você está prestes a declarar que <strong>NENHUM</strong> dos materiais listados foi
              recebido. Todos os itens restantes retornarão ao estoque de origem e a entrega será
              concluída com o status <strong>"Negada pelo Técnico"</strong> no painel de gestão.
            </p>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold text-rose-900">
                Motivo / Justificativa da recusa * (obrigatório):
              </Label>
              <Input
                placeholder="Ex: Carga não conferida / veículo não abastecido com estas peças / cancelado em campo"
                value={denyAllMotivo}
                onChange={(e) => setDenyAllMotivo(e.target.value)}
                className="h-8 text-xs bg-white"
                required
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setDenyAllDialogOpen(false)
                  setDenyAllMotivo('')
                }}
                disabled={denyingAll}
                className="h-7 text-xs"
              >
                Voltar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleDenyAll}
                disabled={denyingAll || !denyAllMotivo.trim()}
                className="h-7 text-xs bg-rose-700 hover:bg-rose-800 text-white font-bold"
              >
                {denyingAll ? (
                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                ) : (
                  <Ban className="h-3 w-3 mr-1" />
                )}
                Confirmar Recusa da Entrega
              </Button>
            </div>
          </div>
        )}

        <DialogFooter className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-slate-200">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenReceipt(delivery)}
            className="text-xs border-teal-300 text-teal-800 bg-teal-50 hover:bg-teal-100 flex items-center gap-1.5"
          >
            <Printer className="h-3.5 w-3.5 text-teal-700" />
            Visualizar Termo de Recebimento
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
